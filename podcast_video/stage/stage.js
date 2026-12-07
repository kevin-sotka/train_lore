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
        <div class="ticket"><div class="eyebrow">North Coast Limited &middot; Dining Car</div><div class="d">${esc(s.date)}</div><div class="l">${esc(s.line)}</div></div>
        <div class="price"><div class="big">${esc(s.price.big)}</div><div class="small">${esc(s.price.small)}</div></div></div>`);
    },
    update(s, t, lt, node) {
      const p = eOut(lt / 0.8); $(node, '.ticket').style.transform = `translateY(${(1 - p) * 40}px) rotate(${-1.2 * p}deg)`;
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

  finale: {
    build(s) {
      const r = rng(11);
      s._wisps = [...Array(9)].map(() => ({ x: 860 + r() * 200, d: r() * 4, w: 40 + r() * 60, sp: 0.18 + r() * 0.1 }));
      return el(`<div class="scene finale"><div class="cover" style="background-image:url('${asset(s.src)}')"></div>
        <div class="fill" style="background:linear-gradient(180deg, rgba(5,4,3,.82) 0%, rgba(5,4,3,.2) 55%, rgba(5,4,3,.5) 100%)"></div>
        ${svg(`<defs><filter id="blurw"><feGaussianBlur stdDeviation="18"/></filter></defs><g class="wisps" filter="url(#blurw)"></g>
          <text class="ln" x="960" y="330" fill="#f4f1ea" font-size="88" text-anchor="middle" font-style="italic" opacity="0">${esc(s.line.t)}</text>`)}</div>`);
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
