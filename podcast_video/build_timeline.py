#!/usr/bin/env python3
"""Turn a narrated tale into a render-ready timeline for the video stage.

Inputs (all in episodes/<slug>/):
  spec.json   scene list; every "at"/"until" is a phrase from the tale, not a timestamp
  words.json  word timings from transcribe.py (faster-whisper)
plus the story page (stories/<slug>.html) for the exact spelling of every word,
and the episode audio (audio/<slug>.mp3, or spec "audio") for the loudness envelope.

Outputs (episodes/<slug>/build/):
  timeline.json   what stage/index.html plays
  captions.srt    upload to YouTube as the caption track
  chapters.txt    paste into the YouTube description (clickable chapters)

Because scenes are anchored to phrases, re-recording the narration just means re-running
transcribe.py and this script. Nothing is retimed by hand. If build/mix.json exists (from
mix_episode.py), the video follows the full episode mix instead: the tale's timings shift by the
intro's length, and the narrator intro, sources and outro get captions and anchors too.

Usage:  python3 build_timeline.py great-big-baked-potato
"""
import difflib, html, json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def norm(w):
    w = w.lower().replace("’", "'").replace("&", "and")
    w = re.sub(r"[^a-z0-9$.']", "", w).strip(".'")
    return {"bake": "baked", "root": "route", "penance": "pennants", "macintosh": "mcintosh"}.get(w, w)


def article_blocks(slug):
    """Title + every h2/p/blockquote before the first <hr>, as narrated."""
    src = open(os.path.join(ROOT, "stories", f"{slug}.html"), encoding="utf-8").read()
    title = re.search(r"<h1>(.*?)</h1>", src, re.S).group(1)
    body = src.split("<hr", 1)[0]
    body = re.sub(r'<div class="narration">.*?</div>', "", body, flags=re.S)
    blocks = [("h1", title)]
    for tag, inner in re.findall(r"<(h2|p|blockquote)[^>]*>(.*?)</\1>", body, re.S):
        text = html.unescape(re.sub(r"<[^>]+>", "", inner)).strip()
        if text and not (tag == "p" and "Tale No." in text):
            blocks.append((tag, text))
    return blocks


def tokenize(blocks):
    toks = []
    for bi, (tag, text) in enumerate(blocks):
        # the title is read as "Title. Subtitle." so treat the colon as a sentence end
        if tag == "h1":
            text = text.replace(":", ".")
        for w in text.split():
            toks.append({"w": w, "n": norm(w), "b": bi, "tag": tag})
        toks[-1]["end_block"] = True
    return toks


def align(toks, segs):
    heard = [w for s in segs for w in s["words"]]
    for w in heard:
        w["n"] = norm(w["w"])
    a = [t["n"] for t in toks]
    b = [w["n"] for w in heard]
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal" or (tag == "replace" and i2 - i1 == j2 - j1):
            for k in range(i2 - i1):
                toks[i1 + k]["s"], toks[i1 + k]["e"] = heard[j1 + k]["s"], heard[j1 + k]["e"]
        elif tag == "replace" and j2 > j1:
            # spread the heard span across the written words
            s0, e0 = heard[j1]["s"], heard[j2 - 1]["e"]
            n = i2 - i1
            for k in range(n):
                toks[i1 + k]["s"] = s0 + (e0 - s0) * k / n
                toks[i1 + k]["e"] = s0 + (e0 - s0) * (k + 1) / n
    # anything still untimed: interpolate from neighbours
    for i, t in enumerate(toks):
        if "s" not in t:
            prev = next((toks[j]["e"] for j in range(i - 1, -1, -1) if "e" in toks[j]), 0.0)
            nxt = next((toks[j]["s"] for j in range(i + 1, len(toks)) if "s" in toks[j]), prev + 0.3)
            t["s"], t["e"] = prev, max(prev + 0.05, min(nxt, prev + 0.3))
    unmatched = sum(1 for op in sm.get_opcodes() if op[0] != "equal")
    return toks, unmatched


