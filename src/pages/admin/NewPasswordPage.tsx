import { ArrowRight, Loader2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { friendlyError } from "@/data/api";
import { api } from "@/lib/api";
import { AuthShell, FormError, PasswordInput } from "./LoginPage";

// Aberta pelo link do e-mail (convite ou "esqueci minha senha"): o Supabase já entra com a sessão do link.
export default function NewPasswordPage() {
  const nav = useNavigate();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return setErr("Use pelo menos 8 caracteres.");
    if (pw !== pw2) return setErr("As senhas não conferem.");
    setBusy(true); setErr(null);
    try { await api.updatePassword(pw); nav("/admin"); } catch (x) { setErr(friendlyError(x)); }
    setBusy(false);
  }

  return (
    <AuthShell title="Criar senha" subtitle="Defina a senha que você vai usar para entrar no Food Master.">
      <form onSubmit={submit} className="space-y-5">
        <div><label htmlFor="pw" className="field-label">Nova senha</label><div className="mt-2"><PasswordInput id="pw" value={pw} onChange={setPw} autoComplete="new-password" /></div></div>
        <div><label htmlFor="pw2" className="field-label">Repita a senha</label><div className="mt-2"><PasswordInput id="pw2" value={pw2} onChange={setPw2} autoComplete="new-password" /></div></div>
        {err && <FormError error={err} />}
        <button className="btn btn-primary h-[52px] w-full text-[15px]" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />}Salvar e entrar <ArrowRight size={16} /></button>
      </form>
    </AuthShell>
  );
}
