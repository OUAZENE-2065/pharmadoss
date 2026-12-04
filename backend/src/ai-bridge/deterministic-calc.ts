export interface BasicStats {
  n: number;
  mean: number;
  sd: number;
  rsdPct: number;
}

export function computeBasicStats(values: number[]): BasicStats {
  const n = values.length;
  if (n === 0) {
    return { n: 0, mean: 0, sd: 0, rsdPct: 0 };
  }
  const mean = values.reduce((acc, v) => acc + v, 0) / n;
  const variance =
    n > 1 ? values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1) : 0;
  const sd = Math.sqrt(variance);
  const rsdPct = mean !== 0 ? (sd / Math.abs(mean)) * 100 : 0;
  return {
    n,
    mean: Number(mean.toFixed(4)),
    sd: Number(sd.toFixed(4)),
    rsdPct: Number(rsdPct.toFixed(2)),
  };
}

export interface SpcResult {
  n: number;
  mean: number;
  sd: number;
  cl: number;
  ucl: number;
  lcl: number;
  ppk: number;
  cpk: number;
  lowSampleWarning: boolean;
}

export function computeSpcAndCapability(
  values: number[],
  lsl = 95.0,
  usl = 105.0,
): SpcResult {
  const { n, mean, sd } = computeBasicStats(values);
  const sigma = sd > 0 ? sd : 0.01;
  // Moving range estimate for Individuals (I-MR) within-subgroup sigma
  let mrSum = 0;
  for (let i = 1; i < n; i++) {
    mrSum += Math.abs(values[i] - values[i - 1]);
  }
  const mrBar = n > 1 ? mrSum / (n - 1) : 0;
  const withinSigma = mrBar > 0 ? mrBar / 1.128 : sigma;

  const cl = Number(mean.toFixed(2));
  const ucl = Number((mean + 3 * withinSigma).toFixed(2));
  const lcl = Number((mean - 3 * withinSigma).toFixed(2));

  const cpuOverall = (usl - mean) / (3 * sigma);
  const cplOverall = (mean - lsl) / (3 * sigma);
  const ppk = Number(Math.min(cpuOverall, cplOverall).toFixed(2));

  const cpuWithin = (usl - mean) / (3 * withinSigma);
  const cplWithin = (mean - lsl) / (3 * withinSigma);
  const cpk = Number(Math.min(cpuWithin, cplWithin).toFixed(2));

  return {
    n,
    mean: Number(mean.toFixed(2)),
    sd: Number(sd.toFixed(3)),
    cl,
    ucl,
    lcl,
    ppk,
    cpk,
    lowSampleWarning: n < 30,
  };
}

export interface RecallBalance {
  manufactured: number;
  quarantined: number;
  dispatched: number;
  returned: number;
  unrecovered: number;
  recoveryRatePct: number;
  balanced: boolean;
}

export function computeRecallBalance(
  quarantined: number,
  dispatched: number,
  returned: number,
): RecallBalance {
  const safeQuarantined = Math.max(0, Math.round(quarantined));
  const safeDispatched = Math.max(0, Math.round(dispatched));
  const safeReturned = Math.max(0, Math.round(returned));
  const manufactured = safeQuarantined + safeDispatched;
  const unrecovered = Math.max(0, safeDispatched - safeReturned);
  const recoveryRatePct =
    safeDispatched > 0 ? Number(((safeReturned / safeDispatched) * 100).toFixed(1)) : 100;

  return {
    manufactured,
    quarantined: safeQuarantined,
    dispatched: safeDispatched,
    returned: safeReturned,
    unrecovered,
    recoveryRatePct,
    balanced: manufactured === safeQuarantined + safeReturned + unrecovered,
  };
}
