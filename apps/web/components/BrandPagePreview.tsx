"use client";
/**
 * An A4 worksheet page drawn to scale: masthead, title, name line, running header and footer, watermark, and grey
 * lines for the questions. `thumb` draws every element as a grey block (template tiles); otherwise real text is shown.
 * Sizes use container units, so the page scales with its box. The exact print is the sample PDF the server makes.
 * Ported from bitsatgen's brand-page-preview.tsx; the paper is always white, so greys here ignore the app theme.
 */
import { LOGO_SLOTS, NAME_SLOTS, TAG_SLOTS, type Band, type Brand, type SlotContent } from "@/lib/brand";

type PreviewBrand = Pick<Brand, "institute" | "tagline" | "logo" | "masthead" | "header" | "footer" | "watermark" | "accent">;
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const GREY = "#6b7280";

export function BrandPagePreview({ brand, thumb = false, page = 1, studentLine = true, className }: {
  brand: PreviewBrand; thumb?: boolean; page?: 1 | 2; studentLine?: boolean; className?: string;
}) {
  const accent = thumb ? GREY : brand.accent;
  return (
    <div
      className={cx("relative aspect-[210/297] w-full overflow-hidden bg-white text-[#111] [container-type:inline-size]", className)}
      style={{ fontFamily: "'Times New Roman', 'Liberation Serif', serif" }}
      aria-hidden={thumb || undefined}
    >
      <WatermarkLayer brand={brand} thumb={thumb} accent={accent} />
      <div className="relative flex h-full flex-col px-[5.2cqw] pt-[3cqw] pb-[2.6cqw]">
        <BandRow band={brand.header} brand={brand} thumb={thumb} where="header" accent={accent} page={page} />
        <div className="mt-[2.5cqw] flex flex-1 flex-col">
          {page === 1 && <Masthead brand={brand} thumb={thumb} accent={accent} />}
          {page === 1 && (
            <div className="mb-[1.6cqw] grid justify-items-center gap-[0.6cqw] border-b border-[#222]/70 pb-[1.4cqw]">
              {thumb ? (
                <span className="h-[1.6cqw] w-[38%] rounded-[0.3cqw] bg-[#111]/55" />
              ) : (
                <>
                  <b className="text-[3.4cqw] leading-none">Sample worksheet</b>
                  <span className="text-[2cqw]">CBSE Class 10 · Maths</span>
                </>
              )}
            </div>
          )}
          {page === 1 && studentLine && <StudentLine thumb={thumb} />}
          <Questions count={page === 1 ? 5 : 7} thumb={thumb} />
        </div>
        <BandRow band={brand.footer} brand={brand} thumb={thumb} where="footer" accent={accent} page={page} />
      </div>
    </div>
  );
}

function StudentLine({ thumb }: { thumb: boolean }) {
  const fields: [string, number][] = [["Name", 34], ["Class", 10], ["Roll no.", 8], ["Date", 12]];
  return (
    <div className="mb-[2cqw] flex items-end gap-[2cqw] text-[1.8cqw]">
      {fields.map(([label, w]) => (
        <span key={label} className="flex items-end gap-[0.8cqw]" style={{ flexGrow: w }}>
          {thumb ? <span className="h-[1cqw] w-[5cqw] rounded-[0.2cqw] bg-[#111]/25" /> : <span>{label}</span>}
          <span className="h-0 flex-1 border-b border-[#111]/50" />
        </span>
      ))}
    </div>
  );
}

