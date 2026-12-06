#!/usr/bin/env python3
"""Static end card for SolScope v5 — ONE frame, NO motion.

v4/v4.5's card had a stagger (elements fading in over 1.5s) plus a
zoom/pan. v5 kills all of it: a single static PIL frame, every element
at full opacity from the first frame, held still for 4s. Contents are
exactly the submit items: title "SolScope", GitHub URL
https://github.com/Rizbartg13/solscope, live URL
https://solscope-puce.vercel.app, "Powered by CoinGecko API", plus the
lime rule carried over from v4 (decorative brand mark, not a claim).
No subtitle, no audio. Output: endcard-v5.mp4 (1280x720, 30fps, 4s).
"""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

FFMPEG = "/usr/bin/ffmpeg"
MEDIA = os.path.expanduser("~/workspace/research/longtail/solscope-media")
OUT = os.path.join(MEDIA, "endcard-v5.mp4")
W, H = 1280, 720
DUR = 4.0
FPS = 30
LIME = (184, 241, 53)
BG = (11, 15, 14)


def main():
    dej_b = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    dej = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    f_title = ImageFont.truetype(dej_b, 84)
    f_url = ImageFont.truetype(dej, 30)
    f_pow = ImageFont.truetype(dej, 24)

    frame = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(frame)
    # lime rule, centred (v4.1 geometry)
    d.rectangle([540, 218, 740, 222], fill=LIME)
    txt = "SolScope"
    tw = d.textlength(txt, font=f_title)
    d.text(((W - tw) / 2, 240), txt, font=f_title, fill=LIME)
    lines = [
        ("https://github.com/Rizbartg13/solscope", 370),
        ("https://solscope-puce.vercel.app", 432),
    ]
    for line, y in lines:
        lw = d.textlength(line, font=f_url)
        print(f"endcard-v5: {line!r} width={lw:.0f}px at fontsize 30")
        assert lw <= 1200, f"URL too wide: {line}"
        d.text(((W - lw) / 2, y), line, font=f_url, fill=(255, 255, 255))
    ptxt = "Powered by CoinGecko API"
    pw = d.textlength(ptxt, font=f_pow)
    d.text(((W - pw) / 2, 500), ptxt, font=f_pow, fill=(199, 210, 222))

    png = os.path.join(MEDIA, "endcard-v5.png")
    frame.save(png)
    subprocess.run(
        [FFMPEG, "-v", "error", "-y", "-loop", "1", "-framerate",
         str(FPS), "-i", png, "-c:v", "libx264", "-preset", "veryfast",
         "-crf", "18", "-pix_fmt", "yuv420p", "-t", str(DUR), OUT],
        check=True)
    print(f"endcard-v5 -> {OUT} (static, {DUR}s)")


if __name__ == "__main__":
    main()
