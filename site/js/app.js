import {
  rankForYear, defaultSelection, movers, peak, desireGap, change, formatShare, formatDelta,
} from './trends.js';

const PALETTE = ['#2563eb', '#e8833a', '#16a34a', '#dc2626', '#9333ea',
  '#0891b2', '#ca8a04', '#db2777', '#64748b', '#65a30d'];
const MAX_SELECTED = PALETTE.length;
const METRIC_HINT = {
  used: 'Share of respondents who used each language in the past year.',
  wanted: 'Share of respondents who want to work with each language next year.',
};

const $ = (sel) => document.querySelector(sel);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const pct = (v) => (v === null ? null : +(v * 100).toFixed(2));

const state = { metric: 'used', selected: [], from: 0, to: 0, snapshot: 0 };
const charts = {};
let data;
let moverRows = [];

function readHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  const names = new Set(data.languages.map((l) => l.name));
  const langs = (params.get('langs') || '').split(',').filter((n) => names.has(n));
  if (langs.length) state.selected = langs.slice(0, MAX_SELECTED);
  if (params.get('metric') === 'wanted') state.metric = 'wanted';
}

function writeHash() {
  const params = new URLSearchParams({ langs: state.selected.join(','), metric: state.metric });
  history.replaceState(null, '', `#${params}`);
}

function chartDefaults() {
  Chart.defaults.color = css('--muted');
  Chart.defaults.borderColor = css('--border');
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.maintainAspectRatio = false;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) Chart.defaults.animation = false;
}

function fillYearSelect(select, selectedIndex) {
  select.innerHTML = data.years.map((y, i) => `<option value="${i}">${y}</option>`).join('');
  select.value = String(selectedIndex);
}

function lang(name) {
  return data.languages.find((l) => l.name === name);
}

// ---------- KPIs ----------
function renderKpis() {
  const last = data.years.length - 1;
  const top = rankForYear(data.languages, 'used', last)[0];
  const { risers, fallers } = movers(data.languages, 'used', data.years, 0, last, { limit: 1 });
  const wanted = rankForYear(data.languages, 'wanted', last)[0];
  const tiles = [
    { label: `Most used in ${data.years[last]}`, value: top.name, sub: `${formatShare(top.share)} of respondents` },
    { label: 'Most wanted next', value: wanted.name, sub: `${formatShare(wanted.share)} want to use it` },
    risers[0] && { label: `Biggest riser since ${risers[0].from}`, value: risers[0].name,
      sub: `<span class="up">${formatDelta(risers[0].delta)}</span> · ${formatShare(risers[0].start)} → ${formatShare(risers[0].end)}` },
    fallers[0] && { label: `Biggest faller since ${fallers[0].from}`, value: fallers[0].name,
      sub: `<span class="down">${formatDelta(fallers[0].delta)}</span> · ${formatShare(fallers[0].start)} → ${formatShare(fallers[0].end)}` },
  ].filter(Boolean);
  $('#kpis').innerHTML = tiles.map((t) => `
    <div class="kpi"><div class="label">${t.label}</div><div class="value">${t.value}</div><div class="sub">${t.sub}</div></div>`).join('');
}

// ---------- Trend chart ----------
function renderChips() {
  $('#chips').innerHTML = state.selected.map((name, i) => `
    <span class="chip"><span class="swatch" style="background:${PALETTE[i]}"></span>${name}
      <button type="button" data-remove="${name}" aria-label="Remove ${name}">×</button></span>`).join('');
}