function Masthead({ brand, thumb, accent }: { brand: PreviewBrand; thumb: boolean; accent: string }) {
  const mode = brand.masthead;
  if (mode === "none") return null;
  const showLogo = mode !== "text_only" && (thumb || brand.logo);
  const logo = showLogo ? (
    thumb ? <span className="size-[8cqw] shrink-0 rounded-[1cqw] bg-[#111]/35" />
      // eslint-disable-next-line @next/next/no-img-element -- data URL from the teacher's upload
      : <img src={brand.logo!} alt="" className="h-[8cqw] w-auto max-w-[22cqw] shrink-0 object-contain" />
  ) : null;
  const text = thumb ? (
    <span className={cx("grid gap-[0.8cqw]", mode === "logo_center" || mode === "text_only" ? "justify-items-center" : mode === "logo_right" ? "justify-items-end" : "")}>
      <span className="h-[2cqw] w-[30cqw] rounded-[0.3cqw]" style={{ background: accent, opacity: 0.8 }} />
      <span className="h-[1.1cqw] w-[20cqw] rounded-[0.3cqw] bg-[#111]/25" />
    </span>
  ) : (
    <span className="grid gap-[0.4cqw]">
      <b className="text-[4cqw] leading-tight" style={{ color: accent }}>{brand.institute || "School name"}</b>
      {brand.tagline && <span className="text-[2.2cqw] text-[#333]">{brand.tagline}</span>}
    </span>
  );
  return (
    <div
      className={cx(
        "mb-[1.4cqw] flex items-center gap-[2cqw] border-b-[0.35cqw] pb-[1.6cqw]",
        mode === "logo_left" && "text-left",
        mode === "logo_right" && "flex-row-reverse text-right",
        mode === "logo_center" && "flex-col text-center",
        mode === "text_only" && "justify-center text-center",
      )}
      style={{ borderColor: accent }}
    >
      {logo}
      {text}
    </div>
  );
}

const SAMPLE_TEXT: Partial<Record<SlotContent, string>> = { paper_title: "Sample worksheet", variant: "Worksheet", date: "9 December 2026" };

function BandRow({ band, brand, thumb, where, accent, page }: { band: Band; brand: PreviewBrand; thumb: boolean; where: "header" | "footer"; accent: string; page: number }) {
  const slots = [band.left, band.center, band.right];
  if (slots.every((s) => s === "none")) return <div className="h-[2.6cqw]" />;
  const aligns = ["justify-start text-left", "justify-center text-center", "justify-end text-right"];
  return (
    <div
      className={cx(
        "flex min-h-[2.6cqw] items-center gap-[2cqw] text-[1.75cqw] text-[#444]",
        band.rule && (where === "header" ? "border-b-[0.2cqw] pb-[0.8cqw]" : "mt-[1cqw] border-t-[0.2cqw] pt-[0.8cqw]"),
      )}
      style={band.rule ? { borderColor: accent } : undefined}
    >
      {slots.map((s, i) => (
        <div key={i} className={cx("flex min-w-0 flex-1 items-center gap-[1cqw] truncate", aligns[i])}>
          <Slot content={s} band={band} brand={brand} thumb={thumb} accent={accent} page={page} />
        </div>
      ))}
    </div>
  );
}

function Slot({ content, band, brand, thumb, accent, page }: { content: SlotContent; band: Band; brand: PreviewBrand; thumb: boolean; accent: string; page: number }) {
  if (content === "none") return null;
  const hasLogo = LOGO_SLOTS.includes(content);
  const hasName = NAME_SLOTS.includes(content);
  const hasTag = TAG_SLOTS.includes(content);
  if (thumb) {
    return (
      <>
        {hasLogo && <span className="size-[3cqw] shrink-0 rounded-[0.5cqw] bg-[#111]/35" />}
        <span
          className={cx("h-[1.3cqw] rounded-[0.3cqw]", hasName ? (hasTag ? "w-[10cqw]" : "w-[16cqw]") : content === "page" ? "w-[8cqw]" : hasTag ? "w-[12cqw]" : "w-[14cqw]", content === "logo" && "hidden")}
          style={{ background: hasName ? accent : GREY, opacity: hasName ? 0.75 : 0.4 }}
        />
        {hasName && hasTag && <span className="h-[1.1cqw] w-[9cqw] rounded-[0.3cqw] opacity-40" style={{ background: GREY }} />}
      </>
    );
  }
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL from the teacher's upload */}
      {hasLogo && brand.logo && <img src={brand.logo} alt="" className="h-[3.4cqw] w-auto shrink-0" />}
      {hasLogo && !brand.logo && content === "logo" && <span className="text-[#999] italic">logo</span>}
      {hasName && <b className="truncate" style={{ color: accent }}>{brand.institute || "School name"}</b>}
      {hasName && hasTag && <span className="text-[#888]">·</span>}
      {hasTag && <span className="truncate">{brand.tagline || "Second line"}</span>}
      {content === "custom" && <span className="truncate">{band.custom_text || "Your text"}</span>}
      {content === "page" && <span>Page {page} / 2</span>}
      {SAMPLE_TEXT[content] && <span className="truncate">{SAMPLE_TEXT[content]}</span>}
    </>
  );
}

