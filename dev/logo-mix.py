# The logo intro's soundtrack (v3: v2 + the logo's hold past the music, dev/logo-intro.md "v3: logo presence"): the first 20 s of "Runnin'" (Creed II soundtrack) as the music, with Makkari's sound
# effects from the Eternals clip laid on the beat sheet (the beats are laid on the music's accents, logo-score.mjs).
# Every layer names its source seconds: "M" = dev/videos/ref-logo/intro-ref3.webm (the music, = YouTube 0:00 + s),
# "X"/"PR"/"H" = dev/videos/ref-logo/makkari-speed.webm (= YouTube 2:05 + s); assets/sounds/logo-intro/ATTRIBUTION.md
# lists the same. Run from the module folder:
#   python -I dev/logo-mix.py [--src <eternals clip>] [--music <music file>] [--out assets/sounds/logo-intro/logo-intro.ogg]
#          [--wav <also write the mix as wav>] [--stems <dir>: each bus as a wav] [--report] (per-layer timing + loudness)
#
# BUSES (how to add a layer later): every place() goes to one bus; the buses are summed at fixed offsets (BUS_DB) after
# each non-music bus is set against the music's loudness, then the master is levelled and limited.
#   "music" : the track itself (one layer). Another melody would go here, or into a new "melody" bus.
#   "sfx"   : Makkari's sound effects on the beats (sections 0-10 below).
#   "crowd" : RESERVED, empty: screams / a crowd in the night city (the owner's idea, not made). It would sit under the
#             quiet opening (open .. pass1, 1.0-5.6 s), far and filtered like the bed, swell after each impact
#             (impact 8.56, impact2 13.05: people screaming off frame) and be gone by the inhale (16.9), so the climax
#             is the music and the boom alone. Add the layers with place(..., bus="crowd") in section 11. v3: a far
#             crowd roar / cheer could also rise under the logo's hold (hold 19.6-22.05, after the music's last beat
#             19.39), under the tail, and be cut by the exit (22.05).
# Needs: ffmpeg on PATH, numpy, scipy, soundfile, librosa.
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf, scipy.signal as ss, librosa

def arg(k, d=None):
    return sys.argv[sys.argv.index(f"--{k}") + 1] if f"--{k}" in sys.argv else d
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = arg("src", os.path.join(HERE, "videos", "ref-logo", "makkari-speed.webm"))
MUSIC = arg("music", os.path.join(HERE, "videos", "ref-logo", "intro-ref3.webm"))
OUT = arg("out", os.path.join(HERE, "..", "assets", "sounds", "logo-intro", "logo-intro.ogg"))
BEATS = json.load(open(os.path.join(HERE, "logo-intro", "beats.json")))
SR = 48000
LEN = float(BEATS["length"])

tmp = tempfile.mkdtemp()
wav = os.path.join(tmp, "src.wav")
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", SRC, "-vn", "-ac", "2", "-ar", str(SR), wav], check=True)
X, sr = sf.read(wav)
assert sr == SR
mwav = os.path.join(tmp, "music.wav")
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", MUSIC, "-vn", "-ac", "2", "-ar", str(SR), mwav], check=True)
M, _ = sf.read(mwav)

# the score held back: harmonic / percussive split (librosa HPSS, margin 3); "PR" = percussion + noise (whooshes,
# hits, debris), "H" = the tonal part (the score)
def hpss(x):
    P, R, H = [], [], []
    for ch in range(2):
        D = librosa.stft(x[:, ch], n_fft=2048, hop_length=512)
        h, p = librosa.decompose.hpss(D, margin=(3.0, 3.0))
        H.append(librosa.istft(h, hop_length=512, length=len(x)))
        P.append(librosa.istft(D - h, hop_length=512, length=len(x)))
    return np.stack(P, 1), np.stack(H, 1)
XPR, XH = hpss(X)
SRCS = {"X": X, "PR": XPR, "H": XH, "M": M}

def seg(src, a, b):
    return SRCS[src][int(a * SR):int(b * SR)].copy()

def fade(y, fin=0.008, fout=0.008):
    n = len(y)
    i, o = max(1, int(fin * SR)), max(1, int(fout * SR))
    w = np.ones(n)
    w[:min(i, n)] = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, min(i, n)))
    w[n - min(o, n):] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, min(o, n)))
    return y * w[:, None]

def curve(points, n, t0):
    """Piecewise-linear value over the layer's samples; points = [(timeline s, value)]."""
    if not isinstance(points, (list, tuple)):
        return np.full(n, float(points))
    t = t0 + np.arange(n) / SR
    xs, ys = zip(*points)
    return np.interp(t, xs, ys)

