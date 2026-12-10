import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("renders the heading and the line in the page size", () => {
    const { container } = render(<EmptyState title="Nothing here">Add something.</EmptyState>);
    expect(screen.getByRole("heading", { level: 2, name: "Nothing here" })).toBeInTheDocument();
    expect(screen.getByText("Add something.")).toBeInTheDocument();
    expect(container.querySelector("[aria-hidden]")).not.toBeNull();
  });

  it("renders no square in the compact size", () => {
    const { container } = render(
      <EmptyState title="No matches" size="compact">
        Try again.
      </EmptyState>,
    );
    expect(screen.getByRole("heading", { level: 2, name: "No matches" })).toBeInTheDocument();
    expect(screen.getByText("Try again.")).toBeInTheDocument();
    expect(container.querySelector("[aria-hidden]")).toBeNull();
  });

  it("renders without a line", () => {
    render(<EmptyState title="Bare" size="compact" />);
    expect(screen.getByRole("heading", { name: "Bare" })).toBeInTheDocument();
  });
});
