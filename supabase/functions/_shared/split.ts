// Divisão da conta — fonte única usada pelo app e pelo assistente de IA.
// Tudo em centavos inteiros; centavos que sobram vão para as primeiras pessoas,
// assim a soma das partes é sempre exatamente o total.

export interface SplitItem {
  name: string;
  unit_price_cents: number;
  quantity: number;
  /** Quem consumiu. Vazio = item dividido por todos. */
  people?: string[];
}

export interface SplitResult {
  subtotal_cents: number;
  service_fee_cents: number;
  total_cents: number;
  people: { name: string; subtotal_cents: number; service_fee_cents: number; total_cents: number }[];
}

function distribute(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) {
    const base = Math.floor(total / weights.length);
    const parts = weights.map(() => base);
    for (let i = 0; i < total - base * weights.length; i++) parts[i] += 1;
    return parts;
  }
  const raw = weights.map((w) => (total * w) / sum);
  const parts = raw.map(Math.floor);
  let rest = total - parts.reduce((a, b) => a + b, 0);
  // maior resto primeiro (método de Hamilton)
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) parts[order[k].i] += 1;
  return parts;
}

/** Divide igualmente entre N pessoas. */
export function splitEqually(subtotalCents: number, people: number, serviceFeePct = 0): SplitResult {
  if (!Number.isInteger(people) || people < 1 || people > 100) throw new Error("Número de pessoas inválido (1 a 100).");
  const fee = Math.round((subtotalCents * serviceFeePct) / 100);
  const total = subtotalCents + fee;
  // divide o TOTAL primeiro para que as partes difiram no máximo 1 centavo
  const totals = distribute(total, Array(people).fill(1));
  const fees = distribute(fee, Array(people).fill(1));
  return {
    subtotal_cents: subtotalCents,
    service_fee_cents: fee,
    total_cents: total,
    people: totals.map((t, i) => ({ name: `Pessoa ${i + 1}`, subtotal_cents: t - fees[i], service_fee_cents: fees[i], total_cents: t })),
  };
}

/** Divide pelo que cada um consumiu; itens sem dono são rateados entre todos. */
export function splitByConsumption(items: SplitItem[], peopleNames: string[], serviceFeePct = 0): SplitResult {
  const names = [...new Set(peopleNames.map((n) => n.trim()).filter(Boolean))];
  if (names.length === 0) throw new Error("Informe ao menos uma pessoa.");
  const owed = new Map(names.map((n) => [n, 0]));
  let subtotal = 0;
  for (const it of items) {
    const value = it.unit_price_cents * it.quantity;
    subtotal += value;
    const sharers = (it.people ?? []).filter((p) => owed.has(p));
    const group = sharers.length ? sharers : names;
    distribute(value, group.map(() => 1)).forEach((part, i) => owed.set(group[i], owed.get(group[i])! + part));
  }
  const fee = Math.round((subtotal * serviceFeePct) / 100);
  const subs = names.map((n) => owed.get(n)!);
  const fees = distribute(fee, subs);
  return {
    subtotal_cents: subtotal,
    service_fee_cents: fee,
    total_cents: subtotal + fee,
    people: names.map((n, i) => ({ name: n, subtotal_cents: subs[i], service_fee_cents: fees[i], total_cents: subs[i] + fees[i] })),
  };
}
