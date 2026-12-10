const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const money = (cents: number) => brl.format((cents ?? 0) / 100);
export const toCents = (value: string) => Math.round(Number(value.replace(/\./g, "").replace(",", ".")) * 100) || 0;
export const centsToInput = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
export const todayLocal = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
export const daysAgoLocal = (n: number) => new Date(Date.now() - n * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
export const firstOfMonthLocal = () => todayLocal().slice(0, 8) + "01";
export const timeAgo = (iso: string) => {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
};
export const STATUS_LABEL = {
  recebido: "Recebido",
  em_preparo: "Em preparo",
  pronto: "Pronto",
  entregue: "Entregue",
  cancelado: "Cancelado",
} as const;
export const CHANNEL_LABEL = { salao: "Salão", ifood: "iFood", "99food": "99Food", outro: "Outro" } as const;