function renderTrend() {
  const datasets = state.selected.map((name, i) => ({
    label: name,
    data: lang(name)[state.metric].map(pct),
    borderColor: PALETTE[i],
    backgroundColor: PALETTE[i],
    borderWidth: 2.5,
    pointRadius: 3,
    pointHoverRadius: 5,
    spanGaps: false,
    tension: 0.25,
  }));
  $('#trend-hint').textContent = METRIC_HINT[state.metric];
  if (charts.trend) {
    charts.trend.data.datasets = datasets;
    charts.trend.update();
  } else {
    charts.trend = new Chart($('#trend-chart'), {
      type: 'line',
      data: { labels: data.years, datasets },
      options: {
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            itemSort: (a, b) => b.parsed.y - a.parsed.y,
            callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.y === null ? 'not asked' : `${c.parsed.y.toFixed(1)}%`}` },
          },
        },
        scales: {
          y: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } },
          x: { grid: { display: false } },
        },
      },
    });
  }
  renderChips();
  writeHash();
}

function addLanguage(name) {
  if (!lang(name) || state.selected.includes(name)) return;
  if (state.selected.length >= MAX_SELECTED) state.selected.shift();
  state.selected.push(name);
  renderTrend();
}

// ---------- Movers ----------
function renderMovers() {
  const { risers, fallers } = movers(data.languages, 'used', data.years, state.from, state.to, { limit: 7 });
  const rows = [...risers, ...fallers.reverse()];
  moverRows = rows;
  const up = css('--up');
  const down = css('--down');
  const config = {
    labels: rows.map((r) => (r.from !== data.years[state.from] ? `${r.name} (since ${r.from})` : r.name)),
    datasets: [{
      data: rows.map((r) => +r.delta.toFixed(2)),
      backgroundColor: rows.map((r) => (r.delta > 0 ? up : down)),
      borderRadius: 4,
    }],
  };
  if (charts.movers) {
    charts.movers.data = config;
    charts.movers.update();
    return;
  }
  charts.movers = new Chart($('#movers-chart'), {
    type: 'bar',
    data: config,
    options: {
      indexAxis: 'y',
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (c) => {
              const r = moverRows[c.dataIndex];
              return ` ${formatDelta(c.parsed.x)} (${formatShare(r.start)} → ${formatShare(r.end)})`;
            },
          },
        },
      },
      scales: {
        x: { ticks: { callback: (v) => `${v > 0 ? '+' : ''}${v} pts` } },
        y: { grid: { display: false } },
      },
    },
  });
}

// ---------- Snapshot + desire gap ----------
function renderSnapshot() {
  const i = state.snapshot;
  const top = rankForYear(data.languages, 'used', i).slice(0, 15);
  $('#snapshot-year-label').textContent = data.years[i];
  const config = {
    labels: top.map((r) => r.name),
    datasets: [
      { label: 'Used', data: top.map((r) => pct(r.share)), backgroundColor: css('--accent'), borderRadius: 3 },
      { label: 'Want to use', data: top.map((r) => pct(lang(r.name).wanted[i])), backgroundColor: '#e8833a', borderRadius: 3 },
    ],
  };
  if (charts.snapshot) {
    charts.snapshot.data = config;
    charts.snapshot.update();
  } else {
    charts.snapshot = new Chart($('#snapshot-chart'), {
      type: 'bar',
      data: config,
      options: {
        indexAxis: 'y',
        plugins: {
          legend: { position: 'top', align: 'end', labels: { boxWidth: 12 } },
          tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.x === null ? '–' : `${c.parsed.x.toFixed(1)}%`}` } },
        },
        scales: {
          x: { beginAtZero: true, ticks: { callback: (v) => `${v}%` } },
          y: { grid: { display: false } },
        },
      },
    });
  }

  const gap = desireGap(data.languages, i);
  const item = (r) => `<li><span>${r.name}</span><strong class="${r.gap > 0 ? 'up' : 'down'}">${formatDelta(r.gap)}</strong>
      <span class="detail">${formatShare(r.wanted)} want to use · ${formatShare(r.used)} used</span></li>`;
  $('#gap-list').innerHTML = gap.length
    ? `<li class="split">Wanted more than used</li>${gap.slice(0, 5).map(item).join('')}
       <li class="split">Used more than wanted</li>${gap.slice(-5).reverse().map(item).join('')}`
    : '<li>No “want to use” data for this year.</li>';
}

// ---------- Table ----------
const table = { sortKey: 'latest', dir: -1 };

