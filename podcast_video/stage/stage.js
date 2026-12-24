/* Train Lore video stage.
   Everything on screen is a pure function of time: window.seek(t) draws the frame
   for second t, with no CSS transitions or timers, so renders are repeatable and
   can be split across workers. Scene types live in TYPES below; the episode's
   timeline.json (from build_timeline.py) says which scenes run when. */

const Q = new URLSearchParams(location.search);
const SLUG = Q.get('ep') || 'great-big-baked-potato';
const EP = `../episodes/${SLUG}/`;
const asset = f => EP + 'assets/' + f;
const SVGNS = 'http://www.w3.org/2000/svg';

let TL, FPS, DUR, AUDIO_DUR;
const IMGS = {};
const SCENES = [];

/* ---------- easing helpers ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const ramp = (t, a, d = 0.6) => ss((t - a) / d);
const lerp = (a, b, p) => a + (b - a) * p;
const eOut = x => 1 - Math.pow(1 - clamp(x), 3);
const el = html => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function svg(inner, cls = '') { return `<svg class="${cls}" viewBox="0 0 1920 1080" xmlns="${SVGNS}">${inner}</svg>`; }
const $ = (root, sel) => root.querySelector(sel);
const $$ = (root, sel) => [...root.querySelectorAll(sel)];

/* Words spoken inside [a, b), from the caption track (already in story spelling). */
function wordsBetween(a, b) {
  const out = [];
  for (const c of TL.captions) for (const w of c.words) if (w.s >= a - 0.05 && w.s < b) out.push(w);
  return out;
}

/* ---------- reusable visual pieces ---------- */
function backdrop(src) { return `<div class="backdrop" style="background-image:url('${asset(src)}')"></div>`; }

function cardBox(src, maxW = 1480, maxH = 740) {
  const im = IMGS[src];
  const ar = im.naturalWidth / im.naturalHeight;
  let w = Math.min(maxW, maxH * ar), h = w / ar;
  return { w, h, ar };
}

/* ======================================================================
   Scene types. build(s) returns the element; update(s, t, lt) draws it.
   lt = seconds since the scene began; s.until = when the next scene takes over.
   ====================================================================== */
