"use client";
import { CATALOGUE, fromTemplate } from "@/lib/brand";
import Link from "next/link";
import { Plus } from "lucide-react";
import { BrandPagePreview } from "@/components/BrandPagePreview";
import { Button, ButtonLink, EmptyState, PageHeader, timeAgo, usePageTitle } from "@/components/ui";
import { useBrands } from "@/lib/brandClient";

export default function BrandingPage() {
  usePageTitle("School branding");
  const { brands, error, reload } = useBrands();
  return (
    <div className="max-w-5xl mx-auto pb-16">
      <PageHeader
        title="School branding"
        subtitle="Your school's logo, name, header, footer and watermark, printed on worksheets you download from a lesson."
        action={brands?.length ? <ButtonLink href="/branding/new"><Plus size={16} aria-hidden />New branding</ButtonLink> : undefined}
      />
      {error && !brands ? (
        <div role="alert" className="flex items-center gap-3 t-small text-red">
          {error}<Button variant="secondary" onClick={reload}>Try again</Button>
        </div>
      ) : !brands ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading brandings">
          {Array.from({ length: 4 }, (_, i) => <li key={i} className="aspect-[3/4] rounded-[10px] bg-raised animate-pulse" />)}
        </ul>
      ) : !brands.length ? (
        <>
        <EmptyState
          title="No branding yet"
          body="Add your school's logo and name once. Every worksheet, answer key and solution sheet you download can then carry it, as PDF or Word."
          cta={<ButtonLink href="/branding/new"><Plus size={16} aria-hidden />Set up school branding</ButtonLink>}
        />
        <details className="mx-auto max-w-sm">
          <summary className="cursor-pointer py-3 text-blue font-medium">Sample worksheet with school branding</summary>
          <BrandPagePreview brand={fromTemplate(CATALOGUE.templates[0], { institute: "Example School", tagline: "Department of Science" })} />
        </details>
        </>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {brands.map((b) => (
            <li key={b.id}>
              <Link href={`/branding/${b.id}`}
                className="group grid gap-2.5 rounded-[10px] border border-subtle bg-surface p-3 elev-1 transition-colors hover:border-blue/40 focus-visible:outline-2 focus-visible:outline-blue">
                {/* The list comes without logo bytes: logo positions show as grey blocks. */}
                <BrandPagePreview thumb brand={{ ...b, logo: null }} className="rounded-[3px] border border-subtle" />
                <span className="grid gap-0.5 min-w-0">
                  <span className="truncate font-medium group-hover:text-blue">{b.name}</span>
                  <span className="truncate t-small text-fg2">{b.institute || "No school name yet"}</span>
                  <span className="t-caption text-fg3">Edited {timeAgo(new Date(b.updated_at).getTime())}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
