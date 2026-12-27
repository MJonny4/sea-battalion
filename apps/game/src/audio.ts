const MUTE_KEY = "sb_muted";

class SeaAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = typeof localStorage !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      this.muted = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(MUTE_KEY, next ? "1" : "0");
      }
    } catch {
      // Ignore storage quota / privacy mode failures.
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playCannon(): void {
    this.tone(135, 38, 0.22, "sawtooth", 0.08);
  }

  playHarpoon(): void {
    this.tone(520, 190, 0.14, "triangle", 0.055);
  }

  playBoard(): void {
    this.tone(240, 320, 0.18, "sawtooth", 0.06);
  }

  playLoot(): void {
    this.tone(660, 990, 0.14, "sine", 0.045);
  }

  playRepair(): void {
    this.tone(330, 440, 0.12, "triangle", 0.035);
  }

  playAnnouncement(): void {
    this.tone(440, 587, 0.24, "triangle", 0.055);
  }
}

export const seaAudio = new SeaAudio();
