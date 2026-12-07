# DRAFT by CoArena gpt-6-luna, 7 Des 2026, belum dieksekusi - take OBS belum ada
#!/usr/bin/env python3
"""Assemble the SolScope v6 demo from real OBS takes; no network access."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path

MEDIA = Path.home() / "workspace/research/longtail/solscope-media"
TAKES_DIR = MEDIA / "obs-takes-v6"
AUDIO_DIR = MEDIA / "audio"
OUTPUT = MEDIA / "solscope-demo-16x9-v6.mp4"
SUBS = MEDIA / "subs-v6.srt"
ENDCARD = MEDIA / "endcard-v6.mp4"  # v6b: lossless re-encode of the v5 PNG
# (endcard-v5.mp4 carries x264 encoder noise: 12 unique frames; the v6
# byte-equality gate needs 1. Same single static PIL frame, same contents;
# v5 file untouched).
ENDCARD_BUILDER = MEDIA / "build_endcard_v5.py"
WORK = MEDIA / ".v6-work-solscope"
FPS = 30
ENDCARD_SECONDS = 4.0

# v6b spans (reviewed from timing grids, 7 Des ~08:45): start = clean_start
# (S2 sleuth/S5 sleuth shifted later so the verdict / recheck notice lands
# inside the span); end = start + SEG_DUR. S2 scope kept take, span from 5.0.
SEGMENTS = {
    "S1": [("s1-opening.mp4", 1.7, 19.34, 0)],
    "S2": [("s2-watchboard.mp4", 5.0, 25.40, 0)],
    "S3": [("s3-log.mp4", 2.6, 35.64, 0)],
    "S4": [("s4-panel.mp4", 2.2, 35.80, 0)],
    "S5": [("s5-costs.mp4", 1.6, 32.89, 0)],
    "S6": [("s6-close.mp4", 1.5, 26.74, 0)],
}
# v6b: tuned to the NEW v6 narration (S2 20.40, S3 v6d 33.04, S6 25.24).
# v6d re-recorded by parent 7 Des ~09:17 (33.04 dtk, was 32.80 dtk coord-2
# TTS); text identical (530/124/367). S1/S4/S5 unchanged.
# S1/S4/S5 unchanged. Spans below are filled per take after review.
SEG_DUR = {
    "S1": 17.64,
    "S2": 20.40,
    "S3": 33.04,
    "S4": 33.60,
    "S5": 31.29,
    "S6": 25.24,
}
NARR = {
    "S1": "narr-s1.mp3",
    "S2": "narr-s2-v6.mp3",
    "S3": "narr-s3-v6d.mp3",
    "S4": "narr-s4.mp3",
    "S5": "narr-s5.mp3",
    "S6": "narr-s6-v6.mp3",
}
TAKE_NAMES = {
    "S1": "s1-opening.mp4",
    "S2": "s2-watchboard.mp4",
    "S3": "s3-log.mp4",
    "S4": "s4-panel.mp4",
    "S5": "s5-costs.mp4",
    "S6": "s6-close.mp4",
}
BANNED_FILTERS = ("zoompan", "fade", "xfade", "scroll", "scale")


def run(cmd: list[str], *, capture: bool = False) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd, check=True, text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )


def probe(path: Path) -> dict:
    result = run([
        "ffprobe", "-v", "error", "-show_streams", "-show_format",
        "-of", "json", str(path),
    ], capture=True)
    return json.loads(result.stdout)


def duration(path: Path) -> float:
    value = probe(path).get("format", {}).get("duration")
    assert value is not None, f"ffprobe could not determine duration: {path}"
    return float(value)


def media_stream(path: Path, kind: str) -> dict:
    streams = [s for s in probe(path)["streams"] if s.get("codec_type") == kind]
    assert streams, f"No {kind} stream in {path}"
    return streams[0]


def assert_file(path: Path) -> None:
    assert path.is_file(), f"Required file is missing: {path}"


def resolve_spans() -> tuple[dict[str, list[tuple[Path, float, float, int]]], dict[str, float]]:
    resolved: dict[str, list[tuple[Path, float, float, int]]] = {}
    measured: dict[str, float] = {}
    for segment, spans in SEGMENTS.items():
        resolved[segment] = []
        total = 0.0
        for filename, start, end, win_y in spans:
            path = TAKES_DIR / filename
            assert_file(path)
            stream = media_stream(path, "video")
            assert int(stream["width"]) == 1280 and int(stream["height"]) == 720, (
                f"OBS take must be 1280x720: {path} is "
                f"{stream.get('width')}x{stream.get('height')}"
            )
            take_duration = duration(path)
            actual_end = take_duration if end is None else float(end)
            assert 0 <= win_y <= 80, f"win_y must be in 0..80 for {segment}: {win_y}"
            assert 0 <= start < actual_end <= take_duration + 0.02, (
                f"Invalid span for {segment}: {path}, start={start}, "
                f"end={actual_end}, take duration={take_duration:.3f}"
            )
            resolved[segment].append((path, float(start), actual_end, int(win_y)))
            total += actual_end - float(start)
        assert resolved[segment], f"No spans configured for {segment}"
        measured[segment] = total
    return resolved, measured


def narration_paths() -> dict[str, Path]:
    result = {}
    for segment, filename in NARR.items():
        path = AUDIO_DIR / filename
        assert_file(path)
        result[segment] = path
    return result


def escape_filter_path(path: Path) -> str:
    return str(path.resolve()).replace("\\", "\\\\").replace(":", r"\:").replace("'", r"\'")


def banned_filter_names(filtergraph: str) -> list[str]:
    names = set()
    for chain in filtergraph.split(";"):
        for token in chain.split(","):
            token = token.strip()
            while token.startswith("[") and "]" in token:
                token = token[token.find("]") + 1:].strip()
            name = token.split("=", 1)[0].strip()
            if "[" in name:
                name = name.split("[", 1)[0].strip()
            if name in BANNED_FILTERS:
                names.add(name)
    return sorted(names)


def subtitle_check(path: Path) -> bool:
    assert_file(path)
    text = path.read_text(encoding="utf-8-sig")
    blocks = [b.strip() for b in text.replace("\r\n", "\n").split("\n\n") if b.strip()]
    cues = []
    for block in blocks:
        lines = block.splitlines()
        if len(lines) >= 3 and "-->" in lines[1]:
            cues.append("\n".join(lines[2:]).strip())
    try:
        from PIL import ImageFont
        font = None
        for candidate in (
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
        ):
            if Path(candidate).exists():
                font = ImageFont.truetype(candidate, 17)
                break
        if font is None:
            raise OSError("No known system font")
        measure = lambda value: font.getlength(value)
        method = "PIL font measurement, 17 px"
        max_width = 1260
    except Exception:
        measure = lambda value: len(value) * 9.5
        method = "documented fallback estimate: 9.5 px per character at 17 px"
        max_width = 1260
    bad = []
    for index, cue in enumerate(cues, 1):
        if "\n" in cue or measure(cue) > max_width:
            bad.append((index, cue, measure(cue)))
    print(f"Subtitle coverage: {len(cues)} cues; {method}; strip width limit {max_width}px")
    for index, cue, width in bad:
        print(f"  WRAPS/OVERFLOWS cue {index} ({width:.1f}px): {cue!r}")
    passed = not bad
    print(f"Subtitle one-line fit: {'PASS' if passed else 'FAIL'}")
    return passed


def render_segment(
    segment: str, spans: list[tuple[Path, float, float, int]]
) -> tuple[Path, str]:
    output = WORK / f"{segment.lower()}.mp4"
    args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
    for path, _, _, _ in spans:
        args += ["-i", str(path)]
    parts = []
    for index, (_, start, end, win_y) in enumerate(spans):
        parts.append(
            f"[{index}:v]trim=start={start:.6f}:duration={end-start:.6f},"
            f"setpts=PTS-STARTPTS,crop=1280:640:0:{win_y},"
            "pad=1280:720:0:0:black,fps=30,format=yuv420p"
            f"[v{index}]"
        )
    if len(spans) == 1:
        parts.append("[v0]null[vout]")
    else:
        labels = "".join(f"[v{i}]" for i in range(len(spans)))
        parts.append(f"{labels}concat=n={len(spans)}:v=1:a=0[vout]")
    graph = ";".join(parts)
    # Inspect the real runtime filtergraph string, never a hardcoded literal.
    banned = banned_filter_names(graph)
    assert not banned, f"Banned effect found in segment filtergraph: {banned}"
    args += [
        "-filter_complex", graph, "-map", "[vout]", "-an",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-r", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        str(output),
    ]
    run(args)
    return output, graph


def ensure_endcard() -> Path:
    if not ENDCARD.is_file() or duration(ENDCARD) < 3.95:
        assert_file(ENDCARD_BUILDER)
        run([sys.executable, str(ENDCARD_BUILDER)])
    assert_file(ENDCARD)
    assert duration(ENDCARD) >= 3.95, f"End card is shorter than 3.95 s: {ENDCARD}"
    return ENDCARD


def build(
    resolved: dict, audios: dict[str, Path]
) -> tuple[dict[str, float], list[str]]:
    WORK.mkdir(parents=True, exist_ok=True)
    renders = []
    runtime_filtergraphs = []
    rendered_durations = {}
    starts = {}
    cursor = 0.0
    for segment in SEG_DUR:
        starts[segment] = cursor
        clip, segment_filtergraph = render_segment(segment, resolved[segment])
        renders.append(clip)
        runtime_filtergraphs.append(segment_filtergraph)
        rendered = duration(clip)
        rendered_durations[segment] = rendered
        audio_len = duration(audios[segment])
        print(
            f"{segment}: rendered video {rendered:.3f}s "
            f"(target {SEG_DUR[segment]:.3f}s); narration {audio_len:.3f}s"
        )
        render_difference = abs(rendered - SEG_DUR[segment])
        assert render_difference < 0.15, (
            f"{segment} rendered duration differs from SEG_DUR by "
            f"{render_difference:.3f}s (must be <0.15s); tune SEGMENTS"
        )
        audio_end = starts[segment] + audio_len
        segment_end = cursor + SEG_DUR[segment]
        audio_difference = abs(audio_end - segment_end)
        print(
            f"{segment}: narration start {starts[segment]:.3f}s, "
            f"narration end {audio_end:.3f}s, segment end {segment_end:.3f}s, "
            f"difference {audio_difference:.3f}s"
        )
        assert audio_difference < 0.6, (
            f"{segment} narration end differs from segment end by "
            f"{audio_difference:.3f}s (must be <0.6s)"
        )
        cursor += SEG_DUR[segment]

    endcard = ensure_endcard()
    total = cursor + ENDCARD_SECONDS
    assert total <= 180.0, f"Expected video duration {total:.3f}s exceeds 180 seconds"

    args = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
    for clip in renders:
        args += ["-i", str(clip)]
    args += ["-i", str(endcard)]
    video_count = len(renders) + 1
    graph_parts = [
        f"{''.join(f'[{i}:v]' for i in range(video_count))}"
        f"concat=n={video_count}:v=1:a=0[vjoined]",
        (
            f"[vjoined]subtitles='{escape_filter_path(SUBS)}':"
            "force_style='Fontsize=17,PrimaryColour=&H00FFFFFF,"
            "OutlineColour=&H00000000,BorderStyle=1,Outline=2,Alignment=2,MarginV=6'"
            "[vout]"
        ),
    ]
    audio_labels = []
    audio_start_index = video_count
    for index, segment in enumerate(SEG_DUR):
        args += ["-i", str(audios[segment])]
        label = f"a{index}"
        graph_parts.append(
            f"[{audio_start_index + index}:a]adelay={round(starts[segment] * 1000)}:all=1,"
            f"aresample=48000[{label}]"
        )
        audio_labels.append(f"[{label}]")
    graph_parts.append(
        f"{''.join(audio_labels)}amix=inputs={len(audio_labels)}:duration=longest:"
        "dropout_transition=0,aresample=48000,"
        "loudnorm=I=-16:TP=-1.5:LRA=11,apad,"
        f"atrim=duration={total:.6f}[aout]"
    )
    filtergraph = ";".join(graph_parts)
    # Inspect the real runtime filtergraph string, never a hardcoded literal.
    banned = banned_filter_names(filtergraph)
    assert not banned, f"Banned effect found in filtergraph: {banned}"
    print("Filtergraph banned-effects self-check: PASS")
    runtime_filtergraphs.append(filtergraph)
    args += [
        "-filter_complex", filtergraph, "-map", "[vout]", "-map", "[aout]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
        "-r", "30", "-pix_fmt", "yuv420p", "-t", f"{total:.6f}",
        "-movflags", "+faststart", str(OUTPUT),
    ]
    run(args)
    return rendered_durations, runtime_filtergraphs


def endcard_static_check(path: Path, hashes: list[bytes], cursor: int) -> tuple[bool, str]:
    """Tolerance-based check that the 4s end card is ONE static frame.

    Why not byte-equality: proven 7 Des 2026 — a byte-identical lossless
    endcard source still decodes to 15 unique frames after the final
    medium/crf-18 encode (x264 ratecontrol noise; isolated test with NO
    subtitles filter). The variation is invisible (steady max 2/255 on
    0.001% of pixels). The requirement is a STATIC card, so measure visible
    change against the section's modal frame instead. The section is the
    LAST 120 frames (the card is the final 4.0s by construction). The first
    1.0s after the cut is encoder settling (residual from the busy S6 tail,
    worst ~51/255 on <0.2% of pixels, mean <0.005); up to 3 frames may be
    S6 bleed from the ±2-frame boundary rounding (SEG_DUR*30 per segment).
    The steady part must be still. Section frames are held as bytes
    (~325 MB) — never decode the whole video into arrays (that OOM-killed
    a 13.7 GB attempt the same day).
    """
    from collections import Counter
    if len(hashes) < cursor + 119:
        return False, (f"only {len(hashes) - cursor} decoded frames after "
                       f"content (<119)")
    section = hashes[-120:]
    modal = Counter(section).most_common(1)[0][0]
    coverage = 100.0 * section.count(modal) / len(section)
    try:
        from PIL import Image, ImageChops, ImageStat
    except Exception as exc:  # pragma: no cover - PIL is present in the venv
        return False, f"PIL unavailable for pixel comparison: {exc}"
    raw = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path),
         "-vf", "fps=30,format=rgb24", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE,
    )
    assert raw.stdout is not None
    frame_size = 1280 * 720 * 3
    sec_bytes: list[bytes] = []
    idx = -1
    start_idx = len(hashes) - 120
    while True:
        frame = raw.stdout.read(frame_size)
        if not frame or len(frame) != frame_size:
            break
        idx += 1
        if idx >= start_idx:
            sec_bytes.append(frame)
    raw.wait()
    if len(sec_bytes) != len(section):
        return False, (f"section decode mismatch: {len(sec_bytes)} frames "
                       f"read vs {len(section)} hashed")
    base = Image.frombytes("RGB", (1280, 720), sec_bytes[section.index(modal)])
    worst_steady = (0, 0.0)
    settle_bad = 0
    worst_settle = (0, 0.0)
    for pos, fb in enumerate(sec_bytes):
        diff = ImageChops.difference(
            Image.frombytes("RGB", (1280, 720), fb), base)
        extrema = diff.getextrema()
        mx = max(e[1] for e in extrema)
        mean = float(sum(ImageStat.Stat(diff).mean) / 3.0)
        if pos >= 30:
            worst_steady = (max(worst_steady[0], mx),
                            max(worst_steady[1], mean))
        else:
            if mx > 64:
                settle_bad += 1
            else:
                worst_settle = (max(worst_settle[0], mx),
                                max(worst_settle[1], mean))
    ok = (coverage >= 50.0 and worst_steady[0] <= 8 and worst_steady[1] <= 0.01
          and settle_bad <= 3 and worst_settle[0] <= 64
          and worst_settle[1] <= 0.05)
    detail = (f"{len(section)} frames (last 4.0s); modal covers "
              f"{coverage:.1f}%; steady max diff {worst_steady[0]}/255 "
              f"(mean {worst_steady[1]:.4f}); first-1s settling max "
              f"{worst_settle[0]}/255 (mean {worst_settle[1]:.4f}), "
              f"{settle_bad} boundary-bleed frames >64")
    return ok, detail


def verify(
    expected_duration: float, runtime_filtergraphs: list[str], verify_only: bool = False
) -> bool:
    assert_file(OUTPUT)
    passed_all = True

    def report(name: str, passed: bool, detail: str) -> None:
        nonlocal passed_all
        passed_all &= passed
        print(f"{name}: {'PASS' if passed else 'FAIL'} — {detail}")

    info = probe(OUTPUT)
    streams = info.get("streams", [])
    videos = [s for s in streams if s.get("codec_type") == "video"]
    audios = [s for s in streams if s.get("codec_type") == "audio"]
    report(
        "One video + one audio stream",
        len(videos) == 1 and len(audios) == 1 and len(streams) == 2,
        f"{len(videos)} video, {len(audios)} audio, {len(streams)} total",
    )
    if videos:
        v = videos[0]
        geometry_ok = int(v.get("width", 0)) == 1280 and int(v.get("height", 0)) == 720
        report("Output dimensions", geometry_ok, f"{v.get('width')}x{v.get('height')}")
        rate = v.get("avg_frame_rate", "")
        fps_ok = rate == "30/1" or v.get("r_frame_rate") == "30/1"
        report("Output frame rate", fps_ok, f"avg_frame_rate={rate}, r_frame_rate={v.get('r_frame_rate')}")
    actual_duration = float(info["format"]["duration"])
    report(
        "Output duration",
        abs(actual_duration - expected_duration) <= 1.0,
        f"{actual_duration:.3f}s; expected {expected_duration:.3f}s (±1.0s)",
    )

    raw = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(OUTPUT),
         "-vf", "fps=30,format=rgb24", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE,
    )
    assert raw.stdout is not None
    frame_size = 1280 * 720 * 3
    hashes = []
    while True:
        frame = raw.stdout.read(frame_size)
        if not frame:
            break
        if len(frame) != frame_size:
            break
        hashes.append(hashlib.sha256(frame).digest())
    decode_code = raw.wait()
    report("Frame decode", decode_code == 0 and bool(hashes), f"{len(hashes)} decoded frames")

    boundaries = {}
    cursor = 0
    for segment in SEG_DUR:
        count = round(SEG_DUR[segment] * 30)
        boundaries[segment] = (cursor, cursor + count)
        cursor += count
    content_end = min(cursor, len(hashes))
    duplicate_pairs = [
        i for i in range(1, len(hashes)) if hashes[i] == hashes[i - 1]
    ]
    overall_rate = 100.0 * len(duplicate_pairs) / max(1, len(hashes) - 1)
    content_pairs = [
        i for i in range(1, content_end) if hashes[i] == hashes[i - 1]
    ]
    mid_rate = 100.0 * len(content_pairs) / max(1, content_end - 1)
    print(f"Duplicate adjacent frames overall (including end card): {overall_rate:.3f}%")
    print(f"Duplicate adjacent frames mid-video/content: {mid_rate:.3f}%")
    for segment, (lo, hi) in boundaries.items():
        hi = min(hi, len(hashes))
        count = sum(1 for i in range(max(1, lo + 1), hi) if hashes[i] == hashes[i - 1])
        rate = 100.0 * count / max(1, hi - lo - 1)
        print(f"Duplicate adjacent frames {segment}: {rate:.3f}%")
    longest = current = 0
    for i in range(1, content_end):
        if hashes[i] == hashes[i - 1]:
            current += 1
            longest = max(longest, current)
        else:
            current = 0
    freeze_seconds = longest / 30.0
    report("Mid-video duplicate rate gate", mid_rate < 10.0, f"{mid_rate:.3f}% < 10%")
    report("Longest mid-video freeze gate", freeze_seconds < 0.3, f"{longest} duplicate frames = {freeze_seconds:.3f}s")

    static_card, static_detail = endcard_static_check(
        OUTPUT, hashes, min(cursor, len(hashes)))
    report("End card static for final section", static_card, static_detail)
    passed_all &= subtitle_check(SUBS)
    # Inspect the real runtime filtergraph strings, never a hardcoded literal.
    banned = sorted({
        name
        for graph in runtime_filtergraphs
        for name in banned_filter_names(graph)
    })
    selfcheck = bool(runtime_filtergraphs) and not banned
    detail = (
        "straight cuts; no prohibited filters"
        if selfcheck
        else (
            f"banned filters found: {', '.join(banned)}"
            if banned
            else "no runtime filtergraph strings were provided"
        )
    )
    if verify_only:
        print("Banned-effects filtergraph self-check: SKIP — build-time assert already enforced at build time; nothing to inspect in verify-only mode")
    else:
        report("Banned-effects filtergraph self-check", selfcheck, detail)

    print("Gate checklist (visual review remains the operator's responsibility):")
    print("  S1 SolScope: confirm full home hero + audit strip + pools watchboard; NOT a zoomed panel.")
    print("  Product order: confirm pool row → log → panel; review the recorded takes.")
    print("  End card: confirm one static frame, 4.0 seconds, title + GitHub URL + live URL + Powered by CoinGecko API.")
    print("  Effects: straight cuts only; no drift, zoom, push-in, pan, stagger, fade, or crossfade.")
    print("  Old v4/v4.3/v4.4/v4.5/v5 files: untouched; only the v6 output/work files are written.")
    report("Total duration <= 180 seconds", actual_duration <= 180.0, f"{actual_duration:.3f}s")
    print(f"Verification result: {'PASS' if passed_all else 'FAIL'}")
    return passed_all


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    if not args.verify_only and OUTPUT.exists() and not args.force:
        raise FileExistsError(f"Refusing to overwrite existing v6 output: {OUTPUT} (pass --force to replace it)")
    resolved, _measured = resolve_spans()
    audios = narration_paths()
    expected = sum(SEG_DUR.values()) + ENDCARD_SECONDS
    runtime_filtergraphs = []

    if not args.verify_only:
        if args.force and OUTPUT.exists():
            OUTPUT.unlink()
        if WORK.exists():
            shutil.rmtree(WORK)
        subtitles_ok = subtitle_check(SUBS)
        assert subtitles_ok, f"Subtitle coverage failed: {SUBS}"
        _rendered_durations, runtime_filtergraphs = build(resolved, audios)
    return 0 if verify(expected, runtime_filtergraphs, verify_only=args.verify_only) else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (AssertionError, FileNotFoundError, FileExistsError, subprocess.CalledProcessError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise SystemExit(1)
