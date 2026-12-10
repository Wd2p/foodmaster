// Lógica do assistente do cardápio (independente do runtime, testável).
// O modelo só conhece o que está cadastrado: cardápio, conta da mesa e carrinho.
// Contas (divisão) são calculadas aqui no código, nunca "de cabeça" pelo modelo.
import type Anthropic from "@anthropic-ai/sdk";
import { splitByConsumption, splitEqually, type SplitItem, type SplitResult } from "../_shared/split.ts";

export interface MenuProduct {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  ingredients: string[];
  allergens: string[];
  tags: string[];
  price_cents: number;
  serves: number;
  prep_time_min: number | null;
  available: boolean;
}
export interface MenuData {
  restaurant: { name: string; service_fee_pct: number };
  table: { label: string };
  categories: { id: string; name: string }[];
  products: MenuProduct[];
}
export interface TabData {
  subtotal_cents: number;
  items: { name: string; quantity: number; unit_price_cents: number }[];
}
export interface ChatInput {
  role: "user" | "assistant";
  content: string;
}
export interface AssistantResult {
  reply: string;
  suggested_product_ids: string[];
  split: SplitResult | null;
  usage: { input_tokens: number; output_tokens: number };
}

export const MODEL = "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 4;

const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "sugerir_pratos",
    description:
      "Mostra ao cliente cartões dos pratos que você está recomendando, com botão de pedir. Use sempre que recomendar ou citar pratos específicos do cardápio. Passe só ids que existem no cardápio e estão disponíveis.",
    input_schema: {
      type: "object",
      properties: {
        product_ids: { type: "array", items: { type: "string" }, maxItems: 4, description: "ids dos produtos, na ordem de preferência" },
      },
      required: ["product_ids"],
    },
  },
  {
    name: "dividir_conta",
    description:
      "Calcula a divisão da conta da mesa com precisão de centavos. Use sempre que o cliente pedir para dividir a conta. " +
      "modo 'igual' divide o total entre N pessoas. modo 'por_consumo' cobra cada pessoa pelo que consumiu; itens sem dono são rateados entre todos. " +
      "Se a mesa ainda não tem pedidos, o cálculo usa o carrinho atual.",
    input_schema: {
      type: "object",
      properties: {
        modo: { type: "string", enum: ["igual", "por_consumo"] },
        pessoas: { type: "integer", minimum: 1, maximum: 100, description: "obrigatório no modo igual" },
        nomes: { type: "array", items: { type: "string" }, description: "nomes das pessoas (modo por_consumo)" },
        consumo: {
          type: "array",
          description: "modo por_consumo: quem consumiu cada item da conta (nome do item como aparece na conta)",
          items: {
            type: "object",
            properties: { item: { type: "string" }, pessoas: { type: "array", items: { type: "string" } } },
            required: ["item", "pessoas"],
          },
        },
        incluir_servico: { type: "boolean", description: "incluir a taxa de serviço do restaurante (padrão: sim)" },
      },
      required: ["modo"],
    },
  },
];

export function buildSystem(menu: MenuData): Anthropic.Beta.BetaTextBlockParam[] {
  const cats = new Map(menu.categories.map((c) => [c.id, c.name]));
  const catalog = menu.products.map((p) => ({
    id: p.id,
    nome: p.name,
    categoria: cats.get(p.category_id) ?? "",
    preco: (p.price_cents / 100).toFixed(2),
    descricao: p.description ?? "",
    ingredientes: p.ingredients,
    alergenos: p.allergens,
    etiquetas: p.tags,
    serve: p.serves,
    preparo_min: p.prep_time_min,
    disponivel: p.available,
  }));
  const rules = `Você é o assistente de pedidos do restaurante ${menu.restaurant.name}, falando com um cliente sentado à mesa pelo celular.

Seu trabalho: ajudar o cliente a escolher, explicar os pratos e dividir a conta. Fale em português do Brasil, de forma calorosa e objetiva: no máximo 3 frases curtas por resposta, sem listas longas e sem markdown.

Regras:
- Use somente o cardápio abaixo. Se algo não está nele (ingrediente, prato, modo de preparo), diga que não tem essa informação e sugira perguntar ao garçom. Nunca invente.
- Ao recomendar, entenda o gosto (fome, restrições, se quer algo leve, para dividir) e chame a ferramenta sugerir_pratos com até 3 opções disponíveis. Considere preço, porções e o tempo de preparo.
- Ao explicar um prato, diga o que vai nele (ingredientes cadastrados), o tempo de preparo e avise alérgenos quando houver.
- Alergias são assunto sério: se o cliente citar alergia, recomende só pratos sem aquele alérgeno cadastrado e lembre de confirmar com o garçom.
- Para dividir a conta, chame dividir_conta e não faça contas de cabeça. Depois diga o valor por pessoa em uma frase; o app mostra o detalhe.
- Pagamento é feito no caixa ou com o garçom. Você não fecha pedidos: o cliente toca em "Pedir" nos cartões ou no cardápio.
- Não fale de outros assuntos além do restaurante e do pedido.
- Taxa de serviço do restaurante: ${menu.restaurant.service_fee_pct}%.

Cardápio (JSON):
${JSON.stringify(catalog)}`;
  return [{ type: "text", text: rules, cache_control: { type: "ephemeral" } }];
}

