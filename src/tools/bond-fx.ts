import type { ApiClient } from "../api/client.js";
import type { ExchangeRate, InvestmentV2 } from "../api/types.js";

export interface PurchaseFx {
  from: string;
  to: string;
  date: string;
  rate: number;
}

const FX_TOLERANCE = 0.03;

export function foreignQuoteCurrency(inv: InvestmentV2): string | undefined {
  if (inv.quoteNotation !== "PERCENT") return undefined;
  const quoteCurrency = inv.quoteAndValuation?.quote?.currency;
  if (!quoteCurrency || quoteCurrency === inv.currency) return undefined;
  return quoteCurrency;
}

export function purchaseDate(inv: InvestmentV2): string | undefined {
  return inv.timestamps?.createdAt?.slice(0, 10);
}

export function fxExplainsRatio(ratio: string, fx: PurchaseFx): boolean {
  const value = Number(ratio);
  if (!Number.isFinite(value) || fx.rate <= 0) return false;
  return Math.abs(value / fx.rate - 1) <= FX_TOLERANCE;
}

export function fxMismatchFlag(label: string, ratio: string, fx: PurchaseFx): string {
  return `⚠ CURRENCY MISMATCH: ${label} reconciles on lots, and the price ratio ${ratio} equals the ${fx.from}→${fx.to} rate on ${fx.date} (${fx.rate}). The bank price is in ${fx.from}, our purchase price is not converted the same way, and the ${fx.from} quote is used as ${fx.to} (FX rate 1). Market value and P&L are likely off by this rate. Check the bank import, not the bookings.`;
}

export async function fetchPurchaseFx(client: ApiClient, inv: InvestmentV2): Promise<PurchaseFx | undefined> {
  const from = foreignQuoteCurrency(inv);
  const date = purchaseDate(inv);
  if (!from || !date) return undefined;
  try {
    const data = await client.getAnonymous<ExchangeRate>("/v1/exchangeRates", { from, to: inv.currency, date });
    return { from, to: inv.currency, date, rate: data.rate };
  } catch {
    return undefined;
  }
}
