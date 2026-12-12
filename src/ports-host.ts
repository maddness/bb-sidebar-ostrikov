import { execFile } from "node:child_process";
import { readFile, readlink, realpath } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { promisify } from "node:util";
import { experimental_defineHostEntry } from "@get-bb/plugin-sdk/host";
import { closeOwnedPortProcesses } from "./close-owned-ports";
import { portScanContract, type PortRoot } from "./port-scan-contract";
import { attribute, parseCwds, parseDockerRows, parseListeners } from "./port-scan";
import type { OpenPort, ThreadPullRequest } from "./contract";
import { isBbInternalListener, parseProcessCommands } from "./port-processes";
import { macProcessEnvironment, threadIdFromEnvironment } from "./port-ownership";
import { parseGhPullRequest } from "./pull-requests";
import { arcanumReviewBadge, type ReviewBadge } from "./arcanum-reviews";

const exec = promisify(execFile);

async function run(command: string, args: string[], signal: AbortSignal): Promise<string> {
  try {
    return (await exec(command, args, { signal, timeout: 5000, maxBuffer: 8 * 1024 * 1024 })).stdout;
  } catch (error) {
    if (signal.aborted) throw error;
    const result = error as { code?: unknown; stdout?: string };
    // lsof returns 1 for no matches and can report partial results.
    if (command === "lsof" && (result.code === 1 || result.stdout?.trim())) return result.stdout ?? "";
    throw error;
  }
}

async function scanPorts(roots: PortRoot[], signal: AbortSignal) {
  if (!roots.length) return { ports: [] };
  if (platform() !== "darwin" && platform() !== "linux") {
    throw new Error("Port discovery requires macOS or Linux");
  }
  const canonicalRoots = await Promise.all(
    roots.map(async (root) => ({
      ...root,
      path: await realpath(root.path).catch(() => root.path),
    })),
  );
  const listeners = parseListeners(await run("lsof", ["-nP", "+c", "0", "-iTCP", "-sTCP:LISTEN"], signal));
  const pids = [...new Set(listeners.map((listener) => listener.pid))];
  const commands = new Map<number, string>();
  for (let start = 0; start < pids.length; start += 100) {
    try {
      const output = await run(
        "ps",
        ["ww", "-p", pids.slice(start, start + 100).join(","), "-o", "pid=,args="],
        signal,
      );
      for (const [pid, command] of parseProcessCommands(output)) commands.set(pid, command);
    } catch (error) {
      if (signal.aborted) throw error;
      // Processes can exit between the socket and command scans.
    }
  }
  const cwds = new Map<number, string>();
  if (platform() === "linux") {
    await Promise.all(
      pids.map(async (pid) => {
        try {
          cwds.set(pid, await readlink(`/proc/${pid}/cwd`));
        } catch {
          /* Exited or inaccessible. */
        }
      }),
    );
  } else {
    for (let start = 0; start < pids.length; start += 100) {
      const batch = await run(
        "lsof",
        ["-a", "-p", pids.slice(start, start + 100).join(","), "-d", "cwd", "-Fn"],
        signal,
      );
      for (const [pid, cwd] of parseCwds(batch)) cwds.set(pid, cwd);
    }
  }
  const ports = new Map<string, OpenPort & { environmentId: string }>();
  const ownerByPid = new Map<number, string | undefined>();
  const startByPid = new Map<number, string | undefined>();
  async function processStart(pid: number): Promise<string | undefined> {
    if (startByPid.has(pid)) return startByPid.get(pid);
    let startedAt: string | undefined;
    try {
      const value = (await run("ps", ["-p", String(pid), "-o", "lstart="], signal)).trim();
      if (Number.isFinite(Date.parse(value))) startedAt = value;
    } catch (error) {
      if (signal.aborted) throw error;
    }
    startByPid.set(pid, startedAt);
    return startedAt;
  }
  async function ownerThread(pid: number): Promise<string | undefined> {
    if (ownerByPid.has(pid)) return ownerByPid.get(pid);
    let owner: string | undefined;
    try {
      if (platform() === "linux") {
        owner = threadIdFromEnvironment(await readFile(`/proc/${pid}/environ`, "utf8"), "nul");
      } else {
        const command = commands.get(pid);
        if (command) {
          const full = await run("ps", ["eww", "-p", String(pid), "-o", "command="], signal);
          owner = threadIdFromEnvironment(macProcessEnvironment(command, full), "space");
        }
      }
    } catch (error) {
      if (signal.aborted) throw error;
      // Missing metadata means workspace-only attribution.
    }
    ownerByPid.set(pid, owner);
    return owner;
  }
  function add(cwd: string, detail: OpenPort) {
    const owner = attribute(cwd, canonicalRoots);
    if (!owner) return;
    const path = canonicalRoots.find((root) => root.environmentId === owner)!.path;
    // Multiple BB environments can refer to the same checkout.
    for (const root of canonicalRoots.filter((root) => root.path === path)) {
      const key = `${root.environmentId}:${detail.port}`;
      // Docker enriches an observed listener; it must not replace its PID,
      // bind address, or thread ownership with less specific metadata.
      ports.set(key, { environmentId: root.environmentId, ...detail, ...ports.get(key) });
    }
  }
  for (const listener of listeners) {
    if (isBbInternalListener(listener.processName, commands.get(listener.pid))) continue;
    const cwd = cwds.get(listener.pid);
    if (cwd && attribute(cwd, canonicalRoots)) {
      const ownerThreadId = await ownerThread(listener.pid);
      const processStartedAt = ownerThreadId ? await processStart(listener.pid) : undefined;
      add(cwd, {
        ...listener,
        source: "process",
        ...(ownerThreadId ? { ownerThreadId } : {}),
        ...(processStartedAt ? { processStartedAt } : {}),
      });
    }
  }
  try {
    const output = await run(
      "docker",
      [
        "ps",
        "--format",
        '{{.ID}}\t{{.Names}}\t{{.Ports}}\t{{.Label "com.docker.compose.project.working_dir"}}\t{{.Label "com.docker.compose.service"}}',
      ],
      signal,
    );
    for (const row of parseDockerRows(output)) {
      const cwd = await realpath(row.workingDir).catch(() => row.workingDir);
      for (const binding of row.ports)
        add(cwd, {
          ...binding,
          source: "docker",
          container: row.name,
          ...(row.service ? { service: row.service } : {}),
        });
    }
  } catch (error) {
    if (signal.aborted) throw error;
    // Docker is optional; process listeners still apply when it is absent.
  }
  return { ports: [...ports.values()] };
}