def make_captions(toks, max_chars=64):
    cues, cur = [], []
    def flush():
        if cur:
            cues.append({"s": cur[0]["s"], "e": cur[-1]["e"],
                         "words": [{"w": t["w"], "s": round(t["s"], 3), "e": round(t["e"], 3)} for t in cur]})
            cur.clear()
    for i, t in enumerate(toks):
        cur.append(t)
        text = " ".join(x["w"] for x in cur)
        nxt = toks[i + 1] if i + 1 < len(toks) else None
        initials = re.fullmatch(r"(?:[A-Z]\.)+|Dr\.|Mr\.|Mrs\.|St\.", t["w"]) is not None
        sentence_end = re.search(r"[.!?][\"')]*$", t["w"]) is not None and not initials
        gap = nxt and nxt["s"] - t["e"] > 0.55
        soft = re.search(r"[,;:]$", t["w"]) and len(text) > max_chars * 0.55
        if t.get("end_block") or sentence_end or gap or soft or len(text) > max_chars - 8:
            flush()
    flush()
    for i, c in enumerate(cues):  # hold each cue until the next starts (no flicker), max +1.2s
        nxt = cues[i + 1]["s"] if i + 1 < len(cues) else c["e"] + 2
        c["e"] = round(min(nxt, c["e"] + 1.2), 3)
        c["s"] = round(c["s"], 3)
    return cues


class Anchors:
    def __init__(self, toks):
        self.toks = toks
        self.norms = [t["n"] for t in toks]

    def find(self, phrase, start=0):
        want = [norm(w) for w in phrase.split() if norm(w)]
        for i in range(start, len(self.norms) - len(want) + 1):
            if self.norms[i:i + len(want)] == want:
                return i, i + len(want) - 1
        raise SystemExit(f'Anchor phrase not found after word {start}: "{phrase}"')


def resolve(obj, anc, cursor):
    """Replace every "at"/"until" phrase with seconds. "at" moves the cursor forward,
    so repeated phrases resolve in story order; nested items search from their parent."""
    if isinstance(obj, list):
        for x in obj:
            cursor = resolve(x, anc, cursor)
        return cursor
    if not isinstance(obj, dict):
        return cursor
    local = cursor
    if isinstance(obj.get("at"), str):
        i, _ = anc.find(obj["at"], cursor)
        obj["at"] = round(anc.toks[i]["s"], 3)
        local = i
    if isinstance(obj.get("until"), str):
        _, j = anc.find(obj["until"], local)
        obj["until"] = round(anc.toks[j]["e"], 3)
    if isinstance(obj.get("at"), (int, float)) and "dur" in obj and "until" not in obj:
        obj["until"] = round(obj["at"] + obj["dur"], 3)
    for v in obj.values():
        if isinstance(v, (list, dict)):
            resolve(v, anc, local)
    return local


def loudness(audio, fps, duration):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", audio, "-ac", "1", "-ar", "8000",
                          "-f", "f32le", "-"], capture_output=True, check=True).stdout
    import array, math
    samples = array.array("f", raw)
    per = 8000 / fps
    out = []
    for f in range(int(duration * fps) + 1):
        seg = samples[int(f * per):int((f + 1) * per)]
        out.append(math.sqrt(sum(x * x for x in seg) / len(seg)) if seg else 0.0)
    peak = sorted(out)[int(len(out) * 0.98)] or 1
    return [round(min(1.0, v / peak), 3) for v in out]


