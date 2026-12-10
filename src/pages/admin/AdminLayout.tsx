import { BarChart3, Bike, ChefHat, LayoutGrid, LogOut, ScrollText, Settings, Truck } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { Spinner } from "@/components/Spinner";
import type { MyRestaurant, Role } from "@/data/types";
import { api } from "@/lib/api";
import { resetDemo } from "@/data/demoApi";

const Ctx = createContext<MyRestaurant | null>(null);
export const useRestaurant = () => {
  const r = useContext(Ctx);
  if (!r) throw new Error("Sem restaurante");
  return r;
};

const NAV: { to: string; label: string; icon: typeof BarChart3; roles: Role[] }[] = [
  { to: "/admin/painel", label: "Painel", icon: BarChart3, roles: ["owner", "manager", "cashier"] },
  { to: "/admin/mesas", label: "Mesas", icon: LayoutGrid, roles: ["owner", "manager", "cashier", "waiter"] },
  { to: "/admin/pedidos", label: "Pedidos", icon: ChefHat, roles: ["owner", "manager", "cashier", "waiter", "kitchen"] },
  { to: "/admin/entregas", label: "Entregas", icon: Bike, roles: ["owner", "manager", "cashier"] },
  { to: "/admin/cardapio", label: "Cardápio", icon: ScrollText, roles: ["owner", "manager"] },
  { to: "/admin/delivery", label: "iFood e 99Food", icon: Truck, roles: ["owner", "manager", "cashier"] },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings, roles: ["owner", "manager"] },
];

export default function AdminLayout() {
  const nav = useNavigate();
  const [list, setList] = useState<MyRestaurant[] | null>(null);
  const [current, setCurrent] = useState<MyRestaurant | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [isCourier, setIsCourier] = useState(false);

  useEffect(() => {
    api.currentUserEmail().then(async (e) => {
      setEmail(e);
      if (!e) return setList([]);
      const rs = await api.myRestaurants();
      if (!rs.length) setIsCourier(!!(await api.courierMe().catch(() => null))); // entregador tem login, mas não é membro
      setList(rs);
      const saved = localStorage.getItem("fm_restaurant");
      setCurrent(rs.find((r) => r.id === saved) ?? rs[0] ?? null);
    });
  }, []);

  if (list === null) return <Spinner />;
  if (!email) return <Navigate to="/admin/login" replace />;
  if (!current && isCourier) return <Navigate to="/entregador" replace />;
  if (!current) return <div className="p-10 text-center text-muted-foreground">Seu usuário ainda não está vinculado a nenhum restaurante. Fale com a agência.</div>;

  if (current.role === "kitchen") return <Navigate to="/cozinha" replace />; // cozinha usa só a tela dela
  if (current.role === "waiter") return <Navigate to="/garcom" replace />; // garçom usa o app dele
  const items = NAV.filter((n) => n.roles.includes(current.role));
  return (
    <Ctx.Provider value={current}>
      <div className="flex min-h-dvh">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-surface p-5 md:flex">
          <Logo />
          {list.length > 1 ? (
            <select className="input mt-6" value={current.id} onChange={(e) => { const r = list.find((x) => x.id === e.target.value)!; localStorage.setItem("fm_restaurant", r.id); setCurrent(r); }}>
              {list.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          ) : (
            <p className="mt-6 truncate text-sm font-semibold">{current.name}</p>
          )}
          <nav className="mt-6 space-y-1">
            {items.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? "bg-accent font-semibold text-primary-ink" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                <n.icon size={18} /> {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-auto space-y-2 pt-6 text-xs text-muted-foreground">
            <p className="truncate">{email}</p>
            {api.mode === "demo" && (
              <button className="underline" onClick={() => { resetDemo(); location.reload(); }}>Restaurar dados de demonstração</button>
            )}
            <button className="flex items-center gap-2 hover:text-foreground" onClick={async () => { await api.signOut(); nav("/admin/login"); }}>
              <LogOut size={14} /> Sair
            </button>
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          {/* navegação mobile */}
          <nav className="glass no-scrollbar sticky top-0 z-30 flex gap-1 overflow-x-auto border-b border-border p-2 md:hidden">
            {items.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium ${isActive ? "bg-accent text-primary-ink" : "text-muted-foreground"}`}>
                <n.icon size={16} /> {n.label}
              </NavLink>
            ))}
          </nav>
          {api.mode === "demo" && (
            <div className="border-b border-border bg-muted px-6 py-2 text-xs text-muted-foreground">
              Modo demonstração: dados fictícios salvos só neste navegador. Conecte o Supabase para usar de verdade.
            </div>
          )}
          <main className="mx-auto max-w-7xl p-4 md:p-10"><Outlet /></main>
        </div>
      </div>
    </Ctx.Provider>
  );
}

export function PageHeader({ kicker, title, children }: { kicker: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="kicker">{kicker}</p>
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
      </div>
      {children}
    </div>
  );
}
