"""Crops each letter's frames tightly around the hand and assembles an optimised GIF per letter.
   WORK=/tmp/asl-gifs python3 mkgif.py  ->  $WORK/gifs/a.gif ... z.gif"""
import os, subprocess, shutil
from PIL import Image, ImageChops
WORK = os.environ.get("WORK", "/tmp/asl-gifs"); BG = (230, 234, 240); OUT = 300
os.makedirs(f"{WORK}/gifs", exist_ok=True)
for L in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
    d = f"{WORK}/frames/{L}"
    ims = [Image.open(f"{d}/{f}").convert("RGB") for f in sorted(os.listdir(d)) if f.endswith(".png")]
    bg = Image.new("RGB", ims[0].size, BG); box = None
    for im in ims:  # union of everywhere the hand appears in any frame
        m = ImageChops.difference(im, bg).convert("L").point(lambda v: 255 if v > 14 else 0).getbbox()
        if m: box = m if box is None else (min(box[0], m[0]), min(box[1], m[1]), max(box[2], m[2]), max(box[3], m[3]))
    x0, y0, x1, y1 = box; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; side = int(max(x1 - x0, y1 - y0) + 40)
    crop = (int(cx - side / 2), int(cy - side / 2))
    pd = f"{WORK}/proc/{L}"; shutil.rmtree(pd, ignore_errors=True); os.makedirs(pd)
    seq = ims[:1] * 3 + ims if L in "JZ" else ims   # short pause before the movement starts
    for i, im in enumerate(seq):
        canvas = Image.new("RGB", (side, side), BG); canvas.paste(im, (-crop[0], -crop[1]))
        canvas.resize((OUT, OUT), Image.LANCZOS).save(f"{pd}/{i:03d}.png")
    out = f"{WORK}/gifs/{L.lower()}.gif"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "12", "-i", f"{pd}/%03d.png", "-vf",
                    "split[s0][s1];[s0]palettegen=max_colors=96:stats_mode=full[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4", "-loop", "0", out], check=True)
    print(L, len(seq), "frames", os.path.getsize(out) // 1024, "KB, crop", side)
