#!/usr/bin/env python3
"""Mix a full podcast episode: theme music + narrator intro + the tale + sources + final outro.

    python3 mix_episode.py great-big-baked-potato

Reads  audio/<slug>.mp3 (the tale), audio/common_audio/*.mp3, episodes/<slug>/words.json
       and episodes/<slug>/narration/sources-outro.mp3 (falls back to the common sources clip).
Writes episodes/<slug>/out/<slug>-podcast.mp3 and episodes/<slug>/build/mix.json
       (where each piece landed, so the video can follow the same timeline).

Music plan (all times are knobs below):
  theme at full -> at 11 s quick duck to 40% -> narrator intro -> quick swell to full, 6 s alone ->
  slow fade begins; the tale's first word comes 3 s later; the fade ends 10 s into the tale.
  Music fades back in (to 40%) under the tale's last two sentences -> sources -> swell, hold, duck ->
  final outro -> swell to full -> 6 s fade to silence. The outro music is backtimed so the
  theme's own ending lands on the final fade.
"""
import json, os, re, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SR = 44100

# ---- knobs ----
VOICE_LUFS = -16.0      # each narration piece is matched to this
MUSIC_LUFS = -17.0      # the theme at "full"
BED = 0.40              # "40% volume" under narration (amplitude, about -8 dB)
QUICK = 1.5             # quick fades (duck / swell), seconds
INTRO_FULL_UNTIL = 11.0 # theme plays alone at full this long
INTRO_ALONE = 6.0       # after the intro narration, music alone at full
STORY_AFTER_FADE = 3.0  # tale starts this long after the slow fade begins
FADE_INTO_STORY = 10.0  # slow fade ends this long into the tale
OUTRO_FADE_IN = 3.0     # music creeping back in under the last two sentences
GAP_AFTER_STORY = 1.2   # breath between the tale's last word and "Well, that's about it"
BETWEEN_HOLD = 4.0      # music alone at full between sources and final outro
END_HOLD = 2.0          # music alone at full after the final outro, before the fade
END_FADE = 6.0          # fade to silence
TARGET_LUFS = -16.0     # finished episode (podcast standard, stereo)
FLOOR_DB = -50.0        # long fades run in dB down to here, then silence


def load(path, ch):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", str(ch), "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, ch).copy()


def lufs(x):
    """Integrated loudness via ffmpeg's ebur128 (x: float32 [n, ch])."""
    p = subprocess.run(["ffmpeg", "-nostats", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "-",
                        "-af", "ebur128", "-f", "null", "-"], input=x.tobytes(), capture_output=True)
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", p.stderr.decode())[-1])


def speech_bounds(x, thresh_db=-45.0, win=0.05):
    m = np.abs(x).mean(1)
    n = int(SR * win)
    rms = np.sqrt(np.add.reduceat(m ** 2, np.arange(0, len(m), n)) / n)
    on = np.nonzero(20 * np.log10(rms + 1e-9) > thresh_db)[0]
    return on[0] * win, (on[-1] + 1) * win


def last_two_sentences_start(words_json):
    d = json.load(open(words_json))
    W = [w for s in (d["segments"] if isinstance(d, dict) else d) for w in s["words"]]
    ends = [i for i, w in enumerate(W) if re.search(r"[.!?][\"')]*$", w["w"].strip())
            and not re.fullmatch(r"(?:[A-Z]\.)+|Dr\.|Mr\.|Mrs\.|St\.", w["w"].strip())]
    # ends[-1] is the final word; the sentence before last starts after ends[-3]
    return W[ends[-3] + 1]["s"]


class Envelope:
    """Music gain over time, as (time, gain) keyframes; quick moves ease in dB, long fades run linear in dB."""
    def __init__(self, g0):
        self.keys = [(0.0, g0, "hold")]

    def to(self, t0, dur, g, shape="ease"):
        g_prev = self.keys[-1][1]
        self.keys.append((t0, g_prev, "hold"))
        self.keys.append((t0 + dur, g, shape))
        return t0 + dur

    def render(self, n):
        t = np.arange(n) / SR
        out = np.zeros(n, np.float32)
        db = lambda g: 20 * np.log10(max(g, 10 ** (FLOOR_DB / 20)))
        for (ta, ga, _), (tb, gb, shape) in zip(self.keys, self.keys[1:]):
            sel = (t >= ta) & (t < tb)
            if not sel.any():
                continue
            u = (t[sel] - ta) / max(tb - ta, 1e-9)
            if shape == "ease":
                u = u * u * (3 - 2 * u)
            d = db(ga) + (db(gb) - db(ga)) * u
            g = 10 ** (d / 20)
            if gb == 0:   # fading to silence: land on true zero
                g = np.where(u >= 1, 0, g * (1 - u ** 8))
            if ga == 0:   # fading up from silence
                g = g * (1 - (1 - u) ** 8)
            out[sel] = g
        last_t, last_g, _ = self.keys[-1]
        out[t >= last_t] = last_g
        return out


