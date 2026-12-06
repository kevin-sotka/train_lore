#!/usr/bin/env python3
"""Render an episode's stage to a 1080p MP4 (H.264 + AAC), ready for YouTube and Spotify.

    python3 render.py great-big-baked-potato                 # full video
    python3 render.py great-big-baked-potato --stills 5,80,140   # PNG stills at those seconds
    python3 render.py great-big-baked-potato --from 260 --to 300 # just a stretch, for review

Needs: playwright (pip install playwright && playwright install chromium) and ffmpeg.
Run build_timeline.py first. Output goes to episodes/<slug>/out/.
"""
import argparse, functools, time, http.server, json, multiprocessing as mp, os, subprocess, sys, threading

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)  # serve train_lore/ so the stage can reach ../../audio


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=ROOT)
    class Server(http.server.ThreadingHTTPServer):
        request_queue_size = 128  # several browsers load the stage at once
    srv = Server(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv.server_address[1]


def open_stage(p, port, slug):
    browser = p.chromium.launch(args=["--force-color-profile=srgb", "--disable-lcd-text"])
    page = browser.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type in ("warning", "error") and print("  [stage]", m.text, flush=True))
    url = f"http://127.0.0.1:{port}/podcast_video/stage/index.html?ep={slug}"
    for attempt in range(4):
        errors.clear()
        page.goto(url)
        try:
            page.evaluate("window.__ready")
            if page.evaluate("typeof window.seek") == "function" and not errors:
                return browser, page
        except Exception as e:
            errors.append(str(e))
        time.sleep(1 + attempt)
    raise SystemExit("Stage failed to load: " + (errors[0] if errors else "seek() missing"))


def worker(args):
    idx, f0, f1, fps, port, slug, out = args
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        browser, page = open_stage(p, port, slug)
        cdp = page.context.new_cdp_session(page)
        enc = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
             "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
             "-x264-params", "keyint=48", out], stdin=subprocess.PIPE)
        import base64
        for f in range(f0, f1):
            page.evaluate(f"seek({f / fps})")
            shot = cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": 94, "optimizeForSpeed": True})
            enc.stdin.write(base64.b64decode(shot["data"]))
            if idx == 0 and (f - f0) % (fps * 10) == 0:
                print(f"  worker 0: {100 * (f - f0) / max(1, f1 - f0):.0f}%", flush=True)
        enc.stdin.close(); enc.wait()
        browser.close()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--stills", help="comma-separated seconds; writes PNGs instead of video")
    ap.add_argument("--from", dest="t0", type=float, default=0)
    ap.add_argument("--to", dest="t1", type=float)
    ap.add_argument("--workers", type=int, default=max(1, min(6, (os.cpu_count() or 4) - 2)))
    a = ap.parse_args()

    ep = os.path.join(HERE, "episodes", a.slug)
    tl = json.load(open(os.path.join(ep, "build", "timeline.json")))
    fps, dur = tl["fps"], tl["duration"]
    outdir = os.path.join(ep, "out"); os.makedirs(outdir, exist_ok=True)
    port = serve()

    if a.stills:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser, page = open_stage(p, port, a.slug)
            for t in a.stills.split(","):
                page.evaluate(f"seek({float(t)})")
                path = os.path.join(outdir, f"still-{float(t):07.2f}.png")
                page.screenshot(path=path)
                print(path)
            browser.close()
        return

    t1 = min(a.t1 or dur, dur)
    F0, F1 = int(a.t0 * fps), int(t1 * fps)
    n = a.workers
    step = (F1 - F0 + n - 1) // n
    jobs = [(i, F0 + i * step, min(F1, F0 + (i + 1) * step), fps, port, a.slug, os.path.join(outdir, f".part{i}.mp4"))
            for i in range(n) if F0 + i * step < F1]
    print(f"Rendering {F1 - F0} frames ({(F1 - F0) / fps:.1f}s) on {len(jobs)} workers...", flush=True)
    with mp.get_context("spawn").Pool(len(jobs)) as pool:
        parts = pool.map(worker, jobs)

    lst = os.path.join(outdir, ".parts.txt")
    open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
    audio = os.path.join(ROOT, tl.get("audio", f"audio/{a.slug}.mp3"))
    name = f"{a.slug}-1080p.mp4" if (a.t0 == 0 and t1 >= dur) else f"{a.slug}-{int(a.t0)}-{int(t1)}.mp4"
    final = os.path.join(outdir, name)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst,
                    "-ss", str(a.t0), "-i", audio, "-map", "0:v", "-map", "1:a",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
                    "-af", "apad", "-t", f"{(F1 - F0) / fps:.3f}", "-movflags", "+faststart", final], check=True)
    for p in parts: os.remove(p)
    os.remove(lst)
    print("Wrote", final)


if __name__ == "__main__":
    main()
