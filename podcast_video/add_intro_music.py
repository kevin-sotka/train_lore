#!/usr/bin/env python3
"""Prepend the Train Lore theme to a narration mp3 and fade it out under the first words.

    python3 add_intro_music.py wellington-avalanche          # one tale (slug or path)
    python3 add_intro_music.py stampede-pass deep-creek-massacre
    python3 add_intro_music.py --all                         # every audio/*.mp3

Reads  audio/<slug>.mp3 (the narration) and the theme (default audio/common_audio/train_lore_theme.mp3).
Writes audio/with_intro/<slug>.mp3 (128k stereo, -16 LUFS integrated, peaks held under -1 dBFS).

This is the light version of mix_episode.py: no narrator intro, no sources read-out, no outro,
and no transcript needed, so it works on any tale straight out of make_narration.py.

Music plan (knobs below):
  theme alone at full for 8 s -> 1.5 s duck to the bed level, the tale's first word lands as the
  duck finishes -> bed holds 6 s under the narration -> 8 s fade to silence.

Music rule: the theme must be human-made, written and performed by The Deluxxe. Never point
--music at AI-generated music.
"""
import argparse, glob, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from mix_episode import SR, Envelope, load, lufs, speech_bounds  # noqa: E402

DEFAULT_MUSIC = os.path.join(ROOT, "audio", "common_audio", "train_lore_theme.mp3")
OUT_DIR = os.path.join(ROOT, "audio", "with_intro")

# ---- knobs ----
VOICE_LUFS = -16.0   # narration is matched to this before mixing
MUSIC_LUFS = -17.0   # the theme at "full"
MUSIC_ALONE = 8.0    # theme plays alone at full this long
DUCK = 1.5           # duck from full to bed, seconds; the first word lands as it ends
BED = 0.40           # bed level under the narration (amplitude, about -8 dB)
BED_HOLD = 6.0       # bed holds this long under the narration
FADE = 8.0           # then fades to silence over this long
TARGET_LUFS = -16.0  # finished file (podcast standard for stereo; Apple and Spotify accept -16)
LIMIT = 0.891        # sample peak ceiling (-1 dBFS)


def resolve(arg):
    if arg.endswith(".mp3") or os.sep in arg:
        return os.path.abspath(arg)
    return os.path.join(ROOT, "audio", f"{arg}.mp3")


def mix_one(narration_path, theme, out_dir):
    import numpy as np
    slug = os.path.splitext(os.path.basename(narration_path))[0]
    voice = load(narration_path, 1)
    voice *= 10 ** ((VOICE_LUFS - lufs(voice)) / 20)
    first_word = speech_bounds(voice)[0]

    env = Envelope(1.0)
    t = env.to(MUSIC_ALONE, DUCK, BED)  # first word lands here
    t = env.to(t + BED_HOLD, FADE, 0.0, shape="lin")
    n_music = int(SR * t) + SR // 2
    if n_music > len(theme):
        raise SystemExit(f"intro needs {n_music / SR:.1f}s of music, theme only has {len(theme) / SR:.1f}s")
    music = theme[:n_music] * env.render(n_music)[:, None]

    voice_at = MUSIC_ALONE + DUCK - first_word  # where the voice file starts on the timeline
    if voice_at < 0:
        raise SystemExit(f"{slug}: narration has {first_word:.1f}s of lead-in silence, longer than the intro")
    vi = int(SR * voice_at)
    n = max(n_music, vi + len(voice))
    mix = np.zeros((n, 2), np.float32)
    mix[:n_music] += music
    mix[vi:vi + len(voice)] += voice  # mono voice, centered

    mix *= 10 ** ((TARGET_LUFS - lufs(mix)) / 20)
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, f"{slug}.mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-af", f"alimiter=limit={LIMIT}:level=false:attack=2:release=50",
                    "-c:a", "libmp3lame", "-b:a", "128k", "-id3v2_version", "3",
                    "-metadata", "artist=Train Lore", "-metadata", "album=Train Lore", out],
                   input=mix.tobytes(), check=True)
    print(f"{slug}: first word at {voice_at + first_word:.1f}s, {n / SR / 60:.1f} min -> {out}")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("tales", nargs="*", help="slugs (wellington-avalanche) or mp3 paths")
    ap.add_argument("--all", action="store_true", help="every audio/*.mp3")
    ap.add_argument("--music", default=DEFAULT_MUSIC, help="intro music file (human-made, by The Deluxxe)")
    ap.add_argument("--out", default=OUT_DIR, help="output folder")
    a = ap.parse_args()

    tales = sorted(glob.glob(os.path.join(ROOT, "audio", "*.mp3"))) if a.all else [resolve(x) for x in a.tales]
    if not tales:
        ap.error("name at least one tale, or pass --all")
    if not os.path.exists(a.music):
        raise SystemExit(f"music file not found: {a.music}\n"
                         "Add the theme by The Deluxxe (human-made, never AI-generated) there, or pass --music.")
    missing = [p for p in tales if not os.path.exists(p)]
    if missing:
        raise SystemExit("narration not found: " + ", ".join(missing))

    theme = load(a.music, 2)
    theme *= 10 ** ((MUSIC_LUFS - lufs(theme)) / 20)
    for p in tales:
        mix_one(p, theme, a.out)


if __name__ == "__main__":
    main()
