// Small hand-built SVG charts: horizontal bars and a line. No library, so the page keeps a strict CSP.
// Each chart has a hover/focus tooltip and a "Table" toggle that shows the same numbers as a table.
import { esc } from './view.js';

const tip = () => document.getElementById('tooltip');

export function showTip(html, x, y) {
  const t = tip();
  t.innerHTML = html;
  t.hidden = false;
  const r = t.getBoundingClientRect();
  const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14));
  const top = y - r.height - 12 < 8 ? y + 16 : y - r.height - 12;
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}
export const hideTip = () => { tip().hidden = true; };

function frame(el, title, svg, tableHtml) {
  const showTable = el.dataset.table === '1';
  el.innerHTML = `<div class="chart-tools"><button type="button" class="link small" data-toggle-table aria-pressed="${showTable}">${showTable ? 'Show chart' : 'Show table'}</button></div>
    <div class="chart-body" ${showTable ? 'hidden' : ''}>${svg}</div>
    <div class="chart-table" ${showTable ? '' : 'hidden'}>${tableHtml}</div>`;
  el.querySelector('[data-toggle-table]').onclick = () => { el.dataset.table = showTable ? '0' : '1'; el._render(); };
  const svgEl = el.querySelector('svg');
  if (svgEl) svgEl.setAttribute('aria-label', title);
}

