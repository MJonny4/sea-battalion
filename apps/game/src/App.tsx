import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Client, type Room } from "@colyseus/sdk";
import {
  MAP_1_1,
  SEA,
  captainName,
  safeHarborAt,
  type CommandError,
  type Point,
  type SeaState,
} from "@seebataillon/shared";
import { Minimap } from "./Minimap";
import { SeaChart } from "./SeaChart";

export type GameRoom = Room<unknown, SeaState>;
interface Captain extends Point {
  id: string;
  name: string;
  destinationX: number;
  destinationY: number;
}

export function App() {
  const room = useRef<GameRoom | null>(null);
  const generation = useRef(0);
  const lastMove = useRef(0);
  const [phase, setPhase] = useState<"idle" | "joining" | "connected" | "leaving">("idle");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [captains, setCaptains] = useState<Captain[]>([]);
  const connected = phase === "connected";
  const own = captains.find(captain => captain.id === room.current?.sessionId);
  const safeHarbor = own ? safeHarborAt(own, MAP_1_1.islands) : null;

  useEffect(
    () => () => {
      generation.current++;
      const active = room.current;
      room.current = null;
      void active?.leave().catch(() => {});
    },
    [],
  );

  useEffect(() => {
    if (connected) document.getElementById("ocean-chart")?.focus();
  }, [connected]);

  async function join(event: FormEvent) {
    event.preventDefault();
    if (phase !== "idle") return;
    const cleaned = captainName(name);
    if (!cleaned) {
      setError(
        "Use a captain name of 2–20 letters, numbers, spaces, periods, apostrophes or hyphens.",
      );
      return;
    }
    const version = ++generation.current;
    setPhase("joining");
    setError("");
    try {
      const client = new Client(`${location.origin}${import.meta.env.DEV ? "/game" : ""}`);
      const active = await client.joinOrCreate<SeaState>("sea", { name: cleaned });
      if (generation.current !== version) {
        await active.leave();
        return;
      }
      active.reconnection.enabled = false;
      room.current = active;
      const update = () => {
        if (room.current !== active || !active.state?.ships?.has(active.sessionId)) return;
        setCaptains(
          [...active.state.ships].map(([id, ship]) => ({
            id,
            name: ship.name,
            x: ship.x,
            y: ship.y,
            destinationX: ship.destinationX,
            destinationY: ship.destinationY,
          })),
        );
        setPhase("connected");
      };
      const disconnected = () => {
        if (room.current !== active) return;
        room.current = null;
        setCaptains([]);
        setPhase("idle");
        setError("Connection lost. Your guest voyage ended. Set sail to start again.");
        void active.leave().catch(() => {});
      };
      active.onStateChange(update);
      active.onDrop(disconnected);
      active.onLeave(disconnected);
      active.onError(() => {
        if (room.current === active) {
          setError("The server reported a connection error. Leave the sea and try again.");
        }
      });
      active.onMessage("commandError", (result: CommandError) => {
        if (room.current === active) setError(result.message);
      });
      update();
    } catch {
      if (generation.current === version) {
        setPhase("idle");
        setError(
          "Could not launch. Check that the local game server is running, then try Set sail again.",
        );
      }
    }
  }

  async function leave() {
    const active = room.current;
    if (!active || phase !== "connected") return;
    const version = ++generation.current;
    room.current = null;
    setPhase("leaving");
    setCaptains([]);
    setError("");
    await active.leave().catch(() => {});
    if (generation.current !== version) return;
    setPhase("idle");
    requestAnimationFrame(() => document.getElementById("captain-name")?.focus());
  }

  const move = useCallback((point: Point) => {
    if (!room.current || performance.now() - lastMove.current < 100) return;
    lastMove.current = performance.now();
    room.current.send("moveTo", point);
    setError("");
  }, []);

  function sailCoordinates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    move({ x: Number(values.get("x")), y: Number(values.get("y")) });
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to sea chart
      </a>
      <header className="masthead">
        <div className="identity">
          <img src="/flag.svg" width="32" height="32" alt="" />
          <h1>Seebataillon</h1>
        </div>
        <p>Make your first crossing.</p>
        <p className="connection" role="status">
          {phase === "idle"
            ? "Not connected"
            : phase === "joining"
              ? "Joining the sea…"
              : phase === "leaving"
                ? "Leaving the sea…"
                : `Connected · ${captains.length} / ${SEA.maxPlayers} captains`}
        </p>
      </header>
      <main id="main">
        <section className="session-bar" aria-label="Captain session">
          <form onSubmit={join} className="flex flex-wrap items-end gap-3">
            <label htmlFor="captain-name">
              Captain name
              <input
                id="captain-name"
                value={name}
                onChange={event => setName(event.target.value)}
                minLength={2}
                maxLength={20}
                required
                autoComplete="nickname"
                placeholder="e.g. Ada"
                disabled={phase !== "idle"}
              />
            </label>
            {!connected ? (
              <button type="submit" disabled={phase !== "idle"}>
                {phase === "joining"
                  ? "Joining…"
                  : phase === "leaving"
                    ? "Leaving…"
                    : "Set sail"}
              </button>
            ) : (
              <button type="button" onClick={() => void leave()}>
                Leave sea
              </button>
            )}
          </form>
          <p>Guest voyage · Your ship leaves with you. Nothing is saved yet.</p>
          <p className="error" role="alert">
            {error}
          </p>
        </section>
        <div className="sea-layout">
          <section className="chart-frame" aria-labelledby="sea-heading">
            <div className="chart-heading">
              <div>
                <h2 id="sea-heading">{MAP_1_1.name}</h2>
                <p>Port Alder safe harbor · Isometric 3D sea table</p>
              </div>
              <span>Sector {MAP_1_1.code}</span>
            </div>
            <SeaChart room={room} onMove={move} />
            <div className="chart-caption">
              <p>Click or tap the sea to set a course. Focus the chart and use arrow keys to steer.</p>
              <span>1600 × 1000 sea units</span>
            </div>
          </section>
          <aside aria-label="Voyage information">
            <section aria-labelledby="course-heading">
              <h2 id="course-heading">Your course</h2>
              <dl>
                <div>
                  <dt>Captain</dt>
                  <dd>{own?.name ?? "Awaiting your command"}</dd>
                </div>
                <div>
                  <dt>Zone</dt>
                  <dd id="zone-status">
                    {!own
                      ? "—"
                      : safeHarbor
                        ? `Safe Harbor · ${safeHarbor.name}`
                        : `Open Sea · ${MAP_1_1.name}`}
                  </dd>
                </div>
                <div>
                  <dt>Position</dt>
                  <dd>{own ? `${Math.round(own.x)}, ${Math.round(own.y)}` : "—"}</dd>
                </div>
                <div>
                  <dt>Destination</dt>
                  <dd id="destination">
                    {own ? `${Math.round(own.destinationX)}, ${Math.round(own.destinationY)}` : "—"}
                  </dd>
                </div>
              </dl>
              <form className="coordinate-form" onSubmit={sailCoordinates}>
                <label htmlFor="course-x">
                  Destination X
                  <input
                    id="course-x"
                    type="number"
                    name="x"
                    defaultValue="400"
                    min={SEA.radius}
                    max={SEA.width - SEA.radius}
                    step="1"
                    required
                    disabled={!connected}
                  />
                </label>
                <label htmlFor="course-y">
                  Destination Y
                  <input
                    id="course-y"
                    type="number"
                    name="y"
                    defaultValue="500"
                    min={SEA.radius}
                    max={SEA.height - SEA.radius}
                    step="1"
                    required
                    disabled={!connected}
                  />
                </label>
                <button type="submit" disabled={!connected}>
                  Sail to coordinates
                </button>
              </form>
            </section>
            <section aria-labelledby="minimap-heading">
              <h2 id="minimap-heading">Minimap</h2>
              <Minimap
                captains={captains}
                ownId={own?.id}
                disabled={!connected}
                onMove={move}
              />
            </section>
            <section aria-labelledby="fleet-heading">
              <h2 id="fleet-heading">Captains at sea</h2>
              {captains.length === 0 ? (
                <p>No voyage in progress. Name your captain and set sail.</p>
              ) : (
                <ul id="fleet">
                  {captains.map(captain => (
                    <li
                      key={captain.id}
                      data-name={captain.name}
                      data-x={Math.round(captain.x)}
                      data-y={Math.round(captain.y)}
                    >
                      <strong>
                        {captain.name}
                        {captain.id === own?.id ? " (you)" : ""}
                      </strong>
                      <span>
                        {Math.round(captain.x)}, {Math.round(captain.y)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <p className="voyage-note">
              Blender 3D vessels sail around Port Alder on the authoritative 2D coordinate table.
              Combat, NPC raiders, sea monsters, loot and persistent harbor upgrades follow in
              Milestones 2–3.
            </p>
          </aside>
        </div>
      </main>
      <footer>Seebataillon · Private sea trial</footer>
    </>
  );
}
