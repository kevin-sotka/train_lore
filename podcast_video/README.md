# Train Lore video podcast

Animated slideshow videos for each narrated tale, for YouTube, Spotify video podcasts, and anywhere else that takes video.
Proof of concept: **Tale No. 22, The Great Big Baked Potato**, 9:49 full episode (theme, narrator intro, the tale, sources, outro).

## How it works

```
transcribe.py      narration mp3  -> words.json (word timings, faster-whisper small.en)
build_timeline.py  spec.json + words.json + the story page -> build/timeline.json, captions.srt, chapters.txt
stage/             one HTML page that draws any moment of the video: seek(seconds)
render.py          headless Chromium draws every frame, ffmpeg encodes, narration is muxed in
```

Scenes in `episodes/<slug>/spec.json` are pinned to **phrases from the tale**, not timestamps
(`"at": "Then he went bigger."`). Adding intro music or an intro/outro narration later only means
re-transcribing the new mp3 and rebuilding. Nothing gets retimed by hand. Captions use the story page's
spelling (whisper heard "Bake Potato", "Root of", "penance"); the transcript only supplies timing.

```bash
PY=/path/to/venv/bin/python     # venv with faster-whisper + playwright (+ `playwright install chromium`)
$PY transcribe.py ../audio/great-big-baked-potato.mp3 episodes/great-big-baked-potato/words.json
$PY transcribe.py episodes/great-big-baked-potato/narration/sources-outro.mp3 episodes/great-big-baked-potato/narration/sources-outro.words.json
$PY mix_episode.py great-big-baked-potato                    # full episode mp3 + build/mix.json (see below)
python3 build_timeline.py great-big-baked-potato
$PY render.py great-big-baked-potato --stills 30,120,280     # spot-check frames
$PY render.py great-big-baked-potato                         # full video -> episodes/<slug>/out/
```

To preview in a browser: serve `train_lore/` (e.g. `python3 -m http.server`) and open
`/podcast_video/stage/index.html?ep=great-big-baked-potato&t=270` (one moment) or `&play=1` (plays with audio).

Output: 1920x1080, 24 fps, H.264 CRF 18 + AAC 192k, faststart MP4. That fits Spotify's video specs
(MP4, 16:9, 1080p+, 24/25/30 fps) and YouTube's recommended upload settings.

## Full episode audio (music + intro/outro)

