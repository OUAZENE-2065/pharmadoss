import { strict as assert } from 'node:assert';
import test from 'node:test';
import {
  computeBasicStats,
  computeRecallBalance,
  computeSpcAndCapability,
} from './deterministic-calc';

test('Module 3 Method Transfer statistics compute mean, SD, and %RSD accurately', () => {
  const sending = computeBasicStats([99.2, 99.8, 99.5]);
  const receiving = computeBasicStats([99.5, 99.7, 99.6]);
  assert.equal(sending.n, 3);
  assert.equal(sending.mean, 99.5);
  assert.equal(receiving.mean, 99.6);
  const meanDiff = Number(Math.abs(sending.mean - receiving.mean).toFixed(2));
  assert.equal(meanDiff, 0.1);
  assert.ok(sending.rsdPct <= 2.0);
  assert.ok(receiving.rsdPct <= 2.0);
});

test('Module 6 APQR SPC & Cpk/Ppk computes control limits and flags low sample size (<30)', () => {
  const spc = computeSpcAndCapability([99.2, 99.8, 98.9, 100.1, 99.6, 100.4, 99.1, 99.7], 95.0, 105.0);
  assert.equal(spc.n, 8);
  assert.equal(spc.lowSampleWarning, true);
  assert.ok(spc.ucl > spc.cl && spc.cl > spc.lcl);
  assert.ok(spc.ppk > 1.0);
});

test('Module 7 ANPP Recall satisfies Manufactured = Quarantined + Returned + Unrecovered', () => {
  const bal = computeRecallBalance(20000, 80000, 65000);
  assert.equal(bal.manufactured, 100000);
  assert.equal(bal.unrecovered, 15000);
  assert.equal(bal.balanced, true);
  assert.equal(bal.recoveryRatePct, 81.3);
});
