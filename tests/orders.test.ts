import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/api/app";

it("returns an order by id", async () => {
  const res = await request(createApp()).get("/orders/SO-1001");
  expect(res.status).toBe(200);
  expect(res.body.totalCents).toBe(26000);
});

describe("PATCH /orders/:orderId/lines/:lineId", () => {
  const patch = (app: ReturnType<typeof createApp>, path: string, body: object) =>
    request(app).patch(path).send(body);

  it("404 when the order does not exist", async () => {
    const res = await patch(createApp(), "/orders/SO-9999/lines/L1", { quantity: 6 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "NOT_FOUND" });
  });

  it("404 when the line does not exist", async () => {
    const res = await patch(createApp(), "/orders/SO-1001/lines/L9", { quantity: 6 });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "NOT_FOUND" });
  });

  it("409 when the order is not draft, even if the quantity is also invalid", async () => {
    const app = createApp();
    for (const body of [{ quantity: 12 }, { quantity: "x" }]) {
      const res = await patch(app, "/orders/SO-1002/lines/L1", body);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ error: "ORDER_NOT_EDITABLE" });
    }
  });

  it.each([
    ["missing", {}],
    ["string", { quantity: "12" }],
    ["float", { quantity: 12.5 }],
    ["zero", { quantity: 0 }],
    ["too big", { quantity: 1000 }],
    ["negative", { quantity: -6 }],
    ["null", { quantity: null }],
  ])("422 INVALID_QUANTITY when quantity is %s", async (_label, body) => {
    const res = await patch(createApp(), "/orders/SO-1001/lines/L1", body);
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: "INVALID_QUANTITY" });
  });

  it("422 NOT_PACK_MULTIPLE when quantity is not a multiple of packSize", async () => {
    const res = await patch(createApp(), "/orders/SO-1001/lines/L1", { quantity: 7 });
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: "NOT_PACK_MULTIPLE" });
  });

  it("accepts a large quantity that is a pack multiple within 999", async () => {
    // L2 has packSize 10, so 990 is the largest valid quantity.
    const res = await patch(createApp(), "/orders/SO-1001/lines/L2", { quantity: 990 });
    expect(res.status).toBe(200);
  });

  it("200 updates the line, recalculates totalCents for the whole order, and persists", async () => {
    const app = createApp();
    const res = await patch(app, "/orders/SO-1001/lines/L1", { quantity: 18 });
    expect(res.status).toBe(200);
    expect(res.body.lines.find((l: { id: string }) => l.id === "L1").quantity).toBe(18);
    expect(res.body.lines.find((l: { id: string }) => l.id === "L2").quantity).toBe(20);
    expect(res.body.totalCents).toBe(18 * 1500 + 20 * 400);

    const after = await request(app).get("/orders/SO-1001");
    expect(after.body).toEqual(res.body);
  });

  it("a rejected request changes nothing", async () => {
    const app = createApp();
    const before = (await request(app).get("/orders/SO-1001")).body;
    for (const body of [{ quantity: 7 }, { quantity: "12" }, { quantity: 0 }, {}]) {
      await patch(app, "/orders/SO-1001/lines/L1", body);
    }
    const after = (await request(app).get("/orders/SO-1001")).body;
    expect(after).toEqual(before);
    expect(after.totalCents).toBe(26000);
  });
});
