"use client";
/** Branding editor: school details, layout template, header/footer positions, watermark, with a to-scale preview. */
import { use, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FileText, ImageUp, LayoutTemplate, Loader2, Trash2, X } from "lucide-react";
import { BrandPagePreview } from "@/components/BrandPagePreview";
import { Breadcrumbs, Button, ButtonLink, Card, EmptyState, usePageTitle } from "@/components/ui";
import { DEFAULT_WATERMARK, fromTemplate, LOGO_MAX_BYTES, LOGO_SLOTS, LOGO_TYPES, type Band, type Brand, type BrandCatalogue, type SlotContent, type Watermark } from "@/lib/brand";
import { ApiError, brandsApi } from "@/lib/brandClient";

const input = "h-11 md:h-10 w-full rounded-[7px] border border-subtle bg-surface px-3 placeholder:text-fg3";
const select = "h-11 md:h-10 w-full rounded-[7px] border border-subtle bg-surface px-2";
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export default function BrandEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <BrandEditor key={id} id={id} />;
}

function BrandEditor({ id }: { id: string }) {
  const isNew = id === "new";
  const router = useRouter();
  const [catalogue, setCatalogue] = useState<BrandCatalogue | null>(null);
  const [saved, setSaved] = useState<Brand | null>(null);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; missing?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [view, setView] = useState<"layout" | "pdf">("layout");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const pdfAbort = useRef<AbortController | null>(null);
  usePageTitle(isNew ? "New branding" : saved?.name ?? "School branding");

  useEffect(() => {
    Promise.all([brandsApi.catalogue(), isNew ? Promise.resolve(null) : brandsApi.get(id)]).then(([cat, b]) => {
      setCatalogue(cat);
      setSaved(b);
      setBrand(b ?? fromTemplate(cat.templates[0], {}));
      // Just created: the editor remounts at the new address, so say so here.
      if (new URLSearchParams(window.location.search).get("saved")) {
        setStatus("Branding saved");
        window.history.replaceState(null, "", window.location.pathname);
      }
    }, (e: Error) => setLoadError({ message: e.message, missing: e instanceof ApiError && e.status === 404 }));
    return () => pdfAbort.current?.abort();
  }, [id, isNew]);

  const dirty = !!brand && (isNew ? !!(brand.name || brand.institute || brand.logo) : JSON.stringify(brand) !== JSON.stringify(saved));
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (loadError) {
    return loadError.missing
      ? <EmptyState title="This branding doesn't exist" body="It may have been deleted." cta={<ButtonLink href="/branding">See all branding</ButtonLink>} />
      : <p role="alert" className="text-red">{loadError.message}</p>;
  }
  if (!brand || !catalogue) return <div className="max-w-6xl mx-auto grid gap-4" aria-busy="true"><div className="h-8 w-60 rounded bg-raised animate-pulse" /><div className="h-96 rounded-[10px] bg-raised animate-pulse" /></div>;

  const set = (patch: Partial<Brand>) => { setBrand({ ...brand, ...patch }); setPdfUrl(null); setStatus(""); };
  const setBand = (which: "header" | "footer", patch: Partial<Band>) => set({ [which]: { ...brand[which], ...patch } });
  const setWm = (patch: Partial<Watermark>) => set({ watermark: { ...brand.watermark, ...patch } });
  const nameMissing = !brand.name.trim();
  const usesCustom = (b: Band) => [b.left, b.center, b.right].includes("custom");
  const usesLogo = brand.masthead.startsWith("logo") || brand.watermark.kind === "logo"
    || [brand.header, brand.footer].some((b) => [b.left, b.center, b.right].some((s) => LOGO_SLOTS.includes(s)));

  async function save() {
    if (!brand) return;
    if (nameMissing) { setError("Give the branding a name, so you can pick it when you download a worksheet."); document.getElementById("b-name")?.focus(); return; }
    setError(null);
    setSaving(true);
    try {
      const out = await brandsApi.save({ ...brand, name: brand.name.trim() });
      setSaved(out);
      setBrand(out);
      setStatus(isNew ? "Branding saved" : "Changes saved");
      if (isNew) router.replace(`/branding/${out.id}?saved=1`);
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }

  async function remove() {
    try { await brandsApi.remove(id); router.push("/branding"); }
    catch (e) { setError((e as Error).message); setConfirmDelete(false); }
  }

  async function renderPdf() {
    if (!brand) return;
    pdfAbort.current?.abort();
    const ac = new AbortController();
    pdfAbort.current = ac;
    setView("pdf");
    setPdfBusy(true);
    setPdfError(null);
    try { setPdfUrl(await brandsApi.preview({ ...brand, name: brand.name.trim() || "Preview" }, ac.signal)); }
    catch (e) { if ((e as Error).name !== "AbortError") setPdfError((e as Error).message); }
    finally { if (pdfAbort.current === ac) setPdfBusy(false); }
  }

  return (
    <div className="max-w-6xl mx-auto pb-24">
      <Breadcrumbs items={[{ label: "School branding", href: "/branding" }, { label: isNew ? "New branding" : saved?.name || "Branding" }]} />
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <h1 className="t-h1">{isNew ? "New branding" : saved?.name || "Branding"}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span aria-live="polite" className="t-small text-green">{status}</span>
          {!isNew && (confirmDelete ? (
            <span role="alertdialog" aria-label="Delete this branding?" className="flex flex-wrap items-center gap-2">
              <span className="t-small text-fg2">Delete? Files you already downloaded keep it.</span>
              <Button variant="secondary" autoFocus onClick={() => setConfirmDelete(false)}>Keep it</Button>
              <Button variant="destructive-solid" onClick={() => void remove()}>Delete branding</Button>
            </span>
          ) : <Button variant="ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden />Delete</Button>)}
          <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : isNew ? "Save branding" : "Save changes"}</Button>
        </div>
      </div>
      {error && <p role="alert" className="mt-2 t-small text-red">{error}</p>}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_22rem] xl:grid-cols-[1fr_26rem]">
        <div className="grid gap-6 min-w-0">
          <Section title="School or institute">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Branding name" htmlFor="b-name" hint="Only you see this, when picking a branding for a worksheet.">
                <input id="b-name" className={input} value={brand.name} onChange={(e) => set({ name: e.target.value })} maxLength={80}
                  placeholder="DPS Gurugram, 2026–27" aria-invalid={!!error && nameMissing} />
              </Field>
              <Field label="School name" htmlFor="b-inst">
                <input id="b-inst" className={input} value={brand.institute} onChange={(e) => set({ institute: e.target.value })} maxLength={120} placeholder="Delhi Public School, Sector 45" />
              </Field>
              <Field label="Second line" htmlFor="b-tag" hint="Address, session or affiliation. Printed under the name on page 1.">
                <input id="b-tag" className={input} value={brand.tagline} onChange={(e) => set({ tagline: e.target.value })} maxLength={160} placeholder="Session 2026–27 · Affiliated to CBSE" />
              </Field>
              <Field label="School colour" htmlFor="b-accent" hint="Used for the school name and lines. A dark colour prints best.">
                <div className="flex items-center gap-2">
                  <input id="b-accent" type="color" value={brand.accent} onChange={(e) => set({ accent: e.target.value })}
                    className="h-11 md:h-10 w-12 cursor-pointer rounded-[7px] border border-subtle bg-surface p-1" />
                  <input aria-label="School colour as a hex code" className={`${input} w-28 tabular-nums`} value={brand.accent}
                    onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && set({ accent: e.target.value })} />
                </div>
              </Field>
              <LogoField logo={brand.logo} onChange={(logo) => set({ logo })} needed={usesLogo} />
            </div>
          </Section>

          <Section title="Layout template" aside="Fills in the positions below. You can change any of them afterwards.">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Layout template">
              {catalogue.templates.map((t) => {
                const on = brand.template === t.id;
                return (
                  <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => set(fromTemplate(t, brand))}
                    className={cx("grid content-start gap-2 rounded-[8px] border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue",
                      on ? "border-blue bg-blue/5" : "border-subtle hover:border-blue/40")}>
                    <BrandPagePreview thumb className="rounded-[3px] border border-subtle"
                      brand={{ ...brand, masthead: t.masthead, header: t.header, footer: t.footer, watermark: { ...DEFAULT_WATERMARK, ...t.watermark } }} />
                    <span className="t-small font-medium">{t.label}</span>
                    <span className="t-caption font-normal text-fg2">{t.description}</span>
                  </button>
                );
              })}
            </div>
          </Section>

          <Section title="Positions">
            <div className="grid gap-6">
              <Field label="First-page heading" htmlFor="b-masthead" hint="Printed once, above the worksheet title.">
                <select id="b-masthead" className={`${select} sm:max-w-sm`} value={brand.masthead} onChange={(e) => set({ masthead: e.target.value as Brand["masthead"] })}>
                  {catalogue.mastheads.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </Field>
              {(["header", "footer"] as const).map((which) => (
                <fieldset key={which} className="min-w-0 grid gap-3">
                  <legend className="mb-1 font-medium">{which === "header" ? "Top of every page" : "Bottom of every page"}</legend>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(["left", "center", "right"] as const).map((pos) => (
                      <div key={pos} className="grid gap-1.5">
                        <label htmlFor={`b-${which}-${pos}`} className="t-small text-fg2">{pos === "left" ? "Left" : pos === "center" ? "Centre" : "Right"}</label>
                        <select id={`b-${which}-${pos}`} className={select} value={brand[which][pos]} onChange={(e) => setBand(which, { [pos]: e.target.value as SlotContent })}>
                          {catalogue.slots.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                    {usesCustom(brand[which]) && (
                      <input aria-label={`Your text for the ${which === "header" ? "top" : "bottom"} of each page`} className={`${input} sm:max-w-sm`}
                        value={brand[which].custom_text} maxLength={120} onChange={(e) => setBand(which, { custom_text: e.target.value })} placeholder="For classroom use only" />
                    )}
                    <label className="flex items-center gap-2 t-small">
                      <input type="checkbox" className="size-4 accent-[var(--accent-blue)]" checked={brand[which].rule} onChange={(e) => setBand(which, { rule: e.target.checked })} />
                      Line {which === "header" ? "below" : "above"} it
                    </label>
                  </div>
                </fieldset>
              ))}
            </div>
          </Section>

          <Section title="Watermark">
            <div className="grid gap-5">
              <div className="flex w-fit bg-raised rounded-[8px] p-1" role="radiogroup" aria-label="Watermark">
                {([["none", "None"], ["text", "Text"], ["logo", "Logo"]] as const).map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={brand.watermark.kind === k} onClick={() => setWm({ kind: k })}
                    className={cx("h-9 px-4 rounded-[6px] t-small", brand.watermark.kind === k ? "bg-surface text-fg elev-1" : "text-fg2")}>{label}</button>
                ))}
              </div>
              {brand.watermark.kind !== "none" && (
                <div className="grid gap-5 sm:grid-cols-2">
                  {brand.watermark.kind === "text" && (
                    <Field label="Text" htmlFor="b-wm-text" hint="Leave empty to use the school name.">
                      <input id="b-wm-text" className={input} value={brand.watermark.text} maxLength={60} onChange={(e) => setWm({ text: e.target.value })} placeholder={brand.institute || "Class test"} />
                    </Field>
                  )}
                  {brand.watermark.kind === "logo" && !brand.logo && <p className="t-small text-fg2 sm:col-span-2">Upload a logo above to use it as the watermark.</p>}
                  <Field label="Placement" htmlFor="b-wm-place">
                    <select id="b-wm-place" className={select} value={brand.watermark.placement} onChange={(e) => setWm({ placement: e.target.value as Watermark["placement"] })}>
                      <option value="diagonal">Centre, diagonal</option>
                      <option value="horizontal">Centre, level</option>
                      <option value="tiled">Repeated across the page</option>
                    </select>
                  </Field>
                  <Field label="Size" htmlFor="b-wm-size">
                    <select id="b-wm-size" className={select} value={brand.watermark.size} onChange={(e) => setWm({ size: e.target.value as Watermark["size"] })}>
                      <option value="small">Small</option>
                      <option value="medium">Medium</option>
                      <option value="large">Large</option>
                    </select>
                  </Field>
                  <Field label="Strength" htmlFor="b-wm-opacity" hint="Keep it faint so questions stay easy to read.">
                    <div className="flex h-10 items-center gap-3">
                      <input id="b-wm-opacity" type="range" min={0.02} max={0.3} step={0.01} value={brand.watermark.opacity}
                        onChange={(e) => setWm({ opacity: Number(e.target.value) })} className="flex-1 accent-[var(--accent-blue)]" />
                      <span className="w-10 text-right t-small text-fg2 tabular-nums">{Math.round(brand.watermark.opacity * 100)}%</span>
                    </div>
                  </Field>
                </div>
              )}
            </div>
          </Section>
        </div>

        <Card className="p-4 lg:sticky lg:top-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="t-h2">Preview</h2>
            <div className="flex bg-raised rounded-[8px] p-1" role="radiogroup" aria-label="Preview">
              <button type="button" role="radio" aria-checked={view === "layout"} onClick={() => setView("layout")}
                className={cx("inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] t-small", view === "layout" ? "bg-surface text-fg elev-1" : "text-fg2")}>
                <LayoutTemplate size={14} aria-hidden />Layout
              </button>
              <button type="button" role="radio" aria-checked={view === "pdf"} onClick={() => (pdfUrl ? setView("pdf") : void renderPdf())}
                className={cx("inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[6px] t-small", view === "pdf" ? "bg-surface text-fg elev-1" : "text-fg2")}>
                <FileText size={14} aria-hidden />Sample PDF
              </button>
            </div>
          </div>
          {view === "layout" ? (
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <BrandPagePreview brand={brand} className="rounded-[3px] border border-subtle" />
                <BrandPagePreview brand={brand} page={2} className="rounded-[3px] border border-subtle" />
              </div>
              <p className="t-caption font-normal text-fg2">Pages 1 and 2, to scale. Sample PDF shows exactly how it prints.</p>
            </div>
          ) : (
            <div className="grid gap-3">
              {pdfBusy ? (
                <div className="grid aspect-[210/297] w-full place-items-center rounded-[3px] border border-subtle bg-raised t-small text-fg2" role="status">
                  <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" aria-hidden />Typesetting the sample…</span>
                </div>
              ) : pdfError ? (
                <p role="alert" className="t-small text-red">{pdfError}</p>
              ) : pdfUrl ? (
                <iframe title="Sample worksheet PDF" src={`${pdfUrl}?inline=1#view=FitH&toolbar=0`} className="aspect-[210/297] w-full rounded-[3px] border border-subtle bg-white" />
              ) : null}
              <Button variant="secondary" onClick={() => void renderPdf()} disabled={pdfBusy}>{pdfBusy ? "Typesetting…" : pdfUrl ? "Make it again" : "Make the sample PDF"}</Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h2 className="t-h2">{title}</h2>
        {aside && <p className="t-small text-fg2 mt-1">{aside}</p>}
      </div>
      {children}
    </Card>
  );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={htmlFor} className="font-medium">{label}</label>
      {children}
      {hint && <p className="t-small text-fg2">{hint}</p>}
    </div>
  );
}

function LogoField({ logo, onChange, needed }: { logo: string | null; onChange: (v: string | null) => void; needed: boolean }) {
  const file = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  function pick(f: File | undefined) {
    if (!f) return;
    if (!LOGO_TYPES.includes(f.type)) return setErr("Use a PNG, JPEG, WebP or SVG image.");
    if (f.size > LOGO_MAX_BYTES) return setErr("That image is over 1.5 MB. Save a smaller copy and try again.");
    setErr(null);
    const r = new FileReader();
    r.onload = () => onChange(String(r.result));
    r.readAsDataURL(f);
  }

  return (
    <div className="grid content-start gap-2 sm:col-span-2">
      <span className="font-medium" id="logo-label">Logo</span>
      <div
        onDragEnter={(e) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current += 1; setOver(true); }}
        onDragOver={(e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
        onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
        onDrop={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault(); depth.current = 0; setOver(false);
          if (e.dataTransfer.files.length > 1) return setErr("Drop one image at a time.");
          pick(e.dataTransfer.files[0]);
        }}
        className={cx("-m-2 flex flex-wrap items-center gap-4 rounded-[10px] p-2 transition-colors", over && "bg-blue/5 outline-2 outline-dashed outline-blue/50")}
      >
        <button type="button" onClick={() => file.current?.click()} aria-label={logo ? "Replace logo" : "Upload logo"}
          className={cx("grid size-20 place-items-center rounded-[8px] border border-dashed border-subtle bg-white p-2 hover:border-blue/50 focus-visible:outline-2 focus-visible:outline-blue", over && "border-blue")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- data URL from the teacher's upload */}
          {logo ? <img src={logo} alt="" className="max-h-full max-w-full object-contain" /> : <ImageUp size={24} className="text-fg3" aria-hidden />}
        </button>
        <div className="grid gap-2 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => file.current?.click()}>{logo ? "Replace" : "Upload logo"}</Button>
            {logo && <Button type="button" variant="ghost" onClick={() => onChange(null)}><X size={16} aria-hidden />Remove</Button>}
            <span className="t-small text-fg2">{over ? "Drop to use this image" : "or drag an image here"}</span>
          </div>
          <p className="t-small text-fg2">
            PNG, JPEG, WebP or SVG, up to 1.5 MB. A transparent background looks best.
            {needed && !logo && " This layout has logo positions, which stay empty until you add one."}
          </p>
        </div>
        <input ref={file} type="file" accept={LOGO_TYPES.join(",")} className="sr-only" tabIndex={-1} aria-labelledby="logo-label"
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      {err && <p role="alert" className="t-small text-red">{err}</p>}
    </div>
  );
}
