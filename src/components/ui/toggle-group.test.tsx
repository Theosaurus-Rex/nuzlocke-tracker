import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Toggle, ToggleGroup, ToggleGroupItem } from "./toggle-group";

function Single({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState("a");
  return (
    <ToggleGroup
      variant="segmented"
      aria-label="Pick"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    >
      <ToggleGroupItem value="a">A</ToggleGroupItem>
      <ToggleGroupItem value="b">B</ToggleGroupItem>
      <ToggleGroupItem value="c" disabled>
        C
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

function Several() {
  const [value, setValue] = useState<string[]>([]);
  return (
    <ToggleGroup
      multiple
      variant="status"
      aria-label="Several"
      value={value}
      onValueChange={setValue}
    >
      <ToggleGroupItem value="a">A</ToggleGroupItem>
      <ToggleGroupItem value="b">B</ToggleGroupItem>
    </ToggleGroup>
  );
}

describe("ToggleGroup", () => {
  it("reports the clicked item and presses it", async () => {
    const onChange = vi.fn();
    render(<Single onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "B" }));
    expect(onChange).toHaveBeenCalledWith("b");
    expect(screen.getByRole("button", { name: "B", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "A", pressed: false })).toBeInTheDocument();
  });

  it("keeps the pressed item pressed when it is clicked again in single mode", async () => {
    const onChange = vi.fn();
    render(<Single onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "A" }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "A", pressed: true })).toBeInTheDocument();
  });

  it("lets two items be pressed in multiple mode, and cleared again", async () => {
    render(<Several />);
    await userEvent.click(screen.getByRole("button", { name: "A" }));
    await userEvent.click(screen.getByRole("button", { name: "B" }));
    expect(screen.getByRole("button", { name: "A", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "B", pressed: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "A" }));
    expect(screen.getByRole("button", { name: "A", pressed: false })).toBeInTheDocument();
  });

  it("does not fire for a disabled item", async () => {
    const onChange = vi.fn();
    render(<Single onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "C" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("names the group", () => {
    render(<Single onChange={vi.fn()} />);
    expect(screen.getByRole("group", { name: "Pick" })).toBeInTheDocument();
  });
});

describe("Toggle", () => {
  it("reports presses and ignores them when disabled", async () => {
    const onPressedChange = vi.fn();
    const { rerender } = render(
      <Toggle aria-label="Shiny" pressed={false} onPressedChange={onPressedChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Shiny" }));
    expect(onPressedChange).toHaveBeenCalledWith(true, expect.anything());
    onPressedChange.mockClear();
    rerender(
      <Toggle aria-label="Shiny" pressed={false} disabled onPressedChange={onPressedChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Shiny" }));
    expect(onPressedChange).not.toHaveBeenCalled();
  });
});
