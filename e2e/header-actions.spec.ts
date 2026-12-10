import { createRun } from "./support/flows";
import { expect, test } from "./support/test";

test("header action buttons share a height and fights shows a short label on mobile", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "checks the below-sm layout");
  await createRun(page, "Header actions run");

  const heights: Record<string, number | undefined> = {};
  const nav = page.getByRole("navigation", { name: "Tab bar navigation" });

  heights.routes = (await page.getByRole("button", { name: "+ Add route" }).boundingBox())?.height;

  await nav.getByRole("link", { name: "Gyms & E4" }).click();
  const addFight = page.getByRole("button", { name: "Add fight" });
  await expect(addFight.getByText("+ Fight", { exact: true })).toBeVisible();
  heights.fights = (await addFight.boundingBox())?.height;

  await nav.getByRole("link", { name: "Graveyard" }).click();
  const logDeath = page.getByRole("button", { name: "Log a death" });
  await expect(logDeath).toBeVisible();
  heights.graveyard = (await logDeath.boundingBox())?.height;

  expect(heights.routes).toBeGreaterThan(0);
  expect(heights.fights).toBe(heights.routes);
  expect(heights.graveyard).toBe(heights.routes);
});
