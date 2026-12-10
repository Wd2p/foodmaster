import { Mail, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { friendlyError } from "@/data/api";
import type { Member, Role } from "@/data/types";
import { api } from "@/lib/api";
import { useRestaurant } from "../AdminLayout";

export const ROLE_LABEL: Record<Role, string> = { owner: "Dono", manager: "Gerente", cashier: "Caixa", waiter: "Garçom", kitchen: "Cozinha" };
const ROLE_HINT: Record<Role, string> = {
  owner: "Tudo, inclusive dar acesso de dono",
  manager: "Tudo, menos mexer em donos",
  cashier: "Mesas, contas, pedidos, entregas e painel de vendas",
  waiter: "Mesas e pedidos",
  kitchen: "Só a tela da cozinha",
};
const ROLES: Role[] = ["kitchen", "waiter", "cashier", "manager", "owner"];

// Quem entra no sistema com e-mail e senha (painel, cozinha, caixa).
export function MembersSection() {
  const r = useRestaurant();
  const [list, setList] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("kitchen");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.listMembers(r.id).then(setList).catch((e) => setMsg(friendlyError(e))), [r.id]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try { await fn(); await load(); setMsg(ok ?? null); } catch (e) { setMsg(friendlyError(e)); }
    setBusy(false);
  }

  return (
    <section className="panel p-5">
      <h2 className="font-display text-lg font-semibold">Acessos ao sistema</h2>
      <p className="text-xs text-muted-foreground">Pessoas que entram com e-mail e senha. O computador da cozinha usa um acesso "Cozinha".</p>
      <ul className="mt-4 divide-y divide-border">
        {list.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-2.5">
            <span className="min-w-48 flex-1 truncate text-sm">{m.email}</span>
            <select className="input w-36 py-1 text-sm" value={m.role} aria-label={`Função de ${m.email}`} disabled={busy}
              onChange={(e) => void run(() => api.setMemberRole(r.id, m.user_id, e.target.value as Role))}>
              {ROLES.map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}
            </select>
            <button className="btn btn-ghost px-2.5 py-1" aria-label={`Remover acesso de ${m.email}`} disabled={busy}
              onClick={() => confirm(`Remover o acesso de ${m.email}?`) && void run(() => api.removeMember(r.id, m.user_id))}><Trash2 size={14} /></button>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => {
        e.preventDefault();
        if (email.trim()) void run(async () => {
          const res = await api.inviteMember(r.id, email.trim(), role);
          setEmail("");
          setMsg(res.invited ? `Convite enviado para ${email.trim()}.` : `Acesso de ${email.trim()} atualizado.`);
        }).then(() => undefined);
      }}>
        <input className="input min-w-56 flex-1" type="email" placeholder="email@restaurante.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <select className="input w-36" value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Função">
          {ROLES.map((x) => <option key={x} value={x}>{ROLE_LABEL[x]}</option>)}
        </select>
        <button className="btn btn-dark" disabled={busy || !email.trim()}><Mail size={16} /> Convidar</button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">{ROLE_HINT[role]}.</p>
      {msg && <p className="mt-2 text-sm" role="status">{msg}</p>}
    </section>
  );
}
