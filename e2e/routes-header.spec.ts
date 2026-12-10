import { createRun } from "./support/flows";
import { expect, test } from "./support/test";

test("route header buttons show short labels and share a height on mobile", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "checks the below-sm layout");
  await createRun(page, "Header run");

  const shiny = page.getByRole("button", { name: "Add bonus shiny" });
  const addRoute = page.getByRole("button", { name: "+ Add route" });

  await expect(shiny.getByText("Shiny", { exact: true })).toBeVisible();
  await expect(addRoute.getByText("+ Route")).toBeVisible();

  const shinyBox = await shiny.boundingBox();
  const addRouteBox = await addRoute.boundingBox();
  expect(shinyBox?.height).toBe(addRouteBox?.height);
});
