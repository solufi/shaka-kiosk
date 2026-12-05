"use client";

import { useEffect, useState } from "react";
import type { Product } from "@/lib/types";

export function NewProductBadge({ product, className = "" }: {
  product: Pick<Product, "newUntil" | "newUntilOverride">;
  className?: string;
}) {
  const end = product.newUntilOverride ?? product.newUntil ?? 0;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!end) return;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const current = Date.now();
      setNow(current);
      if (end > current) timer = setTimeout(refresh, Math.min(end - current, 2147483647));
    }
    refresh();
    return () => clearTimeout(timer);
  }, [end]);
  if (!now || end <= now) return null;
  return <span className={`rounded-full bg-emerald-900 px-2 py-1 text-xs font-bold text-white ${className}`}>Nouveau / New</span>;
}
