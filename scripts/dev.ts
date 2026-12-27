import { spawn, spawnSync } from "node:child_process";

const build = spawnSync("bun", ["run", "build:shared"], { stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

const children = [
  spawn("bun", ["run", "--cwd", "apps/backend", "dev"], { stdio: "inherit" }),
  spawn("bun", ["run", "--cwd", "apps/game", "dev"], { stdio: "inherit" }),
];

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(code), 300).unref();
}

process.once("SIGINT", () => shutdown(0));
process.once("SIGTERM", () => shutdown(0));

for (const child of children) {
  child.once("exit", code => {
    if (!stopping) shutdown(code ?? 1);
  });
}
