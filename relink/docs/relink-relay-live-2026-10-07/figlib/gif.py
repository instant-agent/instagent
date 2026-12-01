# frames dir (f<ms>.jpg) + crop box + viewport width -> animated GIF if the crop really changes over time
import sys, os, json
from PIL import Image, ImageChops, ImageStat
d, x, y, w, h, vw, out = sys.argv[1], *map(float, sys.argv[2:7]), sys.argv[7]
fs = sorted((int(f[1:-4]), f) for f in os.listdir(d) if f.startswith("f") and f.endswith(".jpg"))
crops, prev, kept = [], None, []
for t, f in fs:
    im = Image.open(os.path.join(d, f)).convert("RGB")
    s = im.width / vw
    c = im.crop((int(x * s), int(y * s), int((x + w) * s), int((y + h) * s)))
    if c.width < 50 or c.height < 30: continue
    if prev is not None:
        diff = ImageStat.Stat(ImageChops.difference(c, prev)).mean
        if sum(diff) / 3 < 0.6: continue
    kept.append((t, c)); prev = c
res = {"frames": len(fs), "distinct": len(kept), "animated": False}
if len(kept) >= 4 and kept[-1][0] - kept[0][0] >= 400:
    W = min(640, kept[0][1].width); frames, durs = [], []
    for i, (t, c) in enumerate(kept):
        frames.append(c.resize((W, max(1, round(c.height * W / c.width)))).convert("P", palette=Image.ADAPTIVE, colors=128))
        nxt = kept[i + 1][0] if i + 1 < len(kept) else t + 1800
        durs.append(max(40, min(1500, nxt - t)))
    durs[-1] = 1800
    frames[0].save(out, save_all=True, append_images=frames[1:], duration=durs, loop=0, optimize=True, disposal=1)
    res.update(animated=True, bytes=os.path.getsize(out))
print(json.dumps(res))
