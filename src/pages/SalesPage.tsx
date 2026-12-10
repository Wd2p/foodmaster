import {
  ArrowRight, BarChart3, Bell, Bike, Bot, Check, ChefHat, ChevronDown, Clock, LayoutGrid, Loader2, Megaphone, MessageSquareText,
  PlayCircle, Printer, QrCode, Receipt, ScrollText, ShieldCheck, Smartphone, Sparkles, Users,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/Logo";
import { friendlyError } from "@/data/api";
import { api } from "@/lib/api";
import { captureTracking, getTracking } from "@/lib/tracking";

// Página de vendas do Food Master (estrutura inspirada nas páginas de cardápio digital do mercado:
// hero com prova visual, pilares, recursos com telas reais, como funciona, planos, dúvidas e contato).
const DEMO_URL = api.mode === "demo" ? "/m/demo" : (import.meta.env.VITE_DEMO_MENU_URL as string | undefined);

export default function SalesPage() {
  useEffect(() => {
    captureTracking();
    document.title = "Food Master — cardápio digital com vídeo, IA e gestão para restaurantes";
  }, []);
  return (
    <div className="bg-background text-foreground">
      <Header />
      <Hero />
      <Pillars />
      <Features />
      <Traffic />
      <HowItWorks />
      <Grid />
      <Plans />
      <Faq />
      <Contact />
      <Footer />
    </div>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const links = [["#recursos", "Recursos"], ["#como-funciona", "Como funciona"], ["#planos", "Planos"], ["#duvidas", "Dúvidas"]];
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:gap-6">
        <a href="#topo" aria-label="Início" className="shrink-0 whitespace-nowrap"><Logo /></a>
        <nav className="ml-6 hidden gap-6 text-sm text-muted-foreground lg:flex">
          {links.map(([h, l]) => <a key={h} href={h} className="hover:text-foreground">{l}</a>)}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <Link to="/admin/login" className="hidden px-3 text-sm font-medium text-muted-foreground hover:text-foreground sm:block">Entrar</Link>
          <a href="#contato" className="btn btn-primary h-10 whitespace-nowrap text-sm"><span className="sm:hidden">Demonstração</span><span className="hidden sm:inline">Agendar demonstração</span></a>
          <button className="btn btn-ghost h-10 px-3 lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((x) => !x)}><ChevronDown size={18} className={open ? "rotate-180" : ""} /></button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-border px-5 py-3 lg:hidden">
          {[...links, ["/admin/login", "Entrar"]].map(([h, l]) => <a key={h} href={h} onClick={() => setOpen(false)} className="block py-2 text-sm">{l}</a>)}
        </nav>
      )}
    </header>
  );
}

