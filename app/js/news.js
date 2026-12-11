import { html, ymd, longDate, plural } from './lib.js';
import { state, save } from './store.js';

let news = null, failed = false, pending = null;

/** Gets the latest briefing. Offline, the service worker answers with the last one downloaded. */
export function loadNews() {
  return (pending ??= (async () => {
    try {
      const r = await fetch('data/news.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(r.status);
      news = await r.json();
      failed = false;
    } catch { failed = true; }
    pending = null;
  })());
}

const day = () => ymd(new Date(news.generatedAt));
const items = () => news.topics.flatMap((t) => t.items);
const minutes = () => Math.max(1, Math.ceil(items().reduce((n, i) => n + `${i.title} ${i.summary}`.split(/\s+/).length, 0) / 200));
const isRead = () => state.settings.briefingRead === news?.generatedAt;

export function newsTile() {
  if (!news) return { title: failed ? 'Not available' : 'Loading', note: failed ? 'Check your connection' : '' };
  const n = `${plural(items().length, 'story', 'stories')}, ${minutes()} min`;
  return { title: day() === ymd() ? (isRead() ? 'Read' : 'Ready') : `From ${longDate(day()).split(' ')[0]}`, note: n };
}

const when = (iso, dateOnly) => {
  const d = new Date(iso);
  if (dateOnly) return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const safe = (u) => (/^https:\/\//.test(u) ? u : '#/news');

export function newsView() {
  return {
    tab: 'news',
    body: html`<header class="top"><h1>News</h1></header><div data-news><p class="quiet">Loading the briefing</p></div>`,
    async mount(root) {
      const box = root.querySelector('[data-news]');
      const draw = () => {
        if (!news) {
          box.innerHTML = html`<div class="empty"><h2>The briefing could not be loaded</h2><p>Check your connection and try again.</p><button class="btn" data-retry>Try again</button></div>`;
          box.querySelector('button').addEventListener('click', async () => { await loadNews(); draw(); });
          return;
        }
        const quiet = news.topics.filter((t) => !t.items.length).map((t) => t.name);
        box.innerHTML = html`
          <p class="edition"><b>${longDate(day())}</b><span>${minutes()} min read</span></p>
          ${day() !== ymd() && html`<p class="notice">This is the latest briefing available. Today's has not arrived yet.</p>`}
          ${news.topics.filter((t) => t.items.length).map((t) => html`<section class="topic"><h2>${t.name}</h2>
            ${t.items.map((i, k) => html`${i.tag && i.tag !== t.items[k - 1]?.tag && html`<h3 class="tag">${i.tag}</h3>`}<article><h3><a href="${safe(i.url)}" target="_blank" rel="noopener noreferrer">${i.title}</a></h3>
              ${i.summary && html`<p>${i.summary}</p>`}
              <footer>${i.source}, <time datetime="${i.published}">${when(i.published, i.dateOnly)}</time></footer></article>`)}</section>`)}
          ${quiet.length > 0 && html`<p class="quiet">No major news in: ${quiet.join(', ')}.</p>`}
          <p class="quiet">Headlines and summaries come from the publishers named.</p>`;
      };
      await loadNews();
      if (!root.isConnected) return;
      draw();
      if (news && !isRead()) { state.settings.briefingRead = news.generatedAt; await save(); }
    },
  };
}