def pan(y, p):
    """Equal-power balance, p in -1..1 (array or number)."""
    th = (np.asarray(p) + 1) * np.pi / 4
    return np.stack([y[:, 0] * np.cos(th) * np.sqrt(2), y[:, 1] * np.sin(th) * np.sqrt(2)], 1)

def stft_filter(y, t0, lp=None, hp=None):
    """Time-varying low / high pass in the STFT (soft, ~12 dB per octave): lp / hp = Hz or [(timeline s, Hz)]."""
    out = []
    for ch in range(2):
        D = librosa.stft(y[:, ch], n_fft=2048, hop_length=256)
        f = librosa.fft_frequencies(sr=SR, n_fft=2048)[:, None] + 1
        tf = t0 + np.arange(D.shape[1]) * 256 / SR
        m = np.ones_like(np.abs(D))
        if lp is not None:
            c = np.interp(tf, *zip(*lp)) if isinstance(lp, list) else np.full(len(tf), lp)
            m *= 1 / (1 + (f / c[None, :]) ** 4)
        if hp is not None:
            c = np.interp(tf, *zip(*hp)) if isinstance(hp, list) else np.full(len(tf), hp)
            m *= 1 / (1 + (c[None, :] / f) ** 4)
        out.append(librosa.istft(D * m, hop_length=256, length=len(y)))
    return np.stack(out, 1)

def room(y, rt=0.9, wet=0.25, seed=3):
    """A plain space: exponentially decaying decorrelated noise as the impulse (processing only, no new sound)."""
    rng = np.random.default_rng(seed)
    n = int(rt * SR)
    env = np.exp(-6.9 * np.arange(n) / n)
    ir = np.stack([rng.standard_normal(n) * env, rng.standard_normal(n) * env], 1)
    ir = stft_filter(ir, 0, lp=4500) / np.sqrt((ir ** 2).sum() / 2)
    w = np.stack([ss.fftconvolve(y[:, c], ir[:, c])[:len(y)] for c in range(2)], 1)
    return y * (1 - wet) + w * wet

def expand(y, ratio=2.0, below=-12.0):
    """Downward expander: what sits more than `below` dB under the layer's own peak is pushed down (ratio), so the
    source's steady floor (wind, surf) between the hits does not pile up when layers stack."""
    m = np.abs(y).max(1)
    a, r = np.exp(-1 / (0.004 * SR)), np.exp(-1 / (0.12 * SR))
    e = np.empty_like(m); cur = 0.0
    for i in range(len(m)):
        cur = a * cur + (1 - a) * m[i] if m[i] > cur else r * cur + (1 - r) * m[i]
        e[i] = cur
    ed = 20 * np.log10(e + 1e-9); thr = ed.max() + below
    g = np.minimum(0.0, (ed - thr) * (ratio - 1))
    return y * (10 ** (g / 20))[:, None]

BUSES = {k: np.zeros((int(LEN * SR) + SR, 2)) for k in ("music", "sfx", "crowd")}
# the buses' levels after each is set to the music's loudness (dB): the music carries, the effects sit under it and
# stand out on their own hits; a crowd bus would sit further down
BUS_DB = {"music": 0.0, "sfx": -5.0, "crowd": -12.0}
log = []
def place(name, src, a, b, at=None, align=None, gain=0.0, fin=0.008, fout=0.03, lp=None, hp=None, p=0.0, rev=False, stretch=None, wet=0.0, end=None, exp=None, env=None, why="", bus="sfx", rt=0.9, pad=0.0):
    """Put source seconds [a, b] on the timeline. align = the source second that lands on `at` (default a)."""
    y = seg(src, a, b)
    if rev:
        y = y[::-1].copy()
    if stretch:
        y = np.stack([librosa.effects.time_stretch(y[:, c], rate=1 / stretch) for c in range(2)], 1)
    off = (align - a) if align is not None and not rev else ((b - align) if (align is not None and rev) else 0)
    if stretch:
        off *= stretch
    t0 = at - off
    if end is not None:
        y = y[:max(0, int((end - t0) * SR))]
    if exp:
        y = expand(y, *exp)
    y = fade(y, fin, fout)
    if lp is not None or hp is not None:
        y = stft_filter(y, t0, lp, hp)
    if pad:
        y = np.concatenate([y, np.zeros((int(pad * SR), 2))])
    if wet:
        y = room(y, rt=rt, wet=wet)
    y = y * (10 ** (gain / 20))
    if env is not None:
        y = y * (10 ** (curve(env, len(y), t0) / 20))[:, None]
    y = pan(y, curve(p, len(y), t0))
    i = int(round(t0 * SR))
    if i < 0:
        y, i = y[-i:], 0
    mix = BUSES[bus]
    j = min(len(mix), i + len(y))
    mix[i:j] += y[:j - i]
    log.append((name, src, a, b, round(t0, 3), round(t0 + len(y) / SR, 3), gain, why, bus))