const TYPES = {

  title: {
    nocap: true,
    build(s) {
      const e = TL.episode;
      return el(`<div class="scene title">
        <div class="cover" style="background-image:url('${asset(s.src)}')"></div>
        <div class="shade"></div>
        <div class="txt">
          <div class="eyebrow">${esc(TL.show)} &middot; Tale No. ${e.number}</div>
          <div class="rule" style="margin-top:22px"></div>
          <h1>${esc(e.title)}</h1>
          <div class="sub">${esc(e.subtitle)}</div>
        </div></div>`);
    },
    update(s, t, lt, node) {
      $(node, '.cover').style.transform = `scale(${lerp(1.0, 1.08, lt / (s.until - s.at + 1))})`;
      $(node, '.cover').style.transformOrigin = '62% 70%';
      const eb = $(node, '.eyebrow'), r = $(node, '.rule'), h = $(node, 'h1'), sub = $(node, '.sub');
      eb.style.opacity = ramp(lt, 0.2, 0.8);
      r.style.transform = `scaleX(${ramp(lt, 0.4, 1.0)})`;
      const hp = ramp(lt, 0.5, 1.0); h.style.opacity = hp; h.style.transform = `translateY(${(1 - hp) * 30}px)`;
      const sp = ramp(lt, 2.0, 0.9); sub.style.opacity = sp; sub.style.transform = `translateY(${(1 - sp) * 20}px)`;
    },
    fadeIn: 0.5,
  },

  photo: {
    build(s) {
      const im = IMGS[s.src];
      const ar = im.naturalWidth / im.naturalHeight;
      const cover = s.frame === 'cover' || (s.frame !== 'card' && ar > 1.6 && im.naturalWidth >= 1600);
      s._cover = cover;
      let inner;
      if (cover) inner = `<div class="cover" style="background-image:url('${asset(s.src)}')"></div>`;
      else {
        const b = cardBox(s.src);
        inner = `<div class="card-wrap"><div class="card" style="width:${b.w}px;height:${b.h}px"><img src="${asset(s.src)}"></div></div>`;
      }
      return el(`<div class="scene photo">${backdrop(s.src)}${inner}
        ${s.credit ? `<div class="credit">${esc(s.credit)}</div>` : ''}</div>`);
    },
    update(s, t, lt, node) {
      const kb = s.kb || [[1, 50, 50], [1.08, 50, 50]];
      const p = clamp(lt / (s.until - s.at + 0.8));
      const sc = lerp(kb[0][0], kb[1][0], p), x = lerp(kb[0][1], kb[1][1], p), y = lerp(kb[0][2], kb[1][2], p);
      const target = $(node, s._cover ? '.cover' : '.card');
      target.style.transformOrigin = `${x}% ${y}%`;
      target.style.transform = `scale(${sc})` + (s._cover ? '' : ` rotate(${s.tilt || 0}deg)`);
      $(node, '.backdrop').style.transform = `scale(${1 + p * 0.05})`;
      const cr = $(node, '.credit'); if (cr) cr.style.opacity = ramp(lt, 0.8, 0.8) * 0.9;
    },
  },

  chapter: {
    nocap: true,
    build(s) {
      return el(`<div class="scene chapter"><div class="paper"></div>
        <div class="cover" style="background-image:url('${asset(s.src)}');opacity:.16;filter:grayscale(.4) blur(2px)"></div>
        <div class="inner"><div class="eyebrow">Chapter ${esc(s.num)}</div><div class="rule"></div><h2>${esc(s.title)}</h2></div></div>`);
    },
    update(s, t, lt, node) {
      $(node, '.cover').style.transform = `scale(${lerp(1.05, 1.14, lt / 5)})`;
      $(node, '.eyebrow').style.opacity = ramp(lt, 0.05, 0.5);
      $(node, '.rule').style.transform = `scaleX(${eOut((lt - 0.2) / 0.9)})`;
      const hp = ramp(lt, 0.4, 0.8); const h = $(node, 'h2');
      h.style.opacity = hp; h.style.transform = `translateY(${(1 - hp) * 26}px)`;
    },
    fadeIn: 0.35,
  },

  quote: {
    nocap: true,
    build(s) {
      const words = s.text.split(/\s+/);
      s._times = wordsBetween(s.at, s.until).map(w => w.s);
      return el(`<div class="scene quote">${backdrop(s.src)}<div class="inner"><div class="mark">&ldquo;</div>
        <p>${words.map(w => `<span>${esc(w)}</span>`).join(' ')}</p></div></div>`);
    },
    update(s, t, lt, node) {
      const spans = $$(node, 'p span');
      spans.forEach((sp, i) => {
        const ws = s._times[i] ?? (s.at + i * 0.3);
        sp.style.opacity = lerp(0.2, 1, ramp(t, ws - 0.05, 0.2));
        sp.style.color = (t >= ws && t < (s._times[i + 1] ?? ws + 0.4)) ? 'var(--brass-hi)' : '';
      });
      $(node, '.mark').style.opacity = ramp(lt, 0, 0.6);
    },
  },

  stat: {
    build(s) {
      const pos = s.pos === 'right-low' ? 'right:110px;top:150px' : 'right:110px;top:210px';
      return el(`<div class="scene stat"><div class="box" style="${pos}"><div class="big">${esc(s.big)}</div><div class="small">${esc(s.small)}</div></div></div>`);
    },
    update(s, t, lt, node) {
      const p = eOut(lt / 0.6); $(node, '.box').style.transform = `translateX(${(1 - p) * 80}px)`;
    },
  },

  lower: {
    build(s) { return el(`<div class="scene lower"><div class="box"><div class="name">${esc(s.name)}</div><div class="role">${esc(s.role)}</div></div></div>`); },
    update(s, t, lt, node) {
      const p = eOut(lt / 0.6); const b = $(node, '.box');
      b.style.transform = `translateX(${(1 - p) * -60}px)`;
      b.style.clipPath = `inset(0 ${(1 - p) * 100}% 0 0)`;
    },
  },

  stamp: {
    build(s) { return el(`<div class="scene stamp"><div class="s" style="left:${s.pos[0]}%;top:${s.pos[1]}%">${esc(s.text)}</div></div>`); },
    update(s, t, lt, node) {
      const p = clamp(lt / 0.16);
      const st = $(node, '.s');
      st.style.transform = `translate(-50%,-50%) rotate(${s.rot || 0}deg) scale(${lerp(1.9, 1, eOut(p))})`;
      st.style.opacity = p * 0.92;
    },
    fadeIn: 0.01,
  },

  slogan: {
    build(s) {
      const m = s.text.match(/^(Route of the)\s+(.*)$/i) || [null, '', s.text];
      return el(`<div class="scene slogan"><div class="dim"></div><div class="inner">
        <div class="route">${esc(m[1])}</div><div class="big">${esc(m[2])}</div><div class="small">${esc(s.small)}</div></div></div>`);
    },
    update(s, t, lt, node) {
      $(node, '.route').style.opacity = ramp(lt, 0, 0.5);
      const b = $(node, '.big'); const p = ramp(lt, 0.4, 0.8);
      b.style.opacity = p; b.style.transform = `scale(${lerp(0.94, 1, p)})`;
      b.style.letterSpacing = `${lerp(0.06, 0, eOut(lt / 2))}em`;
      $(node, '.small').style.opacity = ramp(lt, 1.6, 0.8);
    },
  },

  /* ---- route map of the Northern Pacific main line ---- */
  map: {
    build(s) {
      const P = (lon, lat) => [100 + (lon + 124.5) * 0.682 * 77.6, 330 + (49.6 - lat) * 77.6];
      const route = [
        ['St. Paul', -93.09, 44.95, 'r'], ['Fargo', -96.79, 46.88, 'a'], ['Bismarck', -100.78, 46.81, 'a'],
        ['', -104.71, 47.10], ['Billings', -108.5, 45.78, 'b'], ['', -110.56, 45.66], ['Bozeman', -111.04, 45.68, 'b'],
        ['Helena', -112.03, 46.59, 'a'], ['Missoula', -114.0, 46.87, 'b'], ['', -116.55, 48.28], ['Spokane', -117.43, 47.66, 'a'],
        ['Pasco', -119.1, 46.24, 'r'], ['Yakima', -120.51, 46.6, 'b'], ['', -120.55, 47.0], ['', -121.33, 47.28],
        ['', -122.23, 47.31], ['Seattle', -122.33, 47.61, 'l'],
      ].map(([n, lon, lat, lab]) => ({ n, lab, p: P(lon, lat) }));
      let L = 0; route.forEach((c, i) => { if (i) L += Math.hypot(c.p[0] - route[i - 1].p[0], c.p[1] - route[i - 1].p[1]); c.u = L; });
      s._route = route; s._L = L;
      const yak = route.find(c => c.n === 'Yakima'), sea = route.find(c => c.n === 'Seattle');
      s._uY = yak.u; s._yak = yak.p; s._sea = sea.p;
      const tac = P(-122.44, 47.25);
      const d = 'M' + route.map(c => c.p.map(v => v.toFixed(1)).join(',')).join(' L');
      const line = (pts, extra = '') => `<polyline points="${pts.map(q => P(...q).join(',')).join(' ')}" fill="none" ${extra}/>`;
      const geo = [
        line([[-123.3, 49], [-95.15, 49]], 'stroke="#4a4436" stroke-width="2" stroke-dasharray="10 8"'),
        line([[-117.04, 46.0], [-117.04, 49]], 'stroke="#3a352b" stroke-width="2" stroke-dasharray="4 8"'),
        line([[-116.05, 49], [-116.05, 48.0], [-115.7, 47.45], [-114.4, 46.65], [-113.9, 45.6], [-113.0, 44.6]], 'stroke="#3a352b" stroke-width="2" stroke-dasharray="4 8"'),
        line([[-104.05, 44.6], [-104.05, 49]], 'stroke="#3a352b" stroke-width="2" stroke-dasharray="4 8"'),
        line([[-96.6, 45.9], [-96.8, 46.9], [-97.2, 49]], 'stroke="#3a352b" stroke-width="2" stroke-dasharray="4 8"'),
        line([[-124.7, 48.4], [-124.1, 47.0], [-123.95, 46.25], [-124.1, 44.6]], 'stroke="#5d6b70" stroke-width="3"'),
        line([[-122.75, 48.2], [-122.4, 47.75], [-122.42, 47.45], [-122.6, 47.15], [-122.9, 47.05]], 'stroke="#5d6b70" stroke-width="3"'),
      ].join('');
      const lbl = (txt, lon, lat) => { const [x, y] = P(lon, lat); return `<text x="${x}" y="${y}" fill="#5f584a" font-size="22" letter-spacing="7" text-anchor="middle">${txt}</text>`; };
      const states = lbl('WASHINGTON', -119.6, 48.75) + lbl('IDAHO', -115.6, 45.2) + lbl('MONTANA', -109.3, 47.9) + lbl('NORTH DAKOTA', -100.4, 48.3) + lbl('MINNESOTA', -94.6, 46.4)
        + lbl('PACIFIC', -126.0, 46.4) + lbl('CANADA', -110, 49.5);
      const cities = route.filter(c => c.n).map((c, i) => {
        const [x, y] = c.p; const o = { a: [0, -22, 'middle'], b: [0, 38, 'middle'], r: [18, 8, 'start'], l: [-20, 8, 'end'] }[c.lab];
        return `<g class="city" data-u="${c.u}"><circle cx="${x}" cy="${y}" r="7" fill="#0d0c09" stroke="#f4f1ea" stroke-width="3"/>
          <text x="${x + o[0]}" y="${y + o[1]}" fill="#f4f1ea" font-size="26" text-anchor="${o[2]}">${c.n}</text></g>`;
      }).join('');
      return el(`<div class="scene map"><div class="paper"></div>${svg(`
        <g class="world">
          ${geo}${states}
          <path class="base" d="${d}" fill="none" stroke="#5a554b" stroke-width="5" stroke-linejoin="round"/>
          <path class="run" d="${d}" fill="none" stroke="#c2a14d" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
          <g class="tac"><circle cx="${tac[0]}" cy="${tac[1]}" r="6" fill="#0d0c09" stroke="#b9b3a7" stroke-width="3"/><text x="${tac[0] - 16}" y="${tac[1] + 26}" fill="#b9b3a7" font-size="22" text-anchor="end">Tacoma</text></g>
          ${cities}
          <g class="ring"><circle cx="${yak.p[0]}" cy="${yak.p[1]}" r="20" fill="none" stroke="#e3c470" stroke-width="4"/></g>
          <g class="yaklab" opacity="0"><text x="${yak.p[0] - 40}" y="${yak.p[1] + 96}" fill="#e3c470" font-size="30" font-style="italic">Two farmers, a bushel of giant spuds</text></g>
          <g class="spud" opacity="0"><ellipse cx="0" cy="0" rx="18" ry="11" fill="#9a6a38" stroke="#3b2414" stroke-width="2"/></g>
          <g class="train"><circle r="11" fill="#f4f1ea"/><circle r="20" fill="none" stroke="#f4f1ea" stroke-opacity=".35" stroke-width="3"/></g>
          <g class="kitchen" opacity="0"><text x="${sea.p[0] - 6}" y="${sea.p[1] - 52}" fill="#e3c470" font-size="24" text-anchor="start" font-style="italic">NP commissary kitchen</text></g>
        </g>
        <g class="mhead"><text x="960" y="230" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">NORTHERN PACIFIC RAILWAY &#183; MAIN LINE</text>
        <text x="960" y="270" fill="#b9b3a7" font-size="24" font-style="italic" text-anchor="middle">aboard the North Coast Limited</text></g>
      `)}</div>`);
    },
    update(s, t, lt, node) {
      const route = s._route, L = s._L;
      const ptAt = u => {
        for (let i = 1; i < route.length; i++) if (u <= route[i].u) {
          const a = route[i - 1], b = route[i], f = (u - a.u) / (b.u - a.u || 1);
          return [lerp(a.p[0], b.p[0], f), lerp(a.p[1], b.p[1], f)];
        }
        return route[route.length - 1].p;
      };
      const reach = Math.max(s.highlight.at, s.at + 2.4);
      let u = lerp(0, s._uY, ss((t - s.at) / (reach - s.at)));
      if (t > s.haul.at) u = lerp(s._uY, L, ss((t - s.haul.at) / (s.haul.until - s.haul.at)));
      const run = $(node, '.run'); run.style.strokeDasharray = `${u} ${L + 10}`;
      const base = $(node, '.base'); base.style.strokeDasharray = `${L * ramp(lt, 0, 1.0)} ${L + 10}`;
      const [x, y] = ptAt(u);
      $(node, '.train').setAttribute('transform', `translate(${x},${y})`);
      $$(node, '.city').forEach(c => c.style.opacity = ramp(L * ramp(lt, 0, 1.0), +c.dataset.u - 10, 30));
      $(node, '.tac').style.opacity = ramp(lt, 1.0, 0.4);
      const hl = t - s.highlight.at;
      const ring = $(node, '.ring circle');
      if (hl > 0 && t < s.haul.until) { const ph = (hl % 1.6) / 1.6; ring.setAttribute('r', 16 + ph * 44); ring.style.opacity = (1 - ph) * ramp(hl, 0, 0.3); }
      else ring.style.opacity = 0;
      $(node, '.yaklab').setAttribute('opacity', ramp(hl, 0.4, 0.6) * (1 - ramp(t, s.haul.at, 0.5)));
      const spud = $(node, '.spud');
      spud.setAttribute('opacity', ramp(t, s.haul.at - 0.4, 0.4));
      spud.setAttribute('transform', `translate(${x + 26},${y - 24})`);
      $(node, '.kitchen').setAttribute('opacity', ramp(t, s.haul.until - 0.6, 0.6));
      // ease the camera into Washington for the haul west
      const z = lerp(1, 2.3, ramp(t, s.haul.at - 2.2, 2.0));
      const fx = lerp(960, (s._yak[0] + s._sea[0]) / 2 + 60, ramp(t, s.haul.at - 2.2, 2.0));
      const fy = lerp(540, (s._yak[1] + s._sea[1]) / 2, ramp(t, s.haul.at - 2.2, 2.0));
      $(node, '.mhead').setAttribute('opacity', 1 - ramp(t, s.haul.at - 2.2, 1.0));
      $(node, '.world').setAttribute('transform', `translate(960,560) scale(${z}) translate(${-fx},${-fy})`);
    },
  },

  /* ---- how to bake a two-pound potato ---- */
  skewer: {
    build(s) {
      const spud = 'M560,520 C560,380 740,320 960,330 C1190,320 1370,390 1360,520 C1370,650 1180,710 960,705 C730,712 555,660 560,520 Z';
      return el(`<div class="scene skewer"><div class="paper"></div>${svg(`
        <defs>
          <radialGradient id="flesh" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#fff3c9"/><stop offset="1" stop-color="#e9c983"/></radialGradient>
          <radialGradient id="raw" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="#f2efe2"/><stop offset=".7" stop-color="#e5dcc0"/><stop offset="1" stop-color="#c9b27c"/></radialGradient>
          <radialGradient id="heat" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff9a3c" stop-opacity=".8"/><stop offset="1" stop-color="#ff9a3c" stop-opacity="0"/></radialGradient>
          <clipPath id="spudclip"><path d="${spud}"/></clipPath>
        </defs>
        <text class="hd" x="960" y="215" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">THE PROBLEM WITH A FIVE-POUND POTATO</text>
        <g class="potato">
          <path d="${spud}" fill="url(#flesh)"/>
          <g clip-path="url(#spudclip)">
            <rect class="rawc" x="540" y="300" width="840" height="430" fill="url(#raw)" opacity="0"/>
            <ellipse class="heatg" cx="960" cy="520" rx="420" ry="190" fill="url(#heat)" opacity="0"/>
          </g>
          <path class="skin" d="${spud}" fill="none" stroke="#7a4b22" stroke-width="16"/>
          <path class="char" d="${spud}" fill="none" stroke="#120c07" stroke-width="60" opacity="0"/>
          <text class="rawt" x="960" y="535" fill="#6b5a3a" font-size="44" letter-spacing="10" text-anchor="middle" opacity="0">RAW</text>
        </g>
        <g class="spike" opacity="0">
          <rect x="420" y="512" width="1120" height="16" rx="3" fill="#b8bec4"/>
          <path d="M420,512 L360,520 L420,528 Z" fill="#b8bec4"/>
          <rect x="1540" y="496" width="40" height="48" rx="4" fill="#6d737a"/>
          <g class="chev"></g>
        </g>
        <g class="burnlab" opacity="0"><text x="960" y="800" fill="#e06a55" font-size="38" text-anchor="middle" font-style="italic">&#x2717;  Burned black outside, raw in the middle</text></g>
        <g class="spikelab" opacity="0"><text x="960" y="800" fill="#e3c470" font-size="38" text-anchor="middle" font-style="italic">&#x2713;  A metal spike carries the heat to the center</text></g>
        <g class="wt" opacity="0"><rect x="250" y="300" width="230" height="120" rx="8" fill="#0d0c09" stroke="#c2a14d" stroke-width="3"/>
          <text x="365" y="378" fill="#e3c470" font-size="62" text-anchor="middle">&#x2248; 2 lb</text>
          <text x="365" y="455" fill="#b9b3a7" font-size="26" text-anchor="middle" font-style="italic">the ideal size</text></g>
        <g class="clock" opacity="0" transform="translate(1600,360)">
          <circle r="80" fill="#0d0c09" stroke="#c2a14d" stroke-width="5"/>
          ${[...Array(12)].map((_, i) => `<line x1="0" y1="-66" x2="0" y2="-56" stroke="#b9b3a7" stroke-width="3" transform="rotate(${i * 30})"/>`).join('')}
          <line class="hand" x1="0" y1="8" x2="0" y2="-60" stroke="#f4f1ea" stroke-width="5" stroke-linecap="round"/>
          <text y="130" fill="#e3c470" font-size="40" text-anchor="middle">2 hours</text>
          <text y="168" fill="#b9b3a7" font-size="26" text-anchor="middle" font-style="italic">slow and patient</text></g>
      `)}</div>`);
    },
    update(s, t, lt, node) {
      const burn = ramp(t, s.burn.at, 1.2) * (1 - ramp(t, s.spike.at - 0.6, 0.6));
      $(node, '.char').setAttribute('opacity', burn);
      $(node, '.rawc').setAttribute('opacity', burn);
      $(node, '.rawt').setAttribute('opacity', ramp(t, s.burn.at + 1.2, 0.6) * (1 - ramp(t, s.spike.at - 0.6, 0.6)));
      $(node, '.burnlab').setAttribute('opacity', ramp(t, s.burn.at + 0.6, 0.5) * (1 - ramp(t, s.spike.at - 0.6, 0.5)));
      const sp = ramp(t, s.spike.at, 1.4);
      const spike = $(node, '.spike');
      spike.setAttribute('opacity', ramp(t, s.spike.at, 0.3));
      spike.setAttribute('transform', `translate(${(1 - eOut((t - s.spike.at) / 1.4)) * 1300},0)`);
      $(node, '.spikelab').setAttribute('opacity', ramp(t, s.spike.at + 1.4, 0.5));
      $(node, '.heatg').setAttribute('opacity', 0.9 * ramp(t, s.spike.at + 1.4, 3));
      // heat chevrons travelling inward along the spike from both ends
      const ch = $(node, '.chev'); let html = '';
      if (sp > 0.99) for (let k = 0; k < 8; k++) {
        const f = ((t * 0.5 + k / 8) % 1);
        const xl = lerp(600, 940, f), xr = lerp(1320, 980, f), a = Math.sin(f * Math.PI);
        html += `<path d="M${xl - 10},500 L${xl + 6},520 L${xl - 10},540" fill="none" stroke="#ff9a3c" stroke-width="5" opacity="${a}"/>`;
        html += `<path d="M${xr + 10},500 L${xr - 6},520 L${xr + 10},540" fill="none" stroke="#ff9a3c" stroke-width="5" opacity="${a}"/>`;
      }
      ch.innerHTML = html;
      $(node, '.hd').textContent = t < s.spike.at - 0.3 ? 'THE PROBLEM WITH A FIVE-POUND POTATO' : 'THE NORTHERN PACIFIC SOLUTION';
      $(node, '.wt').setAttribute('opacity', ramp(t, s.weight.at, 0.5));
      $(node, '.clock').setAttribute('opacity', ramp(t, s.hours.at - 0.6, 0.5));
      $(node, '.hand').setAttribute('transform', `rotate(${720 * eOut((t - s.hours.at + 0.6) / 3)})`);
    },
  },

  datecard: {
    build(s) {
      return el(`<div class="scene datecard">${backdrop(s.src)}
        <div class="ticket"><div class="eyebrow">${esc(s.eyebrow || 'North Coast Limited · Dining Car')}</div><div class="d">${esc(s.date)}</div><div class="l">${esc(s.line)}</div></div>
        ${s.price ? `<div class="price"><div class="big">${esc(s.price.big)}</div><div class="small">${esc(s.price.small)}</div></div>` : ''}</div>`);
    },
    update(s, t, lt, node) {
      const p = eOut(lt / 0.8); $(node, '.ticket').style.transform = `translateY(${(1 - p) * 40}px) rotate(${-1.2 * p}deg)`;
      if (!s.price) return;
      const pr = $(node, '.price'); const q = ramp(t, s.price.at, 0.6);
      pr.style.opacity = q; pr.style.transform = `scale(${lerp(1.25, 1, eOut((t - s.price.at) / 0.5))})`;
    },
  },

  /* ---- every line ran Chicago to Minneapolis in the same 400 minutes ---- */
  race: {
    build(s) {
      const loco = c => `<g><rect x="-70" y="-26" width="96" height="36" rx="4" fill="${c}"/><rect x="-10" y="-50" width="36" height="28" fill="${c}"/><rect x="-62" y="-42" width="14" height="18" fill="${c}"/>
        <path d="M26,-26 L46,10 L26,10 Z" fill="${c}"/><circle cx="-46" cy="14" r="10" fill="${c}"/><circle cx="-18" cy="14" r="10" fill="${c}"/><circle cx="10" cy="14" r="10" fill="${c}"/></g>`;
      const lanes = [380, 520, 660].map((y, i) => `
        <line x1="300" y1="${y + 26}" x2="1620" y2="${y + 26}" stroke="#3a362f" stroke-width="4"/>
        <g class="tr" data-y="${y}" transform="translate(300,${y})">${loco(['#f4f1ea', '#d9d3c6', '#bfb8aa'][i])}</g>`).join('');
      return el(`<div class="scene race"><div class="paper"></div>${svg(`
        <text x="960" y="215" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">EARLY 1900s &#183; CHICAGO TO MINNEAPOLIS</text>
        <text x="300" y="300" fill="#b9b3a7" font-size="30" text-anchor="middle">Chicago</text>
        <text x="1620" y="300" fill="#b9b3a7" font-size="30" text-anchor="middle">Minneapolis</text>
        <line x1="1620" y1="320" x2="1620" y2="720" stroke="#c2a14d" stroke-width="3" stroke-dasharray="8 8"/>
        <g class="lanes">${lanes}</g>
        <text class="clock" x="960" y="790" fill="#f4f1ea" font-size="64" text-anchor="middle">0 min</text>
        <text class="tie" x="960" y="840" fill="#e3c470" font-size="36" text-anchor="middle" font-style="italic" opacity="0">Every line: 400 minutes. Same cars, same makers.</text>
        <g class="pivot" opacity="0"><rect x="0" y="0" width="1920" height="1080" fill="#0a0a0a" opacity=".72"/>
          <text x="960" y="470" fill="#b9b3a7" font-size="40" text-anchor="middle" font-style="italic">Can't win on speed or comfort?</text>
          <text x="960" y="580" fill="#e3c470" font-size="96" text-anchor="middle">Win on the menu.</text></g>
      `)}</div>`);
    },
    update(s, t, lt, node) {
      const p = ss((lt - 0.6) / 7.5);
      $$(node, '.tr').forEach((g, i) => {
        const wob = Math.sin(lt * 3 + i * 2) * 14 * (1 - p) * p * 4;
        g.setAttribute('transform', `translate(${lerp(300, 1580, p) + wob},${g.dataset.y})`);
      });
      $(node, '.clock').textContent = `${Math.round(400 * p)} min`;
      $(node, '.tie').setAttribute('opacity', ramp(lt, 8.1, 0.6));
      $(node, '.pivot').setAttribute('opacity', ramp(t, s.pivot.at, 0.7));
    },
  },

  merch: {
    build(s) {
      const b = cardBox(s.src, 820, 480);
      return el(`<div class="scene merch">${backdrop(s.src)}
        <div class="card" style="position:absolute;left:110px;top:${450 - b.h / 2}px;width:${b.w}px;height:${b.h}px"><img src="${asset(s.src)}"></div>
        <div class="head eyebrow">A tidal wave of merchandise</div>
        <div class="list">${s.items.map(i => `<div class="it">${esc(i.t)}</div>`).join('')}</div></div>`);
    },
    update(s, t, lt, node) {
      $(node, '.card').style.transform = `rotate(-2deg) scale(${lerp(1, 1.05, lt / 15)})`;
      $$(node, '.it').forEach((d, i) => {
        const p = ramp(t, s.items[i].at - 0.1, 0.35);
        d.style.opacity = p; d.style.transform = `translateX(${(1 - p) * 40}px)`;
      });
    },
  },

  coin: {
    build(s) {
      const knurl = [...Array(90)].map((_, i) => `<line x1="0" y1="-232" x2="0" y2="-218" stroke="#8c7634" stroke-width="3" transform="rotate(${i * 4})"/>`).join('');
      return el(`<div class="scene coin"><div class="paper"></div>${svg(`
        <defs><radialGradient id="brass" cx="38%" cy="32%" r="80%"><stop offset="0" stop-color="#f3dc93"/><stop offset=".55" stop-color="#c2a14d"/><stop offset="1" stop-color="#6e5a26"/></radialGradient>
          <path id="ring" d="M0,0 m-170,0 a170,170 0 1,1 340,0 a170,170 0 1,1 -340,0"/></defs>
        <g class="c" transform="translate(960,470)">
          <circle r="235" fill="url(#brass)"/>${knurl}
          <circle r="200" fill="none" stroke="#7a6428" stroke-width="3"/>
          <text font-size="34" letter-spacing="6" fill="#4a3c14"><textPath href="#ring" startOffset="0">GREAT BIG BAKED POTATO &#183; BOOSTER CLUB &#183;</textPath></text>
          <ellipse cx="0" cy="12" rx="110" ry="58" fill="#a8873a" stroke="#5e4c1c" stroke-width="4"/>
          <path d="M-80,-2 C-30,-26 30,-26 80,-2" stroke="#fff3c9" stroke-opacity=".6" stroke-width="10" fill="none"/>
          <rect x="-16" y="-38" width="32" height="24" fill="#e6cf7d" stroke="#5e4c1c" stroke-width="3"/>
        </g>
        <text class="cap" x="960" y="800" fill="#f4f1ea" font-size="46" text-anchor="middle">${esc(s.line)}</text>
        <text class="cap2" x="960" y="846" fill="#b9b3a7" font-size="26" text-anchor="middle" font-style="italic">complete with membership coins</text>
      `)}<div class="illus">Illustration</div></div>`);
    },
    update(s, t, lt, node) {
      const a = lerp(Math.PI * 4, 0, eOut(lt / 2.2));
      const g = $(node, '.c'); g.setAttribute('transform', `translate(960,470) scale(${Math.max(0.03, Math.abs(Math.cos(a)))},1)`);
      $(node, '.cap').setAttribute('opacity', ramp(lt, 0.8, 0.6));
      $(node, '.cap2').setAttribute('opacity', ramp(lt, 1.4, 0.6));
    },
  },

  /* ---- the 40-foot electric potato on the Seattle commissary roof, 1914 ---- */
  rooftop: {
    build(s) {
      const r = rng(7);
      const stars = [...Array(120)].map(() => `<circle cx="${r() * 1920}" cy="${r() * 560}" r="${0.6 + r() * 1.6}" fill="#f4f1ea" opacity="${0.2 + r() * 0.6}"/>`).join('');
      let sky = ''; for (let x = 0; x < 1920; x += 40 + r() * 60) { const w = 50 + r() * 120, hh = 120 + r() * 260; sky += `<rect x="${x}" y="${1080 - 300 - hh}" width="${w}" height="${hh + 300}" fill="#121624"/>`; }
      let win = ''; for (let y = 700; y < 1060; y += 62) for (let x = 600; x < 1330; x += 70) win += `<rect x="${x}" y="${y}" width="34" height="38" fill="#e8b964" opacity="${0.25 + r() * 0.6}"/>`;
      const eye = (cx, cy, cls) => `<g class="${cls}">${[[0, 0], [-16, -6], [16, -6], [-22, 10], [22, 10], [0, -18], [0, 18]].map(([dx, dy]) => `<circle cx="${cx + dx}" cy="${cy + dy}" r="7" fill="#ffe7a0"/>`).join('')}
        <circle cx="${cx}" cy="${cy}" r="40" fill="url(#bulb)"/></g>`;
      const spud = 'M660,470 C655,380 790,335 960,338 C1140,334 1268,385 1262,470 C1268,560 1130,607 960,605 C790,608 655,565 660,470 Z';
      return el(`<div class="scene rooftop">${svg(`
        <defs><linearGradient id="nsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070a14"/><stop offset="1" stop-color="#1f2438"/></linearGradient>
          <radialGradient id="skin" cx="45%" cy="35%" r="75%"><stop offset="0" stop-color="#b07a42"/><stop offset="1" stop-color="#5a3615"/></radialGradient>
          <radialGradient id="bulb" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd76a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd76a" stop-opacity="0"/></radialGradient>
          <radialGradient id="bglow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffe58a" stop-opacity=".95"/><stop offset="1" stop-color="#ffe58a" stop-opacity="0"/></radialGradient></defs>
        <rect width="1920" height="1080" fill="url(#nsky)"/>${stars}${sky}
        <rect x="560" y="640" width="800" height="440" fill="#3b2418"/>${win}
        <rect x="540" y="628" width="840" height="16" fill="#2a1a11"/>
        ${[700, 820, 960, 1100, 1220].map(x => `<rect x="${x - 6}" y="590" width="12" height="44" fill="#1a120c"/>`).join('')}
        <g class="glowall"><ellipse cx="960" cy="470" rx="380" ry="200" fill="url(#bulb)" opacity=".18"/></g>
        <path d="${spud}" fill="url(#skin)" stroke="#2a180a" stroke-width="4"/>
        <path d="M720,420 C820,372 1100,372 1200,420 C1100,402 820,402 720,420 Z" fill="#fff1c8"/>
        ${eye(860, 470, 'eyeL')}${eye(1060, 470, 'eyeR')}
        <g class="butter"><ellipse cx="960" cy="345" rx="110" ry="80" fill="url(#bglow)" class="bg"/><rect x="920" y="318" width="80" height="54" fill="#ffe27a" stroke="#c9a63a" stroke-width="3"/></g>
        <g class="dims" opacity="0">
          <line x1="660" y1="262" x2="1262" y2="262" stroke="#e3c470" stroke-width="3"/>
          <line x1="660" y1="248" x2="660" y2="300" stroke="#e3c470" stroke-width="3"/><line x1="1262" y1="248" x2="1262" y2="300" stroke="#e3c470" stroke-width="3"/>
          <text x="960" y="242" fill="#e3c470" font-size="40" letter-spacing="8" text-anchor="middle">40 FEET</text>
          <line x1="1320" y1="338" x2="1320" y2="605" stroke="#e3c470" stroke-width="3"/>
          <line x1="1306" y1="338" x2="1334" y2="338" stroke="#e3c470" stroke-width="3"/><line x1="1306" y1="605" x2="1334" y2="605" stroke="#e3c470" stroke-width="3"/>
          <text x="1346" y="484" fill="#e3c470" font-size="40" letter-spacing="8">18 FEET</text></g>
        <g class="bus" opacity="0"><rect x="0" y="0" width="602" height="150" rx="16" fill="none" stroke="#f4f1ea" stroke-width="4" stroke-dasharray="14 10"/>
          ${[...Array(8)].map((_, i) => `<rect x="${40 + i * 66}" y="24" width="48" height="48" fill="none" stroke="#f4f1ea" stroke-width="3" stroke-dasharray="6 6"/>`).join('')}
          <circle cx="110" cy="150" r="30" fill="none" stroke="#f4f1ea" stroke-width="4" stroke-dasharray="8 8"/><circle cx="490" cy="150" r="30" fill="none" stroke="#f4f1ea" stroke-width="4" stroke-dasharray="8 8"/>
          <text x="301" y="230" fill="#f4f1ea" font-size="32" text-anchor="middle" font-style="italic">a city bus, for scale</text></g>
        <text x="130" y="200" fill="#c2a14d" font-size="26" letter-spacing="9">SEATTLE &#183; 1914</text>
        <text x="130" y="240" fill="#b9b3a7" font-size="26" font-style="italic">Northern Pacific commissary, rooftop</text>
      `)}<div class="illus">Illustration &middot; after the Railway Age Gazette's description</div></div>`);
    },
    update(s, t, lt, node) {
      // eyes steady until the wink, then they blink in turn
      const w = t - s.wink.at;
      let L = 1, R = 1;
      if (w > 0) { const c = w % 2.4; L = c < 1.1 ? 1 : c < 1.5 ? 0.08 : 1; R = c < 1.6 ? 1 : c < 2.0 ? 0.08 : 1; }
      $(node, '.eyeL').style.opacity = L; $(node, '.eyeR').style.opacity = R;
      $(node, '.butter .bg').setAttribute('opacity', 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.6)));
      $(node, '.dims').setAttribute('opacity', ramp(t, s.dims.at, 0.6));
      const b = $(node, '.bus'); const bp = eOut((t - s.bus.at) / 1.4);
      b.setAttribute('opacity', ramp(t, s.bus.at, 0.4) * (1 - ramp(t, s.bus.at + 5.5, 0.6)));
      b.setAttribute('transform', `translate(${lerp(-700, 659, bp)},395)`);
      $(node, 'svg').style.transform = `scale(${lerp(1.0, 1.06, lt / 34)})`;
      $(node, 'svg').style.transformOrigin = '50% 45%';
    },
  },

  /* ---- potato vs apple ---- */
  versus: {
    build(s) {
      const b = cardBox('ink-blotter.jpg', 640, 360);
      return el(`<div class="scene versus"><div class="paper"></div>
        <div class="L" style="position:absolute;left:170px;top:190px;width:680px;text-align:center">
          <div class="eyebrow">Northern Pacific</div><div style="font-size:52px;margin:12px 0 30px">Great Big Baked Potato</div>
          <div class="card" style="margin:0 auto;width:${b.w}px;height:${b.h}px"><img src="${asset('ink-blotter.jpg')}"></div></div>
        <div class="R" style="position:absolute;right:170px;top:190px;width:680px;text-align:center">
          <div class="eyebrow">Great Northern</div><div style="font-size:52px;margin:12px 0 30px">Baked Wenatchee Apple</div></div>
        ${svg(`
          <circle cx="960" cy="420" r="52" fill="#0d0c09" stroke="#c2a14d" stroke-width="3"/><text x="960" y="436" fill="#c2a14d" font-size="40" text-anchor="middle" font-style="italic">vs</text>
          <g class="apple" opacity="0"><circle cx="1410" cy="520" r="150" fill="#a3262a"/><circle cx="1360" cy="470" r="50" fill="#d0504f" opacity=".5"/>
            <path d="M1410,372 C1405,345 1415,325 1430,312" stroke="#4a2c14" stroke-width="10" fill="none"/>
            <path d="M1432,330 C1470,300 1510,310 1520,330 C1490,350 1455,350 1432,330 Z" fill="#4d7a35"/></g>
          <g class="sizes" opacity="0">
            <circle cx="1270" cy="770" r="38" fill="none" stroke="#b9b3a7" stroke-width="3"/><text x="1270" y="842" fill="#b9b3a7" font-size="24" text-anchor="middle">McIntosh</text>
            <circle cx="1450" cy="752" r="60" fill="none" stroke="#e3c470" stroke-width="3"/><text x="1450" y="842" fill="#e3c470" font-size="24" text-anchor="middle">Rome Beauty</text>
            <text x="1590" y="770" fill="#e3c470" font-size="54" font-style="italic">2&#189;&#215;</text></g>
          <g class="win" opacity="0"><rect x="290" y="720" width="580" height="76" fill="#c2a14d"/>
            <text x="580" y="771" fill="#0a0a0a" font-size="38" text-anchor="middle" letter-spacing="4">THE POTATOES ALWAYS WON</text></g>
        `)}</div>`);
    },
    update(s, t, lt, node) {
      $(node, '.L').style.opacity = ramp(lt, 0, 0.6);
      const R = $(node, '.R'); R.style.opacity = ramp(t, s.apple.at - 0.3, 0.6);
      const ap = $(node, '.apple'); ap.setAttribute('opacity', ramp(t, s.apple.at, 0.6));
      const won = ramp(t, s.win.at, 0.6);
      ap.style.opacity = lerp(1, 0.3, won); R.style.opacity = R.style.opacity * lerp(1, 0.4, won);
      $(node, '.sizes').setAttribute('opacity', ramp(t, s.bigger.at, 0.6) * lerp(1, 0.3, won));
      $(node, '.win').setAttribute('opacity', won);
      $(node, '.L .card').style.transform = `scale(${lerp(1, 1.08, won)}) rotate(${-1.5 * won}deg)`;
    },
  },

  /* ---- a year of Northern Pacific dining, late 1930s ---- */
  tons: {
    build(s) {
      const max = Math.max(...s.rows.map(r => r.v));
      s._max = max;
      const rows = s.rows.map((r, i) => {
        const y = 340 + i * 130, c = r.hero ? '#e3c470' : '#8f887a';
        return `<g class="row" data-i="${i}"><text x="520" y="${y + 40}" fill="${r.hero ? '#f4f1ea' : '#b9b3a7'}" font-size="44" text-anchor="end">${esc(r.label)}</text>
          <rect class="bar" x="560" y="${y}" width="0" height="60" fill="${c}"/>
          <text class="num" x="580" y="${y + 44}" fill="${c}" font-size="44">0</text></g>`;
      }).join('');
      return el(`<div class="scene tons"><div class="paper"></div>${svg(`
        <text x="960" y="215" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">NORTHERN PACIFIC DINING CARS &#183; ONE YEAR</text>
        <text x="960" y="262" fill="#b9b3a7" font-size="28" text-anchor="middle" font-style="italic">from a late-1930s company brochure, in tons</text>
        ${rows}`)}</div>`);
    },
    update(s, t, lt, node) {
      $$(node, '.row').forEach((g, i) => {
        const r = s.rows[i]; const p = eOut((t - r.at) / (r.hero ? 1.6 : 0.9));
        const w = (r.v / s._max) * 1100 * p;
        g.style.opacity = ramp(t, r.at - 0.1, 0.3);
        $(g, '.bar').setAttribute('width', w);
        const n = $(g, '.num'); n.textContent = `${Math.round(r.v * p)}`; n.setAttribute('x', 560 + w + 20);
      });
    },
  },

  eras: {
    build(s) {
      const X = y => lerp(260, 1660, (y - 1905) / (1972 - 1905));
      const st = [[1909, 'First potato served', 'a'], [1914, 'Rooftop potato', 'b'], [1938, '265 tons a year', 'a'], [1970, 'Merged into Burlington Northern', 'b']];
      s._X = X;
      return el(`<div class="scene eras"><div class="paper"></div>${svg(`
        <text x="960" y="215" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">THE ROUTE OF THE GREAT BIG BAKED POTATO</text>
        <line x1="${X(1905)}" y1="530" x2="${X(1972)}" y2="530" stroke="#5a554b" stroke-width="3"/><line x1="${X(1905)}" y1="546" x2="${X(1972)}" y2="546" stroke="#5a554b" stroke-width="3"/>
        <line class="done1" x1="${X(1905)}" y1="530" x2="${X(1905)}" y2="530" stroke="#c2a14d" stroke-width="3"/><line class="done2" x1="${X(1905)}" y1="546" x2="${X(1905)}" y2="546" stroke="#c2a14d" stroke-width="3"/>
        ${st.map(([y, l, p]) => `<g class="st" data-y="${y}"><circle cx="${X(y)}" cy="538" r="14" fill="#0d0c09" stroke="#c2a14d" stroke-width="4"/>
          <text x="${X(y)}" y="${p === 'a' ? 480 : 618}" fill="#e3c470" font-size="44" text-anchor="middle">${y === 1938 ? 'late 1930s' : y}</text>
          <text x="${X(y)}" y="${p === 'a' ? 430 : 662}" fill="#f4f1ea" font-size="30" text-anchor="middle" font-style="italic">${esc(l)}</text></g>`).join('')}
        <g class="eng"><rect x="-30" y="-22" width="52" height="26" rx="3" fill="#f4f1ea"/><rect x="-4" y="-38" width="22" height="18" fill="#f4f1ea"/><path d="M22,-22 L34,4 L22,4 Z" fill="#f4f1ea"/></g>
      `)}</div>`);
    },
    update(s, t, lt, node) {
      const yr = lerp(1905, 1971, ss((lt - 0.3) / Math.max(2, s.until - s.at - 0.8)));
      const x = s._X(yr);
      $(node, '.done1').setAttribute('x2', x); $(node, '.done2').setAttribute('x2', x);
      $(node, '.eng').setAttribute('transform', `translate(${x},530)`);
      $$(node, '.st').forEach(g => g.style.opacity = ramp(yr, +g.dataset.y - 1.5, 1.5));
    },
  },

  /* ---- Wellington: snow piling up a depth gauge, a man and a passenger car for scale ---- */
  snowgauge: {
    build(s) {
      const r = rng(7);
      s._flakes = [...Array(140)].map(() => ({ x: r() * 1920, y: r() * 1080, v: 40 + r() * 90, w: 1.5 + r() * 3.5, d: r() * 6 }));
      const FT = 52, BASE = 860, GX = 1240;  // 52 px per foot; ground line; gauge x
      s._g = { FT, BASE, GX };
      const ticks = [...Array(13)].map((_, i) => `<line x1="${GX - (i % 2 ? 14 : 26)}" y1="${BASE - i * FT}" x2="${GX}" y2="${BASE - i * FT}" stroke="#8f887a" stroke-width="2"/>
        ${i % 2 === 0 ? `<text x="${GX - 38}" y="${BASE - i * FT + 9}" fill="#8f887a" font-size="26" text-anchor="end">${i} ft</text>` : ''}`).join('');
      const man = (x) => `<g fill="#0d0c09" stroke="#b9b3a7" stroke-width="3"><circle cx="${x}" cy="${BASE - 5.25 * FT}" r="${0.42 * FT}"/>
        <path d="M${x - 0.5 * FT},${BASE - 4.7 * FT} h${FT} l${0.1 * FT},${2.2 * FT} h-${0.26 * FT} v${2.5 * FT} h-${0.3 * FT} v-${2.0 * FT} h-${0.08 * FT} v${2.0 * FT} h-${0.3 * FT} v-${2.5 * FT} h-${0.26 * FT} Z"/></g>`;
      const car = `<g stroke="#b9b3a7" stroke-width="3" fill="#0d0c09"><rect x="330" y="${BASE - 13.5 * FT}" width="${11 * FT}" height="${10.5 * FT}" rx="10"/>
        ${[...Array(6)].map((_, i) => `<rect x="${370 + i * 86}" y="${BASE - 11.6 * FT}" width="56" height="78" rx="4" fill="#26221a"/>`).join('')}
        <circle cx="430" cy="${BASE - 1.6 * FT}" r="${1.1 * FT}"/><circle cx="830" cy="${BASE - 1.6 * FT}" r="${1.1 * FT}"/></g>`;
      return el(`<div class="scene snowgauge"><div class="paper"></div>${svg(`
        <text class="hd" x="960" y="150" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">${esc(s.title || 'WELLINGTON · FEBRUARY 1910')}</text>
        ${car}${man(1060)}
        <rect class="snow" x="0" y="${BASE}" width="${GX}" height="0" fill="#e9e6df"/>
        <rect x="0" y="${BASE}" width="1920" height="220" fill="#0d0c09"/>
        <line x1="${GX}" y1="${BASE}" x2="${GX}" y2="${BASE - 12.4 * FT}" stroke="#8f887a" stroke-width="3"/>${ticks}
        <g class="readout"><text class="num" x="${GX + 90}" y="${BASE - 6 * FT}" fill="#e3c470" font-size="190">0</text>
          <text x="${GX + 96}" y="${BASE - 6 * FT + 64}" fill="#f4f1ea" font-size="40" font-style="italic">feet of snow</text>
          <text class="sub" x="${GX + 96}" y="${BASE - 6 * FT + 116}" fill="#b9b3a7" font-size="34" font-style="italic">${esc(s.fill.t || 'in a single day')}</text></g>
        <g class="flakes"></g>`)}<div class="illus">Illustration &middot; to scale</div></div>`);
    },
    update(s, t, lt, node) {
      const { FT, BASE } = s._g;
      const p = eOut((t - s.fill.at) / (s.fill.dur || 4));
      const ft = (s.fill.ft || 11) * p;
      const sn = $(node, '.snow'); sn.setAttribute('y', BASE - ft * FT); sn.setAttribute('height', ft * FT);
      $(node, '.num').textContent = Math.round(ft);
      $(node, '.readout').style.opacity = ramp(t, s.fill.at - 0.3, 0.5);
      $(node, '.sub').style.opacity = ramp(t, s.fill.at + 1.5, 0.8);
      $(node, '.flakes').innerHTML = s._flakes.map(f => {
        const y = (f.y + lt * f.v) % 1080, x = f.x + Math.sin(lt * 0.7 + f.d) * 24;
        return `<circle cx="${x}" cy="${y}" r="${f.w}" fill="#fffaf0" opacity="${0.55 * clamp((BASE - ft * FT - y) / 60)}"/>`;
      }).join('');
    },
  },

  /* ---- Wellington: cross-section of Windy Mountain. Lightning cracks the snowpack; the slab slides,
     piles up on the Wellington ledge around the trains, then pours over the edge carrying them to the river.
     Spec anchors: flash (lightning), slab (crack + creep), hit (snow reaches the trains), push (over the edge). ---- */
  slope: {
    build(s) {
      // the mountain's surface, top-left to the river; everything rides along it by arc length
      const G = [[0, 100], [640, 470], [1010, 470], [1140, 640], [1300, 780], [1920, 830]];
      const segs = []; let acc = 0;
      for (let i = 0; i < G.length - 1; i++) {
        const [x0, y0] = G[i], [x1, y1] = G[i + 1], L = Math.hypot(x1 - x0, y1 - y0);
        segs.push({ x0, y0, dx: (x1 - x0) / L, dy: (y1 - y0) / L, s0: acc, L }); acc += L;
      }
      const TOTAL = acc;
      const at = (sv) => {  // point on the surface, its angle, and the outward ("up") normal
        sv = clamp(sv, 0, TOTAL - 0.01);
        const g = segs.find(q => sv < q.s0 + q.L) || segs[segs.length - 1], u = sv - g.s0;
        return { x: g.x0 + g.dx * u, y: g.y0 + g.dy * u, a: Math.atan2(g.dy, g.dx) * 180 / Math.PI, nx: g.dy, ny: -g.dx };
      };
      const LEDGE0 = segs[1].s0, LEDGE1 = segs[1].s0 + segs[1].L;
      const CRACK = 300, TOE = 640;                       // the slab that lets go, by arc length
      s._geo = { at, TOTAL, LEDGE0, LEDGE1, CRACK, TOE };

      const r = rng(23);
      // snow particles: u = place in the mass (1 = front), v = height in the mass, size, wobble phase
      s._snow = [...Array(380)].map(() => ({ u: r(), v: Math.pow(r(), 0.8), rad: 6 + r() * 11, ph: r() * 6.28, sh: r(), fg: r() < 0.12 }));
      // burned snags standing in the slab: they get carried and tumble
      s._logs = [...Array(9)].map((_, i) => ({ u: (i + 0.5) / 9 + (r() - 0.5) * 0.06, len: 34 + r() * 26, spin: (r() - 0.5) * 900, v: r() * 0.6 }));
      s._puff = [...Array(16)].map(() => ({ u: r(), v: r(), w: 50 + r() * 90, ph: r() * 6.28 }));
      s._rain = [...Array(90)].map(() => ({ x: r() * 2200, y: r() * 1080, sp: 900 + r() * 500, l: 18 + r() * 22 }));

      const poly = (a, b, th) => {  // band along the surface from a to b, th px thick
        const top = [], bot = [];
        for (let sv = a; sv <= b; sv += 8) { const p = at(sv); top.push(`${(p.x + p.nx * th).toFixed(1)},${(p.y + p.ny * th).toFixed(1)}`); bot.unshift(`${p.x.toFixed(1)},${p.y.toFixed(1)}`); }
        return `M${top.join(' L')} L${bot.join(' L')} Z`;
      };
      s._poly = poly;
      const surf = 'M' + G.map(p => p.join(',')).join(' L');
      const strata = [40, 95, 165, 250].map((d, i) => `<path d="${'M' + G.map(([x, y]) => `${x},${y + d}`).join(' L')}" stroke="#2c2820" stroke-width="${3 - i * 0.5}" fill="none" stroke-dasharray="${60 - i * 8} ${18 + i * 6}"/>`).join('');
      // burned snags on the upper slope (outside the slab; the ones inside are the carried logs)
      const snags = [...Array(30)].map(() => { let sv = r() * 640; if (sv > CRACK - 20 && sv < TOE) sv = r() * (CRACK - 40); const p = at(sv); const h = 18 + r() * 34;
        return `<line x1="${p.x}" y1="${p.y - 22}" x2="${p.x + 2}" y2="${p.y - 22 - h}" stroke="#5a554b" stroke-width="3"/>`; }).join('');
      // conifers on the lower slope and valley
      const trees = [...Array(26)].map(() => { const sv = LEDGE1 + 40 + r() * (TOTAL - LEDGE1 - 120); const p = at(sv), h = 26 + r() * 30;
        return `<path d="M${p.x},${p.y - h} L${p.x - h * 0.3},${p.y + 2} L${p.x + h * 0.3},${p.y + 2} Z" fill="#232019" stroke="#4a463c" stroke-width="2"/>`; }).join('');
      const ties = [...Array(24)].map((_, i) => `<line x1="${650 + i * 15}" y1="466" x2="${650 + i * 15}" y2="474" stroke="#6b665b" stroke-width="2"/>`).join('');
      const poles = [700, 850, 990].map((x, i) => `<g class="pole" data-x="${x}"><line x1="0" y1="0" x2="0" y2="-74" stroke="#8f887a" stroke-width="4"/><line x1="-14" y1="-64" x2="14" y2="-64" stroke="#8f887a" stroke-width="3"/></g>`).join('');
      const car = (i) => `<g class="car"><rect x="-42" y="-34" width="84" height="32" rx="4" fill="#0d0c09" stroke-width="3"/>
        <rect x="-32" y="-28" width="14" height="10" fill="#3a352b"/><rect x="-8" y="-28" width="14" height="10" fill="#3a352b"/><rect x="16" y="-28" width="14" height="10" fill="#3a352b"/>
        <circle cx="-26" cy="0" r="5" fill="#0d0c09" stroke-width="2"/><circle cx="26" cy="0" r="5" fill="#0d0c09" stroke-width="2"/></g>`;
      return el(`<div class="scene slope"><div class="paper"></div><div class="flash"></div>${svg(`
        <defs><filter id="slpblur"><feGaussianBlur stdDeviation="16"/></filter><filter id="cloudblur"><feGaussianBlur stdDeviation="30"/></filter>
          <linearGradient id="rock" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f1c16"/><stop offset="1" stop-color="#100e0b"/></linearGradient></defs>
        <g filter="url(#cloudblur)" opacity=".55">${[[300, 40, 420], [900, 20, 520], [1500, 50, 460]].map(([x, y, w]) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="80" fill="#2a2721"/>`).join('')}</g>
        <g class="rain"></g>
        <text x="960" y="150" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">${esc(s.title || 'WELLINGTON · MARCH 1, 1910 · 1:42 A.M.')}</text>
        <path d="${surf} L1920,1080 L0,1080 Z" fill="url(#rock)"/>
        ${strata}
        <path d="${surf}" stroke="#8f887a" stroke-width="3" fill="none"/>
        <path d="M1440,824 Q1600,840 1700,836 T1920,846" stroke="#5d6b73" stroke-width="7" fill="none" opacity=".8"/>
        ${trees}${snags}
        <path d="${poly(0, CRACK, 26)}" fill="#e9e6df" opacity=".9"/>
        <path class="pack-low" d="${poly(TOE, LEDGE0 - 4, 26)}" fill="#e9e6df" opacity=".9"/>
        <path class="slabpoly" d="${poly(CRACK, TOE, 26)}" fill="#f4f1ea"/>
        <path class="crack" d="" stroke="#0d0c09" stroke-width="4" fill="none"/>
        <line x1="640" y1="467" x2="1010" y2="467" stroke="#8f887a" stroke-width="2"/>${ties}
        <g class="poles">${poles}</g>
        <g class="snow"></g>
        <g class="logs">${s._logs.map(() => `<line class="log" x1="0" y1="0" x2="0" y2="0" stroke="#4a463c" stroke-width="5" stroke-linecap="round"/>`).join('')}</g>
        <g class="t2">${[0, 1, 2].map(car).join('')}</g>
        <g class="t1">${[0, 1, 2].map(car).join('')}</g>
        <g class="snowfront"></g>
        <g class="puff" filter="url(#slpblur)"></g>
        <path class="bolt" d="M360,-10 L330,70 L370,80 L310,170 L345,176 L268,262" stroke="#fffaf0" stroke-width="7" fill="none" stroke-linejoin="bevel"/>
        <text x="330" y="580" fill="#b9b3a7" font-size="32" font-style="italic" text-anchor="middle">Windy Mountain</text>
        <text x="825" y="560" fill="#b9b3a7" font-size="32" font-style="italic" text-anchor="middle">Wellington</text>
        <text x="1690" y="890" fill="#8fa0a8" font-size="30" font-style="italic" text-anchor="middle">Tye River</text>
        <g class="drop"><line x1="1250" y1="470" x2="1250" y2="737" stroke="#e3c470" stroke-width="3" stroke-dasharray="10 8"/>
          <text x="1275" y="560" fill="#e3c470" font-size="56">150 ft</text><text x="1277" y="600" fill="#f4f1ea" font-size="30" font-style="italic">downhill</text></g>
      `)}<div class="illus">Illustration &middot; not to scale</div></div>`);
    },
    update(s, t, lt, node) {
      const { at, TOTAL, LEDGE0, LEDGE1, CRACK, TOE } = s._geo;
      const SL = s.slab.at, HIT = s.hit ? s.hit.at : s.push.at - 5, PU = s.push.at;
      const SLIDE0 = Math.max(SL + 1.2, HIT - 2.4);

      // ---- where the snow mass is: front (arc length), length, how high it piles on the ledge, how fast it moves
      let front = TOE, len = TOE - CRACK, pile = 0, speed = 0, gone = 0;
      if (t >= SL) front += 10 * ramp(t, SL + 0.3, 2);                                   // creep after the crack
      if (t >= SLIDE0) { const p = clamp((t - SLIDE0) / (HIT - SLIDE0)); front = lerp(TOE + 10, LEDGE0 + 40, p * p); len = lerp(TOE - CRACK, 470, p); speed = p; gone = 1; }
      if (t >= HIT) { const q = eOut((t - HIT) / 1.5); front = lerp(LEDGE0 + 40, LEDGE1 + 30, q); len = lerp(470, 330, q); pile = 78 * q; speed = 1 - q; }
      if (t >= PU) { const w = clamp((t - PU) / 3.6), e = w < 0.5 ? 2 * w * w : 1 - Math.pow(-2 * w + 2, 2) / 2;
        front = lerp(LEDGE1 + 30, TOTAL - 30, e); len = lerp(330, 980, e); pile = lerp(78, 26, e); speed = Math.sin(w * Math.PI); }

      // ---- lightning
      const fl = t - s.flash.at, on = fl > 0 && fl < 0.8;
      $(node, '.flash').style.opacity = on ? (fl < 0.08 || (fl > 0.2 && fl < 0.3) ? 0.85 : Math.max(0, 0.35 - fl * 0.4)) : 0;
      $(node, '.bolt').setAttribute('opacity', on ? 1 : 0);

      // ---- rain, steady through the storm
      $(node, '.rain').innerHTML = s._rain.map(d => { const y = (d.y + lt * d.sp) % 1180 - 100, x = d.x - y * 0.25;
        return `<line x1="${x}" y1="${y}" x2="${x - d.l * 0.25}" y2="${y + d.l}" stroke="#8f9aa0" stroke-width="1.5" opacity=".28"/>`; }).join('');

      // ---- the crack, then the smooth slab gives way to tumbling snow
      const ck = ramp(t, SL, 0.6), cp = at(CRACK);
      $(node, '.crack').setAttribute('d', ck ? `M${cp.x + cp.nx * 30},${cp.y + cp.ny * 30} l${-6 * ck},${10 * ck} l${10 * ck},${6 * ck} l${-5 * ck},${12 * ck}` : '');
      const slabOff = front - TOE, sp0 = at(CRACK + slabOff);
      const slabPoly = $(node, '.slabpoly');
      slabPoly.setAttribute('transform', `translate(${(sp0.x - cp.x).toFixed(1)},${(sp0.y - cp.y).toFixed(1)})`);
      slabPoly.setAttribute('opacity', 1 - ramp(t, SLIDE0, 0.5));
      const showSnow = ramp(t, SLIDE0 - 0.1, 0.4);
      const ledgeMask = sv => Math.pow(Math.max(0, Math.sin(Math.PI * clamp((sv - LEDGE0 + 30) / (LEDGE1 - LEDGE0 + 90)))), 0.8);

      let out = '', fg = '';
      for (const p of s._snow) {
        const sv = front - (1 - p.u) * len;
        const pt = at(sv), th = 24 + 18 * speed + pile * ledgeMask(sv);
        const wob = Math.sin(lt * 9 + p.ph) * 7 * speed;
        const h = p.v * th + p.rad * 0.4 + wob;
        const x = pt.x + pt.nx * h + Math.cos(lt * 7 + p.ph) * 5 * speed, y = pt.y + pt.ny * h;
        const c = p.sh < 0.25 ? '#cfcac0' : p.sh < 0.4 ? '#e2ded6' : '#f4f1ea';
        const dot = `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${p.rad}" fill="${c}" opacity="${((p.fg ? 0.8 : 0.92) * showSnow).toFixed(2)}"/>`;
        if (p.fg) fg += dot; else out += dot;
      }
      $(node, '.snow').innerHTML = out;
      $(node, '.snowfront').innerHTML = fg;
      // the snow below the slab is swept up as the front passes over it
      $(node, '.pack-low').setAttribute('opacity', 0.9 * (1 - clamp((front - TOE) / (LEDGE0 - TOE))));

      // the powder cloud boils off the front while the mass is moving fast
      $(node, '.puff').innerHTML = speed > 0.02 ? s._puff.map(p => { const sv = front - p.u * 260, pt = at(sv), h = 40 + p.v * 140 * speed;
        return `<ellipse cx="${pt.x + pt.nx * h + Math.sin(lt * 3 + p.ph) * 20}" cy="${pt.y + pt.ny * h}" rx="${p.w * (0.6 + speed)}" ry="${p.w * 0.6 * (0.6 + speed)}" fill="#fffaf0" opacity="${(0.32 * speed * showSnow).toFixed(2)}"/>`; }).join('') : '';

      // burned snags caught in the slab: standing until it moves, then carried and spun
      $$(node, '.log').forEach((g, i) => {
        const L = s._logs[i], sv = front - (1 - L.u) * len, pt = at(sv);
        const moving = clamp((t - SLIDE0) / 0.6), up = 24 + L.v * (24 + pile * ledgeMask(sv) * 0.6) * moving;
        const ang = (-90 + (L.spin * clamp(t - SLIDE0, 0, 10) / 6) * moving) * Math.PI / 180;
        const cx = pt.x + pt.nx * up, cy = pt.y + pt.ny * up - (1 - moving) * (L.len / 2 + 4), dx = Math.cos(ang) * L.len / 2, dy = Math.sin(ang) * L.len / 2;
        g.setAttribute('x1', cx - dx); g.setAttribute('y1', cy - dy); g.setAttribute('x2', cx + dx); g.setAttribute('y2', cy + dy);
      });

      // telegraph poles on the ledge go down as the snow reaches them
      $$(node, '.pole').forEach(g => { const x = +g.dataset.x, sx = LEDGE0 + (x - 640);
        const k = t >= HIT ? clamp((front - sx + 40) / 60) : 0, gone2 = t >= PU ? ramp(t, PU + 0.3, 1) : 0;
        g.setAttribute('transform', `translate(${x},467) rotate(${78 * eOut(k)})`); g.setAttribute('opacity', 1 - gone2); });

      // ---- the trains: parked on the ledge, shoved as the pile hits, then carried down with the snow
      const train = (sel, s0, lift, carry, col, seed) => {
        const shove = t >= HIT ? 34 * eOut((t - HIT) / 1.2) : 0;
        const ride = t >= PU ? (front - (LEDGE1 + 30)) * carry : 0;
        const w = t >= PU ? clamp((t - PU) / 3.6) : 0;
        $$(node, `${sel} .car`).forEach((c, i) => {
          const sv = s0 + i * 92 + shove + ride * (1 - i * 0.04), pt = at(sv);
          const tumble = w * (((seed * 31 + i * 57) % 140) - 70) + (t >= HIT ? Math.sin((t - HIT) * 12 + i) * 3 * (1 - clamp((t - HIT) / 1.2)) : 0);
          const off = lift * (1 - w);
          c.setAttribute('transform', `translate(${(pt.x + pt.nx * off).toFixed(1)},${(pt.y + pt.ny * off).toFixed(1)}) rotate(${(pt.a + tumble).toFixed(1)})`);
          $$(c, 'rect,circle').forEach(n => n.setAttribute('stroke', col));
        });
      };
      train('.t2', LEDGE0 + 70, 20, 0.80, '#8f887a', 3);
      train('.t1', LEDGE0 + 40, 0, 0.90, '#f4f1ea', 7);

      $(node, '.drop').setAttribute('opacity', ramp(t, PU + 2.8, 0.6));
    },
  },

  /* ---- Wellington: a quiet count. One dot per person; survivors in brass, the dead grouped as named. ---- */
  tally: {
    build(s) {
      const dot = (x, y, cls, i) => `<circle class="${cls}" data-i="${i}" cx="${x}" cy="${y}" r="15"/>`;
      let alive = '', dead = '';
      for (let i = 0; i < s.alive.n; i++) alive += dot(280 + (i % 5) * 46, 380 + Math.floor(i / 5) * 46, 'a', i);
      for (let i = 0; i < s.dead.n; i++) dead += dot(760 + (i % 16) * 46, 380 + Math.floor(i / 16) * 46, 'd', i);
      let k = 0;
      s._groups = (s.groups || []).map(g => { const o = { ...g, from: k, to: k + g.n }; k += g.n; return o; });
      const gl = s._groups.map((g, i) => `<text class="gl" data-i="${i}" x="760" y="${712 + i * 58}" fill="#f4f1ea" font-size="34"><tspan fill="#e3c470" font-size="46">${g.n}</tspan>  ${esc(g.label)}</text>`).join('');
      return el(`<div class="scene tally"><div class="paper"></div>${svg(`
        <text x="960" y="200" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">${esc(s.title || 'THE TRAINS AT WELLINGTON')}</text>
        <g class="ag">${alive}<text x="372" y="330" fill="#e3c470" font-size="40" text-anchor="middle"><tspan font-size="64">${s.alive.n}</tspan>  survived</text></g>
        <g class="dg">${dead}<text x="1105" y="330" fill="#f4f1ea" font-size="40" text-anchor="middle"><tspan font-size="64">${s.dead.n}</tspan>  died</text></g>
        ${gl}`)}</div>`);
    },
    update(s, t, lt, node) {
      $(node, '.ag').style.opacity = ramp(t, s.alive.at - 0.1, 0.6);
      $$(node, 'circle.a').forEach((c, i) => { c.setAttribute('fill', '#e3c470'); c.setAttribute('opacity', ramp(t, s.alive.at + i * 0.04, 0.3)); });
      $(node, '.dg').style.opacity = ramp(t, s.dead.at - 0.1, 0.6);
      const gi = s._groups.findLastIndex ? s._groups.findLastIndex(g => t >= g.at) : -1;
      $$(node, 'circle.d').forEach((c, i) => {
        c.setAttribute('opacity', ramp(t, s.dead.at + i * 0.012, 0.3));
        const g = s._groups.findIndex(g => i >= g.from && i < g.to);
        const lit = g >= 0 && g === gi;
        c.setAttribute('fill', lit ? '#f4f1ea' : '#4a463e');
        c.setAttribute('stroke', lit ? '#e3c470' : 'none'); c.setAttribute('stroke-width', 3);
      });
      $$(node, '.gl').forEach((g, i) => g.setAttribute('opacity', ramp(t, s._groups[i].at, 0.5) * (i === gi ? 1 : 0.55)));
    },
  },

  /* ---- Added for Tale No. 2 (Rogers Pass): the cut between two slides, seen side-on. The first slide pours off
     the left slope across the track; a rotary plow and a lantern-lit crew come up to dig it out (facing it);
     the second slide comes off the opposite slope behind them, hangs, then buries plow and men.
     Spec anchors: first, plow, crew, dark (night; lanterns glow), second, bury, toll {at, big, small}. ---- */
  cut: {
    build(s) {
      const r = rng(5);
      s._flakes = [...Array(110)].map(() => ({ x: r() * 1920, y: r() * 1080, v: 30 + r() * 70, w: 1.5 + r() * 3, d: r() * 6 }));
      // left slope y = 300 + 0.8333x (meets the floor at x 600); right slope y = 300 + 1.1905(1920 - x) (floor at 1500)
      s._s1 = [[150, 401], [330, 551], [470, 668], [470, 692], [330, 575], [150, 425]];
      s._e1 = [[520, 700], [700, 630], [830, 680], [900, 800], [700, 800], [560, 767]];
      s._s2 = [[1830, 383], [1720, 514], [1620, 633], [1620, 657], [1720, 538], [1830, 407]];
      s._e2 = [[1660, 590], [1250, 556], [890, 660], [870, 800], [1250, 800], [1560, 729]];
      s._crewX = [1238, 1288, 1338, 1388, 1434, 1478];
      const trees = [];
      for (let i = 0; i < 26; i++) {
        const left = i % 2 === 0, x = left ? 20 + r() * 520 : 1540 + r() * 360;
        const y = left ? 300 + 0.8333 * x : 300 + 1.1905 * (1920 - x), h = 34 + r() * 40;
        trees.push(`<path d="M${x},${y - h} L${x + h * 0.28},${y + 4} L${x - h * 0.28},${y + 4} Z" fill="#0b0a07" opacity=".9"/>`);
      }
      const man = (x, i) => `<g class="man" data-i="${i}"><g fill="#0d0c09" stroke="#f4f1ea" stroke-width="2.5">
          <circle cx="0" cy="-62" r="8"/><path d="M-9,-52 h18 l3,30 h-6 v22 h-6 v-18 v18 h-6 v-22 h-6 Z"/>
          <line class="sh" x1="-4" y1="-42" x2="-36" y2="-6"/><rect x="-46" y="-10" width="14" height="9"/></g>
        </g>`;  // lanterns are drawn in update(), above the night layer
      const plow = `<g class="plow"><g stroke="#b9b3a7" stroke-width="3" fill="#0d0c09">
          <rect x="0" y="-128" width="250" height="112" rx="6"/><rect x="40" y="-150" width="120" height="24"/><rect x="190" y="-160" width="20" height="34"/>
          <circle cx="60" cy="-8" r="14"/><circle cx="190" cy="-8" r="14"/>
          <circle cx="-6" cy="-68" r="60"/><g class="fan">${[0, 1, 2, 3, 4, 5].map(k => `<line x1="-6" y1="-68" x2="${-6 + 56 * Math.cos(k * Math.PI / 3)}" y2="${-68 + 56 * Math.sin(k * Math.PI / 3)}"/>`).join('')}</g></g>
          <g class="steam"></g></g>`;
      return el(`<div class="scene cut"><div class="paper"></div>${svg(`
        <defs><filter id="cutglow"><feGaussianBlur stdDeviation="12"/></filter></defs>
        <g class="world">
        <text x="960" y="150" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">${esc(s.title || 'ROGERS PASS · MARCH 4, 1910')}</text>
        <path d="M0,300 L600,800 L0,800 Z" fill="#1d1a14"/><path d="M0,300 L600,800" stroke="#e9e6df" stroke-width="7" opacity=".55"/>
        <path d="M1920,300 L1500,800 L1920,800 Z" fill="#1d1a14"/><path d="M1920,300 L1500,800" stroke="#e9e6df" stroke-width="7" opacity=".55"/>
        ${trees.join('')}
        <rect x="0" y="800" width="1920" height="280" fill="#0d0c09"/>
        <line x1="0" y1="796" x2="1920" y2="796" stroke="#8f887a" stroke-width="4"/>
        <polygon class="s1" fill="#ece8df" stroke="#fffaf0" stroke-width="3"/>
        ${plow}
        ${s._crewX.map((x, i) => man(x, i)).join('')}
        <polygon class="s2" fill="#ece8df" stroke="#fffaf0" stroke-width="3"/>
        <rect class="night" x="0" y="0" width="1920" height="1080" fill="#050403" opacity="0"/>
        <g class="lamps"></g>
        <text class="l1" x="690" y="590" fill="#c2a14d" font-size="24" letter-spacing="6" text-anchor="middle">THE FIRST SLIDE</text>
        <text class="lc" x="1358" y="860" fill="#b9b3a7" font-size="22" letter-spacing="6" text-anchor="middle">THE WORK CREW</text>
        <text class="l2" x="1560" y="470" fill="#c2a14d" font-size="24" letter-spacing="6" text-anchor="middle">THE SECOND SLIDE</text>
        <g class="toll"><text x="960" y="390" fill="#e3c470" font-size="190" text-anchor="middle">${esc(s.toll.big)}</text>
          <text x="960" y="450" fill="#f4f1ea" font-size="40" text-anchor="middle" font-style="italic">${esc(s.toll.small)}</text></g>
        </g><g class="flakes"></g>`)}<div class="illus">Illustration &middot; not to scale</div></div>`);
    },
    update(s, t, lt, node) {
      const pts = (A, B, p) => A.map((a, i) => `${lerp(a[0], B[i][0], p)},${lerp(a[1], B[i][1], p)}`).join(' ');
      const p1 = eOut((t - s.first.at) / 2.2);
      const s1 = $(node, '.s1'); s1.setAttribute('points', pts(s._s1, s._e1, p1)); s1.style.opacity = ramp(t, s.first.at - 0.2, 0.4);
      const p2 = 0.55 * eOut((t - s.second.at) / 2.4) + 0.45 * eOut((t - s.bury.at) / 1.6);
      const s2 = $(node, '.s2'); s2.setAttribute('points', pts(s._s2, s._e2, p2)); s2.style.opacity = ramp(t, s.second.at - 0.2, 0.4);
      const shake = 7 * (Math.max(0, 1 - (t - s.second.at) / 1.2) * (t >= s.second.at) + Math.max(0, 1 - (t - s.bury.at) / 1.2) * (t >= s.bury.at));
      $(node, '.world').setAttribute('transform', `translate(${shake * Math.sin(lt * 61)},${shake * Math.cos(lt * 47)})`);
      // the plow runs in from the right and bites into the first slide
      const px = lerp(2050, 960, eOut((t - s.plow.at) / 3));
      const plow = $(node, '.plow'); plow.setAttribute('transform', `translate(${px},796)`);
      $(node, '.fan').setAttribute('transform', `rotate(${(t > s.plow.at ? (t - s.plow.at) * 220 : 0) * (1 - ramp(t, s.bury.at, 0.4))},-6,-68)`);
      const steamOn = t > s.plow.at ? 1 - ramp(t, s.bury.at, 0.5) : 0;
      $(node, '.steam').innerHTML = [0, 1, 2, 3, 4].map(k => {
        const ph = (lt * 0.35 + k / 5) % 1;
        return `<ellipse cx="${200 + ph * 50}" cy="${-170 - ph * 170}" rx="${16 + ph * 40}" ry="${12 + ph * 26}" fill="#fffaf0" opacity="${0.35 * steamOn * Math.sin(ph * Math.PI)}"/>`;
      }).join('');
      const buried = ramp(t, s.bury.at + 0.4, 0.8), night = 0.5 * ramp(t, s.dark.at, 2.5);
      $(node, '.night').setAttribute('opacity', night);
      let lamps = '';
      $$(node, '.man').forEach((m, i) => {
        const a = ramp(t, s.crew.at + i * 0.3, 0.5), x = s._crewX[i] + (1 - eOut((t - s.crew.at - i * 0.3) / 0.8)) * 60;
        const dig = Math.sin(lt * 2.4 + i * 1.7) * 3;
        m.setAttribute('transform', `translate(${x},${796 + dig * 0.4})`); m.style.opacity = a;
        $(m, '.sh').setAttribute('transform', `rotate(${dig * 2},-4,-42)`);
        if (i % 2 === 0) {
          const f = (0.85 + 0.15 * Math.sin(lt * 9 + i * 3)) * a * (1 - buried) * lerp(0.45, 1, night / 0.5);
          lamps += `<circle cx="${x + 12}" cy="${766}" r="38" fill="#e3c470" opacity="${0.32 * f}" filter="url(#cutglow)"/><circle cx="${x + 12}" cy="766" r="6" fill="#ffe7a0" opacity="${f}"/>`;
        }
      });
      $(node, '.lamps').innerHTML = lamps;
      $(node, '.l1').style.opacity = ramp(t, s.first.at + 1, 0.6) * lerp(1, 0.4, ramp(t, s.toll.at, 0.6));
      $(node, '.lc').style.opacity = ramp(t, s.crew.at + 1, 0.6) * (1 - ramp(t, s.bury.at, 0.6));
      $(node, '.l2').style.opacity = ramp(t, s.second.at + 0.8, 0.6) * lerp(1, 0.4, ramp(t, s.toll.at, 0.6));
      $(node, '.toll').style.opacity = ramp(t, s.toll.at, 0.8);
      $(node, '.flakes').innerHTML = s._flakes.map(f => {
        const y = (f.y + lt * f.v) % 1080, x = f.x + Math.sin(lt * 0.7 + f.d) * 24;
        return y > 790 ? '' : `<circle cx="${x}" cy="${y}" r="${f.w}" fill="#fffaf0" opacity=".5"/>`;
      }).join('');
    },
  },

  /* ---- A line with stations named in the spec; the engine pulls into each as the narrator reaches it. ---- */
  stations: {
    build(s) {
      const n = s.stops.length, X = i => lerp(300, 1620, n === 1 ? 0.5 : i / (n - 1));
      s._X = X;
      return el(`<div class="scene stations"><div class="paper"></div>${svg(`
        <text x="960" y="215" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">${esc(s.title)}</text>
        <line x1="180" y1="530" x2="1740" y2="530" stroke="#5a554b" stroke-width="3"/><line x1="180" y1="546" x2="1740" y2="546" stroke="#5a554b" stroke-width="3"/>
        <line class="done1" x1="180" y1="530" x2="180" y2="530" stroke="#c2a14d" stroke-width="3"/><line class="done2" x1="180" y1="546" x2="180" y2="546" stroke="#c2a14d" stroke-width="3"/>
        ${s.stops.map((st, i) => { const up = i % 2 === 0; return `<g class="st"><circle cx="${X(i)}" cy="538" r="14" fill="#0d0c09" stroke="#c2a14d" stroke-width="4"/>
          <text x="${X(i)}" y="${up ? 480 : 618}" fill="#e3c470" font-size="44" text-anchor="middle">${esc(st.year)}</text>
          <text x="${X(i)}" y="${up ? 430 : 662}" fill="#f4f1ea" font-size="30" text-anchor="middle" font-style="italic">${esc(st.label)}</text>
          ${st.label2 ? `<text x="${X(i)}" y="${up ? 394 : 700}" fill="#b9b3a7" font-size="26" text-anchor="middle" font-style="italic">${esc(st.label2)}</text>` : ''}</g>`; }).join('')}
        <g class="eng"><rect x="-30" y="-22" width="52" height="26" rx="3" fill="#f4f1ea"/><rect x="-4" y="-38" width="22" height="18" fill="#f4f1ea"/><path d="M22,-22 L34,4 L22,4 Z" fill="#f4f1ea"/></g>
      `)}</div>`);
    },
    update(s, t, lt, node) {
      let x = 180;
      s.stops.forEach((st, i) => { const prev = i ? s._X(i - 1) : 180; x = t >= st.at - 1.2 ? lerp(prev, s._X(i), ss((t - st.at + 1.2) / 1.2)) : x; });
      $(node, '.done1').setAttribute('x2', x); $(node, '.done2').setAttribute('x2', x);
      $(node, '.eng').setAttribute('transform', `translate(${x},530)`);
      $$(node, '.st').forEach((g, i) => g.style.opacity = ramp(t, s.stops[i].at - 0.3, 0.6));
    },
  },

  /* ---- Added for Tale No. 3 (Deschutes): a river canyon seen from above, a railroad on each bank.
     west/east: {at, name, role, dur} draw each bank's track as it's named. split: the 1910 deal, each
     {at, from, to, who: 'west'|'east', label, miles} lights one stretch of the line (from/to are 0..1, top to bottom).
     stops: [{f, name}] station ticks across the canyon. Illustration, not to scale. ---- */
  canyon: {
    build(s) {
      const R = 'M960,170 C900,250 1030,320 965,410 C900,500 1010,560 955,650 C910,720 995,770 960,830';
      const Y0 = 170, Y1 = 830, id = 'cy' + Math.round(s.at * 100);
      const off = 46;
      const label = (side, o, y) => {
        if (!o || !o.name) return '';
        const x = side === 'west' ? 960 - off - 120 : 960 + off + 120, a = side === 'west' ? 'end' : 'start';
        return `<g class="lab-${side}" opacity="0"><text x="${x}" y="${y}" fill="${side === 'west' ? '#e3c470' : '#f4f1ea'}" font-size="46" text-anchor="${a}">${esc(o.name)}</text>
          <text x="${x}" y="${y + 44}" fill="#b9b3a7" font-size="28" font-style="italic" text-anchor="${a}">${esc(o.role)}</text></g>`;
      };
      const segs = (s.split || []).map((g, i) => {
        const x = g.who === 'west' ? -off : off, col = g.who === 'west' ? '#e3c470' : '#f4f1ea';
        return `<path class="seg" data-i="${i}" d="${R}" transform="translate(${x},0)" pathLength="1" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round"
          stroke-dasharray="${g.to - g.from} 2" stroke-dashoffset="${-g.from}" opacity="0"/>`;
      }).join('');
      const segLab = (s.split || []).map((g, i) => {
        const y = lerp(Y0, Y1, (g.from + g.to) / 2) + 12, w = g.who === 'west';
        return `<g class="segl" data-i="${i}" opacity="0"><text x="${w ? 790 : 1130}" y="${y}" text-anchor="${w ? 'end' : 'start'}" fill="${w ? '#e3c470' : '#f4f1ea'}" font-size="44">${esc(g.miles)}</text>
          <text x="${w ? 790 : 1130}" y="${y + 38}" text-anchor="${w ? 'end' : 'start'}" fill="#b9b3a7" font-size="26" font-style="italic">${esc(g.label)}</text></g>`;
      }).join('');
      const stops = (s.stops || []).map(st => {
        const y = lerp(Y0, Y1, st.f);
        return `<g class="stop"><line x1="880" y1="${y}" x2="1040" y2="${y}" stroke="#c2a14d" stroke-width="3"/>
          <text x="${st.side === 'west' ? 600 : 1320}" y="${y + 10}" fill="#c2a14d" font-size="26" letter-spacing="5" text-anchor="${st.side === 'west' ? 'end' : 'start'}">${esc(st.name.toUpperCase())}</text></g>`;
      }).join('');
      return el(`<div class="scene canyon"><div class="paper"></div>${svg(`
        <text x="960" y="110" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">${esc(s.title || 'THE DESCHUTES CANYON')}</text>
        <text x="960" y="152" fill="#8fb4c9" font-size="22" letter-spacing="6" text-anchor="middle" font-style="italic">from the Columbia River</text>
        <path class="wall" d="${R}" transform="translate(-98,0)" fill="none" stroke="#3a352c" stroke-width="22" stroke-linecap="round"/>
        <path class="wall" d="${R}" transform="translate(98,0)" fill="none" stroke="#3a352c" stroke-width="22" stroke-linecap="round"/>
        <path class="river" d="${R}" pathLength="1" fill="none" stroke="#4f7d96" stroke-width="30" stroke-linecap="round" stroke-dasharray="1 2"/>
        <clipPath id="${id}w"><rect class="cw" x="0" y="${Y0 - 20}" width="1920" height="0"/></clipPath>
        <clipPath id="${id}e"><rect class="ce" x="0" y="${Y0 - 20}" width="1920" height="0"/></clipPath>
        <path class="tw" d="${R}" transform="translate(${-off},0)" clip-path="url(#${id}w)" pathLength="1" fill="none" stroke="#e3c470" stroke-width="5" stroke-dasharray="0.012 0.008" opacity="0"/>
        <path class="te" d="${R}" transform="translate(${off},0)" clip-path="url(#${id}e)" pathLength="1" fill="none" stroke="#f4f1ea" stroke-width="5" stroke-dasharray="0.012 0.008" opacity="0"/>
        ${segs}${stops}${segLab}
        ${label('west', s.west, 470)}${label('east', s.east, 470)}
        <text x="960" y="874" fill="#8fb4c9" font-size="22" letter-spacing="6" text-anchor="middle" font-style="italic">south toward Bend</text>
      `)}<div class="illus">Illustration · not to scale</div></div>`);
    },
    update(s, t, lt, node) {
      $(node, '.river').setAttribute('stroke-dashoffset', 1 - ss(lt / 2.2));
      for (const side of ['west', 'east']) {
        const o = s[side], k = side === 'west' ? 'tw' : 'te';
        if (!o) continue;
        const p = ss((t - o.at) / (o.dur || 4));
        $(node, '.' + k).setAttribute('opacity', p > 0 ? (s.split ? 0.35 : 1) : 0);
        // the track is laid north to south: its clip grows down the canyon
        $(node, side === 'west' ? '.cw' : '.ce').setAttribute('height', p * (830 - 170 + 40));
        const lab = $(node, '.lab-' + side); if (lab) lab.setAttribute('opacity', ramp(t, o.at - 0.2, 0.6));
      }
      (s.split || []).forEach((g, i) => {
        const p = ramp(t, g.at, 0.8);
        $(node, `.seg[data-i="${i}"]`).setAttribute('opacity', p);
        $(node, `.segl[data-i="${i}"]`).setAttribute('opacity', p);
      });
      $$(node, '.stop').forEach(g => g.style.opacity = ramp(lt, 1.5, 0.8));
    },
  },

  /* ---- Added for Tale No. 5 (Cascade Tunnel): the mountain in cross-section, the 1900 tunnel up in the snow and
     the 1929 one far below. Give it only the beats a scene needs, each {at}: under (the new line appears), lower
     (the height bracket), miles (its length); shaft, ways, pioneer, cuts (how it was dug); meet (the last headings
     break through). West is left. Illustration, not to scale. ---- */
  bore: {
    build(s) {
      const r = rng(23), WX = 240, EX = 1680, SX = 1219;
      const Y = x => lerp(748, 704, (x - WX) / (EX - WX));   // the new tunnel climbs gently to the east
      s._Y = Y; s._g = { WX, EX, SX };
      s._flakes = [...Array(90)].map(() => ({ x: r() * 1920, y: r() * 620, v: 26 + r() * 50, w: 1.4 + r() * 2.4, d: r() * 6 }));
      const west = [[WX, 742], [330, 706], [420, 650], [505, 622], [560, 578], [640, 545]], east = [[1125, 545], [SX, 562], [1310, 590], [1430, 606], [1540, 660], [EX, 698]];
      const peak = [[640, 545], [686, 474], [722, 458], [772, 366], [806, 350], [858, 238], [884, 222], [916, 284], [948, 298], [996, 392], [1036, 414], [1086, 508], [1125, 545]];
      const surf = [[0, 812], ...west, ...peak.slice(1, -1), ...east, [1920, 742]];
      const cap = [...peak.slice(2, 11), [1012, 446], [984, 420], [962, 462], [930, 402], [902, 440], [872, 384], [840, 452], [812, 418], [782, 486], [756, 462]];
      s._surf = x => { for (let i = 0; i < surf.length - 1; i++) if (x <= surf[i + 1][0]) return lerp(surf[i][1], surf[i + 1][1], (x - surf[i][0]) / (surf[i + 1][0] - surf[i][0])); return 742; };
      const line = a => a.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
      const dig = !!(s.shaft || s.meet);
      const cuts = [430, 560, 1400, 1540];
      s._cuts = cuts;
      return el(`<div class="scene bore"><div class="paper"></div>${svg(`
        <defs><filter id="boreglow"><feGaussianBlur stdDeviation="9"/></filter></defs>
        <text x="960" y="150" fill="#c2a14d" font-size="26" letter-spacing="9" text-anchor="middle">${esc(s.title)}</text>
        <path d="M0,640 L130,560 L250,590 L390,430 L470,470 L600,330 L700,420 L860,300 L1010,400 L1180,350 L1290,440 L1420,390 L1560,510 L1700,470 L1920,600 L1920,850 L0,850 Z" fill="#17150f"/>
        <path d="${line(surf)} L1920,850 L0,850 Z" fill="#2a251c"/>
        <path d="${line(surf)}" fill="none" stroke="#6d6658" stroke-width="4"/>
        <path d="${line(cap)} Z" fill="#ece8df"/><path d="M884,222 L916,284 L948,298 L996,392 L1036,414 L1012,446 L984,420 L962,462 L930,402 L902,440 Z" fill="#b9b3a7" opacity=".75"/>
        <path d="${line(peak)}" fill="none" stroke="#f4f1ea" stroke-width="5" stroke-linejoin="round" opacity=".8"/>
        <g class="old" opacity="${dig ? 0.35 : 1}"><path d="${line(west)}" transform="translate(0,-9)" fill="none" stroke="#b9b3a7" stroke-width="4" stroke-dasharray="10 7"/>
          <path d="${line(east)}" transform="translate(0,-9)" fill="none" stroke="#b9b3a7" stroke-width="4" stroke-dasharray="10 7"/>
          <line x1="640" y1="545" x2="1125" y2="545" stroke="#b9b3a7" stroke-width="9"/>
          <text x="882" y="522" fill="#d9d3c6" font-size="30" text-anchor="middle" font-style="italic">the 1900 tunnel, 2.6 miles</text>
          ${dig ? '' : `<text x="612" y="506" fill="#f4f1ea" font-size="30" text-anchor="end">Wellington</text>`}</g>
        <line class="plan" x1="${WX}" y1="${Y(WX)}" x2="${EX}" y2="${Y(EX)}" stroke="#8c7634" stroke-width="3" stroke-dasharray="4 10"/>
        <g class="pio"></g><g class="dug"></g><g class="faces"></g>
        <g class="ends"><text x="${WX - 22}" y="${Y(WX) + 62}" fill="#f4f1ea" font-size="30" text-anchor="middle">Scenic</text><text x="${EX + 22}" y="${Y(EX) + 62}" fill="#f4f1ea" font-size="30" text-anchor="middle">Berne</text>
          <text x="${WX - 22}" y="${Y(WX) + 92}" fill="#c2a14d" font-size="20" letter-spacing="4" text-anchor="middle">WEST</text><text x="${EX + 22}" y="${Y(EX) + 92}" fill="#c2a14d" font-size="20" letter-spacing="4" text-anchor="middle">EAST</text></g>
        <g class="brk" opacity="0"><path d="M700,552 V${Y(700) - 12} M688,552 H712 M688,${Y(700) - 12} H712" stroke="#e3c470" stroke-width="3" fill="none"/>
          <text x="724" y="652" fill="#e3c470" font-size="38">500 feet lower</text></g>
        <text class="mi" x="960" y="820" fill="#e3c470" font-size="46" text-anchor="middle" opacity="0">${esc((s.miles && s.miles.t) || '')}</text>
        <g class="sh" opacity="0"><text x="${SX + 26}" y="520" fill="#f4f1ea" font-size="34">Mill Creek shaft</text><text x="${SX + 26}" y="482" fill="#e3c470" font-size="44">622 feet</text></g>
        <text class="pl" x="960" y="824" fill="#8fb4c9" font-size="30" font-style="italic" text-anchor="middle" opacity="0">pioneer tunnel, 8 by 9 feet, running alongside the main bore</text>
        <g class="mt" opacity="0"><text x="960" y="824" fill="#e3c470" font-size="50" text-anchor="middle">${esc((s.meet && s.meet.t) || '')}</text></g>
        <g class="flakes"></g>`)}<div class="illus">Illustration &middot; not to scale</div></div>`);
    },
    update(s, t, lt, node) {
      const { WX, EX, SX } = s._g, Y = s._Y, on = b => !!b && t >= b.at;
      const end = s.until - 0.5, seg = [], faces = [];
      let shaft = 0;
      const run = (x0, x1, live) => { seg.push([Math.min(x0, x1), Math.max(x0, x1)]); if (live) faces.push(x1); };
      if (s.under) {   // the finished line, drawn through in one stroke
        if (on(s.under)) run(WX, lerp(WX, EX, ss((t - s.under.at) / 4)), t < s.under.at + 4);
      } else if (s.shaft) {
        const slow = ss(lt / (s.until - s.at));
        run(WX, WX + 150 * slow, true); run(EX, EX - 110 * slow, true);
        shaft = ss((t - s.shaft.at) / 2.6);
        if (on(s.ways)) { const w = 120 * eOut((t - s.ways.at) / Math.max(3, end - s.ways.at)); run(SX, SX - w, true); run(SX, SX + w, true); }
        if (on(s.cuts)) s._cuts.forEach((x, i) => { const g = 46 * eOut((t - s.cuts.at - i * 0.45) / 3); if (g > 0) { run(x, x - g, true); run(x, x + g, true); } });
      } else if (s.meet) {
        shaft = 1; const p = clamp(lt / Math.max(0.8, s.meet.at + 1.4 - s.at)), M = 740;
        run(WX, lerp(600, M, p), p < 1); run(EX, lerp(880, M, p), p < 1);
      }
      const bar = (a, b) => `<line x1="${a}" y1="${Y(a)}" x2="${b}" y2="${Y(b)}"`;
      $(node, '.dug').innerHTML = (shaft ? `<line x1="${SX}" y1="${s._surf(SX)}" x2="${SX}" y2="${lerp(s._surf(SX), Y(SX), shaft)}" stroke="#e3c470" stroke-width="11"/>` : '')
        + seg.map(([a, b]) => bar(a, b) + ' stroke="#e3c470" stroke-width="17" stroke-linecap="butt"/>').join('');
      $(node, '.faces').innerHTML = faces.map((x, i) => { const f = 0.55 + 0.45 * Math.sin(lt * 11 + i * 2.1) * Math.sin(lt * 7.3 + i);
        return `<circle cx="${x}" cy="${Y(x)}" r="24" fill="#ffd98a" opacity="${0.6 * f}" filter="url(#boreglow)"/><circle cx="${x}" cy="${Y(x)}" r="6" fill="#fff4d6" opacity="${0.5 + 0.5 * f}"/>`; }).join('');
      // the pioneer gallery ran beside the main bore; drawn just below it so both can be seen
      if (s.pioneer) {
        const p = ss((t - s.pioneer.at) / 3.2), c = s.cuts ? ss((t - s.cuts.at) / 1.2) : 0, dy = 30;
        const pl = (a, b) => `<line x1="${a}" y1="${Y(a) + dy}" x2="${b}" y2="${Y(b) + dy}" stroke="#8fb4c9" stroke-width="6"/>`;
        $(node, '.pio').innerHTML = p > 0 ? pl(WX, lerp(WX, 640, p)) + pl(EX, lerp(EX, 1330, p))
          + s._cuts.map(x => `<line x1="${x}" y1="${Y(x) + dy}" x2="${x}" y2="${Y(x) + lerp(dy, 0, c)}" stroke="#8fb4c9" stroke-width="6" opacity="${c > 0 ? 1 : 0}"/>`).join('') : '';
        $(node, '.pl').setAttribute('opacity', ramp(t, s.pioneer.at + 0.4, 0.7));
      }
      $(node, '.plan').setAttribute('opacity', s.under ? 0 : 0.8);
      $(node, '.ends').setAttribute('opacity', s.under ? ramp(t, s.under.at, 0.8) : 1);
      $(node, '.brk').setAttribute('opacity', s.lower ? ramp(t, s.lower.at, 0.7) : 0);
      $(node, '.mi').setAttribute('opacity', s.miles ? ramp(t, s.miles.at, 0.7) : 0);
      $(node, '.sh').setAttribute('opacity', s.shaft ? ramp(t, s.shaft.at + 0.6, 0.7) : 0);
      if (s.meet) {
        const k = t - s.meet.at - 1.4, fl = k > 0 ? Math.max(0, 1 - k / 1.4) : 0;
        $(node, '.mt').setAttribute('opacity', ramp(k, 0.1, 0.8));
        if (fl) $(node, '.faces').innerHTML = `<circle cx="740" cy="${Y(740)}" r="${40 + 130 * (1 - fl)}" fill="#fff1c9" opacity="${0.85 * fl}" filter="url(#boreglow)"/>`;
      }
      $(node, '.flakes').innerHTML = s._flakes.map(f => { const y = (f.y + lt * f.v) % 620, x = f.x + Math.sin(lt * 0.7 + f.d) * 22;
        return y > s._surf(clamp(x, 0, 1919)) - 6 ? '' : `<circle cx="${x}" cy="${y}" r="${f.w}" fill="#fffaf0" opacity=".45"/>`; }).join('');
    },
  },

  finale: {
    build(s) {
      const r = rng(11);
      s._wisps = [...Array(9)].map(() => ({ x: 860 + r() * 200, d: r() * 4, w: 40 + r() * 60, sp: 0.18 + r() * 0.1 }));
      return el(`<div class="scene finale"><div class="cover" style="background-image:url('${asset(s.src)}')"></div>
        <div class="fill" style="background:linear-gradient(180deg, rgba(5,4,3,.82) 0%, rgba(5,4,3,.2) 55%, rgba(5,4,3,.5) 100%)"></div>
        ${svg(`<defs><filter id="blurw"><feGaussianBlur stdDeviation="18"/></filter></defs><g class="wisps" filter="url(#blurw)"></g>
          <text class="ln" x="960" y="330" fill="#f4f1ea" font-size="${s.line.size || 88}" text-anchor="middle" font-style="italic" opacity="0">${esc(s.line.t)}</text>`)}</div>`);
    },
    update(s, t, lt, node) {
      const c = $(node, '.cover'); c.style.transformOrigin = '58% 78%'; c.style.transform = `scale(${lerp(1.0, 1.16, lt / 18)})`;
      $(node, '.wisps').innerHTML = s._wisps.map(w => {
        const ph = ((lt * w.sp + w.d / 4) % 1);
        return `<ellipse cx="${w.x + Math.sin(lt * 0.8 + w.d) * 40}" cy="${lerp(820, 360, ph)}" rx="${w.w}" ry="${w.w * 1.6}" fill="#fffaf0" opacity="${0.22 * Math.sin(ph * Math.PI)}"/>`;
      }).join('');
      const ln = $(node, '.ln'); const p = ramp(t, s.line.at, 1.0);
      ln.setAttribute('opacity', p);
    },
  },

  /* The show's own opening: lantern, name, tagline. Plays under the theme and the narrator intro. */
  showopen: {
    build(s) {
      return el(`<div class="scene showopen"><div class="cover" style="background-image:url('${asset(s.src)}')"></div>
        <div class="fill"></div>
        <div class="inner"><div class="lamp"><div class="halo"></div><img src="lantern-512.png" alt=""></div>
          <div class="name">${esc(TL.show)}</div><div class="rule"></div>
          <div class="tag">${esc(s.tagline || '')}</div></div></div>`);
    },
    update(s, t, lt, node) {
      const c = $(node, '.cover'); c.style.transformOrigin = '60% 65%'; c.style.transform = `scale(${lerp(1.02, 1.14, lt / 32)})`;
      const lp = eOut(lt / 2.2), lamp = $(node, '.lamp');
      lamp.style.opacity = lp; lamp.style.transform = `translateY(${(1 - lp) * 30}px) scale(${lerp(0.9, 1, lp)})`;
      const f = Math.round(t * FPS), L = TL.loudness;
      const lv = (L[f] ?? 0) * 0.5 + (L[f - 2] ?? 0) * 0.3 + (L[f - 4] ?? 0) * 0.2;
      const h = $(node, '.halo'); h.style.opacity = (0.25 + 0.75 * lv) * lp; h.style.transform = `scale(${0.85 + 0.35 * lv})`;
      const np = ramp(lt, 1.2, 1.6), nm = $(node, '.name');
      nm.style.opacity = np; nm.style.letterSpacing = `${lerp(0.55, 0.3, eOut((lt - 1.2) / 3))}em`;
      $(node, '.rule').style.transform = `scaleX(${eOut((lt - 2.2) / 1.2)})`;
      const tp = ramp(lt, 3.4, 1.0), tg = $(node, '.tag'); tg.style.opacity = tp; tg.style.transform = `translateY(${(1 - tp) * 16}px)`;
    },
    fadeIn: 1.2,
  },

  /* Sources read-out: each source card appears as the narrator names it. */
  sources: {
    build(s) {
      return el(`<div class="scene sources"><div class="paper"></div>
        <div class="cover" style="background-image:url('${asset(s.src)}');opacity:.12;filter:grayscale(.5) blur(3px)"></div>
        <div class="inner"><div class="eyebrow">Today&rsquo;s sources</div><div class="rule"></div>
          ${s.items.map(i => `<div class="src"><div class="t">${esc(i.t)}</div><div class="by">${esc(i.by)}</div></div>`).join('')}
          ${s.more ? `<div class="more">${esc(s.more)}</div>` : ''}</div></div>`);
    },
    update(s, t, lt, node) {
      $(node, '.cover').style.transform = `scale(${lerp(1.04, 1.12, lt / 20)})`;
      $(node, '.eyebrow').style.opacity = ramp(lt, 0.1, 0.6);
      $(node, '.rule').style.transform = `scaleX(${eOut((lt - 0.3) / 1.0)})`;
      $$(node, '.src').forEach((d, i) => {
        const p = ramp(t, s.items[i].at - 0.15, 0.5);
        d.style.opacity = p; d.style.transform = `translateX(${(1 - p) * 50}px)`;
      });
      const m = $(node, '.more'); if (m) m.style.opacity = ramp(t, s.items[s.items.length - 1].at + 2.5, 0.8) * 0.85;
    },
  },

  endcard: {
    nocap: true,
    build(s) {
      const e = TL.episode;
      return el(`<div class="scene endcard"><div class="cover" style="background-image:url('${asset(s.src)}')"></div>
        <div class="fill" style="background:linear-gradient(90deg, rgba(5,4,3,.96) 0%, rgba(5,4,3,.9) 50%, rgba(5,4,3,.35) 100%)"></div>
        <div class="left"><div class="eyebrow">${esc(TL.show)} &middot; Tale No. ${e.number}</div><div class="rule" style="width:320px;margin-top:22px"></div>
          <h3>Thanks for riding along.</h3><div class="next">${esc(e.next || '')}</div>
          <div class="listen">Listen on <b>Apple Podcasts</b> &middot; <b>Spotify</b> &middot; <b>YouTube</b><br>Read the tale at <b>meatbagmade.com</b> &middot; <b>@TrainDewd</b></div></div>
        <div class="credits">${TL.credits.map(c => `<div>${esc(c)}</div>`).join('')}</div></div>`);
    },
    update(s, t, lt, node) {
      $(node, '.cover').style.transform = `scale(${lerp(1.04, 1.1, lt / 12)})`;
      $$(node, '.left > *').forEach((d, i) => d.style.opacity = ramp(lt, 0.2 + i * 0.25, 0.6));
      $(node, '.credits').style.opacity = ramp(lt, 1.6, 0.8);
    },
    fadeIn: 1.0,
  },
};

