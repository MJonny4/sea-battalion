import { Room, ServerError, type Client } from "@colyseus/core";
import { SEA, SeaState, Ship, captainName, destination, stepMovement } from "@seebataillon/shared";

export class SeaRoom extends Room<{ state: SeaState }> {
  state = new SeaState();
  maxClients = SEA.maxPlayers;
  maxMessagesPerSecond = 20;
  private nextSpawn = 0;

  onCreate() {
    this.patchRate = SEA.patchMs;
    this.onMessage("moveTo", (client, payload: unknown) => {
      const point = destination(payload);
      if (!point) {
        client.send("commandError", {
          code: "INVALID_DESTINATION",
          message: "Choose a destination inside the sea chart.",
        });
        return;
      }
      const ship = this.state.ships.get(client.sessionId);
      if (ship) {
        ship.destinationX = point.x;
        ship.destinationY = point.y;
      }
    });
    // https://docs.colyseus.io/room#game-loop
    this.setTimestep(elapsed => {
      for (const ship of this.state.ships.values()) stepMovement(ship, elapsed);
    }, SEA.tickMs);
  }

  onAuth(_client: Client, options: unknown) {
    const name = captainName(
      options && typeof options === "object" ? (options as Record<string, unknown>).name : null,
    );
    if (!name) {
      throw new ServerError(
        400,
        "Use a captain name of 2–20 letters, numbers, spaces, periods, apostrophes or hyphens.",
      );
    }
    return { name };
  }

  onJoin(client: Client) {
    const ship = new Ship();
    ship.name = client.auth.name;
    ship.x = ship.destinationX = 200 + (this.nextSpawn++ % SEA.maxPlayers) * 90;
    this.state.ships.set(client.sessionId, ship);
  }

  onLeave(client: Client) {
    this.state.ships.delete(client.sessionId);
  }
}
