#!/usr/bin/env node
// Food Master — agente de impressão
// Roda num computador do restaurante (mesma rede das impressoras térmicas).
// Busca os pedidos pendentes no Food Master e imprime em cada setor (ESC/POS, porta 9100).
// Sem dependências: precisa só do Node.js 18+.
//
// Uso:
//   FM_URL=https://xxxx.supabase.co FM_ANON_KEY=... FM_AGENT_TOKEN=fsp_... node agente.mjs
// Opcional: FM_INTERVAL_MS=3000  FM_CODEPAGE=ascii|wpc1252  FM_DRY_RUN=1 (mostra no terminal)

import net from "node:net";

const URL_BASE = req("FM_URL").replace(/\/$/, "");
const ANON = req("FM_ANON_KEY");
const TOKEN = req("FM_AGENT_TOKEN");
const INTERVAL = Number(process.env.FM_INTERVAL_MS || 3000);
const CODEPAGE = process.env.FM_CODEPAGE || "ascii";
const DRY = process.env.FM_DRY_RUN === "1";

function req(name) {
  const v = process.env[name];
  if (!v) { console.error(`Falta a variável ${name}.`); process.exit(1); }
  return v;
}

async function rpc(fn, body) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${fn}: HTTP ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ---------- ESC/POS ----------
const ESC = 0x1b, GS = 0x1d;
export function encodeText(s, codepage = CODEPAGE) {
  if (codepage === "wpc1252") return Buffer.from(s, "latin1");
  return Buffer.from(s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e\n]/g, "?"), "ascii");
}

export function buildTicket(payload, { width = 80, codepage = CODEPAGE } = {}) {
  const cols = width === 58 ? 32 : 48;
  const line = "-".repeat(cols) + "\n";
  const wrap = (txt, indent = "") => {
    const out = [];
    let cur = "";
    for (const word of String(txt).split(/\s+/)) {
      if ((cur + " " + word).trim().length > cols - indent.length) { out.push(indent + cur.trim()); cur = word; }
      else cur += " " + word;
    }
    if (cur.trim()) out.push(indent + cur.trim());
    return out.join("\n") + "\n";
  };
  const parts = [];
  const push = (...b) => parts.push(Buffer.from(b));
  const text = (s) => parts.push(encodeText(s, codepage));

  push(ESC, 0x40); // reset
  if (codepage === "wpc1252") push(ESC, 0x74, 16);
  push(ESC, 0x61, 1); // centro
  text(`${String(payload.sector || "").toUpperCase()}\n`);
  push(GS, 0x21, 0x11); // fonte dupla
  text(`#${payload.order_code}\n`);
  if (payload.table) text(`${payload.table}\n`);
  push(GS, 0x21, 0x00);
  push(ESC, 0x61, 0); // esquerda
  const when = payload.created_at ? new Date(payload.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
  text(wrap([when, payload.waiter && `Garcom: ${payload.waiter}`, payload.customer && `Cliente: ${payload.customer}`].filter(Boolean).join(" | ")));
  text(line);
  push(GS, 0x21, 0x01); // altura dupla para os itens
  for (const it of payload.items || []) {
    text(wrap(`${it.qty}x ${it.name}`));
    if (it.notes) { push(GS, 0x21, 0x00); text(wrap(`> ${it.notes}`, "   ")); push(GS, 0x21, 0x01); }
  }
  push(GS, 0x21, 0x00);
  if (payload.notes) { text(line); text(wrap(`OBS: ${payload.notes}`)); }
  text(line);
  push(ESC, 0x64, 4); // avança 4 linhas
  push(GS, 0x56, 0x42, 0x00); // corte parcial
  return Buffer.concat(parts);
}

export function sendToPrinter(host, port, data, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port }, () => sock.end(data));
    sock.setTimeout(timeoutMs, () => { sock.destroy(); reject(new Error(`timeout em ${host}:${port}`)); });
    sock.on("error", reject);
    sock.on("close", (hadErr) => !hadErr && resolve());
  });
}

async function handle(job) {
  const printers = (job.printers || []).filter((p) => p.connection === "network" && p.host);
  if (!printers.length) throw new Error(`nenhuma impressora de rede ativa para o setor ${job.sector}`);
  for (const p of printers) {
    const data = buildTicket(job.payload, { width: p.paper_width_mm });
    for (let c = 0; c < (p.copies || 1); c++) {
      if (DRY) console.log(`--- ${p.name} (${p.host}:${p.port}) ---\n` + data.toString("latin1").replace(/[\x00-\x09\x0b-\x1f]/g, ""));
      else await sendToPrinter(p.host, p.port || 9100, data);
    }
  }
}

let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    const { jobs } = await rpc("agent_claim_jobs", { p_token: TOKEN, p_limit: 10 });
    for (const job of jobs) {
      try {
        await handle(job);
        await rpc("agent_finish_job", { p_token: TOKEN, p_job_id: job.id, p_ok: true });
        console.log(new Date().toLocaleTimeString("pt-BR"), `impresso #${job.payload.order_code} (${job.sector})`);
      } catch (e) {
        console.error(`falhou #${job.payload?.order_code}: ${e.message}`);
        await rpc("agent_finish_job", { p_token: TOKEN, p_job_id: job.id, p_ok: false, p_error: String(e.message).slice(0, 400) }).catch(() => {});
      }
    }
  } catch (e) {
    console.error("sem conexão com o Food Master:", e.message);
  } finally {
    busy = false;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(`Agente de impressão Food Master ativo. Verificando a cada ${INTERVAL / 1000}s.${DRY ? " (modo teste)" : ""}`);
  tick();
  setInterval(tick, INTERVAL);
}
