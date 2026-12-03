"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/browser";

export function AdBanner({ id, image, title, href }: { id: string; image: string; title: string; href: string }) {
  const anchor = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const node = anchor.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.intersectionRatio >= 0.5)) {
        void Promise.resolve(createClient().rpc("count_ad_event", { p_ad: id, p_kind: "impression" })).catch(() => {});
        observer.disconnect();
      }
    }, { threshold: 0.5 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [id]);
  return <a ref={anchor} href={href} target="_blank" rel="sponsored noopener noreferrer"
    onClick={() => { void Promise.resolve(createClient().rpc("count_ad_event", { p_ad: id, p_kind: "click" })).catch(() => {}); }}
    className="my-4 flex items-center gap-4 overflow-hidden rounded-xl border border-slate-200">
    {/* An administrator uploads each image to the project bucket. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={image} alt="" width={128} height={76} className="h-20 w-32 object-cover" />
    <span><small className="block text-slate-600">캠퍼스 광고</small><strong>{title}</strong></span>
  </a>;
}
