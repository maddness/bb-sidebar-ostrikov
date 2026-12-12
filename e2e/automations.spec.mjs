import { expect } from "@playwright/test";
import { test, fixture, cli, rpc, shelf, link, expand, reset, open } from "./helpers.mjs";

test("a recurring target moves out of Active into Automations", async ({ request, page }, testInfo) => {
  const [manual, target] = fixture.threads;
  await reset(request);
  await open(page);
  const sidebar = page.locator("[data-bb-sidebar-root]");
  await expect(link(page, target.title)).toBeVisible();
  await sidebar.screenshot({ path: testInfo.outputPath("before.png"), animations: "disabled" });

  // The scratch server will be gone before the first tick.
  const hour = (new Date().getUTCHours() + 2) % 24;
  const automation = await cli([
    "automation",
    "create",
    "--project",
    fixture.projectId,
    "--name",
    "Daily run",
    "--cron",
    `0 ${hour} * * *`,
    "--timezone",
    "UTC",
    "--target-thread",
    target.id,
    "--prompt",
    "Scratch fixture",
    "--provider",
    "codex",
    "--model",
    "gpt-5",
  ]);
  try {
    expect(await rpc(request, "listAutomationTargets")).toEqual([target.id]);
    await page.reload();
    await expect(shelf(page, "Automations").getByRole("button", { expanded: false })).toBeVisible();
    await expect(link(page, target.title)).toHaveCount(0);
    await expand(page, "Automations");
    await expect(link(page, target.title, "Automations")).toBeVisible();
    await expect(link(page, manual.title)).toBeVisible();
    await sidebar.screenshot({ path: testInfo.outputPath("after.png"), animations: "disabled" });
    await page.reload();
    await expect(link(page, target.title, "Automations")).toBeVisible();
    await rpc(request, "updateSidebarSettings", { automationExcludedThreadIds: [target.id] });
    await expect(link(page, target.title)).toBeVisible();
    await expect(shelf(page, "Automations")).toHaveCount(0);
    await rpc(request, "updateSidebarSettings", { automationExcludedThreadIds: [] });
    await expect(link(page, target.title, "Automations")).toBeVisible();
    await cli(["automation", "pause", automation.id, "--project", fixture.projectId]);
    await page.reload();
    await expect(link(page, target.title)).toBeVisible();
    expect(await rpc(request, "listAutomationTargets")).toEqual([]);
    await expect(shelf(page, "Automations")).toHaveCount(0);
  } finally {
    await cli(["automation", "delete", automation.id, "--project", fixture.projectId, "--yes"]);
  }
});
