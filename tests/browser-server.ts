import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createGameServer } from "../apps/backend/src/server.ts";

const tempDir = mkdtempSync(join(tmpdir(), "seebataillon-e2e-"));
const dbPath = join(tempDir, "test.sqlite");
const server = createGameServer({ dbPath });
await server.listen(2570, "127.0.0.1");

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await server.gracefullyShutdown(false);
  rmSync(tempDir, { recursive: true, force: true });
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
