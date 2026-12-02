// Pure functions over the dataset, kept free of DOM code so they can be
// unit-tested with `node --test`.
//
// Dataset shape (built by pipeline/build_dataset.py):
//   { years: [2017, ...], respondents: {used: [...], wanted: [...]},
//     languages: [{ name, used: [share|null, ...], wanted: [share|null, ...] }] }
// A share is the fraction of respondents who answered the question that year.
// null means the language was not an answer option that year.

export function valueAt(lang, metric, yearIndex) {
  const v = lang[metric][yearIndex];
  return v === undefined ? null : v;
}

/** Languages ranked by share in one year, highest first. Languages without data that year are dropped. */
export function rankForYear(languages, metric, yearIndex) {
  return languages
    .filter((l) => valueAt(l, metric, yearIndex) !== null)
    .map((l) => ({ name: l.name, share: valueAt(l, metric, yearIndex) }))
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
}

/** The n most-used languages in the latest year: the default chart selection. */
export function defaultSelection(languages, n = 6) {
  const last = languages[0]?.used.length - 1;
  return rankForYear(languages, 'used', last).slice(0, n).map((r) => r.name);
}

/**
 * Change in share between two years, in percentage points.
 * If the language was not tracked in `fromIndex`, its first tracked year after it is used instead
 * (and reported as `from`), so a language added mid-series still gets a fair comparison.
 */
export function change(lang, metric, years, fromIndex, toIndex) {
  const end = valueAt(lang, metric, toIndex);
  if (end === null) return null;
  for (let i = fromIndex; i < toIndex; i++) {
    const start = valueAt(lang, metric, i);
    if (start !== null) {
      return { name: lang.name, from: years[i], to: years[toIndex], start, end, delta: (end - start) * 100 };
    }
  }
  return null;
}

/**
 * Biggest risers and fallers between two years.
 * Languages under `minShare` in both years are ignored so tiny ones don't dominate.
 */
export function movers(languages, metric, years, fromIndex, toIndex, { minShare = 0.02, limit = 8 } = {}) {
  const changes = languages
    .map((l) => change(l, metric, years, fromIndex, toIndex))
    .filter((c) => c && Math.max(c.start, c.end) >= minShare);
  const risers = changes.filter((c) => c.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, limit);
  const fallers = changes.filter((c) => c.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, limit);
  return { risers, fallers };
}

/** Peak share and the year it happened. */
export function peak(lang, metric, years) {
  let best = null;
  lang[metric].forEach((v, i) => {
    if (v !== null && (best === null || v > best.share)) best = { share: v, year: years[i] };
  });
  return best;
}

/**
 * "Desire gap" for one year: share who want to work with a language next year minus share who use it.
 * Positive means more developers want it than use it.
 */
export function desireGap(languages, yearIndex, { minShare = 0.03 } = {}) {
  return languages
    .map((l) => ({ name: l.name, used: valueAt(l, 'used', yearIndex), wanted: valueAt(l, 'wanted', yearIndex) }))
    .filter((r) => r.used !== null && r.wanted !== null && Math.max(r.used, r.wanted) >= minShare)
    .map((r) => ({ ...r, gap: (r.wanted - r.used) * 100 }))
    .sort((a, b) => b.gap - a.gap);
}

export function formatShare(share) {
  return share === null ? '–' : `${(share * 100).toFixed(1)}%`;
}

export function formatDelta(delta) {
  if (Math.abs(delta) < 0.05) return '0.0 pts';
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `${sign}${Math.abs(delta).toFixed(1)} pts`;
}
