// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { QuantityEditor, type SaveResult } from "../src/ui/QuantityEditor";
import type { OrderLine } from "../src/api/types";

afterEach(cleanup);

const line: OrderLine = {
  id: "L1",
  sku: "BALL-5",
  description: "Training ball, size 5",
  packSize: 6,
  unitPriceCents: 1500,
  quantity: 12,
};

function setup() {
  let resolve: (r: SaveResult) => void = () => {};
  let reject: (e: Error) => void = () => {};
  const onSave = vi.fn(
    () =>
      new Promise<SaveResult>((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  );
  render(<QuantityEditor line={line} onSave={onSave} />);
  const input = screen.getByLabelText("Quantity") as HTMLInputElement;
  const button = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
  const save = (value: string) => {
    fireEvent.change(input, { target: { value } });
    fireEvent.click(button);
  };
  return {
    onSave,
    input,
    button,
    save,
    resolve: (r: SaveResult) => act(async () => resolve(r)),
    reject: () => act(async () => reject(new Error("network"))),
  };
}

describe("QuantityEditor", () => {
  it("starts at the line's current quantity", () => {
    expect(setup().input.value).toBe("12");
  });

  it("calls onSave with the typed quantity as a number", () => {
    const s = setup();
    s.save("18");
    expect(s.onSave).toHaveBeenCalledWith(18);
  });

  it("disables Save while onSave is pending and re-enables it afterwards", async () => {
    const s = setup();
    s.save("18");
    expect(s.button.disabled).toBe(true);
    fireEvent.click(s.button);
    expect(s.onSave).toHaveBeenCalledTimes(1);
    await s.resolve({ ok: true, line: { ...line, quantity: 18 } });
    expect(s.button.disabled).toBe(false);
  });

  it.each([
    ["INVALID_QUANTITY", "Enter a whole number from 1 to 999."],
    ["NOT_PACK_MULTIPLE", "Quantity must be a multiple of 6."],
    ["ORDER_NOT_EDITABLE", "This order can no longer be changed."],
    ["NOT_FOUND", "Something went wrong. Please try again."],
  ])("shows the message for %s in an alert", async (error, message) => {
    const s = setup();
    s.save("13");
    await s.resolve({ ok: false, error });
    expect(screen.getByRole("alert").textContent).toBe(message);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the generic message when onSave throws", async () => {
    const s = setup();
    s.save("18");
    await s.reject();
    expect(screen.getByRole("alert").textContent).toBe("Something went wrong. Please try again.");
    expect(s.button.disabled).toBe(false);
  });

  it("shows Saved and clears a previous error on success", async () => {
    const s = setup();
    s.save("13");
    await s.resolve({ ok: false, error: "NOT_PACK_MULTIPLE" });
    expect(screen.getByRole("alert")).toBeTruthy();

    s.save("24");
    await s.resolve({ ok: true, line: { ...line, quantity: 24 } });
    expect(screen.getByRole("status").textContent).toBe("Saved");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