B = BEATS
hit, imp, imp2 = B["hit"], B["impact"], B["impact2"]
p1 = (B["pass1"][0] + B["pass1"][1]) / 2
ex = (B["exit"][0] + B["exit"][1]) / 2
inh = B["inhale"][1]

# M. the music: "Runnin'" from its first sample to 21 s (its own silence until the first boom at 1.02 s), let go on its
# natural decay after the last loud beat (19.39-19.45): v3 keeps the whole decay the source has (to 21.0, by then ~-40 dB)
place("music", "M", 0.0, 21.0, at=0.0, gain=0.0, fin=0.004, fout=0.4, why="the music (Runnin', 0:00-0:21, its own decay)", bus="music")
# M2. v3, the tail: the music's last loud bar rung out in a long dark room (wet only, no new notes): it carries the
# logo's hold after the track has let go, and dies away under the exit
place("tail", "M", 18.95, 19.62, at=18.95, gain=+8.0, fin=0.05, fout=0.08, lp=2400, hp=60, wet=1.0, rt=6.5, pad=3.8,
      env=[(18.95, -30), (19.6, -14), (20.2, -2), (21.2, 0), (21.9, -5), (22.5, -24)], why="the last bar rung out: the hold's bed", bus="music")

# 0. the fight, off screen: a muffled bed under the quiet opening, gone as the second section comes in
place("bed", "PR", 12.3, 17.8, at=0.12, gain=-12, env=[(0, 0), (3.0, -2), (5.2, -6)], fin=0.9, fout=0.6, lp=[(0, 260), (2.5, 420), (5.0, 900)], end=p1,
      why="the fight heard through a wall: hits, debris, wind (score held back)")
# 1. far away: something very fast
for k, (tg, (a, b, al), pn) in enumerate(zip(B["farGlints"], [(12.0, 12.32, 12.05), (18.1, 18.36, 18.16), (12.0, 12.32, 12.05)], [0.5, 0.38, -0.3])):
    place(f"far glint {k + 1}", "X", a, b, at=tg, align=al, gain=-19, hp=2600, p=pn, fout=0.12, wet=0.35, exp=(2.5, -10), why="a far zip")
for k, tc in enumerate(B["farZips"]):
    d = -1 if k == 0 else 1
    place(f"far zip {k + 1}", "X", 27.3, 27.75, at=tc, align=27.49, gain=-16, hp=1800, p=[(tc - 0.1, -0.7 * d), (tc + 0.1, 0.7 * d)], fout=0.2, wet=0.35, exp=(2.5, -10), why="a far zip high up")
# 2. the first pass, left to right: Makkari's golden streak (25.62 is the strike in the source), on the second section's hit
place("pass 1", "X", 25.12, 26.3, at=p1, align=25.62, gain=-4.0, fin=0.3, fout=0.3, exp=(2.0, -14), p=[(p1 - 0.45, -0.85), (p1, 0.0), (p1 + 0.4, 0.85)], why="the streak tears past")
# 3. the impacts off frame: right on the first big sub hit, nearer and left on the third section
place("impact", "X", 20.42, 21.4, at=imp, align=20.485, gain=-3, fout=0.35, p=0.5, wet=0.2, exp=(2.0, -14), why="an explosion, right, off frame")
place("impact 2", "X", 20.42, 21.4, at=imp2, align=20.485, gain=-1.5, fout=0.4, p=-0.55, wet=0.15, exp=(2.0, -14), why="a nearer blast, left, off frame")
place("impact 2 body", "X", 21.42, 22.3, at=imp2, align=21.45, gain=-4, fout=0.3, lp=700, p=-0.4, why="its weight")
# 4. the rallies: quicker and quicker zips from both sides, and two distant slams
zips = [(27.3, 27.78, 27.49), (10.75, 11.25, 10.92), (28.25, 28.7, 28.405), (32.45, 32.88, 32.6), (36.45, 36.85, 36.595), (18.0, 18.42, 18.16)]
for r, (name, beats, d0, g0) in enumerate([("rally", B["rally"], 1, -1.5), ("rally B", B["rally2"], -1, 1.0)]):
    for k, tc in enumerate(beats):
        d = d0 * (1 if k % 2 == 0 else -1)
        a, b, al = zips[(k + 3 * r) % 6]
        place(f"{name} {k + 1}", "X", a, b, at=tc, align=al, gain=g0 + k * 0.6, fin=0.05, fout=0.12, hp=180, exp=(2.5, -10), p=[(tc - 0.12, -0.75 * d), (tc + 0.12, 0.75 * d)], why="a zip across")