function renderTable() {
  const last = data.years.length - 1;
  const filter = $('#table-filter').value.trim().toLowerCase();
  const rows = data.languages
    .filter((l) => l.name.toLowerCase().includes(filter))
    .map((l) => {
      const c = change(l, 'used', data.years, 0, last);
      const p = peak(l, 'used', data.years);
      return { l, latest: l.used[last] ?? -1, delta: c ? c.delta : -999, peak: p ? p.year : 0 };
    })
    .sort((a, b) => (table.sortKey === 'name'
      ? table.dir * a.l.name.localeCompare(b.l.name)
      : table.dir * (a[table.sortKey] - b[table.sortKey])));

  const cols = [['name', 'Language'], ...data.years.map((y) => [null, y]), ['latest', `${data.years[last]}`], ['delta', 'Change'], ['peak', 'Peak year']];
  $('#lang-table thead').innerHTML = `<tr>${cols.map(([key, label], idx) => {
    if (idx > 0 && idx <= data.years.length) return `<th scope="col" style="cursor:default">${label}</th>`;
    if (key === 'latest') return '';
    const sort = table.sortKey === key ? (table.dir < 0 ? 'descending' : 'ascending') : 'none';
    return `<th scope="col" data-sort="${key}" aria-sort="${sort}" tabindex="0">${label}</th>`;
  }).join('')}</tr>`;

  $('#lang-table tbody').innerHTML = rows.map(({ l, delta, peak: py }) => `<tr>
      <td><a href="#" data-add="${l.name}">${l.name}</a></td>
      ${l.used.map((v) => `<td class="${v === null ? 'na' : ''}">${formatShare(v)}</td>`).join('')}
      <td class="${delta === -999 ? 'na' : delta > 0 ? 'up' : 'down'}">${delta === -999 ? '–' : formatDelta(delta)}</td>
      <td>${py || '–'}</td></tr>`).join('');
}

function bindEvents() {
  document.querySelectorAll('.segmented button').forEach((btn) => btn.addEventListener('click', () => {
    state.metric = btn.dataset.metric;
    document.querySelectorAll('.segmented button').forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
    renderTrend();
  }));

  const search = $('#lang-search');
  const tryAdd = () => {
    const match = data.languages.find((l) => l.name.toLowerCase() === search.value.trim().toLowerCase());
    if (match) { addLanguage(match.name); search.value = ''; }
  };
  search.addEventListener('change', tryAdd);
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') tryAdd(); });

  $('#chips').addEventListener('click', (e) => {
    const name = e.target.dataset?.remove;
    if (!name) return;
    state.selected = state.selected.filter((n) => n !== name);
    renderTrend();
  });

  const from = $('#from-year');
  const to = $('#to-year');
  const onRange = () => {
    let a = +from.value;
    let b = +to.value;
    if (a >= b) { if (document.activeElement === from) b = Math.min(a + 1, data.years.length - 1); else a = Math.max(b - 1, 0); }
    if (a >= b) a = b - 1;
    from.value = String(a); to.value = String(b);
    state.from = a; state.to = b;
    renderMovers();
  };
  from.addEventListener('change', onRange);
  to.addEventListener('change', onRange);

  $('#snapshot-year').addEventListener('change', (e) => { state.snapshot = +e.target.value; renderSnapshot(); });

  $('#table-filter').addEventListener('input', renderTable);
  $('#lang-table thead').addEventListener('click', (e) => sortBy(e.target.dataset?.sort));
  $('#lang-table thead').addEventListener('keydown', (e) => { if (e.key === 'Enter') sortBy(e.target.dataset?.sort); });
  $('#lang-table tbody').addEventListener('click', (e) => {
    const name = e.target.dataset?.add;
    if (!name) return;
    e.preventDefault();
    addLanguage(name);
    $('#trend-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function sortBy(key) {
  if (!key) return;
  table.dir = table.sortKey === key ? -table.dir : key === 'name' ? 1 : -1;
  table.sortKey = key;
  renderTable();
}

async function main() {
  const res = await fetch('data/languages.json');
  data = await res.json();
  const last = data.years.length - 1;

  const total = data.respondents.total.reduce((a, b) => a + b, 0);
  $('#total-responses').textContent = total.toLocaleString('en-US');
  document.querySelectorAll('#year-span, .year-span').forEach((el) => { el.textContent = `${data.years[0]}–${data.years[last]}`; });
  $('#lang-options').innerHTML = data.languages.map((l) => `<option value="${l.name}">`).join('');

  state.selected = defaultSelection(data.languages, 6);
  state.from = 0;
  state.to = last;
  state.snapshot = last;
  readHash();
  if (state.metric === 'wanted') {
    document.querySelectorAll('.segmented button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.metric === 'wanted')));
  }
  fillYearSelect($('#from-year'), state.from);
  fillYearSelect($('#to-year'), state.to);
  fillYearSelect($('#snapshot-year'), state.snapshot);

  chartDefaults();
  renderKpis();
  renderTrend();
  renderMovers();
  renderSnapshot();
  renderTable();
  bindEvents();
}

main().catch((err) => {
  console.error(err);
  $('#kpis').innerHTML = '<div class="kpi">Could not load data/languages.json. Serve the site over HTTP (see README).</div>';
});