const table = (head, rows) => `<table><thead><tr>${head.map((h, i) => `<th scope="col"${i ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

function barPath(x, y, w, h) {
  if (w <= 4) return `M${x},${y}h${Math.max(w, 0)}v${h}h${-Math.max(w, 0)}z`;
  return `M${x},${y}h${w - 4}a4,4 0 0 1 4,4v${h - 8}a4,4 0 0 1 -4,4h${-(w - 4)}z`;
}

// rows: [{ label, value, tone?: 'crit' | 'warn', note? }]
export function barChart(el, rows, { title, format = v => String(v), valueName = 'Value' } = {}) {
  el._render = () => {
    const width = Math.max(280, el.clientWidth || 480);
    const longest = Math.max(...rows.map(r => String(r.label).length), 4);
    const labelW = Math.min(Math.round(width * 0.5), Math.max(80, Math.round(longest * 7.4 + 20)));
    const valueW = 64;
    const rowH = 34, barH = 16;
    const height = rows.length * rowH + 8;
    const max = Math.max(1, ...rows.map(r => r.value));
    const plotW = width - labelW - valueW;
    const body = rows.map((r, i) => {
      const y = 4 + i * rowH;
      const w = Math.round((r.value / max) * plotW);
      const by = y + (rowH - barH) / 2;
      const aria = `${r.label}: ${format(r.value)}${r.note ? '. ' + r.note : ''}`;
      return `<g class="row" tabindex="0" role="listitem" aria-label="${esc(aria)}" data-i="${i}">
        <rect class="hit" x="0" y="${y}" width="${width}" height="${rowH}" />
        <text class="axis-label" x="${labelW - 12}" y="${y + rowH / 2}" text-anchor="end" dominant-baseline="central">${esc(r.label)}</text>
        <line class="base" x1="${labelW}" x2="${labelW}" y1="${y + 4}" y2="${y + rowH - 4}" />
        ${r.value > 0 ? `<path class="bar ${r.tone || ''}" d="${barPath(labelW, by, w, barH)}" />` : ''}
        <text class="value" x="${labelW + w + 8}" y="${y + rowH / 2}" dominant-baseline="central">${esc(format(r.value))}</text>
      </g>`;
    }).join('');
    const svg = `<svg role="list" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
    frame(el, title, svg, table(['', valueName], rows.map(r => [r.label, format(r.value)])));
    el.querySelectorAll('g.row').forEach(g => {
      const r = rows[g.dataset.i];
      const html = `<b>${esc(r.label)}</b><span>${esc(valueName)}: ${esc(format(r.value))}</span>${r.note ? `<span class="muted">${esc(r.note)}</span>` : ''}`;
      g.addEventListener('pointermove', e => showTip(html, e.clientX, e.clientY));
      g.addEventListener('pointerleave', hideTip);
      g.addEventListener('focus', () => { const b = g.getBoundingClientRect(); showTip(html, b.left + labelW, b.top); });
      g.addEventListener('blur', hideTip);
    });
  };
  el._render();
}

// points: [{ label: 'Mon 16', value, full: 'Monday 16 Nov' }]
export function lineChart(el, points, { title, valueName = 'Complaints', format = v => String(v) } = {}) {
  el._render = () => {
    const width = Math.max(300, el.clientWidth || 640);
    const height = 220;
    const m = { l: 36, r: 20, t: 16, b: 28 };
    const pw = width - m.l - m.r, ph = height - m.t - m.b;
    const rawMax = Math.max(1, ...points.map(p => p.value));
    const step = rawMax <= 5 ? 1 : rawMax <= 10 ? 2 : 5;
    const max = Math.ceil(rawMax / step) * step;
    const x = i => m.l + (points.length === 1 ? pw / 2 : (i / (points.length - 1)) * pw);
    const y = v => m.t + ph - (v / max) * ph;
    let grid = '';
    for (let v = 0; v <= max; v += step) grid += `<line class="grid" x1="${m.l}" x2="${width - m.r}" y1="${y(v)}" y2="${y(v)}" /><text class="tick" x="${m.l - 8}" y="${y(v)}" text-anchor="end" dominant-baseline="central">${v}</text>`;
    const every = width < 520 ? 3 : 2;
    const xl = points.map((p, i) => (i % every === (points.length - 1) % every) ? `<text class="tick" x="${x(i)}" y="${height - 8}" text-anchor="middle">${esc(p.label)}</text>` : '').join('');
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join('');
    const area = `${line}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
    const last = points[points.length - 1];
    const svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
      ${grid}<line class="base" x1="${m.l}" x2="${width - m.r}" y1="${y(0)}" y2="${y(0)}" />
      <path class="area" d="${area}" /><path class="line" d="${line}" />
      <circle class="dot" cx="${x(points.length - 1)}" cy="${y(last.value)}" r="4" />
      <text class="value" x="${x(points.length - 1) - 8}" y="${y(last.value) - 12}" text-anchor="end">${esc(format(last.value))} today</text>
      ${xl}
      <line class="cross" id="cross" x1="0" x2="0" y1="${m.t}" y2="${y(0)}" hidden />
      <circle class="dot hover" id="crossDot" r="4" hidden />
      <rect class="hit" x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" tabindex="0" aria-label="${esc(title)}. Use left and right arrow keys to read each day." />
    </svg>`;
    frame(el, title, svg, table(['Day', valueName], points.map(p => [p.full, format(p.value)])));
    const s = el.querySelector('svg');
    if (!s) return;
    const hit = s.querySelector('.hit'), cross = s.querySelector('#cross'), dot = s.querySelector('#crossDot');
    let idx = points.length - 1;
    const show = (i, cx, cy) => {
      idx = Math.max(0, Math.min(points.length - 1, i));
      const p = points[idx];
      cross.setAttribute('x1', x(idx)); cross.setAttribute('x2', x(idx)); cross.removeAttribute('hidden');
      dot.setAttribute('cx', x(idx)); dot.setAttribute('cy', y(p.value)); dot.removeAttribute('hidden');
      showTip(`<b>${esc(p.full)}</b><span>${esc(valueName)}: ${esc(format(p.value))}</span>`, cx, cy);
    };
    const hide = () => { cross.setAttribute('hidden', ''); dot.setAttribute('hidden', ''); hideTip(); };
    hit.addEventListener('pointermove', e => {
      const b = s.getBoundingClientRect();
      const i = Math.round(((e.clientX - b.left - m.l) / pw) * (points.length - 1));
      show(i, e.clientX, e.clientY);
    });
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('blur', hide);
    hit.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = idx + (e.key === 'ArrowRight' ? 1 : -1);
      const b = s.getBoundingClientRect();
      show(i, b.left + x(Math.max(0, Math.min(points.length - 1, i))), b.top + y(points[Math.max(0, Math.min(points.length - 1, i))].value));
    });
    hit.addEventListener('focus', () => { const b = s.getBoundingClientRect(); show(idx, b.left + x(idx), b.top + y(points[idx].value)); });
  };
  el._render();
}

// Re-draw charts when their container changes width.
const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(entries => {
  for (const e of entries) {
    const el = e.target;
    const w = Math.round(e.contentRect.width);
    if (el._render && el._w !== w && w > 0) { el._w = w; el._render(); }
  }
}) : null;
export const watch = el => ro && ro.observe(el);
