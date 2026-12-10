import { describe, expect, it } from "vitest";

import { buttonVariants } from "./button";

describe("buttonVariants", () => {
  it.each(["default", "outline", "flag", "alert", "destructive"] as const)(
    "gives the %s variant a visible border when used outside <Button>",
    (variant) => {
      const classes = buttonVariants({ variant }).split(" ");
      expect(classes).toContain("border-border");
      expect(classes).not.toContain("border-transparent");
    },
  );
});
