import type { ApiClient } from "./client.js";
import type { InvestmentV2, PageableInvestmentV2List } from "./types.js";

export interface SkippedInvestment {
  name: string;
  isin?: string;
}

export interface TickerResolution {
  tickers: string[];
  names: Record<string, string>;
  skipped: SkippedInvestment[];
}

export async function resolveTickers(
  client: ApiClient,
  investmentId?: number[],
  accountId?: number[],
): Promise<TickerResolution> {
  const data = await client.get<PageableInvestmentV2List>("/v2/investments", {
    depotId: accountId,
    includeHistoric: "true",
    perPage: 500,
  });

  const wanted = selectInvestments(data.investments ?? [], investmentId);

  return partitionByTicker(wanted);
}

function selectInvestments(
  investments: InvestmentV2[],
  investmentId?: number[],
): InvestmentV2[] {
  if (!investmentId || investmentId.length === 0) return investments;

  const ids = new Set(investmentId);

  return investments.filter((investment) => ids.has(investment.id));
}

function partitionByTicker(investments: InvestmentV2[]): TickerResolution {
  const tickers: string[] = [];
  const names: Record<string, string> = {};
  const skipped: SkippedInvestment[] = [];

  for (const investment of investments) {
    const ticker = investment.tickerSymbol?.trim();

    if (!ticker) {
      skipped.push({ name: investment.name, isin: investment.isin });
      continue;
    }

    if (!tickers.includes(ticker)) tickers.push(ticker);
    names[ticker] = investment.name;
  }

  return { tickers, names, skipped };
}
