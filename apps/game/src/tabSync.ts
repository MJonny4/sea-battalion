import type { MapId } from "@seebataillon/shared";

export type TabSyncMessage =
  | { type: "harbor-updated"; accountId: string; ts: number }
  | {
      type: "sea-progress";
      accountId: string;
      gold: number;
      doubloons: number;
      xp: number;
      rank: number;
      kills: number;
      marines: number;
      salvageKeys: number;
    }
  | { type: "auth-logout" }
  | { type: "focus-sea"; mapId?: MapId };

const CHANNEL_NAME = "seebataillon-sync";

function getChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  return new BroadcastChannel(CHANNEL_NAME);
}

export function postTabSync(msg: TabSyncMessage): void {
  const ch = getChannel();
  if (!ch) return;
  try {
    ch.postMessage(msg);
  } finally {
    ch.close();
  }
}

export function subscribeTabSync(handler: (msg: TabSyncMessage) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  const listener = (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    const type = (data as { type?: unknown }).type;
    if (
      type === "harbor-updated" ||
      type === "sea-progress" ||
      type === "auth-logout" ||
      type === "focus-sea"
    ) {
      handler(data as TabSyncMessage);
    }
  };
  ch.addEventListener("message", listener);
  return () => {
    ch.removeEventListener("message", listener);
    ch.close();
  };
}
