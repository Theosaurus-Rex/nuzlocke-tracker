# Accounts, sync and Soul Link

Decided 2026-12-18, before M6 starts. Linear PER-262. This spec decides the architecture.
The build tickets are PER-263 to PER-272.

## Why

Theo wants Soul Link Nuzlockes. Two players each play their own game on their own phone. Their
runs are linked, and each player can see the other's run. That needs accounts and a server both
phones talk to.

Once accounts exist, every run should live in the account, solo runs included. Signing in on a new
phone brings your runs with you. That also answers storage eviction better than JSON backups
alone (hard rule 5).

This overturns "single user, no backend" in `CLAUDE.md`, and its "Why no backend" section. The
old objection was that a server turns runs into conflict resolution. That objection mostly falls
away here, because each run has exactly one writer (see "Sync" below).

It was decided now because M6 was about to build a native SQLite storage adapter. Sync changes
what every storage adapter must do, so the adapter is built for sync from the start.

## Goals

- Optional sign-in. Once signed in, every run syncs to the account and appears on every device
  signed in to it.
- The app works fully offline. Writes save on the device first and sync when a connection
  returns, as they do today.
- Soul Link: two accounts link one run each. Each player logs only their own run and can view
  the partner's, live when online and from a local copy when offline.
- Costs nothing to run. Free tiers only.

## Non-goals

- Editing someone else's run. A partner can view, never write.
- Real-time collaboration on one run.
- Soul Links with more than two players. The data model should not rule this out, but the first
  build supports two.
- Server-side game logic. The server stores rows and enforces who may read and write them.
- Social features: friends lists, public profiles, discovery.

## Anti-goals

These would make it a failure even if it technically worked:

- **Losing a run.** Sync must never delete or overwrite a run's data except with a newer edit of
  the same row. This is a permadeath tracker. Losing data is the one unforgivable bug.
