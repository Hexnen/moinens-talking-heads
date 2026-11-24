"""TEST FIXTURES for expressions phase 1a (dev/expressions-plan.md): NOT real expressions, no AI, no network.

From each demo cutout (dev/demo/<name>_cutout.webp) and its portrait's depth map, makes the 9 expressions of the
user's decision (plan section 14) as WHOLE images at exactly the portrait's size, each with its own depth map:
  - the head region is shifted a little per expression (a smooth shear that fades out above the shoulders), the same
    warp applied to the depth map, so a swap has a real "head moved" difference like a regenerated expression would;
  - a coloured disc on the forehead and a "TEST FIXTURE: <key>" band on the chest, so every expression is obvious in
    a recording.
Deterministic: same inputs -> same pixels. Output: dev/fixtures/expr/<name>/<key>.webp + <key>_depth.webp and
art.json (the v2 flag to put on an actor: flags["moinens-talking-heads"].art). dev/fixtures/ is git-ignored;
re-run this script to recreate it.

Usage (from the module folder):
  python dev/make-expr-fixture.py [--depth-dir <Data>/worlds/invincible/portraits] [--names rudy-z-mackami,...]
"""
import argparse
import json
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
MODULE = os.path.dirname(HERE)
DATA_PREFIX = "modules/moinens-talking-heads/dev/fixtures/expr"
# key, colour, head shift (fraction of width, of height)
EXPRESSIONS = [
    ("neutral", (235, 235, 235), (0.0, 0.0)),
    ("smile", (255, 205, 40), (0.010, 0.0)),
    ("laugh", (255, 130, 20), (0.016, -0.006)),
    ("sad", (70, 120, 255), (-0.006, 0.008)),
    ("angry", (230, 30, 30), (-0.012, 0.004)),
    ("surprise", (40, 220, 220), (0.0, -0.010)),
    ("shy", (255, 120, 200), (-0.016, 0.006)),
    ("worry", (150, 90, 230), (0.008, 0.006)),
    ("determined", (40, 200, 70), (-0.010, -0.004)),
]
LABELS = {"neutral": "Neutral", "smile": "Smile", "laugh": "Laugh", "sad": "Sad", "angry": "Angry",
          "surprise": "Surprised", "shy": "Shy", "worry": "Worried", "determined": "Determined"}


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def head_geometry(alpha):
    """Head top row, head centre x, in pixels of this alpha (first rows with alpha > 32)."""
    h, w = alpha.shape
    rows = np.where((alpha > 32).any(axis=1))[0]
    top = int(rows[0]) if len(rows) else 0
    band = alpha[top:top + max(4, int(0.06 * h))] > 32
    xs = np.where(band.any(axis=0))[0]
    cx = float(xs.mean()) if len(xs) else w / 2
    return top, cx


def shear(arr, top_frac, dx_frac, dy_frac, resample):
    """Shift the rows above the shoulders by (dx, dy) of the size, fading to 0 below the head. Bilinear sampling."""
    h, w = arr.shape[:2]
    y = np.arange(h, dtype=np.float32)[:, None] / h
    wgt = 1.0 - smoothstep(top_frac + 0.18, top_frac + 0.32, y)  # 1 on the head, 0 from the shoulders down
    sx = np.arange(w, dtype=np.float32)[None, :] - dx_frac * w * wgt
    sy = np.arange(h, dtype=np.float32)[:, None] - dy_frac * h * wgt
    sx = np.broadcast_to(sx, (h, w)); sy = np.broadcast_to(sy, (h, w))
    x0 = np.clip(np.floor(sx).astype(int), 0, w - 1); y0 = np.clip(np.floor(sy).astype(int), 0, h - 1)
    x1 = np.clip(x0 + 1, 0, w - 1); y1 = np.clip(y0 + 1, 0, h - 1)
    fx = (sx - np.floor(sx))[..., None]; fy = (sy - np.floor(sy))[..., None]
    a = arr.astype(np.float32)
    if a.ndim == 2:
        a = a[..., None]
    out = (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x1] * fx * (1 - fy) + a[y1, x0] * (1 - fx) * fy + a[y1, x1] * fx * fy)
    out = np.clip(np.rint(out), 0, 255).astype(np.uint8)
    return out[..., 0] if arr.ndim == 2 else out