/* ======================================================================
   Frame composition
   ====================================================================== */
const XF = 0.7;  // background crossfade, seconds
let chrome = {};

function setup() {
  const bg = document.getElementById('bg'), over = document.getElementById('over');
  TL.scenes.forEach((s, i) => {
    const T = TYPES[s.type];
    if (!T) throw new Error('Unknown scene type ' + s.type);
    const node = T.build(s);
    node.style.zIndex = i;
    (s.layer === 'over' ? over : bg).appendChild(node);
    SCENES.push({ s, T, node, bg: s.layer !== 'over' });
  });
  document.querySelector('#bug .tale').textContent = `Tale No. ${TL.episode.number}`;
  const stations = document.querySelector('#rail .stations');
  TL.chapters.forEach((c, i) => {
    if (i === 0) return;
    const d = document.createElement('i');
    d.style.left = `${clamp(c.at / AUDIO_DUR) * 100}%`;
    stations.appendChild(d);
  });
  chrome = {
    glow: document.querySelector('#bug .glow'), bug: document.getElementById('bug'),
    cue: document.querySelector('#captions .cue'), tag: document.getElementById('chapterTag'),
    done: document.querySelector('#rail .done'), engine: document.querySelector('#rail .engine'),
    stations: [...stations.children], rail: document.getElementById('rail'),
    grain: document.getElementById('grain').getContext('2d'),
  };
  chrome.grainImg = chrome.grain.createImageData(480, 270);
  const firstShow = TL.scenes.find(s => s.type !== 'showopen' && s.layer !== 'over');
  if (TL.scenes[0].type === 'showopen' && firstShow) CHROME_IN = firstShow.at + 0.8;
}