// GUI-launched daemons often miss the shell PATH where Homebrew installs gh.
const GH_PATH = [process.env.PATH, "/opt/homebrew/bin", "/usr/local/bin"].filter(Boolean).join(":");

async function viewPullRequests(urls: string[], signal: AbortSignal) {
  const pullRequests: ThreadPullRequest[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, urls.length) }, async () => {
      while (next < urls.length) {
        const url = urls[next++]!;
        try {
          const { stdout } = await exec("gh", ["pr", "view", url, "--json", "number,title,state,isDraft,url"], {
            signal,
            timeout: 10_000,
            env: { ...process.env, PATH: GH_PATH },
          });
          const pullRequest = parseGhPullRequest(stdout);
          // Keyed by the URL the thread printed, even if the repo was renamed.
          if (pullRequest) pullRequests.push({ ...pullRequest, url });
        } catch (error) {
          if (signal.aborted) throw error;
          // Missing gh, no access, or a deleted PR: the caller lists it without status.
        }
      }
    }),
  );
  return { pullRequests };
}

const arcanumPath = [`${homedir()}/.local/bin`, GH_PATH].join(":");
const arcanumCache = new Map<string, { badge: ReviewBadge | null; until: number }>();
let arcanumRetryAt = 0;
let arcanumQueue = Promise.resolve();

async function viewArcanumReviews(branches: string[], signal: AbortSignal) {
  const reviews: Record<string, ReviewBadge | null> = {};
  for (const branch of branches) {
    signal.throwIfAborted();
    const cached = arcanumCache.get(branch);
    const now = Date.now();
    let badge = cached?.badge ?? null;
    if ((cached?.until ?? 0) <= now && arcanumRetryAt <= now) {
      let ttl = 60_000;
      try {
        const { stdout } = await exec(
          "ya",
          [
            "tool",
            "arcanum",
            "pr",
            "get",
            "--from-branch",
            branch,
            "--latest",
            "--fields",
            "status,approvers(uid)",
            "--json",
          ],
          { env: { ...process.env, PATH: arcanumPath }, signal, timeout: 12_000 },
        );
        badge = arcanumReviewBadge(JSON.parse(stdout));
        if (badge === "MRGD") ttl = 5 * 60_000;
      } catch (error) {
        signal.throwIfAborted();
        const result = error as { code?: unknown; stdout?: string };
        if (result.code === 75 || result.code === 64 || result.code === "ENOENT") {
          arcanumRetryAt = Date.now() + 120_000 + Math.random() * 30_000;
        }
        if (result.stdout && /"code"\s*:\s*"NOT_FOUND"/.test(result.stdout)) badge = null;
      }
      arcanumCache.set(branch, { badge, until: Date.now() + ttl });
    }
    reviews[branch] = badge;
  }
  return reviews;
}

export default experimental_defineHostEntry({
  contract: portScanContract,
  handlers: {
    async progressCompletion({ prompt }, context) {
      // Local builds can bundle the pinned Codex provider. Git installs
      // omit devDependencies and must still build with local captions.
      const module = await import(
        "../node_modules/bb-app/server/dist/builtin-plugins/provider-codex/dist/host.js"
      ).catch(() => null);
      if (!module) return null;
      const provider = module.default;
      for (const model of ["gpt-6-luna", "gpt-5.6-luna"]) {
        context.signal.throwIfAborted();
        const result = await provider.handlers["codex.ai.complete"]({ prompt, model, timeoutMs: 5000 }, context);
        if (result.ok) return result.text;
        if (!["rate_limited", "service_unavailable", "invalid_response"].includes(result.code)) break;
      }
      return null;
    },
    async timeZone() {
      return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null };
    },
    async resolveRoots({ roots }) {
      return {
        roots: await Promise.all(
          roots.map(async (root) => ({
            environmentId: root.environmentId,
            path: await realpath(root.path).catch(() => null),
          })),
        ),
      };
    },
    async scan({ roots }, { signal }) {
      return scanPorts(roots, signal);
    },
    async arcanumReviews({ branches }, { signal }) {
      // Share the CLI budget across requests from multiple browser sessions.
      const result = arcanumQueue.then(() => viewArcanumReviews(branches, signal));
      arcanumQueue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
    async pullRequests({ urls }, { signal }) {
      return viewPullRequests(urls, signal);
    },
    async closeOwnedPorts({ root, threadId, ports, scope }, { signal }) {
      return closeOwnedPortProcesses(
        threadId,
        ports,
        async () => (await scanPorts([root], signal)).ports.filter((port) => port.environmentId === root.environmentId),
        (pid) => {
          signal.throwIfAborted();
          process.kill(pid, "SIGTERM");
        },
        scope,
      );
    },
  },
});
