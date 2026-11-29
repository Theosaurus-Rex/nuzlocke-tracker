import { useState } from "react";

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { NaturePicker } from "./nature-picker";

function StatefulPicker({ onChange }: { onChange?: (id: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <NaturePicker
      id="nature"
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

describe("NaturePicker", () => {
  it("filters the list as the user types", async () => {
    const user = userEvent.setup();
    render(<StatefulPicker />);

    await user.type(screen.getByRole("combobox"), "ad");

    expect(await screen.findByRole("option", { name: /^Adamant/ })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("shows the raised and lowered stats beside a nature", async () => {
    const user = userEvent.setup();
    render(<StatefulPicker />);

    await user.type(screen.getByRole("combobox"), "adam");

    expect(
      await screen.findByRole("option", { name: /^Adamant\s*\+Atk\s*−Sp\. Atk$/ }),
    ).toBeInTheDocument();
  });

  it("picks the highlighted nature with the keyboard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StatefulPicker onChange={onChange} />);

    await user.type(screen.getByRole("combobox"), "jol");
    await screen.findByRole("option", { name: /^Jolly/ });
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onChange).toHaveBeenLastCalledWith("Jolly");
    expect(screen.getByRole("combobox")).toHaveValue("Jolly");
  });

  it("picks a nature by clicking it", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StatefulPicker onChange={onChange} />);

    await user.type(screen.getByRole("combobox"), "bol");
    await user.click(await screen.findByRole("option", { name: /^Bold/ }));

    expect(onChange).toHaveBeenLastCalledWith("Bold");
  });

  it("chooses an exactly typed name, in any case, once the field loses focus", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StatefulPicker onChange={onChange} />);

    await user.type(screen.getByRole("combobox"), "tImId");
    await user.tab();

    expect(onChange).toHaveBeenLastCalledWith("Timid");
  });

  it("leaves the field unset for a name that is not a nature", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StatefulPicker onChange={onChange} />);

    await user.type(screen.getByRole("combobox"), "Gooey");
    await user.tab();

    expect(onChange).not.toHaveBeenCalledWith(expect.stringMatching(/.+/));
  });

  it("clears the value when the field is emptied", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StatefulPicker onChange={onChange} />);

    const input = screen.getByRole("combobox");
    await user.type(input, "Calm");
    await user.tab();
    await user.clear(input);

    expect(onChange).toHaveBeenLastCalledWith("");
  });
});