let lastCue = -1;
let CHROME_IN = 0.8;
function seek(t) {
  const frame = Math.round(t * FPS);
  let topBg = null;
  for (const sc of SCENES) {
    const { s, T, node } = sc;
    let op = 0;
    if (sc.bg) {
      const fi = T.fadeIn ?? XF;
      if (t >= s.at && t < s.until + XF) op = ramp(t, s.at, fi);
      if (op > 0 && (!topBg || s.at >= topBg.s.at)) topBg = sc;
    } else if (t >= s.at && t < s.until) {
      const fi = T.fadeIn ?? 0.35;
      op = ramp(t, s.at, fi) * (1 - ramp(t, s.until - 0.35, 0.35));
    }
    if (op > 0) {
      node.classList.add('on');
      node.style.opacity = op;
      T.update(s, t, t - s.at, node);
    } else node.classList.remove('on');
  }

  // captions: the scene on top decides whether captions belong on screen
  const nocap = topBg && topBg.T.nocap || (topBg && topBg.s.type === 'finale' && t >= topBg.s.line.at);
  let ci = -1;
  if (!nocap) { const cs = TL.captions; let lo = 0, hi = cs.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (cs[m].s <= t) { ci = m; lo = m + 1; } else hi = m - 1; }
    if (ci >= 0 && t >= cs[ci].e) ci = -1; }
  if (ci !== lastCue) {
    chrome.cue.innerHTML = ci < 0 ? '' : TL.captions[ci].words.map((w, k) => `<span class="w" data-k="${k}">${esc(w.w)}</span>`).join(' ');
    lastCue = ci;
  }
  if (ci >= 0) {
    const ws = TL.captions[ci].words;
    chrome.cue.querySelectorAll('.w').forEach((sp, k) => sp.classList.toggle('now', t >= ws[k].s && t < (ws[k + 1]?.s ?? ws[k].e + 0.3)));
  }

  // chapter tag, rail, lantern
  const ch = TL.chapters;
  let k = 0; for (let i = 0; i < ch.length; i++) if (t >= ch[i].at) k = i;
  const showTag = !!ch[k].num && t > ch[k].at + 4;
  chrome.tag.innerHTML = showTag ? `<b>${ROMAN[ch[k].num]}</b>${esc(ch[k].title)}` : '';
  chrome.tag.style.opacity = showTag ? ramp(t, ch[k].at + 4, 0.6) : 0;
  const prog = clamp(t / AUDIO_DUR);
  chrome.done.style.width = `${prog * 100}%`;
  chrome.engine.style.left = `${prog * 100}%`;
  chrome.stations.forEach((d, i) => d.classList.toggle('passed', t >= ch[i + 1].at));
  const end = TL.scenes[TL.scenes.length - 1];
  const chromeOp = Math.min(ramp(t, CHROME_IN, 0.8), 1 - ramp(t, end.at, 0.8));
  chrome.bug.style.opacity = chromeOp; chrome.rail.style.opacity = Math.max(chromeOp, t > 1 ? 0.6 : 0);
  const L = TL.loudness;
  const lv = (L[frame] ?? 0) * 0.6 + (L[frame - 1] ?? 0) * 0.25 + (L[frame - 2] ?? 0) * 0.15;
  chrome.glow.style.opacity = 0.12 + 0.88 * lv;
  chrome.glow.style.transform = `scale(${0.75 + 0.45 * lv})`;

  // film grain, seeded by frame so every render matches
  const r = rng(frame * 9301 + 49297), d = chrome.grainImg.data;
  for (let i = 0; i < d.length; i += 4) { const v = r() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  chrome.grain.putImageData(chrome.grainImg, 0, 0);
}