`mix_episode.py <slug>` builds the podcast mp3 from the theme and narrator clips in `audio/common_audio/`,
the tale (`audio/<slug>.mp3`), and the episode's sources read-out (`episodes/<slug>/narration/sources-outro.mp3`:
the common "Today's sources include..." clip plus the episode's top two or three sources, voice
`LNV6ahDtkAOqwn1X3R7a` on ElevenLabs). It writes `out/<slug>-podcast.mp3` (-16 LUFS, 128k stereo) and
`build/mix.json` (where each piece landed; `story_offset` shifts the tale's word timings for the video).

Music: full for 11 s, quick duck to 40%, intro narration, quick swell, 6 s alone, slow 13 s fade with the tale
starting 3 s in. Back in at 40% under the tale's last two sentences, sources, swell/hold/duck, final outro,
swell, 6 s fade to silence. The outro music is backtimed so the theme's real ending lands on that fade.
Every timing is a knob at the top of the script.

## What we borrowed, and from whom

| Seen in | What they do | What we took |
|---|---|---|
| Ken Burns / rostrum documentaries; *Race to the Clouds* opening | Slow pans and zooms on stills; one team rarely changes scale more than 5 to 8% per shot | Every photo drifts 6 to 12% over its whole time on screen. Nothing snaps. |
| *Fall of Civilizations* (podcast turned YouTube series) | Long narration over archival art, maps, and title cards | Chapter title cards at each section heading, plus an animated route map |
| *Epic History TV*, *Historia Civilis* | Maps, period photos, newspaper scans, subtle zooms; facts drawn as graphics | Animated explainers when a photo can't carry it: the baking spike, the 400-minute tie, the tonnage bar chart |
| *Biographics* (video first, then podcast) | Same episode works with eyes closed or open | Narration stays king; visuals illustrate and never require watching |
| YouTube's podcast guidance | Chapters for long episodes; upload an SRT instead of relying on auto-captions | `chapters.txt` (paste into the description) and `captions.srt` (upload as the caption track) come out of every build |
| Social audiograms / captioned clips | Big burned-in captions, current word highlighted | Burned-in captions with the spoken word in brass, so Spotify viewers (no caption upload there) can follow too |

Train Lore touches of our own:
- **Track-shaped progress bar.** A locomotive runs along a rail line; each chapter is a station.
- **The lantern bug.** The show's brass lantern icon glows with the narrator's voice.
- Site palette and type: black, warm white, brass, Times serif, letterspaced caps.
- Old postcards are shown as objects (framed, shadowed, over a blurred copy of themselves), not stretched to fill the frame. Most are only 500 to 1400 px wide.
- Hand-built illustrations are labeled "Illustration" on screen so nobody mistakes them for archival photos.

## Scene types (stage/stage.js)

`title`, `photo`, `chapter`, `quote` (words light up as they're spoken), `stat`, `lower` (name lower-third),
`stamp`, `slogan`, `map` (NP main line, zooms into Washington), `skewer`, `datecard`, `race`, `merch`
(items appear as they're named), `coin`, `rooftop` (the 40-foot winking potato, with a city bus for scale),
`versus`, `tons`, `eras`, `finale` (rising steam), `showopen` (lantern + show name under the theme), `sources` (each source
appears as it's read), `endcard`.
Added for Tale No. 1 (Wellington): `snowgauge` (snow fills a depth gauge, man and passenger car for scale),
`slope` (mountain cross-section: lightning, the slab lets go, trains thrown into the valley), `tally` (one dot
per person, survivors and the dead grouped as named), `stations` (a generic timeline whose stops come from the
spec). `datecard` now takes an `eyebrow` and an optional `price`. Most are reusable for other tales; `map` takes
its route from code today and should move to spec when a second tale needs it.
Added for Tale No. 2 (Rogers Pass): `cut` (side-on cross-section of a cut between two slopes: the `first` slide
buries the track, the rotary `plow` and lantern-lit `crew` come up to dig, `dark` brings night, the `second` slide
comes off the opposite slope and hangs, `bury` covers plow and men, `toll` shows the count).
Added for Tale No. 3 (Deschutes): `canyon` (a river canyon from above with a railroad on each bank; `west`/`east`
lay each track north to south as it's named, `stops` put station ticks across, and `split` lights stretches of
the line by owner, as in the 1910 Hill-Lovett deal). `finale` takes `line.size` for a long closing line.

## Images for this episode

All period images are public domain (Wikimedia Commons), except: the 1913 sheet music (University of Colorado
Music Library, via Rails to Trails Conservancy) and the North Coast Limited menu card (via Bozeman Daily Chronicle),
both supplied by Kevin and credited on the end card. `hero.png` is the site's own hero image.

The Potlatch parade float (1912) and Toppenish depot (1911) images were added by hand after Wikimedia rate-limited the download.

Tale No. 3 (Deschutes): the period canyon postcards and Crooked River Bridge photos come from OSU's Gerald W. Williams
Collection (Flickr Commons, no known restrictions). The portraits and the HAER bridge photo are public domain, and two
modern canyon views are BLM. Images are downscaled to 2400 px on the long side, because loading several 4000+ px
files at once made the stage fail to decode one.

## Uploading

- **YouTube:** upload the MP4, paste `build/chapters.txt` into the description (format `HH:MM:SS - Title`, which the Adobe Express Chapter Editor also accepts), and upload `build/captions.srt` as English captions. The end card runs under the final outro (about 25 s), long enough for end-screen elements.
- **Spotify:** in Spotify for Creators, add the MP4 as the episode's video. The burned-in captions cover accessibility there.
- **Buzzsprout / audio feed:** upload `out/<slug>-podcast.mp3`, the same mix the video uses.
