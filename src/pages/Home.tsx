import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { api } from "@/lib/api";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 p-8 text-center">
      <Logo />
      <div>
        <p className="kicker">Cardápio digital inteligente</p>
        <h1 className="mt-2 font-display text-4xl font-black uppercase">Food Master</h1>
        <p className="mx-auto mt-3 max-w-sm text-muted-foreground">Pedido pelo celular, status em tempo real, assistente com IA e painel de desempenho por canal.</p>
      </div>
      <div className="flex flex-wrap justify-center gap-3">
        {api.mode === "demo" && <Link to="/m/demo" className="btn btn-primary">Ver cardápio (Mesa 1)</Link>}
        <Link to="/admin" className="btn btn-outline">Painel do restaurante</Link>
      </div>
    </div>
  );
}