place("thud 1", "X", 13.15, 13.75, at=B["thuds"][0], align=13.205, gain=-10, lp=420, p=-0.55, fout=0.2, wet=0.3, exp=(2.0, -12), why="a slam, far left")
place("thud 2", "X", 7.75, 8.3, at=B["thuds"][1], align=7.815, gain=-11, lp=420, p=0.4, fout=0.2, wet=0.3, exp=(2.0, -12), why="a slam, far right")
# 5. the inhale: the boom's own tail played backwards, swelling into the climax
place("inhale", "X", 30.33, 31.95, at=inh - 0.012, align=30.33, rev=True, gain=-6, fin=0.05, env=[(inh - 1.6, -32), (inh - 0.8, -20), (inh - 0.3, -7), (inh, 0)], fout=0.012, hp=[(inh - 0.8, 300), (inh, 60)], why="the boom reversed: everything sucked in")
# 6. the boom and the logo, on the music's climax: the source's biggest low hit, a second boom for body, a crack on top
place("hit", "X", 30.29, 32.9, at=hit, align=30.325, gain=+1.0, fin=0.004, fout=0.6, env=[(hit, 0), (hit + 0.5, -3), (hit + 1.1, -7), (hit + 2.0, -14)], why="the sonic boom")
place("hit body", "X", 21.42, 22.7, at=hit, align=21.45, gain=0.0, fin=0.004, fout=0.4, lp=900, why="a second boom under it")
place("hit crack", "X", 7.79, 8.15, at=hit, align=7.815, gain=-2, fin=0.002, fout=0.1, hp=1400, why="the crack on top")
# 7. the orbit: a golden streak circling the logo (pans with her)
orb = B["orbit"]
th = lambda u: np.pi - np.pi * 2 * (0.12 + u)
pts = [(orb[0] + (orb[1] - orb[0]) * u, float(np.cos(th(u))) * 0.8) for u in np.linspace(0, 1, 24)]
place("orbit", "PR", 9.95, 10.85, at=(orb[0] + orb[1]) / 2, align=10.40, gain=-9, fin=0.2, fout=0.25, p=pts, exp=(1.6, -16), why="she circles the logo")
# 8. the sheen and the glints: a sizzle drawn backwards into a bright tick
place("sheen", "X", 12.05, 12.45, at=B["glint"], align=12.05, rev=True, gain=-14, hp=3200, fin=0.2, fout=0.01, p=[(B["sweep"][0], -0.4), (B["glint"], 0.45)], why="a sizzle swelling into the glint")
place("glint", "X", 13.99, 14.32, at=B["glint"], align=14.005, gain=-12, hp=3800, fout=0.25, p=0.45, wet=0.4, why="the glint's tick")
place("glint 2", "X", 27.87, 28.05, at=B["glint2"], align=27.885, gain=-18, hp=5000, fout=0.15, p=-0.4, wet=0.5, why="a small second glint")
# 9. v3, the pass behind the logo on the music's last loud beat: muffled (she is behind it), left to right
bk = (B["back"][0] + B["back"][1]) / 2
place("back", "X", 27.3, 27.75, at=bk, align=27.49, gain=+7, hp=250, lp=6000, fin=0.12, fout=0.25, p=[(bk - 0.15, -0.8), (bk + 0.15, 0.8)], wet=0.2, why="she passes behind the logo")
# 10. the exit: she takes the logo, right to left, out of the quiet of the hold (the full stop); a sizzle drawn
# backwards into it (anticipation) and a low thump under the grab
place("exit swell", "X", 12.05, 12.45, at=B["exit"][0] + 0.02, align=12.05, rev=True, gain=-15, hp=2400, fin=0.25, fout=0.01, p=[(B["exit"][0] - 0.35, 0.7), (B["exit"][0], 0.5)], why="her light coming up on the logo's right edge")
place("exit thump", "X", 21.42, 22.4, at=ex + 0.04, align=21.45, gain=-9, lp=320, fin=0.004, fout=0.5, p=-0.3, why="the logo taken: weight")
place("exit", "X", 27.65, 28.35, at=ex, align=27.885, gain=-1.0, fin=0.18, fout=0.3, exp=(1.8, -14), p=[(ex - 0.2, 0.85), (ex, 0.0), (ex + 0.25, -0.85)], why="the last pass takes the logo")
# 11. (reserved) the crowd: screams in the night city, bus="crowd" (see the header for where they would sit)

