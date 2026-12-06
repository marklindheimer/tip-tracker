import type { Cents } from "./money.ts";
import type { PayStub, Shift } from "./models.ts";

/**
 * The only tipshare rule. Change the rate or which tip types count here,
 * or pass another config into `tipshareCents`. Shifts, weeks, migration,
 * and stub matching all call that function.
 */
export type TipshareConfig = {
  rateNumerator: number;
  rateDenominator: number;
  applyToCash: boolean;
  applyToCard: boolean;
  applyToTransfer: boolean;
};

/** 13.5% of card tips and transfer tips. Cash is not included. */
export const DEFAULT_TIPSHARE_CONFIG: TipshareConfig = {
  rateNumerator: 135,
  rateDenominator: 1000,
  applyToCash: false,
  applyToCard: true,
  applyToTransfer: true,
};

export type TipshareBasis = {
  cashTipsCents: Cents;
  cardTipsCents: Cents;
  transferTipCents: Cents;
};

export type TipshareQuote = {
  rate: number;
  source: "formula";
  amountCents: Cents;
};

export type StubTipshareMatch = {
  calculatedCents: Cents;
  stubTipshareCents: Cents;
  /** Calculated minus the stub's tip share line. Positive means the formula is higher. */
  differenceCents: Cents;
};

export function tipshareRate(config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG): number {
  if (!Number.isInteger(config.rateDenominator) || config.rateDenominator <= 0) {
    throw new Error("Tipshare rate is not configured");
  }
  if (!Number.isInteger(config.rateNumerator)) {
    throw new Error("Tipshare rate is not configured");
  }
  return config.rateNumerator / config.rateDenominator;
}

export function tipshareBaseCents(
  basis: TipshareBasis,
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
): Cents {
  let base = 0;
  if (config.applyToCash) base += basis.cashTipsCents;
  if (config.applyToCard) base += basis.cardTipsCents;
  if (config.applyToTransfer) base += basis.transferTipCents;
  return base;
}

export function tipshareCents(
  basis: TipshareBasis,
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
): Cents {
  const base = tipshareBaseCents(basis, config);
  return Math.round((base * config.rateNumerator) / config.rateDenominator);
}

export function quoteForShift(
  shift: Shift,
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
): TipshareQuote {
  return {
    rate: tipshareRate(config),
    source: "formula",
    amountCents: tipshareCents(
      {
        cashTipsCents: shift.cashTipsCents,
        cardTipsCents: shift.cardTipsCents,
        transferTipCents: shift.transferTipCents,
      },
      config,
    ),
  };
}

/**
 * Compares the formula, applied to the stub's non-cash tips and transfer tip,
 * with the tip share line printed on the stub.
 */
export function matchStubTipshare(
  stub: Pick<PayStub, "nonCashTipsCents" | "transferTipContributionCents" | "tipShareContributionCents">,
  config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG,
): StubTipshareMatch {
  const calculatedCents = tipshareCents(
    {
      cashTipsCents: 0,
      cardTipsCents: stub.nonCashTipsCents,
      transferTipCents: stub.transferTipContributionCents,
    },
    config,
  );
  return {
    calculatedCents,
    stubTipshareCents: stub.tipShareContributionCents,
    differenceCents: calculatedCents - stub.tipShareContributionCents,
  };
}

export function describeTipshare(config: TipshareConfig = DEFAULT_TIPSHARE_CONFIG): string {
  const parts: string[] = [];
  if (config.applyToCash) parts.push("cash");
  if (config.applyToCard) parts.push("card");
  if (config.applyToTransfer) parts.push("transfer");
  const of = parts.length > 0 ? parts.join(" + ") : "no";
  return `${formatRatePercent(tipshareRate(config))} of ${of} tips`;
}

/** One decimal, so 135/1000 displays as 13.5%. */
export function formatRatePercent(rate: number): string {
  const tenths = Math.round(rate * 1000);
  const sign = tenths < 0 ? "-" : "";
  const absolute = Math.abs(tenths);
  return `${sign}${Math.floor(absolute / 10)}.${absolute % 10}%`;
}

export function coerceTipshareConfig(value: unknown): TipshareConfig {
  if (!value || typeof value !== "object") return { ...DEFAULT_TIPSHARE_CONFIG };
  const row = value as Partial<TipshareConfig>;
  const rateNumerator = Number.isInteger(row.rateNumerator)
    ? (row.rateNumerator as number)
    : DEFAULT_TIPSHARE_CONFIG.rateNumerator;
  const rateDenominator =
    Number.isInteger(row.rateDenominator) && (row.rateDenominator as number) > 0
      ? (row.rateDenominator as number)
      : DEFAULT_TIPSHARE_CONFIG.rateDenominator;
  return {
    rateNumerator,
    rateDenominator,
    applyToCash: typeof row.applyToCash === "boolean" ? row.applyToCash : DEFAULT_TIPSHARE_CONFIG.applyToCash,
    applyToCard: typeof row.applyToCard === "boolean" ? row.applyToCard : DEFAULT_TIPSHARE_CONFIG.applyToCard,
    applyToTransfer:
      typeof row.applyToTransfer === "boolean" ? row.applyToTransfer : DEFAULT_TIPSHARE_CONFIG.applyToTransfer,
  };
}
