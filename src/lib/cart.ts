import { useCallback, useEffect, useState } from "react";
import type { CartLine } from "@/data/types";

// Carrinho por mesa, salvo no aparelho para não perder ao recarregar a página.
export function useCart(qr: string) {
  const key = `fm_cart_${qr}`;
  const [lines, setLines] = useState<CartLine[]>(() => {
    try { return JSON.parse(sessionStorage.getItem(key) ?? "[]"); } catch { return []; }
  });
  useEffect(() => { sessionStorage.setItem(key, JSON.stringify(lines)); }, [key, lines]);

  const add = useCallback((product_id: string, quantity = 1, notes?: string) =>
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product_id === product_id && (l.notes ?? "") === (notes ?? ""));
      if (i >= 0) return ls.map((l, k) => (k === i ? { ...l, quantity: Math.min(99, l.quantity + quantity) } : l));
      return [...ls, { product_id, quantity, notes }];
    }), []);
  const setQty = useCallback((index: number, quantity: number) =>
    setLines((ls) => (quantity <= 0 ? ls.filter((_, k) => k !== index) : ls.map((l, k) => (k === index ? { ...l, quantity: Math.min(99, quantity) } : l)))), []);
  const clear = useCallback(() => setLines([]), []);
  return { lines, add, setQty, clear, count: lines.reduce((a, l) => a + l.quantity, 0) };
}