function Phone({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-[2.4rem] border-[9px] border-[#121110] bg-[#121110] shadow-[0_30px_60px_-20px_rgb(18_17_16/0.35)] ${className}`}>
      <img src={src} alt={alt} className="block aspect-[390/844] w-full rounded-[1.7rem] object-cover object-top" loading="lazy" />
    </div>
  );
}
function Browser({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_60px_-24px_rgb(18_17_16/0.28)] ${className}`}>
      <div className="flex items-center gap-1.5 border-b border-border bg-muted px-4 py-2.5" aria-hidden="true">
        <span className="size-2.5 rounded-full bg-[#e4ded7]" /><span className="size-2.5 rounded-full bg-[#e4ded7]" /><span className="size-2.5 rounded-full bg-[#e4ded7]" />
      </div>
      <img src={src} alt={alt} className="block aspect-[16/10] w-full object-cover object-top" loading="lazy" />
    </div>
  );
}
function Float({ icon, title, text, className = "" }: { icon: ReactNode; title: string; text: string; className?: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-border bg-surface/95 px-4 py-3 shadow-[0_12px_30px_-12px_rgb(18_17_16/0.25)] backdrop-blur ${className}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-primary-ink">{icon}</span>
      <div><p className="text-sm font-semibold leading-tight">{title}</p><p className="text-xs text-muted-foreground">{text}</p></div>
    </div>
  );
}

function Hero() {
  return (
    <section id="topo" className="relative overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: "radial-gradient(ellipse at 70% 30%, transparent 0%, #ffffff 70%), linear-gradient(#efebe6 1px, transparent 1px), linear-gradient(90deg, #efebe6 1px, transparent 1px)", backgroundSize: "100% 100%, 64px 64px, 64px 64px" }} />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium">
            <Sparkles size={14} className="text-primary-ink" /> Cardápio digital + gestão para restaurantes
          </span>
          <h1 className="mt-6 font-display text-[42px] font-semibold leading-[1.02] sm:text-6xl">
            O cardápio que <span className="text-primary-ink">dá fome</span>, recomenda e vende.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Seu cliente vê o vídeo do prato, pede pelo celular e acompanha o preparo. Você controla salão, cozinha e entregas numa tela só,
            e sabe quanto cada campanha vendeu.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#contato" className="btn btn-primary h-12 px-6 text-[15px]">Quero uma demonstração <ArrowRight size={16} /></a>
            {DEMO_URL && <a href={DEMO_URL} className="btn btn-outline h-12 px-6 text-[15px]"><PlayCircle size={16} /> Ver cardápio de exemplo</a>}
          </div>
          <ul className="mt-8 grid gap-2 text-sm text-muted-foreground sm:grid-cols-3">
            {["Sem app para baixar", "Vídeo de cada prato", "IA que divide a conta"].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check size={16} className="text-primary-ink" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="relative mx-auto h-[560px] w-full max-w-[480px]">
          <Phone src="/landing/produto.webp" alt="Prato aberto no cardápio com vídeo e ingredientes" className="absolute left-0 top-10 w-[58%] -rotate-3" />
          <Phone src="/landing/cardapio.webp" alt="Cardápio digital no celular" className="absolute right-0 top-0 w-[58%] rotate-2" />
          <Float icon={<Bell size={18} />} title="Pedido #011 · Mesa 1" text="Chegou na cozinha agora" className="absolute -left-2 bottom-16 sm:-left-6" />
          <Float icon={<ChefHat size={18} />} title="Em preparo" text="O cliente acompanha no celular" className="absolute -right-2 bottom-2 sm:-right-4" />
        </div>
      </div>
    </section>
  );
}

function SectionTitle({ kicker, title, text, center }: { kicker: string; title: string; text?: string; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <p className="kicker">{kicker}</p>
      <h2 className="mt-3 font-display text-4xl font-semibold leading-[1.08] sm:text-[44px]">{title}</h2>
      {text && <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{text}</p>}
    </div>
  );
}

function Pillars() {
  const items = [
    { icon: Megaphone, title: "Vender mais", text: "Vídeo dos pratos, assistente com IA que recomenda e combos sugeridos. Cada pedido volta para as suas campanhas." },
    { icon: ChefHat, title: "Operar sem atrito", text: "Pedido cai na cozinha e na impressora, mesas e contas organizadas, entregadores no mapa." },
    { icon: BarChart3, title: "Decidir com números", text: "Vendas por dia e por canal (salão, iFood, 99Food), comissão do garçom e pratos campeões do mês." },
  ];
  return (
    <section className="border-y border-border bg-muted/60">
      <div className="mx-auto max-w-6xl px-5 py-20">
        <SectionTitle center kicker="Uma solução, três frentes" title="Tudo que o restaurante precisa, num só lugar" />
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {items.map(({ icon: Icon, title, text }) => (
            <div key={title} className="panel p-7">
              <span className="grid size-11 place-items-center rounded-xl bg-foreground text-background"><Icon size={20} /></span>
              <h3 className="mt-5 font-display text-2xl font-semibold">{title}</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Feature({ kicker, title, text, bullets, visual, flip }: { kicker: string; title: string; text: string; bullets: string[]; visual: ReactNode; flip?: boolean }) {
  return (
    <div className="grid items-center gap-12 lg:grid-cols-2">
      <div className={flip ? "lg:order-2" : ""}>
        <SectionTitle kicker={kicker} title={title} text={text} />
        <ul className="mt-6 space-y-3">
          {bullets.map((b) => <li key={b} className="flex gap-3"><Check size={18} className="mt-0.5 shrink-0 text-primary-ink" /><span>{b}</span></li>)}
        </ul>
      </div>
      <div className={flip ? "lg:order-1" : ""}>{visual}</div>
    </div>
  );
}

function Features() {
  return (
    <section id="recursos" className="mx-auto max-w-6xl space-y-28 px-5 py-24">
      <Feature kicker="Cardápio digital" title="Um cardápio que dá fome antes do pedido"
        text="O cliente lê o QR Code da mesa ou toca no link do anúncio e navega pelas abas. Ao tocar no prato, vê o vídeo, os ingredientes e o tempo de preparo."
        bullets={["Fotos e vídeos de cada prato, cadastrados no painel", "Pedido direto do celular, sem baixar aplicativo", "Status em tempo real: recebido, em preparo, pronto"]}
        visual={<div className="relative mx-auto flex max-w-md justify-center gap-5"><Phone src="/landing/cardapio.webp" alt="Cardápio por categorias" className="w-1/2" /><Phone src="/landing/status.webp" alt="Status do pedido em tempo real" className="mt-12 w-1/2" /></div>} />
      <Feature flip kicker="Assistente com IA" title="Um garçom digital que conhece o cardápio inteiro"
        text="Feito com Claude, a IA da Anthropic. Ela entende o que o cliente gosta e responde na hora."
        bullets={["Recomenda pratos pelo gosto, restrição ou fome da mesa", "Explica o que vai em cada prato e quanto tempo demora", "Divide a conta entre as pessoas da mesa, com a taxa de serviço"]}
        visual={<div className="mx-auto max-w-[260px]"><Phone src="/landing/assistente.webp" alt="Assistente dividindo a conta da mesa" /></div>} />
      <Feature kicker="Cozinha" title="A cozinha em esteira, o cliente acompanhando"
        text="Uma tela só para a cozinha: pedidos em aberto, em produção e prontos. Cada toque atualiza o celular do cliente."
        bullets={["Som e destaque quando chega pedido novo", "Cronômetro por pedido comparado ao tempo de preparo", "Comandas impressas por setor: cozinha, bar e caixa"]}
        visual={<Browser src="/landing/cozinha.webp" alt="Tela da cozinha com pedidos em aberto, em produção e prontos" />} />
      <Feature flip kicker="Salão" title="Mesas e contas sem caderninho"
        text="Veja quais mesas estão abertas, quanto cada uma está consumindo e feche a conta com a forma de pagamento."
        bullets={["Itens, observações e total com serviço por mesa", "Pré-conta impressa e valor por pessoa", "Comissão do garçom calculada sozinha"]}
        visual={<Browser src="/landing/mesas.webp" alt="Visão das mesas abertas e livres" />} />
      <Feature kicker="Entregas" title="Seus entregadores no mapa, ao vivo"
        text="Acompanhe dois, três ou mais entregadores ao mesmo tempo. O cliente recebe um link para ver o pedido chegando."
        bullets={["App do entregador pelo navegador, com rota e botão de ligar", "Distância e chegada estimada de cada entrega", "Link de rastreio pelo WhatsApp para o cliente"]}
        visual={<div className="relative"><Browser src="/landing/entregas.webp" alt="Mapa com entregadores em rota" /><Phone src="/landing/rastreio.webp" alt="Cliente acompanhando a entrega" className="absolute -bottom-10 -right-2 w-[30%] sm:-right-6" /></div>} />
      <Feature flip kicker="Painel" title="Quanto vendeu hoje, em cada canal"
        text="Salão, iFood e 99Food lado a lado, dia a dia. Sem planilha."
        bullets={["Desempenho diário por canal", "Comissão de cada garçom no período", "Pratos que mais saíram no mês"]}
        visual={<Browser src="/landing/painel.webp" alt="Painel de vendas por canal" />} />
    </section>
  );
}

function Traffic() {
  const items = [
    { icon: Megaphone, title: "Pixel e API de Conversões", text: "Visualizou o prato, adicionou, pediu: os eventos vão para a Meta pelo navegador e pelo servidor." },
    { icon: Receipt, title: "A venda volta para o anúncio", text: "Cada pedido guarda a origem (UTM). Você vê qual campanha encheu a mesa." },
    { icon: BarChart3, title: "Otimização por venda", text: "Com a compra confirmada, a campanha aprende a buscar quem pede, não só quem clica." },
  ];
  return (
    <section className="bg-[#121110] text-white">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-24 lg:grid-cols-[1fr_1.1fr] lg:items-center">
        <div>
          <p className="kicker !text-[#ff8a3d]">O diferencial</p>
          <h2 className="mt-3 font-display text-4xl font-semibold leading-[1.08] sm:text-[44px]">Feito por quem faz tráfego pago para restaurantes</h2>
          <p className="mt-4 text-lg leading-relaxed text-white/70">
            O Food Master nasceu na Food Scalle, agência especializada em food service. O cardápio já vem pronto para as campanhas:
            o anúncio leva para o prato, e o pedido volta como venda.
          </p>
          <a href="#contato" className="btn btn-primary mt-8 h-12 px-6">Quero vender mais pelo anúncio <ArrowRight size={16} /></a>
        </div>
        <div className="grid gap-3">
          {items.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground"><Icon size={18} /></span>
              <div><h3 className="font-semibold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-white/65">{text}</p></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { n: "1", title: "Montamos seu cardápio", text: "Categorias, pratos, fotos, vídeos e tempos de preparo. Você revisa e aprova." },
    { n: "2", title: "QR nas mesas e link nos anúncios", text: "Cada mesa ganha seu QR Code. O mesmo cardápio vai para Instagram, WhatsApp e campanhas." },
    { n: "3", title: "Pedidos caindo, tudo medido", text: "Cozinha recebe, cliente acompanha, entregas no mapa e números no painel." },
  ];
  return (
    <section id="como-funciona" className="mx-auto max-w-6xl px-5 py-24">
      <SectionTitle center kicker="Como funciona" title="Do QR Code ao pedido entregue" />
      <ol className="mt-14 grid gap-4 md:grid-cols-3">
        {steps.map((s) => (
          <li key={s.n} className="panel relative p-7">
            <span className="font-display text-5xl font-semibold text-primary-ink">{s.n}</span>
            <h3 className="mt-4 font-display text-2xl font-semibold">{s.title}</h3>
            <p className="mt-2 leading-relaxed text-muted-foreground">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Grid() {
  const all: [typeof QrCode, string][] = [
    [QrCode, "QR Code por mesa"], [PlayCircle, "Vídeo de cada prato"], [Bot, "Assistente com IA"], [Smartphone, "Pedido pelo celular"],
    [Bell, "Status em tempo real"], [ChefHat, "Tela da cozinha"], [Printer, "Impressão por setor"], [LayoutGrid, "Mesas e contas"],
    [Bike, "Entregas ao vivo"], [BarChart3, "Painel por canal"], [Users, "Comissão do garçom"], [ScrollText, "Cardápio editável"],
    [Megaphone, "Pixel + API de Conversões"], [Clock, "Tempo de preparo"], [MessageSquareText, "Rastreio por WhatsApp"], [ShieldCheck, "Dados protegidos (LGPD)"],
  ];
  return (
    <section className="border-y border-border bg-muted/60">
      <div className="mx-auto max-w-6xl px-5 py-20">
        <SectionTitle center kicker="Funcionalidades" title="Tudo incluso, sem gambiarra" />
        <div className="mt-12 grid grid-cols-2 gap-3 md:grid-cols-4">
          {all.map(([Icon, label]) => (
            <div key={label} className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-4 text-sm font-medium">
              <Icon size={18} className="shrink-0 text-primary-ink" />{label}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Plans() {
  const plans = [
    { name: "Salão", text: "Para restaurantes com atendimento nas mesas.", items: ["Cardápio com vídeo e QR por mesa", "Assistente com IA", "Tela da cozinha e impressão", "Mesas, contas e comissão", "Painel de vendas"] },
    { name: "Completo", text: "Salão, delivery próprio e campanhas no mesmo sistema.", highlight: true, items: ["Tudo do plano Salão", "Entregas com mapa ao vivo", "App do entregador e rastreio", "Pixel + API de Conversões e UTM", "Vendas do iFood e 99Food no painel"] },
    { name: "Delivery", text: "Para quem vende principalmente por entrega.", items: ["Cardápio com vídeo", "Tela da cozinha e impressão", "Entregas com mapa ao vivo", "Rastreio pelo WhatsApp", "Painel por canal"] },
  ];
  return (
    <section id="planos" className="mx-auto max-w-6xl px-5 py-24">
      <SectionTitle center kicker="Planos" title="Escolha o formato do seu restaurante" text="Valores sob proposta, conforme o tamanho da operação. A implantação do cardápio está inclusa." />
      <div className="mt-14 grid gap-4 lg:grid-cols-3">
        {plans.map((p) => (
          <div key={p.name} className={`relative flex flex-col rounded-3xl border p-7 ${p.highlight ? "border-foreground bg-foreground text-background lg:-my-3 lg:py-10" : "border-border bg-surface"}`}>
            {p.highlight && <span className="absolute -top-3 left-7 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">Recomendado</span>}
            <h3 className="font-display text-3xl font-semibold">{p.name}</h3>
            <p className={`mt-2 text-sm ${p.highlight ? "text-background/70" : "text-muted-foreground"}`}>{p.text}</p>
            <ul className="mt-6 flex-1 space-y-3 text-sm">
              {p.items.map((i) => <li key={i} className="flex gap-2.5"><Check size={16} className={`mt-0.5 shrink-0 ${p.highlight ? "text-primary" : "text-primary-ink"}`} />{i}</li>)}
            </ul>
            <a href="#contato" className={`btn mt-8 h-12 ${p.highlight ? "btn-primary" : "btn-outline"}`}>Pedir proposta</a>
          </div>
        ))}
      </div>
    </section>
  );
}

function Faq() {
  const qs = [
    ["O cliente precisa baixar algum aplicativo?", "Não. O cardápio abre no navegador do celular pelo QR Code da mesa ou por um link (Instagram, WhatsApp, anúncios)."],
    ["Funciona junto com o iFood e o 99Food?", "Sim. As vendas dessas plataformas entram no painel ao lado das vendas do salão, para você ver o resultado por canal. Hoje elas entram por lançamento ou planilha; a integração automática está no nosso roteiro."],
    ["Preciso trocar minhas impressoras?", "Na maioria dos casos, não. Funciona com impressoras térmicas de rede (cozinha, bar e caixa) usando um pequeno programa instalado num computador do restaurante."],
    ["O pagamento é feito pelo aplicativo?", "Não. O pedido é feito pelo celular e o pagamento continua no caixa ou com o garçom, como você já faz."],
    ["Como a IA sabe o que recomendar?", "Ela usa só o seu cardápio cadastrado: ingredientes, tempo de preparo, alergênicos e destaques. Não inventa pratos nem preços."],
    ["E os dados dos meus clientes?", "Ficam protegidos e separados por restaurante, seguindo a LGPD. A localização do entregador só é registrada durante o turno e o histórico é apagado automaticamente."],
  ];
  return (
    <section id="duvidas" className="border-t border-border bg-muted/60">
      <div className="mx-auto max-w-3xl px-5 py-24">
        <SectionTitle center kicker="Dúvidas" title="Perguntas frequentes" />
        <div className="mt-12 divide-y divide-border rounded-3xl border border-border bg-surface">
          {qs.map(([q, a]) => (
            <details key={q} className="group px-6 py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {q}<ChevronDown size={18} className="shrink-0 transition group-open:rotate-180" />
              </summary>
              <p className="mt-3 leading-relaxed text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

const SEGMENTS = ["Restaurante", "Hamburgueria", "Pizzaria", "Bar / gastrobar", "Japonês", "Cafeteria / padaria", "Açaí / sorveteria", "Outro"];
const VOLUME = ["Até 300", "300 a 1.000", "1.000 a 3.000", "Mais de 3.000"];

function Contact() {
  const [f, setF] = useState({ name: "", whatsapp: "", email: "", restaurant: "", city: "", segment: "", monthly_orders: "", consent: false });
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending"); setErr(null);
    try {
      const t = getTracking() as unknown as Record<string, unknown>;
      const utm = Object.fromEntries(Object.entries(t).filter(([k, v]) => /^(utm_|fbclid|gclid)/.test(k) && typeof v === "string")) as Record<string, string>;
      await api.submitLead({ ...f, utm });
      setState("done");
    } catch (x) { setErr(friendlyError(x)); setState("idle"); }
  }

  return (
    <section id="contato" className="mx-auto max-w-6xl px-5 py-24">
      <div className="grid gap-10 overflow-hidden rounded-[2rem] border border-border bg-surface p-6 sm:p-10 lg:grid-cols-[1fr_1.1fr] lg:p-14">
        <div>
          <p className="kicker">Demonstração</p>
          <h2 className="mt-3 font-display text-4xl font-semibold leading-[1.08] sm:text-[44px]">Veja o Food Master com o cardápio do seu restaurante</h2>
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">Deixe seus dados e um especialista da Food Scalle chama você no WhatsApp para mostrar o sistema e montar a proposta.</p>
          <ul className="mt-8 space-y-3 text-sm">
            {["Demonstração ao vivo, sem compromisso", "Proposta conforme o tamanho da operação", "Implantação do cardápio inclusa"].map((t) => (
              <li key={t} className="flex gap-2.5"><Check size={16} className="mt-0.5 text-primary-ink" />{t}</li>
            ))}
          </ul>
        </div>
        {state === "done" ? (
          <div className="grid place-items-center rounded-2xl bg-muted p-10 text-center">
            <div>
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-foreground text-background"><Check size={26} /></span>
              <h3 className="mt-5 font-display text-2xl font-semibold">Recebemos seus dados</h3>
              <p className="mt-2 text-muted-foreground">Em breve chamamos você no WhatsApp {f.whatsapp}.</p>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className="field-label">Seu nome</span><input className="input mt-1.5 h-12" required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set("name")} /></label>
            <label><span className="field-label">WhatsApp</span><input className="input mt-1.5 h-12" required inputMode="tel" autoComplete="tel" placeholder="(62) 99999-0000" value={f.whatsapp} onChange={set("whatsapp")} /></label>
            <label><span className="field-label">E-mail (opcional)</span><input className="input mt-1.5 h-12" type="email" autoComplete="email" value={f.email} onChange={set("email")} /></label>
            <label><span className="field-label">Restaurante</span><input className="input mt-1.5 h-12" required minLength={2} maxLength={100} value={f.restaurant} onChange={set("restaurant")} /></label>
            <label><span className="field-label">Cidade</span><input className="input mt-1.5 h-12" maxLength={80} autoComplete="address-level2" value={f.city} onChange={set("city")} /></label>
            <label><span className="field-label">Segmento</span>
              <select className="input mt-1.5 h-12" value={f.segment} onChange={set("segment")}><option value="">Selecione</option>{SEGMENTS.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label><span className="field-label">Pedidos por mês</span>
              <select className="input mt-1.5 h-12" value={f.monthly_orders} onChange={set("monthly_orders")}><option value="">Selecione</option>{VOLUME.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground sm:col-span-2">
              <input type="checkbox" className="mt-0.5" checked={f.consent} onChange={set("consent")} required />
              Autorizo a Food Scalle a entrar em contato pelo WhatsApp e e-mail sobre o Food Master. Meus dados não serão compartilhados com terceiros.
            </label>
            {err && <p className="text-sm text-destructive sm:col-span-2" role="alert">{err}</p>}
            <button className="btn btn-primary h-12 text-[15px] sm:col-span-2" disabled={state === "sending"}>
              {state === "sending" && <Loader2 size={16} className="animate-spin" />}Quero uma demonstração <ArrowRight size={16} />
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
        <Logo />
        <p className="font-mono text-[11px] tracking-[.04em] text-muted-foreground">UM PRODUTO FOOD SCALLE · EAR COMPANY · CNPJ 51.631.023/0001-35 · GOIÂNIA - GO</p>
        <Link to="/admin/login" className="text-sm font-medium text-muted-foreground hover:text-foreground">Entrar no painel</Link>
      </div>
    </footer>
  );
}
