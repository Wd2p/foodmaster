import { describe, expect, it } from "vitest";
import { splitByConsumption, splitEqually } from "./split";

const sum = (r: { people: { total_cents: number }[] }) => r.people.reduce((a, p) => a + p.total_cents, 0);

describe("splitEqually", () => {
  it("fecha o total exato com centavos quebrados", () => {
    const r = splitEqually(10000, 3, 10);
    expect(r.total_cents).toBe(11000);
    expect(sum(r)).toBe(11000);
    expect(r.people.map((p) => p.total_cents)).toEqual([3667, 3667, 3666]);
  });
  it("rejeita pessoas inválidas", () => {
    expect(() => splitEqually(1000, 0)).toThrow();
  });
});

describe("splitByConsumption", () => {
  it("cobra cada um pelo que consumiu e rateia o compartilhado", () => {
    const r = splitByConsumption(
      [
        { name: "Picanha", unit_price_cents: 8900, quantity: 1, people: ["Ana"] },
        { name: "Risoto", unit_price_cents: 6800, quantity: 1, people: ["Bia"] },
        { name: "Bruschetta", unit_price_cents: 3200, quantity: 1 },
      ],
      ["Ana", "Bia"],
      10,
    );
    expect(r.subtotal_cents).toBe(18900);
    expect(r.people[0].subtotal_cents).toBe(8900 + 1600);
    expect(r.people[1].subtotal_cents).toBe(6800 + 1600);
    expect(sum(r)).toBe(r.total_cents);
    expect(r.total_cents).toBe(20790);
  });
});
