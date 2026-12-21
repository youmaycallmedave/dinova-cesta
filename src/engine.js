const $ = s => document.querySelector(s);
const view = $('#view');
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, k) => shuffle(a).slice(0, k);
const any = a => a[rnd(a.length)];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(PREFIX + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(PREFIX + k, JSON.stringify(v)); } catch (e) {} }
};
/* fráze = {c: česky, r: rusky} */
const T = (c, r) => ({c, r});
const J = (...xs) => { xs = xs.filter(Boolean); return T(xs.map(x => x.c).join(' '), xs.map(x => x.r).join(' ')); };

let stars = store.get('stars', 0);
let step = store.get('step2', 0);
let trips = store.get('trips', 0);
const name = ''; // oslovení (vypnuto)
const PARENTS = {
  t: {dat:'tatínkovi', acc:'tatínka', ins:'tatínkem', rd:'татові', ra:'тата', ri:'татом'},
  m: {dat:'mamince', acc:'maminku', ins:'maminkou', rd:'мамі', ra:'маму', ri:'мамою'}
};
const par = 't';
const voiceOn = false; // čte rodič

/* ---------- řeč ---------- */
let voice = null;
const synth = window.speechSynthesis;
function pickVoice() {
  if (!synth) return;
  const score = v => (/premium/i.test(v.voiceURI + v.name) ? 30 : 0) + (/enhanced|vylepš|улучш|natural|neural/i.test(v.voiceURI + v.name) ? 20 : 0) + (/google/i.test(v.name) ? 8 : 0) + (/zuzana|зузана/i.test(v.name) ? 4 : 0) + (v.localService ? 1 : 0);
  const cs = synth.getVoices().filter(v => /^cs/i.test(v.lang)).sort((a, b) => score(b) - score(a));
  voice = cs[0] || null;
}
if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; }
const basicVoice = () => voice && /com\.apple/i.test(voice.voiceURI) && !/premium|enhanced/i.test(voice.voiceURI);

