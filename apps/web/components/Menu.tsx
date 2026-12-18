"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

const PANEL_WIDTH = 320;

/**
 * Small popover anchored above/below its trigger. Escape or an outside click closes it.
 * A plain menu is a list of options: arrow keys move through them and Tab closes it.
 * With `dialog`, it holds several controls: Tab moves between them, and it stays inside the nearest `data-menu-bounds`.
 */
export function Menu({ trigger, label, children, align = "left", variant = "pill", dialog = false }: {
  trigger: ReactNode; label: string; children: (close: () => void) => ReactNode; align?: "left" | "right";
  /** pill: outlined. quiet: text with a chevron, for toolbars that already have a frame. icon: the trigger alone. */
  variant?: "pill" | "quiet" | "icon"; dialog?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Opens towards the side of the button with more room, and never taller than that room.
  const [room, setRoom] = useState({ up: true, max: 0, left: 0, width: PANEL_WIDTH });
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const icon = variant === "icon";
  const toggle = () => {
    const box = btn.current!.getBoundingClientRect();
    const above = box.top, below = window.innerHeight - box.bottom;
    const bounds = btn.current!.closest("[data-menu-bounds]")?.getBoundingClientRect() ?? { left: 16, right: document.documentElement.clientWidth - 16 };
    const width = Math.min(PANEL_WIDTH, bounds.right - bounds.left);
    setRoom({
      up: above > below, max: Math.min(window.innerHeight * 0.6, Math.max(above, below) - 16),
      width, left: Math.max(bounds.left, Math.min(box.left, bounds.right - width)) - box.left,
    });
    setOpen((o) => !o);
  };
  const close = () => { setOpen(false); btn.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    if (dialog) panel.current?.querySelector<HTMLElement>("button")?.focus();
    else focusChecked(panel.current);
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, [open, dialog]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (dialog) return;
    else if (e.key === "Tab") setOpen(false);
    else moveInMenu(e, panel.current);
  };
  return (
    <div ref={ref} className="relative min-w-0" onKeyDown={open ? onKey : undefined}
      onBlur={open && dialog ? (e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); } : undefined}>
      <button ref={btn} type="button" aria-haspopup={dialog ? "dialog" : "menu"} aria-expanded={open} aria-label={label} title={label} onClick={toggle}
        className={icon
          ? `size-10 grid place-items-center rounded-full transition-colors ${open ? "bg-blue/10 text-blue" : "text-fg2 hover:text-fg hover:bg-raised"}`
          : variant === "quiet"
          ? `h-11 md:h-9 max-w-full px-1 @min-[19rem]:px-2 rounded-full t-small flex items-center gap-1 transition-colors ${open ? "bg-raised text-fg" : "text-fg2 hover:text-fg hover:bg-raised"}`
          : `h-9 max-w-full pl-3 pr-2.5 rounded-full border t-small font-medium flex items-center gap-1.5 transition-colors ${open ? "border-blue/60 bg-blue/10 text-fg" : "border-subtle bg-canvas/40 text-fg2 hover:text-fg hover:border-fg3"}`}>
        {trigger}
        {!icon && <ChevronDown size={14} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />}
      </button>
      {open && (
        <div ref={panel} role={dialog ? "dialog" : "menu"} aria-label={label} style={{ maxHeight: room.max, ...(dialog && { width: room.width, left: room.left }) }}
          className={`absolute z-50 ${room.up ? "bottom-full mb-2" : "top-full mt-2"} ${dialog ? "rounded-[20px]" : `${align === "right" ? "right-0" : "left-0"} ${icon ? "w-56 rounded-2xl" : "w-72 rounded-[10px]"} max-w-[calc(100vw-2rem)] p-1.5`} overflow-y-auto border border-subtle bg-surface text-left elev-2 fade-up`}>
          {children(close)}
        </div>
      )}
    </div>
  );
}

const optionsIn = (el: HTMLElement | null) => [...(el?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]') ?? [])];

/** Focus the chosen option of a menu, or its first. */
export function focusChecked(el: HTMLElement | null) {
  const list = optionsIn(el);
  (list.find((o) => o.getAttribute("aria-checked") === "true") ?? list[0])?.focus();
}

/** Arrow keys, Home and End move through a menu's options. */
export function moveInMenu(e: React.KeyboardEvent, el: HTMLElement | null) {
  const list = optionsIn(el);
  const i = list.indexOf(document.activeElement as HTMLElement);
  const to = e.key === "ArrowDown" ? (i + 1) % list.length : e.key === "ArrowUp" ? (i - 1 + list.length) % list.length : e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : null;
  if (to === null) return;
  e.preventDefault();
  list[to]?.focus();
}

export function MenuItem({ selected, onClick, title, hint }: { selected: boolean; onClick: () => void; title: ReactNode; hint?: ReactNode }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={selected} onClick={onClick} tabIndex={-1}
      className={`w-full text-left flex items-start gap-2.5 rounded-[8px] px-2.5 py-2 transition-colors ${selected ? "bg-raised" : "hover:bg-raised"}`}>
      <span className="size-4 mt-0.5 shrink-0 text-blue">{selected && <Check size={16} />}</span>
      <span className="min-w-0">
        <span className="block t-small font-medium text-fg">{title}</span>
        {hint && <span className="block t-caption text-fg3 font-normal mt-0.5">{hint}</span>}
      </span>
    </button>
  );
}

export const MenuSection = ({ children }: { children: ReactNode }) => <p role="presentation" className="px-2.5 pt-2 pb-1 t-caption text-fg2">{children}</p>;