function WatermarkLayer({ brand, thumb, accent }: { brand: PreviewBrand; thumb: boolean; accent: string }) {
  const wm = brand.watermark;
  if (wm.kind === "none" || (wm.kind === "logo" && !brand.logo && !thumb)) return null;
  const text = wm.text.trim() || brand.institute.trim() || "Watermark";
  const tiled = wm.placement === "tiled";
  const angle = wm.placement === "diagonal" ? -45 : tiled ? -35 : 0;
  const base = { small: 0.65, medium: 1, large: 1.4 }[wm.size];
  const points = tiled ? Array.from({ length: 15 }, (_, k) => [((k % 3) + 0.5) / 3, (Math.floor(k / 3) + 0.5) / 5]) : [[0.5, 0.5]];
  // Text size in cqw, shrunk so long names stay on the page (mirrors branding/brand.py).
  const room = wm.placement === "diagonal" ? 144 : wm.placement === "horizontal" ? 87 : 28.5;
  const fs = Math.min((tiled ? 4.7 : 12) * base, room / (0.62 * Math.max(text.length, 1)));
  const logoW = (tiled ? 18.5 : 43.7) * base;
  return (
    <div className="pointer-events-none absolute inset-0" style={{ opacity: thumb ? 0.09 : wm.opacity }}>
      {points.map(([x, y], i) => (
        <div key={i} className="absolute"
          style={{ left: `${x * 100}%`, top: `${y * 100}%`, transform: `translate(-50%, -50%) rotate(${wm.kind === "logo" && wm.placement === "horizontal" ? 0 : angle}deg)` }}>
          {wm.kind === "text" ? (
            thumb ? <span className="block h-[5cqw] rounded-[0.5cqw]" style={{ width: `${Math.min(text.length * fs * 0.62, room)}cqw`, background: accent }} />
              : <b className="block whitespace-nowrap" style={{ fontSize: `${fs}cqw`, color: accent, lineHeight: 1 }}>{text}</b>
          ) : thumb || !brand.logo ? (
            <span className="block aspect-square rounded-[3cqw] bg-[#111]" style={{ width: `${logoW}cqw` }} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- data URL from the teacher's upload
            <img src={brand.logo} alt="" className="block h-auto object-contain" style={{ width: `${logoW}cqw` }} />
          )}
        </div>
      ))}
    </div>
  );
}

/** Numbered questions as grey lines, with a stand-in figure: one column, like the printed worksheet. */
function Questions({ count, thumb }: { count: number; thumb: boolean }) {
  const widths = [[94, 70], [88], [96, 82, 40], [76], [90, 64]];
  return (
    <div className="grid flex-1 content-start gap-[2.6cqw] overflow-hidden">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="grid grid-cols-[3.5cqw_1fr] gap-[1cqw]">
          {thumb ? <span className="mt-[0.2cqw] h-[1cqw] w-[2cqw] rounded-[0.2cqw] bg-[#111]/30" /> : <b className="text-[1.8cqw] leading-none">{i + 1}.</b>}
          <div className="grid gap-[1.1cqw]">
            {widths[i % widths.length].map((w, j) => <span key={j} className="h-[0.9cqw] rounded-[0.2cqw] bg-[#111]/12" style={{ width: `${w}%` }} />)}
            {i % 3 === 1 && <span className="mt-[0.4cqw] h-[12cqw] w-[22cqw] rounded-[0.4cqw] border border-[#111]/15" />}
          </div>
        </div>
      ))}
    </div>
  );
}