let lastPrompt = null;
function show(ph) {
  $('#cap').innerHTML = `<span class="c">${esc(ph.c)}</span><span class="r">${esc(ph.r)}</span>`;
}
/* nahrané hlasy: audio/index.json = {klíč: soubor} */
const norm = t => t.trim().replace(/[.!?…:]+$/, '').trim().toLowerCase();
const units = t => (t.match(/[^.!?…]+[.!?…]*/g) || []).map(x => x.trim()).filter(x => norm(x));
let CLIPS = null;
const AC = window.AudioContext || window.webkitAudioContext ? new (window.AudioContext || window.webkitAudioContext)() : null;
const BUF = {};
function load(f) { // stáhne, dekóduje a ořízne ticho na začátku a na konci
  if (!BUF[f]) BUF[f] = fetch('audio/' + f).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
    .then(ab => new Promise((ok, no) => AC.decodeAudioData(ab, ok, no))).then(trim);
  return BUF[f];
}
function trim(b) {
  const d = b.getChannelData(0), th = 0.012, pad = Math.floor(b.sampleRate * 0.04);
  let st = 0, en = d.length - 1;
  while (st < en && Math.abs(d[st]) < th) st++;
  while (en > st && Math.abs(d[en]) < th) en--;
  st = Math.max(0, st - pad); en = Math.min(d.length, en + pad);
  const out = AC.createBuffer(b.numberOfChannels, en - st, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c).subarray(st, en), c);
  return out;
}
let preloaded = false;
function preload() {
  if (preloaded) return; preloaded = true;
  fetch('audio/index.json').then(r => r.ok ? r.json() : null).then(j => {
    CLIPS = j;
    if (!j || !AC) return;
    const q = [...new Set(Object.values(j))];
    const worker = () => { const f = q.shift(); if (f) load(f).catch(() => {}).then(worker); };
    for (let i = 0; i < 4; i++) worker();
  }).catch(() => {});
}
if (voiceOn) preload();
let unlocked = false;
function unlock() {
  if (unlocked || !AC) return; unlocked = true;
  try { AC.resume(); const s = AC.createBufferSource(); s.buffer = AC.createBuffer(1, 1, 22050); s.connect(AC.destination); s.start(0); } catch (e) {}
}
let seq = 0, cur = null;
function plan(text) {
  const out = [];
  for (const u of units(text)) {
    const k = norm(u);
    if (CLIPS && CLIPS[k]) { out.push({f: CLIPS[k], t: u}); continue; }
    if (name) { const k2 = norm(u.replace(new RegExp(',?\\s*' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '')); if (CLIPS && CLIPS[k2]) { out.push({f: CLIPS[k2], t: u, gap: .04}); if (CLIPS[norm(name)]) out.push({f: CLIPS[norm(name)], t: name}); continue; } }
    const parts = k.split(/,\s*/);
    if (CLIPS && parts.length > 1 && parts.every(x => CLIPS[x])) { parts.forEach(x => out.push({f: CLIPS[x], t: x, gap: .05})); continue; }
    out.push({t: u});
  }
  return out;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function speakTTS(t) {
  return new Promise(res => {
    if (!synth) return res();
    try {
      const u = new SpeechSynthesisUtterance(t);
      u.lang = 'cs-CZ'; if (voice) u.voice = voice; u.rate = 1; u.pitch = 1.1;
      u.onend = res; u.onerror = res;
      synth.speak(u);
      setTimeout(res, 1500 + t.length * 120);
    } catch (e) { res(); }
  });
}
function playBuf(b) {
  return new Promise(res => {
    const s = AC.createBufferSource(); s.buffer = b; s.connect(AC.destination);
    s.onended = res; cur = s; s.start();
  });
}
function hush() { try { synth && synth.cancel(); } catch (e) {} try { cur && cur.stop(); } catch (e) {} cur = null; }
async function say(ph, done) {
  if (typeof ph === 'string') ph = T(ph, '');
  show(ph);
  const my = ++seq;
  hush();
  if (!voiceOn) { // čte rodič: titulek a tlačítko Dál, nic nespěchá
    if (done) {
      const b = document.createElement('button');
      b.className = 'capnext'; b.textContent = 'Dál ▶';
      b.onclick = () => { if (my !== seq) return; b.remove(); done(); };
      $('#cap').appendChild(b);
    }
    return;
  }
  let fired = false;
  const fin = () => { if (!fired) { fired = true; done && done(); } };
  const guard = setTimeout(fin, 4000 + ph.c.length * 120);
  for (const it of plan(ph.c)) {
    if (my !== seq) return;
    let b = null;
    if (it.f && AC) { try { b = await load(it.f); } catch (e) { b = null; } }
    if (my !== seq) return;
    if (b) await playBuf(b); else await speakTTS(it.t);
    if (my !== seq) return;
    await sleep((it.gap || .12) * 1000);
  }
  clearTimeout(guard);
  if (my === seq) fin();
}
function ask(ph, done) { lastPrompt = ph; say(ph, done); }

const PRAISE = [
  T('Výborně!','Чудово!'), T('Super!','Супер!'), T('Paráda!','Класно!'), T('Jsi šikovná!','Ти розумничка!'),
  T('Bravo!','Браво!'), T('To je ono!','Саме те!'), T('Skvělé!','Прекрасно!'), T('Jsi moc chytrá!','Ти дуже розумна!'),
  T('Hurá, správně!','Ура, правильно!'), T('Ty jsi ale šikulka!','Яка ж ти молодчинка!'), T('Krása!','Краса!'),
  T('Přesně tak!','Саме так!'), HERO
];
const OOPS = [
  T('Zkus to ještě jednou.','Спробуй ще раз.'), T('Skoro! Zkus jiný.','Майже! Спробуй інший.'),
  T('Hmm, to není ono. Zkus to znovu.','Хм, не те. Спробуй знову.'), T('Nevadí, zkus to ještě.','Нічого, спробуй ще.'),
  T('Ještě ne. Podívej se pořádně.','Ще ні. Подивись уважно.'), T('Ajaj, to ne. Zkusíme to znovu?','Ой-ой, не те. Спробуємо ще?')
];
let lastP = null, lastO = null;
function praise() {
  let p; do p = any(PRAISE); while (p === lastP); lastP = p;
  const rn = name;
  if (name && Math.random() < .45) return T(p.c.replace(/!$/, '') + ', ' + name + '!', p.r.replace(/!$/, '') + ', ' + rn + '!');
  return p;
}
function oops() { let p; do p = any(OOPS); while (p === lastO); lastO = p; return p; }

/* ---------- přetahování ---------- */
const inside = (x, y, el, pad = 24) => { const r = el.getBoundingClientRect(); return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad; };
const WORD = x => `<span class="word">${esc(x.n)}<small>${esc(x.r)}</small></span>`; // slovíčko pod obrázkem
const PLUR = ['rukavice', 'boty', 'holinky', 'kraťasy', 'sluneční brýle', 'žabky'];
const THIS = x => T(`${PLUR.includes(x.n) ? 'To jsou' : 'To je'} ${x.n}.`, `Це ${x.r}.`);
const DRAGME = T('Chyť to prstem a přetáhni.', 'Візьми пальчиком і перетягни.');
function draggable(el, onDrop, onMove) {
  el.classList.add('drag');
  el.addEventListener('pointerdown', e => {
    if (G && G.busy) return;
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    const sx = e.clientX, sy = e.clientY;
    el.classList.add('dragging');
    el.style.transition = 'none';
    el.style.scale = '1.12';
    let raf = 0, lx = sx, ly = sy;
    const move = ev => {
      lx = ev.clientX; ly = ev.clientY;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; el.style.translate = `${lx - sx}px ${ly - sy}px`; });
      onMove && onMove(lx, ly);
    };
    const up = ev => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      if (raf) { cancelAnimationFrame(raf); raf = 0; el.style.translate = `${lx - sx}px ${ly - sy}px`; }
      el.classList.remove('dragging');
      try { el.releasePointerCapture(ev.pointerId); } catch (_) {}
      const ok = onDrop(ev.clientX, ev.clientY, Math.hypot(ev.clientX - sx, ev.clientY - sy) < 12);
      if (!ok) { el.style.transition = 'translate .35s cubic-bezier(.3,1.4,.6,1), scale .2s'; el.style.translate = ''; el.style.scale = ''; }
      else if (el.style.translate) { el.style.transition = 'none'; el.style.translate = ''; el.style.scale = ''; requestAnimationFrame(() => { el.style.transition = ''; }); }
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
}

/* ---------- společná data a obrázky ---------- */
const SRC = /*IMGS*/{}; // doplní src/build.py
const U = n => SRC[n];
for (const k in CSSIMG) document.documentElement.style.setProperty('--i-' + k, `url("${SRC[CSSIMG[k]]}")`);
const NUMS = ['jedna', 'dva', 'tři', 'čtyři', 'pět', 'šest', 'sedm', 'osm', 'devět', 'deset', 'jedenáct', 'dvanáct', 'třináct', 'čtrnáct', 'patnáct', 'šestnáct', 'sedmnáct', 'osmnáct', 'devatenáct', 'dvacet'];
const RNUMS = ['один', 'два', 'три', 'чотири', 'п’ять', 'шість', 'сім', 'вісім', 'дев’ять', 'десять', 'одинадцять', 'дванадцять', 'тринадцять', 'чотирнадцять', 'п’ятнадцять', 'шістнадцять', 'сімнадцять', 'вісімнадцять', 'дев’ятнадцять', 'двадцять'];
const COLORS = [
  {n:'červené', f:'Červená', r:'червоне', rf:'Червоний', c:'#e63946'}, {n:'modré', f:'Modrá', r:'синє', rf:'Синій', c:'#2f7de1'},
  {n:'žluté', f:'Žlutá', r:'жовте', rf:'Жовтий', c:'#ffd23f'}, {n:'zelené', f:'Zelená', r:'зелене', rf:'Зелений', c:'#2e9e63'},
  {n:'růžové', f:'Růžová', r:'рожеве', rf:'Рожевий', c:'#ff8fc7'}, {n:'fialové', f:'Fialová', r:'фіолетове', rf:'Фіолетовий', c:'#8e5bd6'},
  {n:'oranžové', f:'Oranžová', r:'помаранчеве', rf:'Помаранчевий', c:'#ff8c2a'}
];
const IMG = (n, cls = 'chr') => `<img class="${cls}" src="${U(n)}" alt="" draggable="false">`;

/* ---------- hra na zastávce ---------- */
let G = null;
function shell(inner, prompt) {
  const g = G.stop;
  const dots = g.rounds > 1 ? Array.from({length: g.rounds}, (_, i) => `<span class="${i < G.round ? 'on' : ''}"></span>`).join('') : '';
  view.innerHTML = `<div class="prompt">${esc(prompt.c)}</div><div class="board">${inner}</div>
    <div class="progress">${dots}</div>`;
}
function tone(f, t0, d, type = 'sine', v = .18) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + t0;
  o.type = type; o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .015); g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d + .05);
}
function sfx(ok) {
  try { AC && AC.resume(); } catch (_) {}
  if (ok) { tone(660, 0, .18, 'triangle'); tone(880, .1, .18, 'triangle'); tone(1320, .2, .35, 'triangle', .14); }
  else { tone(220, 0, .16, 'square', .07); tone(165, .14, .28, 'square', .07); }
}
function fb(ok, el) { // velká fajfka nebo křížek u předmětu
  sfx(ok);
  const m = document.createElement('div');
  m.className = 'fb ' + (ok ? 'yes' : 'no');
  m.innerHTML = `<svg viewBox="0 0 100 100" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"><path d="${ok ? 'M26 52 L43 69 L74 33' : 'M31 31 L69 69 M69 31 L31 69'}"/></svg>`;
  let x = innerWidth / 2, y = innerHeight / 2;
  if (Array.isArray(el)) [x, y] = el;
  else if (el && el.getBoundingClientRect) { const r = el.getBoundingClientRect(); if (r.width) { x = r.left + r.width / 2; y = r.top + r.height / 2; } }
  m.style.left = x + 'px'; m.style.top = y + 'px';
  document.body.appendChild(m);
  setTimeout(() => m.remove(), 1100);
}
function good(el, before) {
  G.busy = true;
  fb(true, el);
  if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  say(J(before, praise()), () => { G.round++; nextRound(); });
}
function bad(el, before) {
  fb(false, el);
  if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
  say(J(before, oops()));
}
function startGame(i, round = 0) {
  G = {stop: STOPS[i], idx: i, round, busy: false, prev: null};
  $('#home').classList.remove('hide');
  $('#again').classList.toggle('hide', !voiceOn);
  nextRound();
}
function nextRound() {
  G.busy = false;
  store.set('cur', {idx: G.idx, round: G.round});
  if (G.round >= G.stop.rounds) return stopDone();
  ROUND[G.stop.id]();
}
function stopDone() {
  store.set('cur', null);
  stars++; step++;
  store.set('stars', stars); store.set('step2', step); setStars();
  if (G.stop.end) G.stop.end(); else if (G.stop.out) slides(G.stop.out, () => map(true)); else map(true);
}

