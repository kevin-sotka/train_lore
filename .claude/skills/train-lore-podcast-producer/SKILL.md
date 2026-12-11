---
name: train-lore-podcast-producer
description: Produce a full Train Lore podcast episode for Meatbag Made: record the episode's sources read-out on ElevenLabs, mix the theme music and narrator intro/outro around the tale, and render the animated slideshow video for YouTube and Spotify, then walk Kevin through publishing to Buzzsprout and the socials. Use when Kevin says "make the next episode", "produce Tale No. N", "episode video", "podcast mix", "add the music", "sources outro", or wants a tale turned into a podcast/video episode.
---

# Train Lore podcast producer (Meatbag Made)

Turns a narrated tale (`audio/<slug>.mp3` + `stories/<slug>.html`) into a finished episode:
a podcast mp3 with theme music and narrator bookends, and a 1080p slideshow video with
captions and chapters. Everything lives in `podcast_video/` (README there has the internals).
The first episode built this way was Tale No. 22, The Great Big Baked Potato (Dec 2026):
copy its `spec.json` as the starting point for every new one.

Kevin's standing calls, learned on that first episode:
- **Let Kevin hear the audio mix before rendering the video.** Send the mp3, wait for his OK.
- **Sources read-out: only the top two or three sources, mentioned briefly.** Not the full list.
- **Outro captions are hidden on screen on purpose** (the end card covers them). That's fine.
  They still go into `captions.srt`.
- Never dodge a rate limit with a spoofed browser user-agent (auto mode blocks it). If Wikimedia
  throttles a download, pace it, fall back to another image, and give Kevin the link to grab by hand.

## Fixed pieces (shared by every episode)

| What | Where |
|---|---|
| Theme music ("The Deluxxe") | `audio/common_audio/train_lore_theme.mp3` |
| Narrator intro ("Welcome to Train Lore!...") | `audio/common_audio/train_lore_narrator_intro.mp3` |
| Sources lead-in ("Well, that's about it... Today's sources include...") | `audio/common_audio/sources_include.mp3` (never edit; episodes append to a copy) |
| Final outro ("Train Lore is a production of Meatbag Made...") | `audio/common_audio/final_outro.mp3` |
| Exact text of intro/outro, for captions | `podcast_video/common/narration.json` |
| Their word timings | `podcast_video/common/{intro,outro}.words.json` |
| Show-open lantern | `podcast_video/stage/lantern-512.png` (from `icons/icon-512.png`) |

Spellings the transcriber gets wrong: **Odawni** (as in "Kevin and Odawni"), **The Deluxxe**,
**Train Lore** (two words). Captions take spelling from `narration.json` and the story page,
never from the transcript.

Python env: a venv with `faster-whisper` and `playwright` (+ `playwright install chromium`).
Call it `$PY` below. ffmpeg must be on PATH.

## Steps for a new episode

### 1. Pick the episode
Next unposted Tale No. in `podcast-schedule.md` (cross-check the feed
https://rss.buzzsprout.com/2669337.rss). The tale needs `audio/<slug>.mp3`; if it's missing,
`python3 make_narration.py --only <slug>`.

### 2. Transcribe the tale
```bash
mkdir -p podcast_video/episodes/<slug>
$PY podcast_video/transcribe.py audio/<slug>.mp3 podcast_video/episodes/<slug>/words.json
```

### 3. Record the sources read-out (ElevenLabs connector)
1. Read the "Sources & Further Reading" list at the bottom of `stories/<slug>.html`. Pick the
   **two or three most substantive** (long-form articles, books, archives; skip Wikipedia and
   museum home pages). Name each briefly: title + who published it.
   Example (Tale 22): *"Taters and Trains, from the Rails to Trails Conservancy. Potato on Parade,
   by Paul Dorpat in The Seattle Times. And Key, Lock and Lantern magazine's story of Hazen Titus."*
   The line continues straight on from "Today's sources include...", so don't repeat that.
2. `creative_generate_speech` with `voice_id: LNV6ahDtkAOqwn1X3R7a` (Elijah Boone, Storytellin'
   Cowboy), `model_id: eleven_v4`, default 2 takes (~170 credits each for a line that long).
   Say which voice you used.
3. Get the files: one `creative_get_flow_run_status` call with the returned `flow_id` and
   `session_ids` gives each take's `content_url`. Download both with curl into
   `podcast_video/episodes/<slug>/narration/sources-take{1,2}.mp3`.
4. Match loudness and append to a copy of the lead-in. ElevenLabs takes come out ~6 dB quieter
   than the lead-in (-17.5 LUFS); measure, then set `GAIN` to the difference:
   ```bash
   ffmpeg -nostats -i narration/sources-take1.mp3 -af ebur128 -f null - 2>&1 | grep "I:" | tail -1
   cd podcast_video/episodes/<slug>
   ffmpeg -y -i ../../../audio/common_audio/sources_include.mp3 -i narration/sources-take1.mp3 \
     -filter_complex "[1:a]volume=${GAIN}dB,alimiter=limit=0.95:level=false,adelay=350[b];[0:a][b]concat=n=2:v=0:a=1" \
     -ar 44100 -ac 1 -c:a libmp3lame -b:a 160k narration/sources-outro.mp3
   ```
5. Transcribe it for captions:
   `$PY podcast_video/transcribe.py <ep>/narration/sources-outro.mp3 <ep>/narration/sources-outro.words.json`
6. Put the full spoken text (lead-in + sources) in the episode spec as `"sources_text"`.

### 4. Mix the episode audio
```bash
cd podcast_video && $PY mix_episode.py <slug>
```
Writes `episodes/<slug>/out/<slug>-podcast.mp3` (-16 LUFS, 128k stereo) and
`episodes/<slug>/build/mix.json` (where each piece landed). Takes ~10 s.

The music plan Kevin designed (knobs at the top of `mix_episode.py`):
- Theme at full; at **11 s** quick (1.5 s) duck to **40%**; narrator intro.
- Quick swell to full, **6 s** of music alone, then a slow fade; the tale's first word comes
  **3 s** after the fade begins and the fade ends **10 s** into the tale.
- Music creeps back in at 40% under the tale's **last two sentences**, stays under the sources,
  swells to full for **4 s**, ducks for the final outro, swells to full for **2 s**, then a
  **6 s** fade to silence. The outro music is backtimed so the theme's real ending lands on the fade.
- Every narration clip is matched to -16 LUFS first (the tales come out of ElevenLabs much
  quieter than the bookends). Theme "full" is -17 LUFS.

**Checkpoint: send Kevin the mp3 and wait for his OK** before touching the video.

### 5. Build the video spec
Copy `episodes/great-big-baked-potato/spec.json` and replace the tale scenes. Keep the bookends:
```json
{"type": "showopen", "at": 0, "src": "hero.png", "tagline": "True stories from the Pacific Northwest's railroad history"},
{"type": "lower", "layer": "over", "at": "While the stories are selected", "until": "artificial intelligence.",
 "name": "Picked by a human meatbag", "role": "Research, writing & voice by AI"},
{"type": "title", "at": "Now for this week's tale", "src": "hero.png"},
... tale scenes ...
{"type": "sources", "at": "Well, that's about it", "src": "<a period image>",
 "items": [{"at": "<first words of source 1 as spoken>", "t": "<title>", "by": "<publisher>"}, ...],
 "more": "Full source list with the tale at meatbagmade.com"},
{"type": "endcard", "at": "Train Lore is a production", "src": "hero.png"}
```
- Every `"at"`/`"until"` is a **phrase from the narration**, not a timestamp. Repeated phrases
  resolve in story order; nested items search from their parent's anchor.
- `hero.png` = the tale's hero image from `images/` (copy it into the episode's `assets/`).
- Period images: Wikimedia Commons, public domain. Use the API to search, pace downloads
  (sleep between them), and give each photo a `credit`. Old postcards are small, so most show as
  framed cards automatically. Add a `fallback` image for anything not downloaded yet.
