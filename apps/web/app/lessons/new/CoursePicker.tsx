"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";

type Option = { value: string; label: string; href: string };
export type PickerField = { label: string; value: string; groups: { label?: string; options: Option[] }[] };

/** Board, class and subject as dropdowns. Each option is a URL, so the server page stays the source of truth. */
export function CoursePicker({ fields }: { fields: PickerField[] }) {
  return <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
    {fields.map((field) => <Field key={field.label} {...field} />)}
  </div>;
}

function Field({ label, value, groups }: PickerField) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Shows the new choice at once, while its syllabus loads.
  const [shown, setShown] = useOptimistic(value);
  const pick = (next: string) => {
    const option = groups.flatMap((g) => g.options).find((o) => o.value === next);
    if (!option) return;
    startTransition(() => {
      setShown(next);
      router.push(option.href, { scroll: false });
    });
  };
  const options = (list: Option[]) => list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>);
  return <label className="block min-w-0 last:col-span-2">
    <span className="mb-1.5 block t-caption text-fg2">{label}</span>
    <span className="relative block">
      <select value={shown} aria-busy={pending} onChange={(e) => pick(e.target.value)}
        className="h-11 w-full cursor-pointer appearance-none truncate rounded-lg border border-subtle bg-surface pl-3 pr-10 t-small font-medium text-fg transition-colors hover:border-fg3">
        {groups.map((g) => g.label ? <optgroup key={g.label} label={g.label}>{options(g.options)}</optgroup> : options(g.options))}
      </select>
      <ChevronDown size={18} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-fg2" />
    </span>
  </label>;
}
