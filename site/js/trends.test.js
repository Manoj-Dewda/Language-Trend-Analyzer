import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rankForYear, defaultSelection, change, movers, peak, desireGap, formatShare, formatDelta,
} from './trends.js';

const years = [2020, 2021, 2022];
const languages = [
  { name: 'Python', used: [0.40, 0.45, 0.50], wanted: [0.30, 0.32, 0.35] },
  { name: 'Java', used: [0.40, 0.36, 0.30], wanted: [0.10, 0.09, 0.08] },
  { name: 'Rust', used: [null, 0.05, 0.10], wanted: [null, 0.15, 0.18] },
  { name: 'Tiny', used: [0.001, 0.002, 0.004], wanted: [0.001, 0.001, 0.001] },
];

test('rankForYear sorts by share and drops untracked languages', () => {
  assert.deepEqual(rankForYear(languages, 'used', 0).map((r) => r.name), ['Java', 'Python', 'Tiny']);
  assert.equal(rankForYear(languages, 'used', 2)[0].name, 'Python');
});

test('defaultSelection uses the latest year', () => {
  assert.deepEqual(defaultSelection(languages, 2), ['Python', 'Java']);
});

test('change is in percentage points', () => {
  const c = change(languages[1], 'used', years, 0, 2);
  assert.equal(c.from, 2020);
  assert.ok(Math.abs(c.delta - -10) < 1e-9);
});

test('change starts from the first tracked year for languages added later', () => {
  const c = change(languages[2], 'used', years, 0, 2);
  assert.equal(c.from, 2021);
  assert.ok(Math.abs(c.delta - 5) < 1e-9);
});

test('change is null when the end year is untracked', () => {
  assert.equal(change(languages[2], 'used', years, 0, 0), null);
});

test('movers splits risers and fallers and ignores tiny languages', () => {
  const { risers, fallers } = movers(languages, 'used', years, 0, 2);
  assert.deepEqual(risers.map((r) => r.name), ['Python', 'Rust']);
  assert.deepEqual(fallers.map((r) => r.name), ['Java']);
});

test('peak finds the highest share', () => {
  assert.deepEqual(peak(languages[1], 'used', years), { share: 0.40, year: 2020 });
});

test('desireGap ranks languages wanted more than used first', () => {
  const gap = desireGap(languages, 2);
  assert.equal(gap[0].name, 'Rust');
  assert.equal(gap.at(-1).name, 'Java');
  assert.ok(!gap.some((r) => r.name === 'Tiny'));
});

test('formatting', () => {
  assert.equal(formatShare(0.4567), '45.7%');
  assert.equal(formatShare(null), '–');
  assert.equal(formatDelta(3.21), '+3.2 pts');
  assert.equal(formatDelta(-1.05), '−1.1 pts');
  assert.equal(formatDelta(-0.01), '0.0 pts');
});
