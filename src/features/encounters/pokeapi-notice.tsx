import type { ReactNode } from "react";

import { Typography } from "@/components/typography";
import { Button } from "@/components/ui/button";

export interface PokeApiNoticeProps {
  id: string;
  query: { isPending: boolean; isFetching: boolean; isError: boolean; refetch: () => unknown };
  loadingText: string;
}

export function PokeApiNotice({ id, query, loadingText }: PokeApiNoticeProps): ReactNode {
  // A query that once held data stays isError during its retry, so isFetching must win the
  // check or a retry in progress looks identical to one that already failed again.
  if (query.isPending || query.isFetching) {
    return (
      <Typography as="p" id={id} role="status" variant="caption" tone="muted" className="mt-1">
        {loadingText}
      </Typography>
    );
  }
  if (query.isError) {
    return (
      <Typography as="p" id={id} role="alert" variant="caption" tone="alert" className="mt-1">
        Couldn't reach PokéAPI.{" "}
        <Button type="button" variant="link" size="inline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </Typography>
    );
  }
  return null;
}
