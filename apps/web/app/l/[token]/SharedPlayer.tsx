"use client";
import { useState } from "react";
import { Stage, byKind } from "@/components/LessonStage";

type Item = { id: string; kind: string; text: string; title?: string; status: string };

export function SharedPlayer({ token, title, items: raw }: { token: string; title: string; items: Item[] }) {
  const items = byKind(raw);
  const [i, setI] = useState(0);
  const it = items[i];
  return <div className="mt-2"><Stage title={title} items={items} it={it} i={i} setI={setI} src={`/api/share/${token}/items/${it.id}`} /></div>;
}
