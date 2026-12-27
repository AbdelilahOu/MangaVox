import type { EvlogVariables } from "evlog/hono";
import type { Hono } from "hono";

export function registerHealthRoutes(app: Hono<EvlogVariables>): void {
  app.get("/", (c) => c.text("OK"));
  app.get("/health", (c) => c.json({ status: "ok" }));
}
