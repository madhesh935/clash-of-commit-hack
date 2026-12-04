import { Forecast, ForecastPoint } from '@/types';

/**
 * Deterministic PRNG (Mulberry32) so sandbox Monte Carlo runs are repeatable.
 */
function mulberry32(seed: number) {
  let a = seed;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ForecastScenarioInput {
  accountId: string;
  startingBalancePaise: number;
  baseMonthlyIncomePaise: number;
  baseMonthlyExpensePaise: number;
  horizonDays: number;
  revenueChangePct: number;
  expenseIncreasePct: number;
  customerDelayDays: number;
  inventoryCostChangePct: number;
  monthlyInvestmentPaise: number;
  unexpectedExpensePaise: number;
  seed?: number;
}

export function runDeterministicMonteCarlo(input: ForecastScenarioInput): Forecast {
  const scenarioCount = 500;
  const steps = Math.max(6, Math.round(input.horizonDays / 5));
  const rand = mulberry32(input.seed ?? 42026);

  const adjIncome = input.baseMonthlyIncomePaise * (1 + input.revenueChangePct / 100);
  const adjExpense =
    input.baseMonthlyExpensePaise *
    (1 + input.expenseIncreasePct / 100 + input.inventoryCostChangePct / 300);

  const dailyNet = (adjIncome - adjExpense - input.monthlyInvestmentPaise) / 30;
  const delayDragPaise = Math.round((input.customerDelayDays / 30) * adjIncome * 0.45);

  const paths: number[][] = [];
  let shortageRuns = 0;

  for (let s = 0; s < scenarioCount; s++) {
    let bal = input.startingBalancePaise - input.unexpectedExpensePaise;
    const path: number[] = [];
    let hitShortage = false;

    for (let step = 0; step <= steps; step++) {
      const day = Math.round((step / steps) * input.horizonDays);
      if (step > 0) {
        const dt = input.horizonDays / steps;
        const shock = (rand() - 0.48) * adjExpense * 0.22;
        const delayImpact = day <= input.customerDelayDays ? -delayDragPaise / Math.max(1, steps / 3) : 0;
        bal = Math.round(bal + dailyNet * dt + shock + delayImpact);
      }
      if (bal < 15_000_000 && input.accountId === 'acc_business_01') {
        hitShortage = true;
      } else if (bal < 5_000_000 && input.accountId !== 'acc_business_01') {
        hitShortage = true;
      }
      path.push(bal);
    }
    if (hitShortage) shortageRuns++;
    paths.push(path);
  }

  const points: ForecastPoint[] = [];
  let shortageDate: string | null = null;
  const start = new Date('2026-12-04T00:00:00+05:30');

  for (let step = 0; step <= steps; step++) {
    const col = paths.map((p) => p[step]).sort((a, b) => a - b);
    const p10 = col[Math.floor(scenarioCount * 0.1)];
    const p50 = col[Math.floor(scenarioCount * 0.5)];
    const p90 = col[Math.floor(scenarioCount * 0.9)];
    const day = Math.round((step / steps) * input.horizonDays);
    const dt = new Date(start.getTime() + day * 86400_000);
    const isoDate = dt.toISOString().slice(0, 10);

    if (!shortageDate && p10 < 15_000_000 && day > 0) {
      shortageDate = isoDate;
    }

    points.push({
      day,
      date: isoDate,
      actualPaise: step === 0 ? input.startingBalancePaise : undefined,
      p10Paise: p10,
      p50Paise: p50,
      p90Paise: p90,
    });
  }

  const finalPoint = points[points.length - 1];
  return {
    id: `fc_${input.accountId}_${input.horizonDays}`,
    name: `${input.horizonDays}-Day Deterministic Forecast`,
    accountId: input.accountId,
    horizonDays: input.horizonDays,
    predictedMonthlyExpenditurePaise: Math.round(adjExpense),
    expectedIncomePaise: Math.round(adjIncome),
    projectedSavingsPaise: Math.round(adjIncome - adjExpense),
    futureAccountBalancePaise: finalPoint?.p50Paise ?? input.startingBalancePaise,
    shortageProbabilityPct: Number(((shortageRuns / scenarioCount) * 100).toFixed(1)),
    shortageDate,
    scenarioCount,
    points,
  };
}

export interface SipProjectionPoint {
  year: number;
  investedPaise: number;
  nominalValuePaise: number;
  inflationAdjustedPaise: number;
}

export function calculateSipProjection(
  monthlySipPaise: number,
  years: number,
  annualReturnPct: number,
  inflationPct: number
): SipProjectionPoint[] {
  const points: SipProjectionPoint[] = [];
  const monthlyRate = annualReturnPct / 100 / 12;
  let nominal = 0;
  let invested = 0;

  for (let y = 1; y <= years; y++) {
    for (let m = 0; m < 12; m++) {
      nominal = (nominal + monthlySipPaise) * (1 + monthlyRate);
      invested += monthlySipPaise;
    }
    const inflationFactor = Math.pow(1 + inflationPct / 100, y);
    points.push({
      year: y,
      investedPaise: Math.round(invested),
      nominalValuePaise: Math.round(nominal),
      inflationAdjustedPaise: Math.round(nominal / inflationFactor),
    });
  }
  return points;
}

