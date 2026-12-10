import type { StaffOrder } from "@/data/types";

// Impressão pelo navegador (plano B quando o agente de impressão não está instalado).
// Formata para bobina térmica de 80 mm; a impressora padrão do sistema é usada.
export function printTicket(o: StaffOrder, items: StaffOrder["items"]) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Pedido ${esc(o.short_code)}</title>
<style>@page{size:80mm auto;margin:3mm}body{font-family:ui-monospace,monospace;font-size:13px;width:74mm;margin:0}
h1{font-size:22px;margin:0 0 4px}.l{display:flex;gap:6px}.n{font-size:11px;padding-left:18px}hr{border:0;border-top:1px dashed #000}</style></head>
<body><h1>#${esc(o.short_code)}</h1><div>${esc(o.table_label ?? "")}${o.customer_name ? " · " + esc(o.customer_name) : ""}</div>
<div>${new Date(o.created_at).toLocaleString("pt-BR")}</div><hr>
${items.map((i) => `<div class="l"><b>${i.quantity}x</b><span>${esc(i.name_snapshot)}</span></div>${i.notes ? `<div class="n">&gt; ${esc(i.notes)}</div>` : ""}`).join("")}
${o.notes ? `<hr><div>OBS: ${esc(o.notes)}</div>` : ""}<hr><div style="text-align:center;font-size:10px">Food Master</div>
<script>window.onload=()=>{window.print();setTimeout(()=>window.close(),300)}</script></body></html>`;
  const w = window.open("", "_blank", "width=380,height=600");
  if (!w) return alert("Permita pop-ups para imprimir.");
  w.document.write(html);
  w.document.close();
}

// Conta da mesa (pré-conta) para entregar ao cliente.
export function printBill(t: import("@/data/types").TableOverview, feePct: number) {
  if (!t.tab) return;
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const lines = t.tab.orders.filter((o) => o.status !== "cancelado").flatMap((o) => o.items);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Conta ${esc(t.label)}</title>
<style>@page{size:80mm auto;margin:3mm}body{font-family:ui-monospace,monospace;font-size:12px;width:74mm;margin:0}
h1{font-size:18px;margin:0}.r{display:flex;justify-content:space-between;gap:6px}hr{border:0;border-top:1px dashed #000}</style></head>
<body><h1>${esc(t.label)}</h1><div>${new Date().toLocaleString("pt-BR")}</div><hr>
${lines.map((i) => `<div class="r"><span>${i.quantity}x ${esc(i.name)}</span><span>${brl(i.quantity * i.unit_price_cents)}</span></div>`).join("")}
<hr><div class="r"><span>Consumo</span><span>${brl(t.tab.subtotal_cents)}</span></div>
<div class="r"><span>Serviço (${feePct}%)</span><span>${brl(t.tab.service_fee_cents)}</span></div>
<div class="r" style="font-size:15px;font-weight:bold"><span>TOTAL</span><span>${brl(t.tab.total_cents)}</span></div>
${t.tab.people_count ? `<div class="r"><span>Por pessoa (${t.tab.people_count})</span><span>${brl(Math.ceil(t.tab.total_cents / t.tab.people_count))}</span></div>` : ""}
<hr><div style="text-align:center;font-size:10px">Não é documento fiscal · Food Master</div>
<script>window.onload=()=>{window.print();setTimeout(()=>window.close(),300)}</script></body></html>`;
  const w = window.open("", "_blank", "width=380,height=600");
  if (!w) return alert("Permita pop-ups para imprimir.");
  w.document.write(html);
  w.document.close();
}
