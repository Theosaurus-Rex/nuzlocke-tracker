import { catchOnRoute, createRun, navFor } from "./support/flows";
import { expect, test } from "./support/test";

test("the filters panel fits inside a phone screen", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "checks the below-sm layout");
  await createRun(page, "Filter run");
  await catchOnRoute(page, "Route 29", "Clefairy", "Box");

  await navFor(page, testInfo.project.name).getByRole("link", { name: "Boxes" }).click();
  await page.getByRole("button", { name: "List" }).click();
  await page.getByRole("button", { name: "Filters" }).click();

  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "Filters" })).toBeVisible();
  const box = await panel.boundingBox();
  const viewport = page.viewportSize();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width);

  const heldItem = panel.locator('[data-slot="toggle-group"][aria-label="Held item"]');
  const groupBox = await heldItem.boundingBox();
  const itemBoxes = await Promise.all(
    (await heldItem.locator('[data-slot="toggle-group-item"]').all()).map((item) =>
      item.boundingBox(),
    ),
  );
  const itemsWidth = itemBoxes.reduce((sum, item) => sum + item!.width, 0);
  expect(groupBox!.width).toBeLessThanOrEqual(itemsWidth + 4);
});
