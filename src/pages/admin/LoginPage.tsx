import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { friendlyError } from "@/data/api";
import { api } from "@/lib/api";

export default function LoginPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const back = params.get("voltar");
  const [email, setEmail] = useState(api.mode === "demo" ? "demo@foodmaster.app" : "");
  const [password, setPassword] = useState(api.mode === "demo" ? "demo" : "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.signIn(email.trim(), password);
      nav(back && /^\/[a-z]/.test(back) && !back.startsWith("//") ? back : "/admin");
    } catch (x) {
      setErr(friendlyError(x));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-4 p-8">
        <Logo />
        <div>
          <p className="kicker">Painel do restaurante</p>
          <h1 className="font-display text-2xl font-semibold">Entrar</h1>
        </div>
        <label className="block"><span className="field-label">E-mail</span>
          <input className="input mt-1" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block"><span className="field-label">Senha</span>
          <input className="input mt-1" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}