def font(size):
    for f in ("arialbd.ttf", "arial.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            continue
    return ImageFont.load_default()


def make(name, depth_dir, out_root):
    cut = Image.open(os.path.join(MODULE, "dev", "demo", f"{name}_cutout.webp")).convert("RGBA")
    dep = Image.open(os.path.join(depth_dir, f"{name}_depth.webp"))
    dep = dep.convert("L") if dep.mode not in ("L", "I;16", "I") else dep.convert("L")
    W, H = cut.size
    rgba = np.array(cut)
    depth = np.array(dep)
    top, cx = head_geometry(rgba[..., 3])
    top_frac = top / H
    out = os.path.join(out_root, name)
    os.makedirs(out, exist_ok=True)
    items, order = {}, []
    for key, color, (dxf, dyf) in EXPRESSIONS:
        px = shear(rgba, top_frac, dxf, dyf, "bilinear")
        dp = shear(depth, top_frac, dxf, dyf, "bilinear")
        im = Image.fromarray(px, "RGBA")
        d = ImageDraw.Draw(im)
        # forehead disc (moves with the head)
        r = 0.035 * W
        mx, my = cx + dxf * W, (top_frac + 0.085 + dyf) * H
        d.ellipse([mx - r - 4, my - r - 4, mx + r + 4, my + r + 4], fill=(10, 10, 14, 255))
        d.ellipse([mx - r, my - r, mx + r, my + r], fill=color + (255,))
        # chest band (on opaque pixels only, so the silhouette stays the portrait's)
        f = font(int(0.03 * H))
        text = f"TEST FIXTURE: {key}"
        tb = d.textbbox((0, 0), text, font=f)
        tw, th = tb[2] - tb[0], tb[3] - tb[1]
        by = int(0.80 * H)
        band = Image.new("RGBA", im.size, (0, 0, 0, 0))
        bd = ImageDraw.Draw(band)
        bd.rectangle([0, by - th, W, by + th], fill=(10, 10, 14, 215))
        bd.text(((W - tw) / 2 - tb[0], by - th / 2 - tb[1]), text, font=f, fill=color + (255,))
        ba = np.array(band)
        ba[..., 3] = (ba[..., 3].astype(np.uint16) * (px[..., 3] > 200)).astype(np.uint8)
        im = Image.alpha_composite(im, Image.fromarray(ba, "RGBA"))
        assert im.size == (W, H)
        im.save(os.path.join(out, f"{key}.webp"), "WEBP", quality=90, alpha_quality=100, method=4)
        Image.fromarray(dp, "L").save(os.path.join(out, f"{key}_depth.webp"), "WEBP", quality=92, method=4)
        base = f"{DATA_PREFIX}/{name}"
        items[key] = {"label": LABELS[key], "img": f"{base}/{key}.webp", "depth": f"{base}/{key}_depth.webp", "origin": "fixture", "at": 0}
        order.append(key)
    art = {"v": 2, "sets": {"base": {"id": f"fixture-{name}"[:40], "canvas": {"w": W, "h": H}, "default": "neutral", "order": order, "items": items}}}
    with open(os.path.join(out, "art.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(art, fh, indent=1)
    print(f"{name}: {W}x{H}, depth {dep.size[0]}x{dep.size[1]}, head top {top}px, {len(order)} expressions -> {out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--depth-dir", default=os.path.join(os.path.dirname(os.path.dirname(MODULE)), "worlds", "invincible", "portraits"))
    ap.add_argument("--names", default="rudy-z-mackami,bialowlosa-w-pomaranczu,szara-wampirzyca")
    a = ap.parse_args()
    root = os.path.join(MODULE, "dev", "fixtures", "expr")
    for n in a.names.split(","):
        make(n.strip(), a.depth_dir, root)
