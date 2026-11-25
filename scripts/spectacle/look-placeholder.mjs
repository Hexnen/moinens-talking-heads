// PLACEHOLDER LOOK (deliberately plain, phase 1 of dev/vs-screen-plan.md). It only proves the framework: names and
// pictures in two columns for the VS, one card for an intro, a cut-in backdrop, simple slides on the shared timeline.
// The real look (phase 2, the design agent) replaces it with player.mjs registerLook("vs" | "intro", look); nothing
// else in the framework depends on this file. The magenta "PLACEHOLDER" tag in the top-left corner is also the sync
// probe of the live tests (it cuts in at the show's start on every seat).
import { introText } from "./intro-layout.mjs";

const SIL = "mth-sp-sil";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // always text, never markup
  return e;
}

/** A picture box: the warmed bitmap drawn once onto a canvas (contain-fit), or a plain silhouette. */
function pictureBox(pic, size) {
  if (!pic?.bitmap) return el("div", `mth-sp-pic ${SIL}`);
  const c = el("canvas", "mth-sp-pic");
  const k = Math.min(size / pic.w, size / pic.h);
  c.width = Math.max(1, Math.round(pic.w * k)); c.height = Math.max(1, Math.round(pic.h * k));
  c.getContext("2d").drawImage(pic.bitmap, 0, 0, c.width, c.height);
  return c;
}

/** WAAPI on the shared timeline: starts at `from` ms of the show, lasts `ms`; offsetMs > from joins mid-way. */
function anim(node, keyframes, from, ms, offsetMs) {
  return node.animate(keyframes, { duration: Math.max(1, ms), delay: from - offsetMs, fill: "both", easing: "cubic-bezier(.2,.8,.2,1)" });
}

function frame(ctx, kind) {
  const { root, timeline: tl, reduced, offsetMs } = ctx;
  root.append(el("div", "mth-sp-backdrop"));
  root.append(el("div", "mth-sp-tag", "PLACEHOLDER"));
  const stage = el("div", `mth-sp-stage mth-sp-${kind}`);
  root.append(stage);
  if (!reduced) anim(stage, [{ opacity: 1 }, { opacity: 0 }], tl.exitMs, tl.endMs - tl.exitMs, offsetMs);
  return stage;
}

function card(c, ctx, size) {
  const box = el("div", `mth-sp-card tier-${c.tier}`);
  if (c.color) box.style.setProperty("--mth-sp-accent", c.color);
  box.append(pictureBox(ctx.picture(c.img), size));
  const name = el("div", "mth-sp-name", c.name);
  if (c.count > 1) name.append(el("span", "mth-sp-count", ` ×${c.count}`));
  box.append(name);
  return box;
}

export const placeholderVs = {
  id: "placeholder-vs",
  mount(ctx) {
    const { payload, timeline: tl, reduced, offsetMs } = ctx;
    const stage = frame(ctx, "vs");
    const cols = [];
    for (const side of ["heroes", "foes"]) {
      const col = el("div", `mth-sp-col mth-sp-${side}`);
      for (const c of payload.sides[side]) col.append(card(c, ctx, 96));
      if (payload.more[side] > 0) col.append(el("div", "mth-sp-more", `+${payload.more[side]}`));
      if (!payload.sides[side].length) col.append(el("div", "mth-sp-more", "—"));
      cols.push(col);
    }
    const vs = el("div", "mth-sp-vs", "VS");
    stage.append(cols[0], vs, cols[1]);
    if (!reduced) {
      anim(cols[0], [{ transform: "translateX(-60vw)" }, { transform: "none" }], 0, tl.clashMs, offsetMs);
      anim(cols[1], [{ transform: "translateX(60vw)" }, { transform: "none" }], 0, tl.clashMs, offsetMs);
      anim(vs, [{ transform: "scale(0)", opacity: 0 }, { transform: "scale(1.25)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], tl.clashMs, 260, offsetMs);
    }
    return {};
  }
};

export const placeholderIntro = {
  id: "placeholder-intro",
  mount(ctx) {
    const { payload: p, timeline: tl, reduced, offsetMs } = ctx;
    const stage = frame(ctx, "intro");
    const box = el("div", "mth-sp-intro");
    if (p.color) box.style.setProperty("--mth-sp-accent", p.color);
    box.append(pictureBox(ctx.picture(p.img), 320));
    const text = el("div", "mth-sp-introtext");
    const { main, kicker } = introText(p);                                  // the title small over the name (look-intro)
    if (kicker) text.append(el("div", "mth-sp-kicker", kicker));
    text.append(el("div", "mth-sp-title", main));
    if (p.quote) text.append(el("div", "mth-sp-quote", p.quote));
    box.append(text);
    stage.append(box);
    if (!reduced) anim(box, [{ transform: "translateX(-70vw)" }, { transform: "none" }], 0, Math.max(1, tl.clashMs), offsetMs);
    return {};
  }
};
