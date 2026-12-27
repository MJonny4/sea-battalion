import { createGameServer } from "../apps/backend/src/server.ts";

const server = createGameServer();
await server.listen(2570, "127.0.0.1");

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await server.gracefullyShutdown(false);
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