def main():
    slug = sys.argv[1]
    ep = os.path.join(HERE, "episodes", slug)
    common = os.path.join(ROOT, "audio", "common_audio")
    src = os.path.join(ep, "narration", "sources-outro.mp3")
    if not os.path.exists(src):
        src = os.path.join(common, "sources_include.mp3")
        print("note: no episode sources recording, using the common clip")

    theme = load(os.path.join(common, "train_lore_theme.mp3"), 2)
    voices = {k: load(p, 1) for k, p in {
        "intro": os.path.join(common, "train_lore_narrator_intro.mp3"),
        "story": os.path.join(ROOT, "audio", f"{slug}.mp3"),
        "sources": src,
        "outro": os.path.join(common, "final_outro.mp3"),
    }.items()}
    for k, v in voices.items():
        v *= 10 ** ((VOICE_LUFS - lufs(v)) / 20)
    theme *= 10 ** ((MUSIC_LUFS - lufs(theme)) / 20)
    theme_end = speech_bounds(theme, -60)[1]  # where the song itself stops

    b = {k: speech_bounds(v) for k, v in voices.items()}
    place = {}  # where each voice file starts on the episode timeline

    # ---- intro ----
    env = Envelope(1.0)
    t = env.to(INTRO_FULL_UNTIL, QUICK, BED)
    place["intro"] = t - b["intro"][0]
    t = place["intro"] + b["intro"][1] + 0.2
    t = env.to(t, QUICK, 1.0) + INTRO_ALONE
    fade_start = t
    story_first_word = fade_start + STORY_AFTER_FADE
    place["story"] = story_first_word - b["story"][0]
    env.to(fade_start, STORY_AFTER_FADE + FADE_INTO_STORY, 0.0, shape="lin")
    n_intro = min(len(theme), int(SR * (story_first_word + FADE_INTO_STORY + 0.5)))
    intro_music = theme[:n_intro] * env.render(n_intro)[:, None]

    # ---- outro ----
    words = os.path.join(ep, "words.json")
    bed_in = place["story"] + last_two_sentences_start(words) - 0.3
    story_end = place["story"] + b["story"][1]
    o = Envelope(0.0)
    o.keys = [(bed_in, 0.0, "hold")]
    o.to(bed_in, OUTRO_FADE_IN, BED, shape="lin")
    place["sources"] = story_end + GAP_AFTER_STORY - b["sources"][0]
    t = place["sources"] + b["sources"][1] + 0.2
    t = o.to(t, QUICK, 1.0) + BETWEEN_HOLD
    t = o.to(t, QUICK, BED)
    place["outro"] = t - b["outro"][0]
    t = place["outro"] + b["outro"][1] + 0.2
    t = o.to(t, QUICK, 1.0) + END_HOLD
    end = o.to(t, END_FADE, 0.0, shape="lin")
    total = end + 0.5

    # backtime: the song's own ending lands at the end of the final fade
    theme_off = theme_end - (end - bed_in)
    if theme_off < 0:
        raise SystemExit(f"outro needs {end - bed_in:.1f}s of music, theme only has {theme_end:.1f}s")

    N = int(SR * total)
    mix = np.zeros((N, 2), np.float32)
    mix[:len(intro_music)] += intro_music
    o_start = int(SR * bed_in)
    seg = theme[int(SR * theme_off):int(SR * theme_off) + (N - o_start)]
    genv = o.render(N)[o_start:o_start + len(seg), None]
    mix[o_start:o_start + len(seg)] += seg * genv
    for k, v in voices.items():
        i = int(SR * place[k])
        mix[i:i + len(v)] += v  # mono voice, centered in both channels

    mix *= 10 ** ((TARGET_LUFS - lufs(mix)) / 20)
    os.makedirs(os.path.join(ep, "out"), exist_ok=True)
    os.makedirs(os.path.join(ep, "build"), exist_ok=True)
    out = os.path.join(ep, "out", f"{slug}-podcast.mp3")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                    "-af", "alimiter=limit=0.891:level=false:attack=2:release=50",
                    "-c:a", "libmp3lame", "-b:a", "128k", "-id3v2_version", "3",
                    "-metadata", "artist=Train Lore", "-metadata", "album=Train Lore", out],
                   input=mix.tobytes(), check=True)

    cue = {
        "duration": round(total, 3),
        "story_offset": round(place["story"], 3),  # add to words.json times to get episode times
        "pieces": {k: {"file_start": round(place[k], 3), "start": round(place[k] + b[k][0], 3),
                   "end": round(place[k] + b[k][1], 3)} for k in place},
        "music": {"intro_fade_start": round(fade_start, 3), "outro_bed_in": round(bed_in, 3),
                  "theme_offset_for_outro": round(theme_off, 3), "end": round(end, 3)},
    }
    json.dump(cue, open(os.path.join(ep, "build", "mix.json"), "w"), indent=2)
    print(json.dumps(cue, indent=2))
    print("Wrote", out)


if __name__ == "__main__":
    main()
