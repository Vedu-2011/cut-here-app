import { expect, test } from "@playwright/test";

test("the page opens with its name and no errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("favicon") && errors.push(m.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Cut Here" })).toBeVisible();
  expect(errors).toEqual([]);
});
