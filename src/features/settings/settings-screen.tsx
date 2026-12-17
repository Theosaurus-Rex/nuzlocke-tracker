/** Export/import UI. See `@/storage/backup.ts` for the validation and atomicity guarantees. */

import { useState, type ReactNode } from "react";

import { useNavigate } from "react-router";

import { Button } from "@/components/ui/button";
import { ScreenHeader } from "@/components/screen-header";
import { Typography } from "@/components/typography";
import { downloadBundle, exportBundle } from "@/storage/backup";
import { usePersistenceStatus } from "@/storage/persistence";
import { useLoadSampleRun } from "@/storage/sample-run";
import { useStorage } from "@/storage/storage-context";

import { ImportBackup } from "./import-backup";

function DeveloperSection(): ReactNode {
  const navigate = useNavigate();
  const loadSampleRun = useLoadSampleRun();

  return (
    <section className="space-y-2 border-t-[1.5px] border-border pt-6">
      <Typography as="h2" variant="eyebrow" className="mb-1">
        Developer
      </Typography>
      <Typography variant="body" tone="muted">
        Adds a run with a party, boxed mons, deaths and open routes, for testing by hand.
      </Typography>
      <Button
        disabled={loadSampleRun.isPending}
        onClick={() =>
          loadSampleRun.mutate(undefined, {
            onSuccess: (run) => {
              void navigate(`/runs/${run.id}/routes`);
            },
          })
        }
      >
        {loadSampleRun.isPending ? "Loading…" : "Load sample run"}
      </Button>
      {loadSampleRun.isError && (
        <Typography role="alert" variant="body" tone="alert">
          Could not load the sample run: {loadSampleRun.error.message}. Nothing was saved.
        </Typography>
      )}
    </section>
  );
}

export function SettingsScreen(): ReactNode {
  const status = usePersistenceStatus();
  const adapter = useStorage();

  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExport(): Promise<void> {
    setExportError(null);
    try {
      const bundle = await exportBundle(adapter);
      downloadBundle(bundle);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : String(error));
    }
  }

  return (
    <div>
      <ScreenHeader title="Settings">
        <Typography variant="body" tone="muted">
          Storage persistence: {status ?? "checking…"}
        </Typography>
      </ScreenHeader>

      <div className="max-w-2xl space-y-8 p-4">
        <section className="space-y-2">
          <Typography as="h2" variant="eyebrow" className="mb-1">
            Export
          </Typography>
          <Typography variant="body" tone="muted">
            Downloads every run as a single JSON file. This is the app&rsquo;s only backup — do this
            before switching devices, and periodically otherwise.
          </Typography>
          <Button onClick={() => void handleExport()}>Export data</Button>
          {exportError && (
            <Typography role="alert" variant="body" tone="alert">
              Export failed: {exportError}. Nothing was saved.
            </Typography>
          )}
        </section>

        <section className="space-y-3 border-t-[1.5px] border-border pt-6">
          <Typography as="h2" variant="eyebrow" className="mb-1">
            Import
          </Typography>
          <Typography variant="body" tone="muted">
            Restores from a JSON file previously produced by Export.
          </Typography>

          <ImportBackup />
        </section>

        {import.meta.env.DEV && <DeveloperSection />}
      </div>
    </div>
  );
}
