export const SEA = {
  width: 1600,
  height: 1000,
  radius: 16,
  speed: 150,
  tickMs: 50,
  patchMs: 100,
  maximumStepMs: 100,
  maxPlayers: 8,
} as const;

export interface Point {
  x: number;
  y: number;
}

export interface MovingShip extends Point {
  destinationX: number;
  destinationY: number;
}

export function captainName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return /^[\p{L}\p{M}\p{N} .'-]{2,20}$/u.test(name) ? name : null;
}

export function destination(value: unknown): Point | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (
    Object.keys(input).length !== 2 ||
    typeof input.x !== "number" ||
    typeof input.y !== "number" ||
    !Number.isFinite(input.x) ||
    !Number.isFinite(input.y) ||
    input.x < SEA.radius ||
    input.x > SEA.width - SEA.radius ||
    input.y < SEA.radius ||
    input.y > SEA.height - SEA.radius
  ) {
    return null;
  }
  return { x: input.x, y: input.y };
}

export function stepMovement(ship: MovingShip, elapsedMs: number): void {
  const dx = ship.destinationX - ship.x;
  const dy = ship.destinationY - ship.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;
  const step = SEA.speed * Math.max(0, Math.min(elapsedMs, SEA.maximumStepMs)) / 1000;
  if (distance <= step) {
    ship.x = ship.destinationX;
    ship.y = ship.destinationY;
  } else {
    ship.x += (dx / distance) * step;
    ship.y += (dy / distance) * step;
  }
}

export { Ship, SeaState } from "./state.js";
export interface CommandError {
  code: "INVALID_DESTINATION";
  message: string;
}
