import { chromium } from "@playwright/test";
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
  if (errors.length) throw new Error(errors.join("\n"));
  await server.checkIsolation("complete");
  console.log("PASS: sidebar renders the scratch thread without JavaScript errors");
} finally {
  await browser?.close();
  await server.cleanup();
}