async function boot() {
  TL = await (await fetch(EP + 'build/timeline.json')).json();
  FPS = TL.fps; DUR = TL.duration; AUDIO_DUR = TL.audio_duration;
  const srcs = new Set();
  const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) k === 'src' ? srcs.add(v) : walk(v); };
  walk(TL.scenes); srcs.add('ink-blotter.jpg');
  const load = async f => { const im = new Image(); im.src = asset(f); await im.decode(); return im; };
  const missing = [];
  await Promise.all([...srcs].map(async f => { try { IMGS[f] = await load(f); } catch (e) { missing.push(f); } }));
  // a scene whose image is missing uses its "fallback" image instead of failing the render
  for (const s of TL.scenes) if (missing.includes(s.src)) {
    if (!s.fallback) throw new Error('Missing image ' + s.src);
    console.warn(`missing ${s.src}, using ${s.fallback}`); s.credit = s.fallback_credit || ''; s.src = s.fallback;
    if (!IMGS[s.src]) IMGS[s.src] = await load(s.src);
  }
  window.MISSING = missing;
  setup();
  await document.fonts.ready;
  window.seek = seek;
  window.TIMELINE = { fps: FPS, duration: DUR, frames: Math.ceil(DUR * FPS) };
  seek(+(Q.get('t') || 0));
  if (Q.get('play')) {
    const a = new Audio(`../../${TL.audio || `audio/${SLUG}.mp3`}`); a.currentTime = +(Q.get('t') || 0); a.play();
    const loop = () => { seek(a.currentTime); requestAnimationFrame(loop); }; loop();
  }
}
window.__ready = boot();
