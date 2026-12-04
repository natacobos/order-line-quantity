import express from "express";
import type { ErrorCode, Order, OrderLine } from "./types";
import { createStore } from "./store";

const MIN_QUANTITY = 1;
const MAX_QUANTITY = 999;

// A real JSON number that is whole and in range. A string like "12" is not valid.
function isValidQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= MIN_QUANTITY && value <= MAX_QUANTITY;
}

function computeTotal(lines: OrderLine[]): number {
  return lines.reduce((sum, l) => sum + l.quantity * l.unitPriceCents, 0);
}

export function createApp(store: Map<string, Order> = createStore()) {
  const app = express();
  app.use(express.json());

  app.get("/orders/:orderId", (req, res) => {
    const order = store.get(req.params.orderId);
    if (!order) {
      res.status(404).json({ error: "NOT_FOUND" });
      return;
    }
    res.json(order);
  });

  // Checks run in SPEC.md order and stop at the first failure. Nothing is written until all checks pass.
  app.patch("/orders/:orderId/lines/:lineId", (req, res) => {
    const fail = (status: number, error: ErrorCode) => res.status(status).json({ error });

    const order = store.get(req.params.orderId);
    const line = order?.lines.find((l) => l.id === req.params.lineId);
    if (!order || !line) return fail(404, "NOT_FOUND");

    if (order.status !== "draft") return fail(409, "ORDER_NOT_EDITABLE");

    // Express types req.body as `any`; narrow it through `unknown` so TS forces the runtime checks.
    const body: unknown = req.body;
    const quantity = typeof body === "object" && body !== null && "quantity" in body ? body.quantity : undefined;
    if (!isValidQuantity(quantity)) return fail(422, "INVALID_QUANTITY");

    if (quantity % line.packSize !== 0) return fail(422, "NOT_PACK_MULTIPLE");

    // Build a new order instead of mutating the stored one.
    const lines = order.lines.map((l) => (l.id === line.id ? { ...l, quantity } : l));
    const updated: Order = { ...order, lines, totalCents: computeTotal(lines) };
    store.set(order.id, updated);
    return res.status(200).json(updated);
  });

  return app;
}
