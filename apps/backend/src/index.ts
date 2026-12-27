import { createGameServer } from "./server.ts";

const port = Number(process.env.PORT ?? 2569);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}
const server = createGameServer();
await server.listen(port, "127.0.0.1");
console.log(`Seebataillon server listening at http://127.0.0.1:${port}`);

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await server.gracefullyShutdown(false);
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
