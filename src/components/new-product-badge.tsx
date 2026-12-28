"use client";

import { useEffect, useState } from "react";
import type { Product } from "@/lib/types";

import {isSpecial} from "../lib/showcase";

type PromoProduct = Pick<Product, "specialDiscount" | "price">;

// Show a percentage only when the synced selling price matches the advertised discount.
export function verifiedDiscount({ specialDiscount: d, price }: PromoProduct) {
  if (!d || !Number.isInteger(d.percent) || d.percent < 1 || d.percent > 99 ||
      !Number.isSafeInteger(d.regularCents) || d.regularCents <= 0) return null;
  const cents = Math.round(d.regularCents * (100 - d.percent) / 100);
  return cents > 0 && cents < d.regularCents && price === cents / 100 ? d : null;
}

export function SpecialBadge({product,large=false,className=""}:{product:PromoProduct;large?:boolean;className?:string}) {
  const discount = verifiedDiscount(product);
  const size = large ? "size-[clamp(84px,16vmin,170px)] border-4" : "size-14 border-2";
  const fontSize = discount ? (large ? "clamp(20px,4vmin,42px)" : "14px") : (large ? "clamp(16px,3.1vmin,32px)" : "11px");
  return <span aria-label={discount ? `Rabais de ${discount.percent} %` : "Promo"} style={{fontSize,letterSpacing:"-0.04em",whiteSpace:"nowrap"}} className={`pointer-events-none z-10 inline-flex shrink-0 -rotate-6 flex-col items-center justify-center rounded-full border-white bg-red-600 font-black uppercase leading-[1.05] text-white shadow-md ${size} ${className}`}>
    {discount ? `−${discount.percent} %` : "PROMO"}
  </span>;
}

export function NewProductBadge({ product, className = "", allowSpecial=true, specialOnly=false }: {
  allowSpecial?: boolean;
  specialOnly?: boolean;
  product: PromoProduct & Pick<Product, "newUntil" | "newUntilOverride" | "specialUntil">;
  className?: string;
}) {
  const end = product.newUntilOverride ?? product.newUntil ?? 0;
  const specialEnd=allowSpecial && typeof product.specialUntil==="number" ? product.specialUntil : 0;
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!end && !specialEnd) return;
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      const current = Date.now();
      setNow(current);
      const next=Math.min(...[end,specialEnd].filter(at=>at>current));
      if (Number.isFinite(next)) timer=setTimeout(refresh,Math.min(next-current,2147483647));
    }
    refresh();
    return () => clearTimeout(timer);
  }, [end,specialEnd]);
  if (allowSpecial && (now || product.specialUntil==="manual") && isSpecial(product,now))
    return <SpecialBadge product={product} className={className}/>;
  if (specialOnly || !now || end <= now) return null;
  return <span className={`rounded-full bg-emerald-900 px-2 py-1 text-xs font-bold text-white ${className}`}>Nouveau / New</span>;
}
