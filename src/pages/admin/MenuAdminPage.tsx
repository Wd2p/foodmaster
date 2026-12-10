import { Film, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ProductThumb } from "@/components/ProductMedia";
import { Sheet } from "@/components/Sheet";
import { Spinner } from "@/components/Spinner";
import { friendlyError } from "@/data/api";
import type { Category, PrintSector, Product } from "@/data/types";
import { api } from "@/lib/api";
import { centsToInput, money, toCents } from "@/lib/format";
import { PageHeader, useRestaurant } from "./AdminLayout";

const MAX_IMAGE_MB = 5;
const MAX_VIDEO_MB = 50;
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export default function MenuAdminPage() {
  const r = useRestaurant();
  const [cats, setCats] = useState<Category[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  const [catFilter, setCatFilter] = useState<string>("todas");
  const [newCat, setNewCat] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([api.listCategories(r.id), api.listProducts(r.id)]);
    setCats(c);
    setProducts(p.filter((x) => x.active !== false));
  }, [r.id]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<void>) {
    setErr(null);
    try { await fn(); await load(); } catch (e) { setErr(e instanceof Error && !e.message.match(/^[A-Z_]+/) ? e.message : friendlyError(e)); }
  }

  if (!cats) return <Spinner />;
  const shown = products.filter((p) => catFilter === "todas" || p.category_id === catFilter);

  return (
    <>
      <PageHeader kicker="Cadastro" title="Cardápio">
        <button className="btn btn-primary" onClick={() => setEditing({ category_id: cats[0]?.id, available: true, featured: false, serves: 1, print_sector: "cozinha" })} disabled={!cats.length}>
          <Plus size={18} /> Novo produto
        </button>
      </PageHeader>
      {err && <p className="mb-4 text-sm text-destructive" role="alert">{err}</p>}

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <section className="panel h-fit p-4">
          <h2 className="font-display text-lg font-semibold">Categorias</h2>
          <p className="text-xs text-muted-foreground">Viram as abas do cardápio, nesta ordem.</p>
          <ul className="mt-3 space-y-1">
            <li>
              <button onClick={() => setCatFilter("todas")} className={`w-full rounded-lg px-3 py-2 text-left text-sm ${catFilter === "todas" ? "bg-accent text-primary-ink" : "hover:bg-muted"}`}>Todas</button>
            </li>
            {cats.map((c, i) => (
              <li key={c.id} className={`group flex items-center gap-1 rounded-lg ${catFilter === c.id ? "bg-accent" : "hover:bg-muted"}`}>
                <button onClick={() => setCatFilter(c.id)} className={`min-w-0 flex-1 truncate px-3 py-2 text-left text-sm ${catFilter === c.id ? "text-primary-ink" : ""} ${c.active === false ? "line-through opacity-50" : ""}`}>{c.name}</button>
                <button className="p-1 text-xs text-muted-foreground disabled:opacity-20" disabled={i === 0} aria-label="Subir" onClick={() => run(async () => {
                  const prev = cats[i - 1];
                  await api.saveCategory(r.id, { id: c.id, name: c.name, position: prev.position ?? i - 1 });
                  await api.saveCategory(r.id, { id: prev.id, name: prev.name, position: c.position ?? i });
                })}>▲</button>
                <button className="p-1 text-muted-foreground" aria-label="Renomear" onClick={() => { const n = prompt("Nome da categoria", c.name); if (n?.trim()) void run(() => api.saveCategory(r.id, { id: c.id, name: n.trim() })); }}><Pencil size={13} /></button>
                <button className="p-1 pr-2 text-muted-foreground" aria-label="Excluir" onClick={() => confirm(`Excluir a categoria ${c.name}?`) && run(() => api.deleteCategory(c.id))}><Trash2 size={13} /></button>
              </li>
            ))}
          </ul>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newCat.trim()) void run(async () => { await api.saveCategory(r.id, { name: newCat.trim(), position: cats.length + 1 }); setNewCat(""); }); }}>
            <input className="input" placeholder="Nova categoria" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
            <button className="btn btn-ghost px-3" aria-label="Adicionar categoria"><Plus size={16} /></button>
          </form>
        </section>

        <section>
          <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
            {shown.map((p) => (
              <article key={p.id} className={`panel flex gap-3 p-3 ${p.available ? "" : "opacity-60"}`}>
                <div className="relative">
                  <ProductThumb url={p.image_url} name={p.name} className="h-20 w-20 rounded-lg" />
                  {p.video_url && <Film size={14} className="absolute bottom-1 right-1 rounded bg-black/70 p-0.5 text-white" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{cats.find((c) => c.id === p.category_id)?.name} · {p.prep_time_min ?? "?"} min</p>
                  <p className="mt-1 font-mono text-sm text-primary-ink">{money(p.price_cents)}</p>
                  <div className="mt-2 flex gap-2">
                    <button className="btn btn-ghost px-2.5 py-1 text-xs" onClick={() => setEditing(p)}><Pencil size={12} /> Editar</button>
                    <button className="btn btn-outline px-2.5 py-1 text-xs" onClick={() => run(() => api.saveProduct(r.id, { ...p, available: !p.available }))}>
                      {p.available ? "Esgotar" : "Disponível"}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {shown.length === 0 && <p className="py-12 text-center text-muted-foreground">Nenhum produto nesta categoria.</p>}
        </section>
      </div>

      {editing && <ProductForm initial={editing} cats={cats} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />}
    </>
  );
}

function ProductForm({ initial, cats, onClose, onSaved }: { initial: Partial<Product>; cats: Category[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const r = useRestaurant();
  const [f, setF] = useState({
    name: initial.name ?? "",
    description: initial.description ?? "",
    category_id: initial.category_id ?? cats[0]?.id ?? "",
    price: initial.price_cents != null ? centsToInput(initial.price_cents) : "",
    prep: initial.prep_time_min?.toString() ?? "",
    serves: initial.serves?.toString() ?? "1",
    ingredients: (initial.ingredients ?? []).join(", "),
    allergens: (initial.allergens ?? []).join(", "),
    tags: (initial.tags ?? []).join(", "),
    image_url: initial.image_url ?? null,
    video_url: initial.video_url ?? null,
    featured: initial.featured ?? false,
    available: initial.available ?? true,
    print_sector: (initial.print_sector ?? "cozinha") as PrintSector,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  async function upload(file: File, kind: "image" | "video") {
    const limit = (kind === "image" ? MAX_IMAGE_MB : MAX_VIDEO_MB) * 1024 * 1024;
    if (!file.type.startsWith(kind + "/")) return setErr(`Envie um arquivo de ${kind === "image" ? "imagem" : "vídeo"}.`);
    if (file.size > limit) return setErr(`Arquivo acima de ${kind === "image" ? MAX_IMAGE_MB : MAX_VIDEO_MB} MB.`);
    setBusy(kind);
    setErr(null);
    try {
      const url = await api.uploadMedia(r.id, file);
      set(kind === "image" ? "image_url" : "video_url", url);
    } catch (e) {
      setErr(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    const price = toCents(f.price);
    if (!f.name.trim() || !f.category_id || price <= 0) return setErr("Preencha nome, categoria e preço.");
    setBusy("save");
    setErr(null);
    try {
      await api.saveProduct(r.id, {
        ...(initial.id ? { id: initial.id } : {}),
        name: f.name.trim(), description: f.description.trim() || null, category_id: f.category_id, price_cents: price,
        prep_time_min: f.prep ? Math.max(0, Math.min(600, parseInt(f.prep))) : null, serves: Math.max(1, parseInt(f.serves) || 1),
        ingredients: list(f.ingredients), allergens: list(f.allergens), tags: list(f.tags).map((t) => t.toLowerCase()),
        image_url: f.image_url, video_url: f.video_url, featured: f.featured, available: f.available, print_sector: f.print_sector,
      });
      await onSaved();
    } catch (e) {
      setErr(friendlyError(e));
      setBusy(null);
    }
  }

  return (
    <Sheet open onClose={onClose} title={initial.id ? "Editar produto" : "Novo produto"} footer={
      <div className="flex gap-2">
        {initial.id && <button className="btn btn-outline text-destructive" onClick={async () => { if (confirm("Remover este produto do cardápio?")) { await api.deleteProduct(initial.id!); await onSaved(); } }}><Trash2 size={16} /></button>}
        <button className="btn btn-primary flex-1" onClick={save} disabled={!!busy}>{busy === "save" ? "Salvando…" : "Salvar"}</button>
      </div>
    }>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <MediaPicker label="Foto" kind="image" url={f.image_url} busy={busy === "image"} onPick={(file) => upload(file, "image")} onClear={() => set("image_url", null)} />
          <MediaPicker label="Vídeo (até 50 MB)" kind="video" url={f.video_url} busy={busy === "video"} onPick={(file) => upload(file, "video")} onClear={() => set("video_url", null)} />
        </div>
        <Field label="Nome"><input className="input" value={f.name} maxLength={80} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Descrição"><textarea className="input" rows={2} maxLength={300} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoria">
            <select className="input" value={f.category_id} onChange={(e) => set("category_id", e.target.value)}>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Preço (R$)"><input className="input font-mono" inputMode="decimal" placeholder="0,00" value={f.price} onChange={(e) => set("price", e.target.value)} /></Field>
          <Field label="Tempo de preparo (min)"><input className="input font-mono" inputMode="numeric" value={f.prep} onChange={(e) => set("prep", e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Serve quantas pessoas"><input className="input font-mono" inputMode="numeric" value={f.serves} onChange={(e) => set("serves", e.target.value.replace(/\D/g, ""))} /></Field>
        </div>
        <Field label="Ingredientes (separados por vírgula)" hint="A IA usa esta lista para explicar o prato.">
          <textarea className="input" rows={2} value={f.ingredients} onChange={(e) => set("ingredients", e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Alérgenos"><input className="input" placeholder="glúten, lactose" value={f.allergens} onChange={(e) => set("allergens", e.target.value)} /></Field>
          <Field label="Etiquetas"><input className="input" placeholder="vegetariano, picante" value={f.tags} onChange={(e) => set("tags", e.target.value)} /></Field>
        </div>
        <Field label="Imprime em">
          <select className="input" value={f.print_sector} onChange={(e) => set("print_sector", e.target.value as PrintSector)}>
            <option value="cozinha">Cozinha</option><option value="bar">Bar</option><option value="caixa">Caixa</option>
          </select>
        </Field>
        <div className="flex gap-6 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.featured} onChange={(e) => set("featured", e.target.checked)} /> Destaque (“Mais pedidos”)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.available} onChange={(e) => set("available", e.target.checked)} /> Disponível hoje</label>
        </div>
        {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
      </div>
    </Sheet>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

function MediaPicker({ label, kind, url, busy, onPick, onClear }: { label: string; kind: "image" | "video"; url: string | null; busy: boolean; onPick: (f: File) => void; onClear: () => void }) {
  return (
    <div>
      <span className="field-label">{label}</span>
      <div className="relative mt-1 flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-dashed border-border-strong bg-surface">
        {url ? (kind === "image" ? <img src={url} alt="" className="h-full w-full object-cover" /> : <video src={url} muted loop autoPlay playsInline className="h-full w-full object-cover" />)
          : <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">{kind === "image" ? <ImagePlus size={22} /> : <Film size={22} />}{busy ? "Enviando…" : "Escolher"}</span>}
        <input type="file" accept={kind === "image" ? "image/jpeg,image/png,image/webp" : "video/mp4,video/webm,video/quicktime"} className="absolute inset-0 cursor-pointer opacity-0"
          aria-label={label} onChange={(e) => e.target.files?.[0] && onPick(e.target.files[0])} disabled={busy} />
      </div>
      {url && <button className="mt-1 text-xs text-muted-foreground underline" onClick={onClear}>Remover</button>}
    </div>
  );
}
