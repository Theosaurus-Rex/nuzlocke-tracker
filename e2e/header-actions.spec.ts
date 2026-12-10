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

test("the runs header puts search and new run on one row under the title on mobile", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "checks the below-sm layout");
  await createRun(page, "Runs header run");
  await page
    .getByRole("navigation", { name: "Tab bar navigation" })
    .getByRole("link", { name: "Runs" })
    .click();

  const heading = page.getByRole("heading", { level: 1, name: "Runs" });
  const header = heading.locator("..");
  const title = await heading.boundingBox();
  const search = await header.getByRole("searchbox", { name: "Search runs" }).boundingBox();
  const newRun = await header.getByRole("link", { name: "New run" }).boundingBox();
  if (!title || !search || !newRun) throw new Error("runs header is not on screen");

  expect(search.y).toBeGreaterThanOrEqual(title.y + title.height);
  expect(newRun.y + newRun.height / 2).toBeCloseTo(search.y + search.height / 2, 0);
});
