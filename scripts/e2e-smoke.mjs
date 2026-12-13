import { chromium, expect } from "@playwright/test";
import { startScratchServer } from "./e2e/server.mjs";

const server = await startScratchServer();
let browser;
try {
  const thread = await server.seed("Sidebar smoke thread");
  browser = await chromium.launch({ env: server.toolEnv, args: ["--use-mock-keychain"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /\[plugin:bb-sidebar-ostrikov\]|is not a function|ReferenceError|TypeError/.test(message.text())
    ) {
      errors.push(message.text());
    }
  });
  await page.addInitScript(() => localStorage.setItem("bb.sidebar.width", "329"));
  await page.goto(server.url);
  await page
    .getByRole("region", { name: "Active", exact: true })
    .getByRole("link", { name: thread.title, exact: true })
    .waitFor();
  const card = page.locator("[data-parent-card]").filter({ hasText: thread.title });
  const line = card.locator("[data-progress-line]");
  await line.waitFor({ timeout: 5000 });
  const clock = card.locator("[data-thread-clock]");
  const title = card.getByText(thread.title, { exact: true });
  if ((await title.evaluate((node) => getComputedStyle(node).fontWeight)) !== "400")
    throw new Error("Expected a regular-weight thread title");
  const caption = await line.evaluate((node) => ({
    style: getComputedStyle(node).fontStyle,
    first: node.textContent.charAt(0),
    padding: getComputedStyle(node).paddingInlineStart,
    position: getComputedStyle(node, "::before").position,
    prefix: getComputedStyle(node, "::before").content,
  }));
  if (caption.style !== "italic" || !caption.prefix.includes("– "))
    throw new Error("Expected an italic progress line with a leading dash");
  if (caption.first !== caption.first.toLowerCase() || caption.padding !== "0px" || caption.position !== "static")
    throw new Error("Expected lowercase progress with an inline dash and no hanging indent");
  const statusBox = await line.boundingBox();
  if (statusBox.y <= (await title.boundingBox()).y || statusBox.x + statusBox.width > (await clock.boundingBox()).x)
    throw new Error("Expected title above progress and clock to the right");
  const response = await page.request.post(
    server.url + "/api/v1/plugins/bb-sidebar-ostrikov/rpc/getThreadProgressWithTime",
    {
      data: { threadIds: [thread.id] },
    },
  );
  const result = await response.json();
  if (!result.ok || !Object.hasOwn(result.result, thread.id)) throw new Error("Missing progress RPC result");
  await card.screenshot({ path: "e2e-artifacts/progress.png", animations: "disabled" });

  const child = await server.seed("Sidebar smoke child");
  const parent = await page.request.post(server.url + "/api/v1/plugins/bb-sidebar-ostrikov/rpc/setThreadParent", {
    data: { threadId: child.id, parentThreadId: thread.id },
  });
  expect((await parent.json()).ok).toBe(true);
  const children = card.locator('[data-thread-control="child-badge"]');
  await expect(children).toBeVisible();
  // Scratch has no reviews or sidebar-thread-badges. Reproduce the latter's
  // late append after the native controls and its wrapper's competing style.
  await page.addStyleTag({ content: "[data-bb-sidebar-root] [data-bb-thread-badges] { display: inline-flex }" });
  await card.locator(":scope > div.h-5").evaluate((footer) => {
    footer.insertAdjacentHTML(
      "beforeend",
      `<span data-review-badge="MRGD">Merged</span>
       <span data-bb-thread-badges=""><span class="bb-thread-model">Model</span><span class="bb-thread-share">≈1,2%</span></span>`,
    );
  });
  await expect(card.locator(".bb-thread-model")).toBeHidden();
  const share = card.locator(".bb-thread-share");
  await expect(share).toBeVisible();
  // Measure all four in the same frame while the list animates the reparent.
  const layout = () =>
    card.evaluate((row) =>
      ["[data-thread-clock]", ".bb-thread-share", "[data-review-badge]", '[data-thread-control="child-badge"]']
        .map((selector) => row.querySelector(selector))
        .filter(Boolean)
        .map((tile) => tile.getBoundingClientRect().toJSON()),
    );
  const tiles = await layout();
  expect(tiles).toHaveLength(4);
  for (const [index, tile] of tiles.slice(1).entries()) {
    expect(tile.top - tiles[index].bottom).toBeCloseTo(4, 1);
    expect(tile.right).toBeCloseTo(tiles[0].right, 1);
  }
  await share.evaluate((element) => element.remove());
  const [time, badge] = await layout();
  expect(badge.top - time.bottom).toBeCloseTo(4, 1);
  await children.click();
  await expect(children).toHaveAttribute("aria-expanded", "true");
  if (errors.length) throw new Error(errors.join("\n"));
  await server.checkIsolation("complete");
  console.log("PASS: sidebar renders the scratch thread without JavaScript errors");
} finally {
  await browser?.close();
  await server.cleanup();
}
