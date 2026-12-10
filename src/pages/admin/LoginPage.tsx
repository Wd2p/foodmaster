import { AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, MailCheck, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { friendlyError } from "@/data/api";
import { api } from "@/lib/api";

// Mesma estrutura do acesso do Nexus (painel da marca + formulário), na paleta clara do Food Master.
const CHIPS = ["Mesas", "Cozinha", "Entregas ao vivo", "Cardápio com IA", "iFood e 99Food", "Campanhas Meta"];

export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-background min-[900px]:grid-cols-[1.1fr_1fr]">
      <section className="relative flex flex-col justify-between overflow-hidden border-b border-border bg-muted px-6 pb-8 pt-7 min-[900px]:border-b-0 min-[900px]:border-r min-[900px]:px-16 min-[900px]:py-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: "radial-gradient(ellipse at 30% 45%, transparent 0%, #f4f2ef 78%), linear-gradient(#e7e2dc 1px, transparent 1px), linear-gradient(90deg, #e7e2dc 1px, transparent 1px)", backgroundSize: "100% 100%, 72px 72px, 72px 72px" }} />
        <div className="relative"><Logo /></div>
        <div className="relative mt-8 min-[900px]:my-16">
          <div aria-hidden="true" className="mb-6 h-1 w-12 rounded-full bg-primary" />
          <p className="kicker mb-4">Painel do restaurante</p>
          <h1 className="max-w-[560px] font-display text-[34px] font-semibold leading-[1.04] min-[900px]:text-[60px]">
            Seu restaurante inteiro em uma tela.
          </h1>
          <p className="mt-5 max-w-[460px] text-[15px] leading-relaxed text-muted-foreground min-[900px]:mt-6 min-[900px]:text-[17px]">
            Salão, cozinha, entregas e delivery com pedidos e números em tempo real.
          </p>
          <div className="mt-8 hidden max-w-[560px] flex-wrap gap-2 min-[900px]:flex">
            {CHIPS.map((c) => <span key={c} className="rounded-full border border-border bg-surface px-3.5 py-2 text-[13px] text-foreground/80">{c}</span>)}
          </div>
        </div>
        <footer className="relative hidden font-mono text-[11px] tracking-[.04em] text-muted-foreground min-[900px]:block">
          FOOD MASTER · UM PRODUTO FOOD SCALLE · EAR COMPANY
        </footer>
      </section>
      <section className="flex items-start justify-center px-6 pb-12 pt-9 min-[900px]:items-center min-[900px]:px-10 min-[900px]:py-14">
        <div className="w-full max-w-[400px]">
          <header className="mb-8">
            <h2 className="font-display text-[32px] font-semibold">{title}</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{subtitle}</p>
          </header>
          {children}
        </div>
      </section>
    </main>
  );
}

export function FormError({ error }: { error: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-[10px] border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
      <AlertCircle className="mt-0.5 size-4 shrink-0" /><span>{error}</span>
    </div>
  );
}

export function PasswordInput({ id, value, onChange, autoComplete }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} className="input h-12 pr-12 text-[15px]" type={show ? "text" : "password"} autoComplete={autoComplete} required minLength={6} maxLength={72}
        value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => setShow((x) => !x)} aria-label={show ? "Ocultar senha" : "Mostrar senha"}
        className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground">
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export default function LoginPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const back = params.get("voltar");
  const [mode, setMode] = useState<"signin" | "forgot" | "sent">("signin");
  const [email, setEmail] = useState(api.mode === "demo" ? "demo@foodmaster.app" : "");
  const [password, setPassword] = useState(api.mode === "demo" ? "demo12" : "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      await api.signIn(email.trim(), password);
      nav(back && /^\/[a-z]/.test(back) && !back.startsWith("//") ? back : "/admin");
    } catch (x) { setErr(friendlyError(x)); }
    setBusy(false);
  }
  async function forgot(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await api.requestPasswordReset(email.trim()); setMode("sent"); } catch (x) { setErr(friendlyError(x)); }
    setBusy(false);
  }

  const back2login = (
    <button type="button" onClick={() => { setErr(null); setMode("signin"); }} className="flex items-center gap-1.5 text-[13px] font-medium text-primary-ink hover:underline">
      <ArrowLeft size={14} /> Voltar para o login
    </button>
  );

  if (mode === "sent") {
    return (
      <AuthShell title="Confira seu e-mail" subtitle={`Se ${email.trim()} tiver acesso, você vai receber um link para criar uma nova senha.`}>
        <MailCheck className="mb-6 size-10 text-primary-ink" />
        {back2login}
      </AuthShell>
    );
  }
  if (mode === "forgot") {
    return (
      <AuthShell title="Esqueci minha senha" subtitle="Informe seu e-mail e enviamos um link para criar uma nova senha.">
        <form onSubmit={forgot} className="space-y-5">
          <label className="block"><span className="field-label">E-mail</span>
            <input className="input mt-2 h-12 text-[15px]" type="email" autoComplete="email" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {err && <FormError error={err} />}
          <button className="btn btn-primary h-[52px] w-full text-[15px]" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />}Enviar link</button>
          {back2login}
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Entrar" subtitle="Use o e-mail cadastrado pelo seu restaurante.">
      <form onSubmit={signIn} className="space-y-5">
        <label className="block"><span className="field-label">E-mail</span>
          <input className="input mt-2 h-12 text-[15px]" type="email" autoComplete="email" required maxLength={255} aria-invalid={!!err}
            value={email} onChange={(e) => { setEmail(e.target.value); setErr(null); }} />
        </label>
        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="senha" className="field-label">Senha</label>
            <button type="button" onClick={() => { setErr(null); setMode("forgot"); }} className="text-[13px] font-medium text-primary-ink hover:underline">Esqueci minha senha</button>
          </div>
          <div className="mt-2"><PasswordInput id="senha" value={password} onChange={(v) => { setPassword(v); setErr(null); }} autoComplete="current-password" /></div>
        </div>
        {err && <FormError error={err} />}
        <button className="btn btn-primary mt-2 h-[52px] w-full text-[15px]" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" />}Entrar no Food Master <ArrowRight size={16} />
        </button>
      </form>
      <div className="my-7 h-px bg-border" aria-hidden="true" />
      <p className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        <span>Acesso restrito à equipe. O gerente libera novos acessos em Configurações › Equipe, e o convite chega por e-mail.</span>
      </p>
    </AuthShell>
  );
}