- Mix scene types: `photo` (Ken Burns via `kb`), `chapter` (one per `<h2>`, `"min": 4`), `quote`,
  `stat`, `lower`, `stamp`, `slogan`, `merch`-style lists, `finale`. The bespoke potato ones
  (`map`, `skewer`, `race`, `rooftop`, `versus`, `tons`, `eras`, `coin`, `datecard`) are
  starting points for new explainer graphics; the map's route is hard-coded to the NP main line.
- `credits` (end card): the image sources, plus "Theme music written and performed by The Deluxxe"
  and "A Meatbag Made production · meatbagmade.com".
- `episode.next`: "Next: Tale No. N · <title>" from `podcast-schedule.md`.

### 6. Build, spot-check, render
```bash
cd podcast_video
python3 build_timeline.py <slug>                 # timeline.json, captions.srt, chapters.txt
$PY render.py <slug> --stills 5,24,38,120,<sources+5>,<end-10>   # look at every one
$PY render.py <slug>                              # run in the background: ~25 min on 6 workers
ffmpeg -i out/<slug>-1080p.mp4 -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -c:a copy \
  -movflags +faststart out/<slug>-1080p-upload.mp4   # the master is >1 GB because of the film grain
```
Check with ffprobe (h264 1920x1080 24 fps + AAC), pull a frame or two from the finished file,
then send Kevin the upload copy, `build/chapters.txt`, and mention `build/captions.srt`.
`out/` is gitignored; never commit videos (GitHub rejects files over 100 MB).

## Publishing checklist (Kevin does these by hand)
1. **Buzzsprout:** upload `out/<slug>-podcast.mp3` as the episode (Tuesday evening, Tale No.
   order). For an episode already posted with plain narration: Edit This Episode → Replace audio
   file (keeps URL and stats; Apple listeners who already downloaded keep the old file).
2. **YouTube:** upload `<slug>-1080p-upload.mp4`; title "Tale No. N: <title> | Train Lore";
   paste `chapters.txt` at the top of the description plus the story link; upload `captions.srt`
   as English subtitles; add to the show's Podcast playlist; end screen in the last 20 s.
3. **Spotify:** video needs Buzzsprout's video plan, or a manual upload in Spotify for Creators
   once the show is claimed there (email verification through Buzzsprout → Directories).
4. **Apple Podcasts:** follows the Buzzsprout feed automatically.
5. **Socials / newsletter:** X @TrainDewd, Substack @traindewd (`/substack-publish` for the
   tale itself), meatbagmade.com. Share the YouTube link with a pull quote and the thumbnail.
6. Tick the episode in `podcast-schedule.md`.

## Files this produces
```
podcast_video/episodes/<slug>/
  spec.json  words.json  assets/  narration/{sources-take*.mp3, sources-outro.mp3, sources-outro.words.json}
  build/{mix.json, timeline.json, captions.srt, chapters.txt}
  out/{<slug>-podcast.mp3, <slug>-1080p.mp4, <slug>-1080p-upload.mp4, still-*.png}   (gitignored)
```
