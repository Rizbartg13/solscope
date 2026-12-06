#!/usr/bin/env python3
"""Assemble SolScope demo v5 — PLAIN SCREEN RECORDING, ZERO EFFECTS.

User rejected v4.5: drift/zoom/push-in/stagger are NGIDE — the judges
never asked for those effects. v5 = the same narration/audio/segments
as v4 (verbatim, no TTS re-record, no take re-record), but every clip
is a RAW span of a take with ONE FIXED 1440x720 crop window (uniform
scale to 1280x640), position never moving during a segment; straight
cuts between clips; NO fade, NO crossfade, NO drift, NO zoom, NO pan,
NO stagger. The only motion is the real cursor from the take plus real
page changes (click, type, scroll). The build is a single ffmpeg
filtergraph (setpts/fps/pad + subtitles, no fades).

S1 CORRECTION (parent, binding — differs from v4): v4 opened S1 on
the validation panel (result-first visual, zoomed). v5 S1 = the
WATCHBOARD UTUH: the home hero (s1-opening 3.00-8.60, audit strip
410/101/43/307 visible — the strip is part of the home screen) then
the pools watchboard (s2-watchboard 11.21-23.25). Product order after
that: pool row SOL/USDC (S3) -> decision log (S3) -> panel (S4).
Because S1 takes the first 12.04s of s2-watchboard, S2 continues the
same take (23.25-33.63) and borrows s5's formula span (9.35-20.89);
S5 then takes the rest of s5 (20.89-42.83) plus s6's log-rows/footer
span (17.68-27.03); S6 takes the rest of s6 (27.03-40.37) plus s3's
hero head (3.00-11.82). No take span is used twice; no footage is
repeated. S3/S4 keep v4's exact spans (only the camera is now static).

Subtitles: subs-v5.srt (42 cues, split from v4's 23 so every cue is
ONE line at Fontsize=17 — measured: 1 line spans y 670-704, fully
inside the 80px strip; a 2-line cue at 17 would start at y 627).
Text verbatim; see srt_audit_v5.py (all 42 cues PASS: 1 line,
top >= 640).

End card: build_endcard_v5.py — ONE static PIL frame, all elements
full opacity from frame one, 4s still. No audio over it.
NO POST /api/screen anywhere in this build (no network code at all);
live decisions.jsonl must still read 440 after the build.
v4/v4.5 files are NOT touched. No README change, no commit.
Output: solscope-demo-16x9-v5.mp4 (163.24s, 1280x720, 30fps).
"""
import os
import subprocess
import sys

MEDIA = os.path.expanduser("~/workspace/research/longtail/solscope-media")
TAKES = os.path.join(MEDIA, "takes-raw-v4")
AUDIO = os.path.join(MEDIA, "audio")
OUT = os.path.join(MEDIA, "solscope-demo-16x9-v5.mp4")
SRT = os.path.join(MEDIA, "subs-v5.srt")
ENDCARD = os.path.join(MEDIA, "endcard-v5.mp4")
FFMPEG = "/usr/bin/ffmpeg"
FFPROBE = "/usr/bin/ffprobe"

