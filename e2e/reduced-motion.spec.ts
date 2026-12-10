import { catchOnRoute, createRun, navFor } from "./support/flows";
import { expect, test } from "./support/test";

import type { Page } from "@playwright/test";

async function holdBoxedMon(page: Page, projectName: string) {
  await createRun(page, "Motion run");
  await catchOnRoute(page, "Route 29", "Clefairy", "Box");
  await navFor(page, projectName).getByRole("link", { name: "Boxes" }).click();

  const mon = page.getByRole("button", { name: "Edit Clefairy" });
  const box = await mon.boundingBox();
  if (!box) throw new Error("mon is not on screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 20, { steps: 5 });

  const ghost = page.locator("div[style*='position: fixed'] > div").first();
  await expect(ghost).toBeVisible();
  return ghost;
}

test.describe("with reduced motion on", () => {
  test.use({ reducedMotion: "reduce" });

  test("a dialog opens and closes without animating", async ({ page }, testInfo) => {
    await createRun(page, "Motion run");
    await catchOnRoute(page, "Route 29", "Clefairy");
    await navFor(page, testInfo.project.name).getByRole("link", { name: "Graveyard" }).click();
    await page.getByRole("button", { name: "Log a death" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const duration = await dialog.evaluate((el) => getComputedStyle(el).animationDuration);
    expect(parseFloat(duration)).toBeLessThan(0.001);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("the drag ghost is not tilted", async ({ page }, testInfo) => {
    const ghost = await holdBoxedMon(page, testInfo.project.name);
    const rotate = await ghost.evaluate((el) => getComputedStyle(el).rotate);
    expect(rotate).toBe("none");
    await page.mouse.up();
  });
});

test.describe("with reduced motion off", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the drag ghost is tilted", async ({ page }, testInfo) => {
    const ghost = await holdBoxedMon(page, testInfo.project.name);
    const rotate = await ghost.evaluate((el) => getComputedStyle(el).rotate);
    expect(rotate).toBe("-3deg");
    await page.mouse.up();
  });
});
