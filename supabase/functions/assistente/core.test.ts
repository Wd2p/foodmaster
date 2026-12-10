import { describe, expect, it } from "vitest";
import { converse, runSplit, type MenuData } from "./core";

const menu: MenuData = {
  restaurant: { name: "Casa Teste", service_fee_pct: 10 },
  table: { label: "Mesa 3" },
  categories: [{ id: "c1", name: "Pratos" }],
  products: [
    { id: "p1", category_id: "c1", name: "Picanha", description: null, ingredients: ["picanha"], allergens: [], tags: [], price_cents: 8900, serves: 1, prep_time_min: 30, available: true },
    { id: "p2", category_id: "c1", name: "Risoto", description: null, ingredients: ["arroz"], allergens: ["lactose"], tags: ["vegetariano"], price_cents: 6800, serves: 1, prep_time_min: 25, available: true },
    { id: "p3", category_id: "c1", name: "Esgotado", description: null, ingredients: [], allergens: [], tags: [], price_cents: 100, serves: 1, prep_time_min: 5, available: false },
  ],
};
const tab = { subtotal_cents: 15700, items: [{ name: "Picanha", quantity: 1, unit_price_cents: 8900 }, { name: "Risoto", quantity: 1, unit_price_cents: 6800 }] };
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

// cliente falso que devolve respostas pré-definidas e registra as chamadas
function fake(responses: unknown[]) {
  const calls: any[] = [];
  return {
    calls,
    client: { beta: { messages: { create: async (p: any) => { calls.push(structuredClone(p)); return responses.shift(); } } } } as any,
  };
}

describe("runSplit", () => {
  it("divide igual com serviço", () => {
    const r = runSplit({ modo: "igual", pessoas: 2 }, menu, tab, []);
    expect(r.total_cents).toBe(17270);
    expect(r.people.map((p) => p.total_cents)).toEqual([8635, 8635]);
  });
  it("divide por consumo casando nomes sem acento", () => {
    const r = runSplit({ modo: "por_consumo", nomes: ["Ana", "Bia"], consumo: [{ item: "picanha", pessoas: ["Ana"] }, { item: "risoto", pessoas: ["Bia"] }] }, menu, tab, []);
    expect(r.people[0].subtotal_cents).toBe(8900);
    expect(r.people[1].subtotal_cents).toBe(6800);
  });
  it("usa o carrinho quando a mesa não tem pedidos", () => {
    const r = runSplit({ modo: "igual", pessoas: 1, incluir_servico: false }, menu, { subtotal_cents: 0, items: [] }, [{ product_id: "p2", quantity: 2 }]);
    expect(r.total_cents).toBe(13600);
  });
});

describe("converse", () => {
  it("executa a ferramenta de divisão e devolve o resultado calculado em código", async () => {
    const f = fake([
      { stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: "t1", name: "dividir_conta", input: { modo: "igual", pessoas: 2 } }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "Fica R$ 86,35 para cada." }] },
    ]);
    const out = await converse(f.client, menu, tab, [], [{ role: "user", content: "divide por 2" }]);
    expect(out.split?.total_cents).toBe(17270);
    expect(out.reply).toContain("86,35");
    // segunda chamada carrega o tool_result
    const last = f.calls[1].messages.at(-1);
    expect(last.content[0].type).toBe("tool_result");
    expect(f.calls[0].model).toBe("claude-opus-5-5");
    expect(f.calls[0].system[0].cache_control).toEqual({ type: "ephemeral" });
  });
  it("filtra sugestões inexistentes ou esgotadas", async () => {
    const f = fake([
      { stop_reason: "tool_use", usage, content: [{ type: "text", text: "Sugiro estes:" }, { type: "tool_use", id: "t1", name: "sugerir_pratos", input: { product_ids: ["p2", "p3", "xx"] } }] },
      { stop_reason: "end_turn", usage, content: [] },
    ]);
    const out = await converse(f.client, menu, tab, [], [{ role: "user", content: "algo vegetariano" }]);
    expect(out.suggested_product_ids).toEqual(["p2"]);
    expect(out.reply).toBe("Sugiro estes:");
  });
  it("trata recusa sem quebrar", async () => {
    const f = fake([{ stop_reason: "refusal", usage, content: [] }]);
    const out = await converse(f.client, menu, tab, [], [{ role: "user", content: "x" }]);
    expect(out.reply).toMatch(/Não consigo/);
  });
});