# (clip, take, start, dur, win_y, repair_black)
RENDERS = [
    # S1 17.64: home hero -> pools watchboard (WATCHBOARD UTUH)
    ("v5-s1a.mp4", "s1-opening.mkv", 3.00, 5.60, 0, False),
    ("v5-s1b.mp4", "s2-watchboard.mkv", 11.21, 12.04, 0, False),
    # S2 21.92: watchboard cont. -> formula + empty table
    ("v5-s2a.mp4", "s2-watchboard.mkv", 23.25, 10.38, 0, False),
    ("v5-s2b.mp4", "s5-costs-jupiter.mkv", 9.35, 11.54, 0, False),
    # S3 32.63: log scroll -> SOL/USDC row -> holds -> unresolved
    ("v5-s3a-scroll.mp4", "s3-decision-log.mkv", 12.02, 5.70, 0, True),
    ("v5-s3-target.mp4", "s3-decision-log.mkv", 17.72, 2.50, 0, False),
    ("v5-s3a.mp4", "s3-decision-log.mkv", 20.22, 6.00, 0, False),
    ("v5-s3b.mp4", "s3-decision-log.mkv", 26.22, 9.00, 0, False),
    ("v5-s3c.mp4", "s3-decision-log.mkv", 35.22, 9.43, 0, False),
    # S4 33.60: validation panel (static full-width, no zoom)
    ("v5-s4a.mp4", "s4-validation-panel.mkv", 11.56, 5.62, 0, False),
    ("v5-s4b.mp4", "s4-validation-panel.mkv", 17.18, 11.30, 0, False),
    ("v5-s4-skip.mp4", "s4-validation-panel.mkv", 28.48, 2.50, 0, False),
    ("v5-s4c.mp4", "s4-validation-panel.mkv", 30.98, 8.92, 0, False),
    ("v5-s4d.mp4", "s4-validation-panel.mkv", 39.90, 5.26, 0, False),
    # S5 31.29: formula/table/hover/allowance -> log rows + footer
    ("v5-s5b.mp4", "s5-costs-jupiter.mkv", 20.89, 4.46, 0, False),
    ("v5-s5raw.mp4", "s5-costs-jupiter.mkv", 25.35, 5.60, 0, False),
    ("v5-s5c.mp4", "s5-costs-jupiter.mkv", 30.95, 4.80, 0, False),
    ("v5-s5d.mp4", "s5-costs-jupiter.mkv", 35.75, 7.08, 0, False),
    ("v5-s5s6.mp4", "s6-tech-close.mkv", 17.68, 9.35, 180, False),
    # S6 22.16: scroll up -> hero -> hero head (s3 take)
    ("v5-s6a.mp4", "s6-tech-close.mkv", 27.03, 4.46, 180, False),
    ("v5-s6b.mp4", "s6-tech-close.mkv", 31.49, 8.88, 0, False),
    ("v5-s6s3.mp4", "s3-decision-log.mkv", 3.00, 8.82, 0, False),
]
SEGMENTS = {
    "s1": ["v5-s1a.mp4", "v5-s1b.mp4"],
    "s2": ["v5-s2a.mp4", "v5-s2b.mp4"],
    "s3": ["v5-s3a-scroll.mp4", "v5-s3-target.mp4", "v5-s3a.mp4",
           "v5-s3b.mp4", "v5-s3c.mp4"],
    "s4": ["v5-s4a.mp4", "v5-s4b.mp4", "v5-s4-skip.mp4",
           "v5-s4c.mp4", "v5-s4d.mp4"],
    "s5": ["v5-s5b.mp4", "v5-s5raw.mp4", "v5-s5c.mp4", "v5-s5d.mp4",
           "v5-s5s6.mp4"],
    "s6": ["v5-s6a.mp4", "v5-s6b.mp4", "v5-s6s3.mp4"],
}
ORDER = ["s1", "s2", "s3", "s4", "s5", "s6"]
SEG_DUR = {"s1": 17.64, "s2": 21.92, "s3": 32.63,
           "s4": 33.60, "s5": 31.29, "s6": 22.16}
NARR = [
    ("narr-s1.mp3", 0.0),
    ("narr-s2.mp3", 17.64),
    ("narr-s3.mp3", 39.56),
    ("narr-s4.mp3", 72.19),
    ("narr-s5.mp3", 105.79),
    ("narr-s6.mp3", 137.08),
]
ENDCARD_DUR = 4.0


