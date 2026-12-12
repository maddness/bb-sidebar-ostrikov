import { expect } from "@playwright/test";
import { test, fixture, rpc, link, reset, open } from "./helpers.mjs";

test("the progress lookup preserves thread titles and the footer hides branch names", async ({
  request,
  page,
}, info) => {
  await reset(request);
  const threadIds = fixture.threads.map(({ id }) => id);
  const progress = await rpc(request, "getThreadProgressWithTime", { threadIds });
  expect(Object.keys(progress).sort()).toEqual([...threadIds].sort());
  await open(page, { width: 280 });
  const sidebar = page.locator("[data-bb-sidebar-root]");
  for (const { id, title } of fixture.threads) {
    const card = link(page, title).locator("xpath=..");
    await expect(card).toBeVisible();
    await expect(card.getByText("main", { exact: true })).toHaveCount(0);
    if (progress[id]?.line) {
      const status = card.locator("[data-progress-line]");
      await expect(status).toHaveText(progress[id].line[0].toLowerCase() + progress[id].line.slice(1));
      const clock = card.locator("[data-thread-clock]");
      const box = await status.boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual((await clock.boundingBox()).x);
      expect(box.y).toBeGreaterThan((await card.getByText(title, { exact: true }).boundingBox()).y);
    }
  }
  await sidebar.screenshot({ path: info.outputPath("progress.png"), animations: "disabled" });
});
