"use client";
import { useEffect, useState } from "react";
import { getSourceFile } from "@/lib/source-files";

/** Object URL for an image File (or a stored source file by material id); revoked on unmount. */
export function useImageUrl(src: File | string | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let alive = true;
    let made: string | undefined;
    const use = (f?: File) => {
      if (!alive || !f || !f.type.startsWith("image/")) return;
      made = URL.createObjectURL(f);
      setUrl(made);
    };
    if (src instanceof File) use(src);
    else if (src) void getSourceFile(src).then(use);
    return () => { alive = false; if (made) URL.revokeObjectURL(made); setUrl(undefined); };
  }, [src]);
  return url;
}

export const isImageName = (name: string) => /\.(png|jpe?g|gif|webp|heic|bmp|avif)$/i.test(name);
