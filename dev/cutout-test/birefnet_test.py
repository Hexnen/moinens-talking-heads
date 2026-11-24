"""BiRefNet cutout test on 3 Invincible portraits: full ONNX, lite ONNX, ToonOut (torch).
Usage: python -I birefnet_test.py <models_dir> <portraits_dir> <out_dir>
"""
import sys, os, time
import numpy as np
from PIL import Image

MODELS, SRC, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)
NAMES = ["bialowlosa-w-pomaranczu.webp", "rudy-z-mackami.webp", "szara-wampirzyca.png"]
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


def prep(img):
    x = np.asarray(img.convert("RGB").resize((1024, 1024), Image.BILINEAR), np.float32) / 255.0
    x = (x - MEAN) / STD
    return x.transpose(2, 0, 1)[None].astype(np.float32)


def to_alpha(logits, size):
    a = 1 / (1 + np.exp(-logits.squeeze().astype(np.float32)))
    return Image.fromarray((a * 255).clip(0, 255).astype(np.uint8)).resize(size, Image.BILINEAR)


def run_onnx(tag, path):
    import onnxruntime as ort
    so = ort.SessionOptions()
    sess = ort.InferenceSession(path, so, providers=["CPUExecutionProvider"])
    iname = sess.get_inputs()[0].name
    res = {}
    for n in NAMES:
        img = Image.open(os.path.join(SRC, n))
        t = time.time()
        out = sess.run(None, {iname: prep(img)})[-1]
        res[n] = to_alpha(out, img.size)
        print(f"{tag} {n} {time.time()-t:.1f}s", flush=True)
    return res


def run_toonout(path, code_dir):
    import torch
    sys.path.insert(0, code_dir)
    from birefnet import BiRefNet  # official ZhengPeng7/BiRefNet model code
    from BiRefNet_config import BiRefNetConfig
    model = BiRefNet(BiRefNetConfig(bb_pretrained=False))
    sd = torch.load(path, map_location="cpu", weights_only=True)
    if isinstance(sd, dict) and "state_dict" in sd:
        sd = sd["state_dict"]
    import re
    sd = {re.sub(r"squeeze_(\d+)", r"squeeze_module.\1", k.replace("module.", "").replace("_orig_mod.", "")): v for k, v in sd.items()}
    missing, unexpected = model.load_state_dict(sd, strict=False)
    print("toonout missing", len(missing), "unexpected", len(unexpected), flush=True)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    model.to(dev).eval().half() if dev == "cuda" else model.eval()
    res = {}
    for n in NAMES:
        img = Image.open(os.path.join(SRC, n))
        x = torch.from_numpy(prep(img)).to(dev)
        if dev == "cuda":
            x = x.half()
        t = time.time()
        with torch.no_grad():
            out = model(x)[-1].float().cpu().numpy()
        res[n] = to_alpha(out, img.size)
        print(f"toonout {n} {time.time()-t:.1f}s", flush=True)
    return res


def checker(size, s=24):
    w, h = size
    y, x = np.mgrid[0:h, 0:w]
    c = (((x // s) + (y // s)) % 2).astype(np.uint8)
    arr = np.where(c[..., None] == 1, [200, 200, 200], [120, 120, 120]).astype(np.uint8)
    return Image.fromarray(arr)


results = {}
which = sys.argv[4].split(",") if len(sys.argv) > 4 else ["full", "lite", "toonout"]
if "full" in which:
    results["full"] = run_onnx("full", os.path.join(MODELS, "full", "model.onnx"))
if "lite" in which:
    results["lite"] = run_onnx("lite", os.path.join(MODELS, "lite", "model.onnx"))
if "toonout" in which:
    try:
        results["toonout"] = run_toonout(os.path.join(MODELS, "toonout", "birefnet_finetuned_toonout.pth"), os.path.join(MODELS, "code"))
    except Exception as e:
        print("toonout FAILED", repr(e), flush=True)

for tag, res in results.items():
    for n, a in res.items():
        img = Image.open(os.path.join(SRC, n)).convert("RGBA")
        img.putalpha(a)
        stem = os.path.splitext(n)[0]
        img.save(os.path.join(OUT, f"{stem}.{tag}.webp"), lossless=True)
        a.save(os.path.join(OUT, f"{stem}.{tag}.mask.png"))

# comparison sheet per portrait: original | each model over checker | each over red
for n in NAMES:
    stem = os.path.splitext(n)[0]
    src = Image.open(os.path.join(SRC, n)).convert("RGBA")
    W, H = 470, int(470 * src.height / src.width)
    tiles = [src.resize((W, H))]
    for tag in results:
        cut = Image.open(os.path.join(OUT, f"{stem}.{tag}.webp")).resize((W, H))
        bg = checker((W, H)).convert("RGBA"); bg.alpha_composite(cut); tiles.append(bg)
        red = Image.new("RGBA", (W, H), (220, 30, 40, 255)); red.alpha_composite(cut); tiles.append(red)
    sheet = Image.new("RGB", (W * len(tiles), H), "white")
    for i, t in enumerate(tiles):
        sheet.paste(t.convert("RGB"), (i * W, 0))
    sheet.save(os.path.join(OUT, f"compare-{stem}.jpg"), quality=88)
print("order:", ["original"] + [f"{t}-{b}" for t in results for b in ("checker", "red")])