def probe_dur(path):
    r = subprocess.run([FFPROBE, "-v", "error", "-show_entries",
                        "format=duration", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    return float(r.stdout.strip())


def render_all():
    if not (os.path.exists(ENDCARD) and probe_dur(ENDCARD) >= ENDCARD_DUR - 0.05):
        subprocess.run([sys.executable, os.path.join(MEDIA,
                                                     "build_endcard_v5.py")],
                       check=True)
    else:
        print(f"endcard exists ({probe_dur(ENDCARD):.2f}s), reuse")
    for out, take, start, dur, win_y, repair in RENDERS:
        path = os.path.join(MEDIA, out)
        if os.path.exists(path) and probe_dur(path) >= dur - 0.05:
            print(f"clip {out} exists ({probe_dur(path):.2f}s), reuse")
            continue
        cmd = [sys.executable, os.path.join(MEDIA, "render_clip_v5.py"),
               os.path.join(TAKES, take), str(start), str(dur), path,
               "--win-y", str(win_y)]
        if repair:
            cmd.append("--repair-black")
        print("RUN", " ".join(cmd))
        subprocess.run(cmd, check=True)


def main():
    render_only = "--render-only" in sys.argv
    assert os.path.exists(SRT), f"subtitle file missing: {SRT}"
    render_all()
    if render_only:
        print("render-only: clips done")
        return

    v_starts, t = {}, 0.0
    for seg in ORDER:
        v_starts[seg] = t
        tot = 0.0
        for clip in SEGMENTS[seg]:
            d = probe_dur(os.path.join(MEDIA, clip))
            tot += d
        print(f"video {seg}: rendered {tot:.2f}s vs audio {SEG_DUR[seg]:.2f}s "
              f"(starts {t:.2f})")
        assert abs(tot - SEG_DUR[seg]) < 0.15, f"{seg}: {tot} != {SEG_DUR[seg]}"
        t += tot
    total_video = t
    total = total_video + ENDCARD_DUR
    print(f"total video {total_video:.2f}s + endcard {ENDCARD_DUR}s = {total:.2f}s")
    for (mp3, start), seg in zip(NARR, ORDER):
        d = probe_dur(os.path.join(AUDIO, mp3))
        seg_end = v_starts[seg] + SEG_DUR[seg]
        print(f"audio {seg}: {mp3} {d:.3f}s at {start:.2f} -> ends "
              f"{start + d:.2f} (video seg ends {seg_end:.2f})")
        assert abs((start + d) - seg_end) < 0.6, (
            f"{seg}: narration ends {start + d:.2f} but video ends {seg_end:.2f}")

    all_v = [c for seg in ORDER for c in SEGMENTS[seg]]
    cmd = [FFMPEG, "-v", "error", "-y"]
    for clip in all_v:
        cmd += ["-i", os.path.join(MEDIA, clip)]
    cmd += ["-i", ENDCARD]
    n_vid = len(all_v) + 1
    for mp3, _ in NARR:
        cmd += ["-i", os.path.join(AUDIO, mp3)]

    fc = []
    vlabels = []
    vi = 0
    for seg in ORDER:
        for clip in SEGMENTS[seg]:
            inp = all_v.index(clip)
            fc.append(f"[{inp}:v]setpts=PTS-STARTPTS,fps=30,"
                      f"pad=1280:720:0:0:black,setsar=1,format=yuv420p[v{vi}]")
            vlabels.append(f"[v{vi}]")
            vi += 1
    n_clips = vi
    fc.append(f"[{len(all_v)}:v]setsar=1,setpts=PTS-STARTPTS[v{n_clips}]")
    vlabels.append(f"[v{n_clips}]")
    concat_in = "".join(vlabels)
    # NO fades in v5: straight cuts only, first frame already full picture.
    fc.append(
        f"{concat_in}concat=n={n_clips + 1}:v=1:a=0,"
        f"subtitles='{SRT}':force_style='Fontsize=17,PrimaryColour=&HFFFFFF,"
        f"OutlineColour=&H000000,BorderStyle=1,Outline=2,Alignment=2,MarginV=6',"
        f"format=yuv420p[outv]"
    )
    alabels = []
    for i, (mp3, start) in enumerate(NARR):
        ms = int(round(start * 1000))
        fc.append(f"[{n_vid + i}:a]adelay={ms}|{ms},aresample=48000[a{i}]")
        alabels.append(f"[a{i}]")
    fc.append(f"{''.join(alabels)}amix=inputs=6:normalize=0,"
              f"loudnorm=I=-16:TP=-1.5:LRA=11,apad,atrim=0:{total:.2f},"
              f"aresample=48000[outa]")
    cmd += ["-filter_complex", ";".join(fc),
            "-map", "[outv]", "-map", "[outa]",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-c:a", "aac", "-b:a", "160k",
            "-movflags", "+faststart", OUT]
    print("running ffmpeg assembly ...")
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-4000:])
        sys.exit(1)
    print(f"DONE {OUT}  duration={probe_dur(OUT):.2f}s  "
          f"size={os.path.getsize(OUT)/1e6:.1f} MB")


if __name__ == "__main__":
    main()
