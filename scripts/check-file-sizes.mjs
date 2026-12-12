import { readdirSync, readFileSync } from "node:fs";

const files = [
  "app.tsx",
  ...readdirSync("src", { recursive: true })
    .filter((name) => /\.(ts|tsx)$/.test(name))
    .map((name) => `src/${name}`),
  ...readdirSync("scripts", { recursive: true })
    .filter((name) => name.endsWith(".mjs"))
    .map((name) => `scripts/${name}`),
];
let failures = 0;
for (const file of files) {
  const source = readFileSync(file, "utf8");
  const lines = source.length === 0 ? 0 : source.split(/\r?\n/).length - Number(source.endsWith("\n"));
  const defaultLimit = /\.test\.(ts|tsx)$/.test(file) ? 1000 : 500;
  if (lines > defaultLimit) {
    console.error(
      `${file}: ${lines} lines exceeds the ${defaultLimit}-line budget. Split the file before adding more.`,
    );
    failures++;
  }
}
if (failures > 0) process.exitCode = 1;
else console.log("File-size budgets passed.");