# the buses: each non-music bus is set against the music's loudness, then offset by BUS_DB; the music ducks a little
# under the boom so it lands
def lufs_of(y):
    p = os.path.join(tmp, "b.wav"); sf.write(p, y, SR, subtype="FLOAT")
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", p, "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
    return float(r.split("I:")[-1].split("LUFS")[0])
ref = lufs_of(BUSES["music"][:int(LEN * SR)])
tt = np.arange(len(BUSES["music"])) / SR
duck = 1 - 0.3 * np.exp(-np.maximum(0, tt - hit) / 0.35) * (tt >= hit - 0.01)
BUSES["music"] *= duck[:, None]
mix = np.zeros_like(BUSES["music"])
for k, y in BUSES.items():
    if not np.any(y):
        continue
    g = BUS_DB[k] + ((ref - lufs_of(y[:int(LEN * SR)])) if k != "music" else 0.0)
    BUSES[k] = y * 10 ** (g / 20)
    mix += BUSES[k]
if arg("stems"):
    os.makedirs(arg("stems"), exist_ok=True)
    for k, y in BUSES.items():
        if np.any(y): sf.write(os.path.join(arg("stems"), f"{k}.wav"), y[:int(LEN * SR)], SR, subtype="PCM_24")

mix = mix[:int(LEN * SR)]
# master: a rumble cut, the end fade, then loudness and a peak limiter
mix = np.stack([ss.sosfiltfilt(ss.butter(2, 28, btype="high", fs=SR, output="sos"), mix[:, c]) for c in range(2)], 1)
t = np.arange(len(mix)) / SR
fo = B["fadeOut"]
mix *= (1 - np.clip((t - fo[0]) / (fo[1] - fo[0]), 0, 1) ** 1.5)[:, None]
mix *= np.clip(t / 0.03, 0, 1)[:, None]

def lufs(y):
    p = os.path.join(tmp, "m.wav"); sf.write(p, y, SR, subtype="FLOAT")
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", p, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    I = float(r.split("I:")[-1].split("LUFS")[0]); return I
def limit(y, ceil_db=-1.0, look=0.004, rel=0.08):
    c = 10 ** (ceil_db / 20)
    a = np.abs(y).max(1)
    need = np.minimum(1.0, c / np.maximum(a, 1e-9))
    L = int(look * SR)
    g = ss.minimum_filter1d(need, L * 2 + 1) if hasattr(ss, "minimum_filter1d") else None
    if g is None:
        from scipy.ndimage import minimum_filter1d
        g = minimum_filter1d(need, L * 2 + 1)
    out = np.empty_like(g); cur = 1.0; k = np.exp(-1 / (rel * SR))
    for i in range(len(g)):
        cur = g[i] if g[i] < cur else cur * k + g[i] * (1 - k)
        out[i] = cur
    return y * out[:, None]
TARGET = -15.0
for _ in range(2):
    I = lufs(mix); mix *= 10 ** ((TARGET - I) / 20); mix = limit(mix)
I = lufs(mix)
pk = 20 * np.log10(np.abs(mix).max())
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
w = os.path.join(tmp, "final.wav"); sf.write(w, mix, SR, subtype="FLOAT")
if arg("wav"):
    sf.write(arg("wav"), mix, SR, subtype="PCM_24")
subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", w, "-c:a", "libopus", "-b:a", "160k", "-vbr", "on", "-application", "audio", OUT], check=True)
if "--report" in sys.argv:
    for row in log:
        print(f"{row[8]:<5} {row[0]:<13} {row[1]:<3} src {row[2]:6.2f}-{row[3]:6.2f}  timeline {row[4]:6.3f}-{row[5]:6.3f}  {row[6]:+5.1f} dB  {row[7]}")
print(f"master {LEN:.1f} s, {I:.1f} LUFS, peak {pk:.1f} dBFS -> {OUT} ({os.path.getsize(OUT) // 1024} KB)")
json.dump([dict(zip(["name", "src", "a", "b", "t0", "t1", "gain", "why", "bus"], r)) for r in log], open(os.path.join(HERE, "logo-intro", "mix-layers.json"), "w"), indent=1)
