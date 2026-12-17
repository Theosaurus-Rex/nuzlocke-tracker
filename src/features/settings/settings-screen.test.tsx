/**
 * Covers the import flow: malformed files are refused, valid ones preview before anything is
 * written, and replace mode needs the checkbox ticked. Atomicity and round-trip properties are
 * covered in `@/storage/backup.test.ts`.
 */

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";

import { SCHEMA_VERSION } from "@/domain/schema";
import type { StorageAdapter } from "@/storage/adapter";
import { createMemoryAdapter } from "@/storage/memory-adapter";
import { makeRunDraft } from "@/test/factories";
import { renderWithProviders } from "@/test/render";

import { SettingsScreen } from "./settings-screen";

function renderScreen(adapter: StorageAdapter): void {
  renderWithProviders(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<SettingsScreen />} />
        <Route path="/runs/:runId/routes" element={<p>Sample run routes</p>} />
      </Routes>
    </MemoryRouter>,
    { adapter },
  );
}

function jsonFile(content: unknown, name = "backup.json"): File {
  return new File([JSON.stringify(content)], name, { type: "application/json" });
}

async function uploadFile(file: File): Promise<void> {
  const fileInput = document.querySelector('input[type="file"]');
  if (!(fileInput instanceof HTMLInputElement)) {
    throw new Error("expected a file input to be rendered");
  }
  await userEvent.upload(fileInput, file);
}

describe("SettingsScreen — export", () => {
  it("surfaces the error when exportAll rejects", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    adapter.exportAll = () => Promise.reject(new Error("disk full"));
    renderScreen(adapter);

    await userEvent.click(screen.getByRole("button", { name: "Export data" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Export failed: disk full. Nothing was saved.",
      );
    });
  });
});

describe("SettingsScreen — import", () => {
  it("refuses a malformed file and lists what was wrong", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    renderScreen(adapter);

    await uploadFile(jsonFile({ schemaVersion: SCHEMA_VERSION, exportedAt: "x" })); // missing table keys

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/could not be imported/i);
    });
  });

  it("previews a valid file before writing anything, and merge-imports on confirm", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const existing = await adapter.runs.put(makeRunDraft());
    renderScreen(adapter);

    await waitFor(() => expect(adapter).toBeDefined());

    const bundle = {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: "2026-01-01T00:00:00.000Z",
      runs: [
        {
          id: "incoming-run",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          ownerId: null,
          deletedAt: null,
          ...makeRunDraft({ name: "Incoming Run" }),
        },
      ],
      routes: [],
      encounters: [],
      mons: [],
      deaths: [],
      fights: [],
    };

    await uploadFile(jsonFile(bundle));

    await waitFor(() => {
      expect(screen.getByText(/Preview: backup\.json/)).toBeInTheDocument();
    });
    // The count is its own number element, which splits the sentence across sibling nodes.
    expect(
      screen.getByText(
        (_, element) => element?.textContent === "1 run would be imported: Incoming Run",
      ),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Import" }));

    await waitFor(() => {
      expect(screen.getByText(/Import complete \(merge\)/)).toBeInTheDocument();
    });

    expect(await adapter.runs.get("incoming-run")).toBeDefined();
    expect(await adapter.runs.get(existing.id)).toEqual(existing);
  });

  it("disables the replace confirmation until the destructive checkbox is ticked", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    renderScreen(adapter);

    const bundle = {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: "2026-01-01T00:00:00.000Z",
      runs: [
        {
          id: "incoming-run",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          ownerId: null,
          deletedAt: null,
          ...makeRunDraft({ name: "Incoming Run" }),
        },
      ],
      routes: [],
      encounters: [],
      mons: [],
      deaths: [],
      fights: [],
    };

    await uploadFile(jsonFile(bundle));
    await waitFor(() => {
      expect(screen.getByText(/Preview: backup\.json/)).toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole("radio", { name: /Replace/ }));

    const confirmButton = screen.getByRole("button", { name: "Erase and import" });
    expect(confirmButton).toBeDisabled();

    await userEvent.click(
      screen.getByRole("checkbox", { name: /permanently erase all current data/i }),
    );
    expect(confirmButton).toBeEnabled();
  });

  it("erases existing runs when a replace import is confirmed", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    const existing = await adapter.runs.put(makeRunDraft());
    renderScreen(adapter);

    await uploadFile(
      jsonFile({
        schemaVersion: SCHEMA_VERSION,
        exportedAt: "2026-01-01T00:00:00.000Z",
        runs: [
          {
            id: "incoming-run",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
            ownerId: null,
            deletedAt: null,
            ...makeRunDraft({ name: "Incoming Run" }),
          },
        ],
        routes: [],
        encounters: [],
        mons: [],
        deaths: [],
        fights: [],
      }),
    );
    await screen.findByText(/Preview: backup\.json/);
    await userEvent.click(screen.getByRole("radio", { name: /Replace/ }));
    await userEvent.click(
      screen.getByRole("checkbox", { name: /permanently erase all current data/i }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Erase and import" }));

    await screen.findByText(/Import complete \(replace\)/);
    expect(await adapter.runs.get("incoming-run")).toBeDefined();
    expect(await adapter.runs.get(existing.id)).toBeUndefined();
  });
});

describe("SettingsScreen — developer section", () => {
  it("loads the sample run and opens its routes screen", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    renderScreen(adapter);

    await userEvent.click(screen.getByRole("button", { name: "Load sample run" }));

    await waitFor(() => {
      expect(screen.getByText("Sample run routes")).toBeInTheDocument();
    });
    const runs = await adapter.runs.getAll();
    expect(runs.map((run) => run.name)).toEqual(["Johto Hardcore"]);
  });

  it("shows the error and stays put when loading fails", async () => {
    const adapter = createMemoryAdapter();
    await adapter.init();
    adapter.transaction = () => Promise.reject(new Error("disk full"));
    renderScreen(adapter);

    await userEvent.click(screen.getByRole("button", { name: "Load sample run" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("disk full");
    expect(screen.queryByText("Sample run routes")).not.toBeInTheDocument();
  });
});
