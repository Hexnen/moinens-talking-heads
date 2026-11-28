// lead v16: is a cold quote re-layout's cost kept by the PAGE (font sizes / shaping caches) or by the element? On a fresh page:
// pass A measures the quote (caption box) at the 8 fitQuote ladder sizes in a hidden host (cold), pass B does the same in a NEW
// host (same text), pass C a new host with other words at the same sizes, pass D the first text at new sizes.
await new Promise(r => setTimeout(r, 15000));
const H = document.documentElement.clientHeight;
const K = await import('/modules/moinens-talking-heads/scripts/spectacle/intro-kit.mjs');
const Lay = await import('/modules/moinens-talking-heads/scripts/spectacle/intro-layout.mjs');
const q = 'This world is under our protection now. Kneel, and you will live.';
const other = 'Gather round, heroes: the night is long and the city is waiting for us.';
const base = Math.max(Lay.INTRO.quote.px, Lay.INTRO.quote.size * H * 1.3), floor = Math.max(Lay.INTRO.quote.px, Lay.INTRO.quote.floor * H);
const ladder = Array.from({ length: 8 }, (_, i) => base - ((base - floor) * i) / 7);
const pass = (text, sizes) => {
  const host = K.el('div', 'mth-spectacle mth-in mth-in-v-page'); Object.assign(host.style, { visibility: 'hidden', pointerEvents: 'none' });
  const c = K.captionEls(text.split(/\s+/)); host.append(c.caption); document.body.append(host);
  void host.offsetWidth;
  const out = [];
  for (const s of sizes) { const t = performance.now(); c.quoteEl.style.fontSize = K.px(s); c.quoteEl.style.maxWidth = K.px(500); c.quoteEl.style.width = 'max-content'; const w = c.quoteEl.offsetWidth; out.push(+(performance.now() - t).toFixed(2)); }
  host.remove(); return out;
};
const A = pass(q, ladder), B = pass(q, ladder), C = pass(other, ladder), D = pass(q, ladder.map(s => s + 0.37));
return { H, ladder: ladder.map(s => +s.toFixed(2)), A, B, C, D };
