// Single-series charts. Tapping a mark updates the readout line above the plot.
import { html } from './lib.js';

const W = 340, H = 150, L = 30, R = 10, T = 12, B = 22;

const niceMax = (v, whole) => {
  if (v <= 0) return whole ? 4 : 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = [1, 2, 4, 5, 10].map((m) => m * p).find((m) => m >= v);
  return whole ? Math.max(4, n) : n;
};

const frame = (c, body, rows, selected) => html`
  <figure class="chart" data-chart>
    <figcaption><b>${c.title}</b><span class="readout" aria-live="polite">${selected}</span></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.title}. ${selected}">${body}</svg>
    <details><summary>Show as table</summary>
      <table><thead><tr><th>${c.xName}</th><th>${c.yName}</th></tr></thead>
      <tbody>${rows.map((p) => html`<tr><td>${p.full ?? p.label}</td><td>${c.format(p.value)}</td></tr>`)}</tbody></table>
    </details>
  </figure>`;

const read = (c, p) => `${p.full ?? p.label}: ${c.format(p.value)}`;

/** c: {title, points:[{label, full, value}], format, whole, xName, yName} */
export function bars(c) {
  const n = c.points.length, max = niceMax(Math.max(...c.points.map((p) => p.value)), c.whole);
  const slot = (W - L - R) / n, w = Math.min(18, slot - 2);
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const last = n - 1;
  return frame(c, html`
    ${[0, max / 2, max].map((v) => html`<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="tick" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`)}
    ${c.points.map((p, i) => {
      const x = L + slot * i + (slot - w) / 2, top = y(p.value), base = y(0), r = Math.min(4, base - top);
      return html`
        ${p.value > 0 && html`<path class="bar ${i === last ? 'on' : ''}" data-i="${i}" d="M${x} ${base}V${top + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${base}z"/>`}
        ${(last - i) % Math.ceil(n / 4) === 0 && html`<text class="tick" x="${Math.min(x + w / 2, W - 18)}" y="${H - 6}" text-anchor="middle">${p.label}</text>`}
        <rect class="hit" data-i="${i}" data-read="${read(c, p)}" x="${L + slot * i}" y="0" width="${slot}" height="${H - B}"/>`;
    })}`, c.points, read(c, c.points[last]));
}

/** Same config as bars. lowerIsBetter flips the axis so that up always means better. */
export function line(c) {
  const vals = c.points.map((p) => p.value), n = c.points.length;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.15 || Math.max(hi * 0.05, 1);
  lo = Math.max(0, lo - pad); hi += pad;
  const left = 42;
  const x = (i) => left + (W - left - R - 6) * (n === 1 ? 0.5 : i / (n - 1));
  const y = (v) => { const f = (v - lo) / (hi - lo); return T + (H - T - B) * (c.lowerIsBetter ? f : 1 - f); };
  const d = c.points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  const last = n - 1, slot = (W - left - R) / n;
  return frame(c, html`
    ${[lo, (lo + hi) / 2, hi].map((v) => html`<line class="grid" x1="${left}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>
      <text class="tick" x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${(c.tick ?? c.format)(v)}</text>`)}
    <path class="line" d="${d}"/>
    ${c.points.map((p, i) => html`
      <circle class="dot ${i === last ? 'on' : ''}" data-i="${i}" cx="${x(i)}" cy="${y(p.value)}" r="4.5"/>
      ${(i === 0 || i === last) && n > 1 && html`<text class="tick" x="${x(i)}" y="${H - 6}" text-anchor="${i ? 'end' : 'start'}">${p.label}</text>`}
      <rect class="hit" data-i="${i}" data-read="${read(c, p)}" x="${x(i) - slot / 2}" y="0" width="${slot}" height="${H - B}"/>`)}
  `, c.points, read(c, c.points[last]));
}

export function wireCharts(root) {
  root.querySelectorAll('[data-chart]').forEach((fig) => {
    const pick = (e) => {
      const hit = e.target.closest?.('.hit');
      if (!hit) return;
      fig.querySelector('.readout').textContent = hit.dataset.read;
      fig.querySelectorAll('.bar,.dot').forEach((m) => m.classList.toggle('on', m.dataset.i === hit.dataset.i));
    };
    fig.addEventListener('click', pick);
    fig.addEventListener('pointerover', pick);
  });
}
