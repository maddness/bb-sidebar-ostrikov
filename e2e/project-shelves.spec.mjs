import { expect } from "@playwright/test";
import { seededTest as test } from "./seeds.mjs";
import { fixture, reset, open, link, shelf } from "./helpers.mjs";

test("active conversations have independent project shelves", async ({ page, request, secondProject }) => {
  await reset(request);
  await open(page, { width: 280 });
  await expect(link(page, secondProject.thread.title)).toBeVisible();
  for (const { title } of fixture.threads) await expect(link(page, title)).toBeVisible();
  const sidebar = page.locator("[data-bb-sidebar-root]");
  await sidebar.screenshot({ path: test.info().outputPath("projects.png"), animations: "disabled" });
  const active = shelf(page, "Active");
  await expect(active.getByRole("button", { name: "Active", exact: true })).toHaveCount(0);
  const first = shelf(page, "Sidebar smoke project");
  const second = shelf(page, `${secondProject.name} project`);
  await expect(first.getByRole("link")).toHaveCount(fixture.threads.length);
  await expect(second.getByRole("link")).toHaveCount(1);
  await first.getByRole("button", { name: /^Sidebar smoke \(/ }).click();
  await expect(first.getByRole("link")).toHaveCount(0);
  await expect(second.getByRole("link")).toBeVisible();
  await page.reload();
  await expect(first.getByRole("button", { expanded: false })).toBeVisible();
  await expect(second.getByRole("link")).toBeVisible();
});