def fmt_ts(t, srt=True):
    h, m, s = int(t // 3600), int(t % 3600 // 60), t % 60
    if srt:
        return f"{h:02d}:{m:02d}:{int(s):02d},{int(round((s % 1) * 1000)):03d}"
    return f"{h}:{m:02d}:{int(s):02d}" if h else f"{m}:{int(s):02d}"


def fmt_hms(t):
    return f"{int(t // 3600):02d}:{int(t % 3600 // 60):02d}:{int(t % 60):02d}"


def piece_tokens(tag, text, words_path, offset):
    """Tokens for a narrator clip (intro, sources, outro), timed by its own transcript, shifted onto the episode."""
    if not os.path.exists(words_path):
        raise SystemExit(f"Missing {words_path}: run transcribe.py on that clip first")
    toks = [{"w": w, "n": norm(w), "b": -1, "tag": tag} for w in text.split()]
    toks[-1]["end_block"] = True
    toks, _ = align(toks, json.load(open(words_path)))
    for t in toks:
        t["s"] += offset; t["e"] += offset
    return toks


def main(slug):
    ep = os.path.join(HERE, "episodes", slug)
    spec = json.load(open(os.path.join(ep, "spec.json")))
    segs = json.load(open(os.path.join(ep, "words.json")))
    mix_path = os.path.join(ep, "build", "mix.json")
    mix = json.load(open(mix_path)) if os.path.exists(mix_path) else None
    if mix:  # full episode: theme music + narrator intro/outro around the tale (mix_episode.py)
        audio_rel = os.path.relpath(os.path.join(ep, "out", f"{slug}-podcast.mp3"), ROOT)
    else:
        audio_rel = spec.get("audio", f"audio/{slug}.mp3")
    audio = os.path.join(ROOT, audio_rel)
    duration = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                     "-of", "csv=p=0", audio], capture_output=True, text=True).stdout)
    fps = spec.get("fps", 24)
    blocks = article_blocks(slug)
    story, unmatched = align(tokenize(blocks), segs)

    if mix:
        common = json.load(open(os.path.join(HERE, "common", "narration.json")))
        P = mix["pieces"]
        for t in story:
            t["s"] += mix["story_offset"]; t["e"] += mix["story_offset"]
        toks = (piece_tokens("intro", common["intro"], os.path.join(HERE, "common", "intro.words.json"), P["intro"]["file_start"])
                + story
                + piece_tokens("sources", spec["sources_text"], os.path.join(ep, "narration", "sources-outro.words.json"), P["sources"]["file_start"])
                + piece_tokens("outro", common["outro"], os.path.join(HERE, "common", "outro.words.json"), P["outro"]["file_start"]))
    else:
        toks = story
    captions = make_captions(toks)
    anc = Anchors(toks)

    scenes = spec["scenes"]
    for sc in scenes:
        if sc.get("at") == "@end":  # the end card starts when the narration stops
            sc["at"] = round(duration, 3)
    resolve(scenes, anc, 0)
    # background scenes run until the next background scene starts
    bg = [s for s in scenes if s.get("layer", "bg") == "bg"]
    for a, b in zip(bg, bg[1:]):  # a scene with "min" holds the screen at least that long
        if "min" in a and b["at"] - a["at"] < a["min"]:
            b["at"] = round(a["at"] + a["min"], 3)
    for a, b in zip(bg, bg[1:]):
        a.setdefault("until", b["at"])
    tail = 0 if mix else spec.get("end_card_seconds", 12)  # the mixed episode ends on its own music fade
    total = duration + tail
    bg[-1].setdefault("until", total)

    chapters = [{"title": "Welcome to Train Lore" if mix else "Introduction", "at": 0.0}]
    if mix:
        chapters.append({"title": "Introduction", "at": round(story[0]["s"], 3)})
    num = 0
    for t in story:
        if t["tag"] == "h2" and chapters[-1].get("b") != t["b"]:
            num += 1
            chapters.append({"title": blocks[t["b"]][1], "at": round(t["s"], 3), "b": t["b"], "num": num})
    for c in chapters:
        c.pop("b", None)
    if mix:
        chapters.append({"title": "Sources & credits", "at": round(mix["pieces"]["sources"]["start"], 3)})
    else:
        chapters.append({"title": "Credits & next tale", "at": round(duration, 3)})

    out = os.path.join(ep, "build")
    os.makedirs(out, exist_ok=True)
    timeline = {
        "slug": slug, "fps": fps, "width": 1920, "height": 1080, "audio": audio_rel,
        "audio_duration": duration, "duration": total,
        "show": spec["show"], "episode": spec["episode"], "credits": spec.get("credits", []),
        "chapters": chapters, "captions": captions, "scenes": scenes,
        "loudness": loudness(audio, fps, total),
    }
    json.dump(timeline, open(os.path.join(out, "timeline.json"), "w"))
    with open(os.path.join(out, "captions.srt"), "w") as f:
        for i, c in enumerate(captions, 1):
            f.write(f"{i}\n{fmt_ts(c['s'])} --> {fmt_ts(c['e'])}\n{' '.join(w['w'] for w in c['words'])}\n\n")
    with open(os.path.join(out, "chapters.txt"), "w") as f:
        for c in chapters:
            # Adobe Express chapter editor format: HH:MM:SS - Title (also valid for YouTube descriptions)
            f.write(f"{fmt_hms(c['at'])} - {c['title'].replace(' - ', ': ')}\n")
    print(f"{len(toks)} words, {unmatched} non-exact alignment spans in the tale, {len(captions)} captions, "
          f"{len(scenes)} scenes, {total:.1f}s at {fps}fps" + (" (full mix)" if mix else ""))
    print(open(os.path.join(out, "chapters.txt")).read())


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "great-big-baked-potato")