- **Needing an account to use the app.** Trying it must stay instant.
- **Needing signal to log.** Logging mid-game with no connection must work as it does today.
- **A monthly bill.** The one accepted cost is the app store fees at release (Apple's yearly
  developer account and Google Play's one-off fee), which Theo will pay when the app gets there.

## Constraints

- **Free tier only.** Supabase free plan: 0.5 GB database, 50,000 monthly active users, no
  backups. A free project pauses after 7 days of low activity. Its data is kept, and it can be
  resumed from the dashboard.
- **Hard rules still hold.** Storage stays behind the adapter interface (rule 1). Rows stay
  UUID-keyed flat tables with their own `updatedAt` (rule 2). No run as one nested blob (rule 3).
  Export carries `schemaVersion` (rule 4). JSON export and import stay required (rule 5).
- **The storage boundary.** Lint already bans `dexie` outside `src/storage/**`. The Supabase
  client gets the same treatment, confined to the sync layer.
- **No secrets in the client beyond Supabase's public key**, which is safe to ship because
  row-level security enforces access.

## Approaches considered

1. **Dexie Cloud.** An add-on that syncs the existing Dexie storage, with sign-in and view-only
   sharing built in. Rejected: it is paid past 3 users, and self-hosting costs €3,495.
2. **InstantDB.** Replaces the storage and query layers with its own, with sign-in and permission
   rules built in. Rejected: a much larger rewrite of a finished app, and pricing and Capacitor
   support could not be confirmed.
3. **Phoenix and Ash on Postgres.** Theo's own stack. Rejected for now: free hosting for an
   always-on server is thin. Gigalixir's free database caps at 10,000 rows, and Render has no free
   Postgres. We would also write sign-in and access control ourselves.
4. **Supabase free plan, with our own sync. Chosen.** Hosted Postgres with sign-in and row-level
   security, and no server code to host. Single-writer runs make our own sync small. The phone's
   storage stays ours, behind the adapter, so M6's native SQLite still fits.

## Design

### Shape

```
 device                                      Supabase (free)
 ┌───────────────────────────────┐          ┌──────────────────────────┐
 │ screens → TanStack Query      │          │ auth (email one-time code)│
 │        → StorageAdapter       │          │ Postgres + row-level      │
 │          (Dexie on web,       │  push /  │   security                │
 │           SQLite on native)   │◄────────►│ six row tables            │
 │ sync engine ─ reads/writes    │   pull   │ soul_links, members       │
 │   only through the adapter    │          └──────────────────────────┘
 └───────────────────────────────┘
```

The device is the source of truth for the user's own rows. The server is a relay and an
off-device copy. Screens never talk to Supabase. They keep reading the adapter, so nothing above
the storage layer learns that sync exists, apart from the sign-in screens and a sync status.

### Local data changes (needed before any adapter is built for sync)

- **Owner.** Every row gets `ownerId: string | null`. On the device, null means "this device's
  user", whether signed in or not. Only partner rows carry an owner id locally. So no mutation
  needs to know who is signed in. The server sets `owner_id` from the session on push, and a pull
  writes the user's own rows back with a null `ownerId`. Sign-in needs no claim step.
- **Deletes become markers.** Every row gets `deletedAt: string | null`. A delete sets it and
  stamps `updatedAt`, so the deletion can sync to the user's other devices. `get`, `getAll` and
  `where` hide marked rows. Every existing call to `delete`, and `clear`, keeps its meaning to
  callers. Marked rows are purged once the server has confirmed them.
- **Sync bookkeeping.** The adapter records, per table, which local rows changed since the last
  confirmed push, and the server cursor of the last pull. Where this lives is left to the builder,
  but it must survive a restart and sit behind the adapter interface.
- **Partner rows.** A partner's linked run is stored in the same local tables, under the
  partner's `ownerId`. The UI treats any row whose owner is not the signed-in user as read-only,
  and the mutations refuse to write it.
- **Import and export.** Export covers the user's own rows only. Imported rows come in with a
  null owner, so they are the user's own and sync like any other write. `schemaVersion` goes up
  for the new fields.

These go into the shared adapter contract tests, so Dexie, the in-memory adapter and the future
SQLite adapter must all pass them.

### Server

- **Six row tables** that mirror the local ones. Each has `id` (uuid, primary key), `owner_id`
  (the account), `run_id` where the local table has one, `updated_at` (the device's timestamp),
  `deleted_at`, `schema_version`, and `data` (jsonb holding the rest of the row).
  Keeping the row's fields in `data` means a new local field does not need a server migration.
  Each record is still one row, so this is not the nested blob that rule 3 forbids.
- **The pull cursor.** Device clocks cannot order rows from different devices, so pull needs a
  server-side cursor. It must never skip a row. A plain sequence value can be committed out of
  order and skip a row from a slower transaction, so it is not enough on its own. The builder
  picks a safe scheme, such as pulling with an overlap window. Pulls are idempotent, so
  re-fetching a row is harmless. A test must show a late-committing write is not skipped.
- **Soul Links.** `soul_links (id, created_by, created_at)` and
  `soul_link_members (soul_link_id, user_id, run_id, joined_at)`. A member's run is the run they
  play in that link.
- **Row-level security.** A user can read and write rows they own. A user can also read, never
  write, rows whose `run_id` belongs to another member of a Soul Link they are in. Every write
  checks `owner_id = auth.uid()`.
- **Joining a Soul Link.** The creator gets a short invite code. The partner enters it and picks
  which of their runs to link. Codes expire, and redeeming one runs in a database function so the
  membership check cannot be bypassed.
- **Membership rules.** A run belongs to at most one Soul Link (`run_id` is unique in
  `soul_link_members`). A run can be linked after it already has encounters. Either player can
  leave, which ends the link for both.
- **Losing access.** Revoked access does not arrive as a delete marker. So every sync also fetches
  the user's current Soul Link memberships, and the device purges cached partner rows for any run
  no longer linked. Deleting a run marks its rows deleted, and that reaches the partner's copy too.
- **Partners see whole rows.** A partner can read every field of the linked run's rows, notes
  included. No column filtering.
- **Keeping the project awake.** A scheduled GitHub Action calls the project once a day, so the
  free plan never pauses it. GitHub turns off scheduled workflows after 60 days without repo
  activity. If that happens, the project pauses and sync shows as unavailable until it is resumed.
  No data is lost either way.
- **The server copy is not a backup.** The free plan keeps no backups. JSON export stays the only
  true backup, and the app keeps it easy to find.

### Sync

- **One writer per run.** Only the owner writes a run's rows. The only conflict left is one user
  editing the same row on two of their own devices before either syncs.
- **Newest edit wins, per row.** A push is an upsert that only replaces the server row when the
  incoming `updated_at` is newer. A pull only replaces a local row when the server row is newer.
  Two devices with skewed clocks can lose an edit to one row. That is accepted. It cannot delete a
  run, because a delete is itself a newer edit to each row it touches.
- **Push** sends changed rows in batches. **Pull** fetches rows with `server_seq` past the stored
  cursor, for the user's own rows and for linked partner runs.
- **When it runs:** on app start, when the app returns to the foreground, after a local write
  (debounced), and on a timer while open. Partner runs can also use Supabase's realtime updates
  while the app is open, which the free plan includes.
- **Rules that span rows.** Newest-wins keeps each row right on its own, but some rules span
  rows: one encounter per route, unique party slots, box order, one death per mon. Two of one
  user's devices edited offline can break them after a pull. A party-slot collision has already
  corrupted data in this repo once. So every pull ends with a repair step. It reassigns colliding
  party and box slots deterministically, using `updatedAt` and then `id`, so every device reaches
  the same answer. It keeps duplicate encounters or deaths and flags them for the user rather
  than deleting either. Each rule gets a test that builds the collision from two devices.
- **Pulled rows are written verbatim,** through `restoreMany`, so a pull never re-stamps
  `updatedAt`. That is the guarantee `restoreMany` already documents.
- **A user's first sign-in on a second device** that already has local runs: those runs are
  pushed. Nothing on the server is replaced, because the ids differ.
- **Schema versions.** Each pushed row carries the device's `schemaVersion`. A device that pulls a
  row with a newer version than it understands keeps the row as it is, does not try to edit it,
  and asks the user to update the app. Older rows are upgraded on pull with the same upgrade chain
  that JSON import uses.

### Sign-in

- **Email one-time code**, typed into the app. Magic links are avoided because they need deep
  links in the Capacitor app.
- **Emails go through custom SMTP.** Supabase's built-in mailer only reaches the project's own
  team, so a partner could never sign in through it. The codes are sent through Gmail's SMTP
  server, from a free Gmail account made only for the app, with an app password. That costs
  nothing, allows 500 emails a day, and keeps Theo's personal address out of it. The SMTP
  credentials live in the Supabase dashboard, never in the repo.
- **Google and Apple sign-in can come later.** The store release pays for the Apple developer
  account, which Sign in with Apple needs. They would sit beside email codes, not replace them.
- **Signing out** first confirms every local change has been pushed. It then clears the device's
  copy of that account's rows, so a second account on the same device never mixes with the first.
  If anything is unpushed, it warns and offers a JSON export first.

### Soul Link rules

These affect the data only lightly, but they are listed so the model does not block them:

- **Both runs are on the same game.** Decided 2026-12-18. Linking a run checks that both runs use
  the same game data, and refuses otherwise.
- **Pairing is by route.** Each player's encounter on a route is paired with the partner's
  encounter on the same route. Routes are per run with their own ids, so the pairing key is the
  route's `gameRouteId`. That only matches when both runs use the same game data. Custom routes
  have no `gameRouteId`, so they are never paired. Paired encounters need no extra table.
- **A linked death.** When a partner's paired mon dies, the player's app shows it and asks them to
  mark their own paired mon dead. The app never writes it for them, since each player writes only
  their own run.
- **The Soul Link screens need hi-fi frames first.** Neither the Soul Link screens nor the partner
  view have been drawn, so their UI is out of this spec.

## Order of work

1. **Sync-ready local data.** Owner, delete markers and sync bookkeeping in the adapter contract,
   built into the Dexie and in-memory adapters. Export and import updated.
2. **M6 app shell** (Capacitor 9 for iOS and Android), still on Dexie.
3. **SQLite adapter**, sync-ready, passing the same contract tests.
4. **Native SQLite in the app.**
5. **Supabase project**: tables, row-level security, the daily keep-awake job. Includes rewriting
   the "Why no backend" section and the single-user line in `CLAUDE.md`.
6. **Sign-in and sign-out.**
7. **Sync engine.**
8. **Soul Link design** (hi-fi frames), then the pairing, invite and partner view screens.

Steps 2 to 4 and steps 5 to 7 do not depend on each other, so either line can go first. Step 1
comes before both. Step 8 needs steps 5 to 7.

## Left to the builder

- Where sync bookkeeping is stored, and how batches are sized.
- The exact debounce and timer intervals.
- How long delete markers wait before they are purged after the server confirms them.
- The table and column names, within the shape above.
- How the sync status is shown, until the Soul Link frames decide it.
