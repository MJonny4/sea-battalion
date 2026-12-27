import { schema, t, type SchemaType } from "@colyseus/schema";

// https://docs.colyseus.io/state/schema#defining-a-schema-structure
export const Ship = schema({
  name: t.string().default(""),
  x: t.number().default(200),
  y: t.number().default(500),
  destinationX: t.number().default(200),
  destinationY: t.number().default(500),
}, "Ship");
export type Ship = SchemaType<typeof Ship>;

export const SeaState = schema({
  ships: t.map(Ship),
}, "SeaState");
export type SeaState = SchemaType<typeof SeaState>;
