import type { CaptainProfile } from "@seebataillon/shared";

export interface LiveShipBinding {
  accountId: string;
  sessionId: string;
  guildId: string | null;
  flushNow: () => void;
  applyProfile: (profile: CaptainProfile) => void;
  kickReplaced: () => void;
}

export class LiveAccountBridge {
  private readonly bindings = new Map<string, LiveShipBinding>();

  register(binding: LiveShipBinding): void {
    const existing = this.bindings.get(binding.accountId);
    if (existing && existing.sessionId !== binding.sessionId) {
      try {
        existing.flushNow();
      } catch {
        // Best-effort flush before replacing duplicate session.
      }
      this.bindings.set(binding.accountId, binding);
      try {
        existing.kickReplaced();
      } catch {
        // Ignore errors if previous socket already closed.
      }
      return;
    }
    this.bindings.set(binding.accountId, binding);
  }

  unregister(accountId: string, sessionId: string): void {
    const existing = this.bindings.get(accountId);
    if (existing && existing.sessionId === sessionId) {
      this.bindings.delete(accountId);
    }
  }

  flushAccount(accountId: string): boolean {
    const binding = this.bindings.get(accountId);
    if (!binding) return false;
    binding.flushNow();
    return true;
  }

  applyProfile(profile: CaptainProfile): void {
    const binding = this.bindings.get(profile.accountId);
    if (!binding) return;
    binding.guildId = profile.guildId;
    binding.applyProfile(profile);
  }

  refreshGuildMembers(
    guildId: string,
    getProfile: (accountId: string) => CaptainProfile | null,
  ): void {
    for (const binding of this.bindings.values()) {
      if (binding.guildId !== guildId) continue;
      const fresh = getProfile(binding.accountId);
      if (fresh) {
        binding.guildId = fresh.guildId;
        binding.applyProfile(fresh);
      }
    }
  }
}