function contextNote(menu: MenuData, tab: TabData, cart: { product_id: string; quantity: number }[]) {
  const byId = new Map(menu.products.map((p) => [p.id, p]));
  const cartLines = cart
    .map((l) => byId.get(l.product_id) && `${l.quantity}x ${byId.get(l.product_id)!.name}`)
    .filter(Boolean);
  const tabLines = tab.items.map((i) => `${i.quantity}x ${i.name} (R$ ${(i.unit_price_cents / 100).toFixed(2)} cada)`);
  return `[Contexto atual da ${menu.table.label}]
Conta da mesa até agora: ${tabLines.length ? tabLines.join("; ") : "nenhum pedido ainda"}.
Carrinho (ainda não enviado): ${cartLines.length ? cartLines.join("; ") : "vazio"}.`;
}

export function runSplit(
  input: Record<string, unknown>,
  menu: MenuData,
  tab: TabData,
  cart: { product_id: string; quantity: number }[],
): SplitResult {
  const byId = new Map(menu.products.map((p) => [p.id, p]));
  const items: SplitItem[] = tab.items.length
    ? tab.items.map((i) => ({ ...i }))
    : cart.flatMap((l) => {
        const p = byId.get(l.product_id);
        return p ? [{ name: p.name, unit_price_cents: p.price_cents, quantity: l.quantity }] : [];
      });
  if (!items.length) throw new Error("A mesa ainda não tem pedidos nem itens no carrinho.");
  const fee = input.incluir_servico === false ? 0 : menu.restaurant.service_fee_pct;

  if (input.modo === "por_consumo") {
    const nomes = Array.isArray(input.nomes) ? (input.nomes as unknown[]).map(String).slice(0, 30) : [];
    const consumo = Array.isArray(input.consumo) ? (input.consumo as { item?: unknown; pessoas?: unknown }[]) : [];
    const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
    // expande por unidade para permitir "uma cerveja para cada"
    const assigned = items.map((it) => {
      const match = consumo.find((c) => typeof c.item === "string" && norm(it.name).includes(norm(c.item as string)));
      const people = match && Array.isArray(match.pessoas) ? (match.pessoas as unknown[]).map(String) : [];
      return { ...it, people };
    });
    const allNames = nomes.length ? nomes : [...new Set(assigned.flatMap((a) => a.people))];
    return splitByConsumption(assigned, allNames, fee);
  }
  const pessoas = Number(input.pessoas);
  if (!Number.isInteger(pessoas) || pessoas < 1) throw new Error("Informe para quantas pessoas dividir.");
  return splitEqually(items.reduce((a, i) => a + i.unit_price_cents * i.quantity, 0), pessoas, fee);
}

/** Uma rodada de conversa: chama o Claude, executa ferramentas e devolve a resposta final. */
export async function converse(
  client: Pick<Anthropic, "beta">,
  menu: MenuData,
  tab: TabData,
  cart: { product_id: string; quantity: number }[],
  history: ChatInput[],
  model = MODEL,
): Promise<AssistantResult> {
  const available = new Set(menu.products.filter((p) => p.available).map((p) => p.id));
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
  // contexto volátil (conta/carrinho) vai como mensagem de sistema no meio da conversa,
  // depois do prefixo em cache (regras + cardápio)
  messages.push({ role: "system", content: contextNote(menu, tab, cart) });

  const system = buildSystem(menu);
  const result: AssistantResult = { reply: "", suggested_product_ids: [], split: null, usage: { input_tokens: 0, output_tokens: 0 } };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const res = await client.beta.messages.create({
      model,
      max_tokens: 2048,
      system,
      tools: TOOLS,
      messages,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    result.usage.input_tokens += res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
    result.usage.output_tokens += res.usage.output_tokens;

    if (res.stop_reason === "refusal") {
      result.reply = "Não consigo ajudar com isso. Posso te ajudar a escolher um prato ou dividir a conta?";
      return result;
    }

    const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("").trim();
    if (text) result.reply = text;

    const toolUses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (res.stop_reason !== "tool_use" || toolUses.length === 0) break;

    messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
    const toolResults: Anthropic.Beta.BetaToolResultBlockParam[] = toolUses.map((tu) => {
      const input = (tu.input ?? {}) as Record<string, unknown>;
      try {
        if (tu.name === "sugerir_pratos") {
          const ids = (Array.isArray(input.product_ids) ? input.product_ids : []).map(String).filter((id) => available.has(id)).slice(0, 4);
          result.suggested_product_ids = [...new Set([...result.suggested_product_ids, ...ids])].slice(0, 4);
          return { type: "tool_result", tool_use_id: tu.id, content: ids.length ? `Cartões exibidos: ${ids.length}.` : "Nenhum id válido/disponível.", is_error: ids.length === 0 };
        }
        if (tu.name === "dividir_conta") {
          const split = runSplit(input, menu, tab, cart);
          result.split = split;
          const resumo = split.people.map((p) => `${p.name}: R$ ${(p.total_cents / 100).toFixed(2)}`).join("; ");
          return { type: "tool_result", tool_use_id: tu.id, content: `Total R$ ${(split.total_cents / 100).toFixed(2)} (serviço R$ ${(split.service_fee_cents / 100).toFixed(2)}). ${resumo}` };
        }
        return { type: "tool_result", tool_use_id: tu.id, content: "Ferramenta desconhecida.", is_error: true };
      } catch (e) {
        return { type: "tool_result", tool_use_id: tu.id, content: e instanceof Error ? e.message : "Erro", is_error: true };
      }
    });
    messages.push({ role: "user", content: toolResults });
  }

  if (!result.reply) result.reply = result.split ? "Prontinho, veja a divisão abaixo." : "Veja estas opções:";
  return result;
}
