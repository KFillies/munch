const L = window.Logic;
const $ = id => document.getElementById(id);
const OLDKEY = 'munch-v1', PROFILES = 'munch-profiles', APIKEY = 'munch-apikey';

const P = window.Pet;
const ROOMS = { green: ['#d7ffb8', '#ffffff'], sky: ['#ddf4ff', '#ffffff'], purple: ['#f4e1ff', '#ffffff'], yellow: ['#fff4c2', '#ffffff'], red: ['#ffe0e0', '#ffffff'], orange: ['#ffeacc', '#ffffff'] };
const DEFAULT = { owner: '', pet: { name: 'Biscotti', coat: 'fawn', sweater: 'red', hat: 'chef', room: 'green' }, goal: 50, kcal: 2000, protein: 120, sound: true, onboarded: false, days: {} };

// ---------- storage: one saved state per person, plus who used it last ----------
const getJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const setJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const pkey = id => `munch-p-${id}`;
let PR = getJSON(PROFILES);
if (!PR?.list?.length) { // first run, or upgrading from the single-person version
  PR = { last: 'p1', list: ['p1'] };
  const old = getJSON(OLDKEY);
  if (old && !getJSON(pkey('p1'))) setJSON(pkey('p1'), old);
  setJSON(PROFILES, PR);
}
if (!PR.list.includes(PR.last)) PR.last = PR.list[0];
const load = (id = PR.last) => {
  try {
    const s = getJSON(pkey(id)) || {};
    if (typeof s.pet === 'string') s.pet = { ...DEFAULT.pet, name: s.pet }; // from v1
    const pet = { ...DEFAULT.pet, ...s.pet };
    for (const [k, table] of [['coat', P.COATS], ['sweater', P.SWEATERS], ['room', ROOMS]]) if (!(pet[k] in table)) pet[k] = DEFAULT.pet[k];
    return { ...DEFAULT, ...s, pet };
  } catch { return structuredClone(DEFAULT); }
};
let S = load();
const save = () => setJSON(pkey(PR.last), S);
const apiKey = () => { try { return localStorage.getItem(APIKEY) || ''; } catch { return ''; } };

const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('munch', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const idb = async (mode, fn) => {
  const d = await dbp;
  return new Promise((ok, no) => {
    const tx = d.transaction('photos', mode), req = fn(tx.objectStore('photos'));
    tx.oncomplete = () => ok(req.result); tx.onerror = () => no(tx.error);
  });
};
const putPhoto = (id, blob) => idb('readwrite', s => s.put(blob, id));
const getPhoto = id => idb('readonly', s => s.get(id));
const delPhoto = id => idb('readwrite', s => s.delete(id)).catch(() => {});
const urls = {};
const photoUrl = async id => urls[id] ||= await getPhoto(id).then(b => b && URL.createObjectURL(b)).catch(() => null);

// ---------- helpers ----------
const today = () => L.iso(new Date());
const day = () => (S.days[today()] ||= { meals: [], water: 0 });
const pick = a => a[Math.floor(Math.random() * a.length)];
const r0 = n => Math.round(n || 0);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const MEAL_EMOJI = { Breakfast: '🥣', Lunch: '🥪', Dinner: '🍝', Snack: '🍓' };

// ---------- pet drawing ----------
// Where a hat sits on each pose: head centre x, head top y, head width (fractions of the square image).
const ANCHOR = {
  happy: { cx: .5, top: .235, w: .46 }, hungry: { cx: .5, top: .235, w: .46 },
  party: { cx: .5, top: .235, w: .44 }, sleepy: { cx: .44, top: .365, w: .44, rot: -6 },
};
// Per-hat size (s, x head width) and how far it sinks onto the head (dy).
const HAT_FIT = { chef: { s: .95 }, bow: { s: .6, dy: .02, rot: 12 }, beanie: { s: 1.04, dy: .06 }, cap: { s: 1.02, dy: .05 },
  flowers: { s: .98, dy: .03 }, party: { s: .5, rot: 8 }, crown: { s: .72, dy: .01 } };
const looks = {};
function petUrl(mood, coat, sweater) {
  const k = `${mood}|${coat}|${sweater}`;
  return looks[k] ||= new Promise(ok => {
    const img = new Image();
    img.onload = () => {
      const c = el('canvas', { width: 640, height: 640 }), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0, 640, 640);
      const d = x.getImageData(0, 0, 640, 640);
      P.recolour(d.data, P.COATS[coat] || P.COATS.fawn, P.SWEATERS[sweater] || P.SWEATERS.red);
      x.putImageData(d, 0, 0);
      c.toBlob(b => ok(URL.createObjectURL(b)), 'image/png');
    };
    img.onerror = () => (mood === 'happy' ? ok('') : petUrl('happy', coat, sweater).then(ok));
    img.src = `art/${mood}.png`;
  });
}
// box = .petbox holding img.pet-body and img.pet-hat
function drawPet(box, mood, look = S.pet) {
  const body = box.querySelector('.pet-body'), hat = box.querySelector('.pet-hat');
  const token = String(Math.random()); box.dataset.token = token;
  petUrl(mood, look.coat, look.sweater).then(u => { if (box.dataset.token === token && u) body.src = u; });
  const a = ANCHOR[mood] || ANCHOR.happy;
  hat.hidden = !look.hat || look.hat === 'none';
  if (!hat.hidden) {
    const f = HAT_FIT[look.hat] || {}, w = a.w * (f.s || 1);
    hat.onerror = () => { hat.hidden = true; };
    hat.src = `art/hat-${look.hat}.png`;
    Object.assign(hat.style, { left: `${(a.cx - w / 2) * 100}%`, width: `${w * 100}%`, bottom: `${(1 - a.top - (f.dy || 0)) * 100}%`, rotate: `${(a.rot || 0) + (f.rot || 0)}deg` });
  }
}
const petBox = () => el('div', { className: 'petbox' }, el('img', { className: 'pet-body', alt: '' }), el('img', { className: 'pet-hat', alt: '' }));
const totalXp = () => Object.values(S.days).reduce((t, d) => t + L.dayXp(d, S.protein), 0);
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3800);
}

const LINES = {
  hungry: ['Breakfast? Never heard of her.', 'My tummy is doing zoomies.', 'I can smell toast. Is there toast?'],
  happy: ['That hit the spot!', 'Delicious work, chef.', 'Tail wags: maximum.'],
  party: ['Goal smashed! Zoomies time!', 'You absolute legend.', 'Full, happy and slightly smug.'],
  sleepy: ['Five more minutes…', 'Dreaming of biscuits.', 'Night night. Tomorrow we feast.'],
};
function moodNow() {
  const h = new Date().getHours(), d = day();
  if (L.dayXp(d, S.protein) >= S.goal) return 'party';
  if (h >= 22 || h < 6) return 'sleepy';
  if (!d.meals.length && h >= 9) return 'hungry';
  return 'happy';
}
const defaultType = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 17 ? 'Snack' : 'Dinner'; };

// ---------- render ----------
let lastMood, line;
async function render() {
  const d = day(), xp = L.dayXp(d, S.protein), t = L.totals(d);
  $('whoinit').textContent = (S.owner || '?').trim().charAt(0).toUpperCase();
  $('who').setAttribute('aria-label', `${S.owner || 'Someone'} is using Munch. Switch person`);
  $('streak').querySelector('b').textContent = L.streak(S.days, today());
  $('xp').querySelector('b').textContent = xp;
  $('waterchip').querySelector('b').textContent = Math.min(d.water, L.WATER_MAX);
  $('goaltext').textContent = `${Math.min(xp, S.goal)} / ${S.goal} XP`;
  $('goalbar').style.width = Math.min(100, xp / S.goal * 100) + '%';
  $('weekxp').textContent = L.weekXp(S.days, today(), S.protein);

  const mood = moodNow();
  if (mood !== lastMood) { line = pick(LINES[mood]); lastMood = mood; }
  drawPet($('petbox'), mood);
  $('petbox').setAttribute('aria-label', `${S.pet.name}, your Italian greyhound, looking ${mood}`);
  $('bubble').textContent = line;
  $('nametag').textContent = S.pet.name;
  const [a, b] = ROOMS[S.pet.room] || ROOMS.green;
  document.documentElement.style.setProperty('--room-a', a); document.documentElement.style.setProperty('--room-b', b);

  const left = S.kcal - t.kcal;
  $('kcalleft').textContent = Math.abs(r0(left));
  $('kcallabel').textContent = left >= 0 ? 'kcal left' : 'kcal over';
  $('ringarc').style.strokeDashoffset = 314.16 * (1 - Math.min(1, t.kcal / S.kcal));
  $('ringarc').setAttribute('stroke', left >= 0 ? 'var(--green)' : 'var(--orange)');
  const carbs = S.kcal * .45 / 4, fat = S.kcal * .3 / 9; // ponytail: fixed 45/30 split, make editable if anyone asks
  for (const [k, v, goal] of [['p', t.p, S.protein], ['c', t.c, carbs], ['f', t.f, fat]]) {
    $(k + 't').textContent = `${r0(v)} / ${r0(goal)} g`;
    $(k + 'b').style.width = Math.min(100, v / goal * 100) + '%';
  }

  const full = d.water >= L.WATER_MAX;
  $('waterbtn').disabled = full; $('waterbtn').textContent = full ? '💧 All 8 glasses' : '💧 Water +5';

  // Today: meals with a photo get a big photo card; the rest get a compact row.
  const log = $('log'); log.replaceChildren();
  for (const m of [...d.meals].sort((x, y) => x.t - y.t)) {
    const time = new Date(m.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const facts = el('div', { className: 'facts' },
      el('span', { className: 'pill kcal', textContent: `${r0(m.kcal)} kcal` }),
      el('span', { className: 'pill', textContent: `P ${r0(m.p)}g` }),
      el('span', { className: 'pill', textContent: `C ${r0(m.c)}g` }),
      el('span', { className: 'pill', textContent: `F ${r0(m.f)}g` }));
    const title = el('div', { className: 'meta' }, el('b', { textContent: m.name }), el('small', { textContent: `${m.type} · ${time}${m.ai ? ' · AI estimate' : ''}` }));
    let btn;
    if (m.photo) {
      const img = el('img', { className: 'mealimg', alt: `Photo of ${m.name}` });
      photoUrl(m.photo).then(u => { if (u) img.src = u; else img.replaceWith(el('div', { className: 'mealimg missing', textContent: 'Photo not on this phone' })); });
      btn = el('button', { type: 'button', className: 'photocard', ariaLabel: `Edit ${m.name}` }, img, el('div', { className: 'over' }, title, facts));
    } else {
      btn = el('button', { type: 'button', className: 'row', ariaLabel: `Edit ${m.name}` },
        el('div', { className: 'thumb', textContent: MEAL_EMOJI[m.type] || '🍽️' }), title, el('span', { className: 'k', textContent: `${r0(m.kcal)}` }));
    }
    btn.onclick = () => openEditor(m);
    log.append(el('li', {}, btn));
  }
  $('empty').hidden = d.meals.length > 0;

  // This week's plates: every meal photo from the last 7 days, newest first.
  const plates = [];
  for (let i = 0; i < 7; i++) for (const m of (S.days[L.addDays(today(), -i)]?.meals || [])) if (m.photo) plates.push(m);
  plates.sort((x, y) => y.t - x.t);
  $('platescard').hidden = plates.length < 2;
  $('plates').replaceChildren(...plates.map(m => {
    const img = el('img', { alt: m.name, loading: 'lazy' });
    photoUrl(m.photo).then(u => { if (u) img.src = u; });
    const b = el('button', { type: 'button', ariaLabel: `${m.name}, ${r0(m.kcal)} kcal` }, img, el('span', { textContent: `${r0(m.kcal)}` }));
    b.onclick = () => openEditor(m);
    return b;
  }));

  // Usuals: most-logged meals, re-logged in one tap (with their photo if they had one).
  const seen = {};
  for (const dd of Object.values(S.days)) for (const m of dd.meals) (seen[m.name] ||= { n: 0, m }).n++, (seen[m.name].m = m);
  const usual = Object.values(seen).sort((x, y) => y.n - x.n).slice(0, 8);
  $('usualcard').hidden = !usual.length;
  $('quick').replaceChildren(...usual.map(({ m }) => {
    const face = el('span', { className: 'qface', textContent: MEAL_EMOJI[m.type] || '🍽️' });
    if (m.photo) photoUrl(m.photo).then(u => { if (u) face.replaceWith(el('img', { className: 'qface', src: u, alt: '' })); });
    const b = el('button', { type: 'button' }, face, el('span', { textContent: `${m.name} · ${r0(m.kcal)}` }));
    b.onclick = () => earn(() => day().meals.push({ ...structuredClone(m), id: crypto.randomUUID(), t: Date.now(), type: defaultType() }));
    return b;
  }));

  // settings
  $('dressup').textContent = `👗 Dress up ${S.pet.name}`; $('goalsel').value = S.goal; $('kcalgoal').value = S.kcal; $('protgoal').value = S.protein;
  $('sound').checked = S.sound; $('apikey').value = apiKey();
}

// ---------- feedback ----------
let ac;
function tune(notes) {
  if (!S.sound) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    for (const [f, t] of notes) {
      const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + t;
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(.22, at + .02); g.gain.exponentialRampToValueAtTime(.0001, at + .35);
      o.start(at); o.stop(at + .4);
    }
  } catch {}
}
const DING = [[784, 0], [1175, .09]], FANFARE = [[523, 0], [659, .12], [784, .24], [1047, .36], [1319, .5]];
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = $('fx'), x = c.getContext('2d'), dpr = devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const colors = ['#58cc02', '#89e219', '#1cb0f6', '#ff4b4b', '#ffc800', '#ff9600', '#ce82ff', '#2b70c9'];
  const P = Array.from({ length: 140 }, () => ({ x: innerWidth / 2, y: innerHeight / 3, vx: (Math.random() - .5) * 15, vy: Math.random() * -15 - 4, r: Math.random() * 7 + 5, c: pick(colors), a: Math.random() * 6, round: Math.random() < .4 }));
  let f = 0;
  (function tick() {
    x.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of P) {
      p.vy += .42; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += .18;
      x.fillStyle = p.c; x.save(); x.translate(p.x, p.y); x.rotate(p.a);
      if (p.round) { x.beginPath(); x.arc(0, 0, p.r / 2.4, 0, 7); x.fill(); } else x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      x.restore();
    }
    if (++f < 120) requestAnimationFrame(tick); else x.clearRect(0, 0, innerWidth, innerHeight);
  })();
}
function earn(change) {
  const bx = L.dayXp(day(), S.protein), bs = L.streak(S.days, today()), bh = P.unlockedHats(totalXp()).length;
  change(); save();
  const newHats = P.HATS.filter(([id]) => P.unlockedHats(totalXp()).includes(id)).slice(bh);
  if (newHats.length) setTimeout(() => { toast(`New hat unlocked: ${newHats[0][1]}! Tap Dress up to try it.`); tune(FANFARE); confetti(); }, 700);
  const xp = L.dayXp(day(), S.protein), st = L.streak(S.days, today());
  const milestone = st > bs && [3, 7, 14, 30, 50, 100, 200, 365].includes(st);
  if ((bx < S.goal && xp >= S.goal) || milestone) { tune(FANFARE); confetti(); } else tune(DING);
  lastMood = null; render();
  const pet = $('petbox'); pet.classList.remove('bounce'); void pet.offsetWidth; pet.classList.add('bounce');
}

// ---------- meal editor ----------
let draft = null;
const blankItem = () => ({ name: '', portion: '', kcal: 0, p: 0, c: 0, f: 0 });
const sumDraft = () => draft.items.reduce((t, i) => ({ kcal: t.kcal + (+i.kcal || 0) * draft.mult, p: t.p + (+i.p || 0) * draft.mult, c: t.c + (+i.c || 0) * draft.mult, f: t.f + (+i.f || 0) * draft.mult }), { kcal: 0, p: 0, c: 0, f: 0 });

function renderDraft() {
  const s = sumDraft();
  $('mealsum').textContent = `${r0(s.kcal)} kcal · ${r0(s.p)} g protein`;
  document.querySelectorAll('#mealtype button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === draft.type));
  document.querySelectorAll('#mult button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.m === draft.mult));
}
function renderItems() {
  $('items').replaceChildren(...draft.items.map((it, i) => {
    const num = (k, label) => {
      const inp = el('input', { type: 'number', inputMode: 'decimal', min: 0, step: 'any', value: r0(it[k]) || '', placeholder: '0', ariaLabel: `${label} for ${it.name || 'item'}` });
      inp.oninput = () => { it[k] = +inp.value || 0; renderDraft(); };
      return el('label', {}, label, inp);
    };
    const name = el('input', { value: it.name, placeholder: 'Food', maxLength: 50, ariaLabel: 'Food name' });
    name.oninput = () => { it.name = name.value; };
    const rm = el('button', { type: 'button', className: 'x', textContent: '✕', ariaLabel: `Remove ${it.name || 'item'}` });
    rm.onclick = () => { draft.items.splice(i, 1); renderItems(); renderDraft(); };
    return el('div', { className: 'item' },
      el('div', { className: 'row1' }, name, rm),
      it.portion ? el('small', { textContent: it.portion }) : '',
      el('div', { className: 'row2' }, num('kcal', 'kcal'), num('p', 'Protein g'), num('c', 'Carbs g'), num('f', 'Fat g')));
  }));
}

function showPhoto(url) {
  $('mealphoto').src = url || ''; $('photohero').hidden = !url; $('nophoto').hidden = !!url;
}
function openEditor(meal) {
  $('mealerr').hidden = true; $('sniff').hidden = true; $('ainote').hidden = true; $('conf').hidden = true;
  $('mealsave').disabled = false; showPhoto(null);
  if (meal) {
    draft = { ...structuredClone(meal), items: meal.items?.length ? structuredClone(meal.items) : [{ ...blankItem(), name: meal.name, kcal: meal.kcal, p: meal.p, c: meal.c, f: meal.f }], mult: meal.mult || 1, editing: meal };
    if (meal.photo) photoUrl(meal.photo).then(u => { if (u && draft?.id === meal.id) showPhoto(u); });
  } else {
    draft = { id: crypto.randomUUID(), name: '', type: defaultType(), items: [blankItem()], mult: 1, photo: null };
  }
  $('mealtitle').textContent = meal ? 'Edit meal' : 'New meal';
  $('mealsave').textContent = meal ? 'Save changes' : 'Save meal · +10 XP';
  $('mealdelete').hidden = !meal;
  $('mealname').value = draft.name;
  renderItems(); renderDraft();
  if (!$('meal').open) $('meal').showModal();
}

async function shrink(file, max, q) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = el('canvas', { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', q));
}
const toBase64 = blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(blob); });
const isBlank = () => !draft.items.some(i => i.kcal || i.p || i.c || i.f);

// The photo you take is the meal's photo: kept sharp (1080 px) and shown big everywhere.
function attachPhoto(file) {
  const d = draft;
  d.photoReady = shrink(file, 1080, .86).then(keep => {
    d.photoBlob = keep;
    if (draft === d) showPhoto(URL.createObjectURL(keep));
  });
  if (isBlank()) estimate(file);
}

async function estimate(file) {
  const key = apiKey();
  if (!key) {
    $('ainote').textContent = 'Add your AI key in Settings and photos will be estimated for you. For now, type it in.';
    $('ainote').hidden = false; return;
  }
  const draftId = draft.id;
  drawPet($('sniffpet'), 'hungry');
  $('sniffmsg').textContent = `${S.pet.name} is sniffing your plate…`;
  $('sniff').hidden = false; $('mealerr').hidden = true; $('mealsave').disabled = true;
  try {
    const { estimateMeal } = await import('./ai.js');
    const big = await shrink(file, 1024, .8);
    const est = await estimateMeal({ apiKey: key, jpegBase64: await toBase64(big), hint: $('mealname').value.trim() });
    if (draft?.id !== draftId) return; // sheet was closed or reopened meanwhile
    if (!est.items.length) throw new Error(est.note || "That doesn't look like food. Enter it by hand.");
    if (!$('mealname').value.trim()) { $('mealname').value = est.meal_name; draft.name = est.meal_name; }
    draft.items = est.items.map(i => ({ name: i.name, portion: i.portion, kcal: i.kcal, p: i.protein_g, c: i.carbs_g, f: i.fat_g }));
    draft.ai = true; draft.mult = 1;
    $('conf').textContent = `${est.confidence} confidence`; $('conf').hidden = false;
    $('ainote').textContent = (est.note ? est.note + ' ' : '') + 'Tap any number to fix it.'; $('ainote').hidden = false;
    renderItems(); renderDraft();
  } catch (e) {
    if (draft?.id !== draftId) return;
    $('mealerr').textContent = e.message || "The estimate didn't work. Enter it by hand."; $('mealerr').hidden = false;
  } finally {
    if (draft?.id === draftId) { $('sniff').hidden = true; $('mealsave').disabled = false; }
  }
}

// A photo can be shared by re-logged "usual" meals, so only delete it when nothing uses it.
const dropPhotoIfUnused = id => { if (id && !Object.values(S.days).some(dd => dd.meals.some(m => m.photo === id))) delPhoto(id); };

$('mealform').onsubmit = async e => {
  e.preventDefault();
  const name = $('mealname').value.trim();
  if (!name) { $('mealname').focus(); return; }
  if (draft.photoReady) { $('mealsave').disabled = true; await draft.photoReady.catch(() => {}); $('mealsave').disabled = false; }
  const items = draft.items.filter(i => i.name.trim() || i.kcal || i.p || i.c || i.f);
  const s = sumDraft();
  const meal = { id: draft.id, name, type: draft.type, t: draft.t || Date.now(), items, mult: draft.mult, kcal: s.kcal, p: s.p, c: s.c, f: s.f, photo: draft.photo || null, ai: !!draft.ai };
  if (draft.photoBlob) {
    const pid = crypto.randomUUID();
    try { await putPhoto(pid, draft.photoBlob); meal.photo = pid; } catch { $('mealerr').textContent = "Couldn't save the photo on this phone (storage full?)."; $('mealerr').hidden = false; return; }
  }
  const ed = draft.editing;
  $('meal').close(); draft = null;
  if (ed) { // edits don't change XP; replace in whichever day it lives
    for (const dd of Object.values(S.days)) { const i = dd.meals.findIndex(m => m.id === ed.id); if (i >= 0) dd.meals[i] = meal; }
    save(); if (ed.photo !== meal.photo) dropPhotoIfUnused(ed.photo); render();
  } else earn(() => day().meals.push(meal));
};
$('mealdelete').onclick = () => {
  const ed = draft.editing;
  for (const dd of Object.values(S.days)) dd.meals = dd.meals.filter(m => m.id !== ed.id);
  $('meal').close(); draft = null; save(); dropPhotoIfUnused(ed.photo); lastMood = null; render();
};
$('mealclose').onclick = () => { $('meal').close(); draft = null; };
$('meal').addEventListener('cancel', () => { draft = null; });
$('mealname').oninput = () => { draft.name = $('mealname').value; };
$('mealtype').onclick = e => { if (e.target.dataset.t) { draft.type = e.target.dataset.t; renderDraft(); } };
$('mult').onclick = e => { if (e.target.dataset.m) { draft.mult = +e.target.dataset.m; renderDraft(); } };
$('additem').onclick = () => { draft.items.push(blankItem()); renderItems(); renderDraft(); $('items').lastChild.querySelector('input').focus(); };
$('retake').onclick = $('addphoto').onclick = () => $('camera').click();
$('pickphoto').onclick = () => $('library').click();

// ---------- main actions ----------
$('snap').onclick = () => $('camera').click();
const onPhoto = e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (!$('meal').open) openEditor(null); attachPhoto(f); };
$('camera').onchange = $('library').onchange = onPhoto;
$('typeit').onclick = () => { openEditor(null); setTimeout(() => $('mealname').focus(), 50); };
$('waterbtn').onclick = () => earn(() => { day().water++; });

// ---------- settings ----------
$('goalsel').onchange = e => { S.goal = +e.target.value; save(); lastMood = null; render(); };
const clampSet = (k, lo, hi) => e => { const v = +e.target.value; if (v >= lo && v <= hi) { S[k] = v; save(); lastMood = null; } render(); };
$('kcalgoal').onchange = clampSet('kcal', 800, 6000);
$('protgoal').onchange = clampSet('protein', 20, 400);
$('sound').onchange = e => { S.sound = e.target.checked; save(); };
$('apikey').onchange = e => { try { localStorage.setItem(APIKEY, e.target.value.trim()); } catch {} };

$('export').onclick = () => {
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })), download: `munch-backup-${today()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  $('backupnote').textContent = 'Backup saved. Keep it in Files or iCloud Drive.';
};
$('importbtn').onclick = () => $('importfile').click();
$('importfile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || typeof data.days !== 'object') throw new Error();
    setJSON(pkey(PR.last), data); S = load(); lastMood = null; render();
    $('backupnote').textContent = 'Backup restored.';
  } catch { $('backupnote').textContent = "That file isn't a Munch backup. Pick the .json file you saved."; }
};

// ---------- wardrobe (also the first-run setup) ----------
function swatches(box, table, current, onPick, label) {
  box.replaceChildren(...Object.entries(table).map(([k, hex]) => {
    const b = el('button', { type: 'button', className: 'sw', ariaLabel: `${k} ${label}` }); b.style.background = hex;
    b.setAttribute('aria-pressed', k === current); b.onclick = () => onPick(k);
    return b;
  }));
}
function openWardrobe(first) {
  const look = { ...S.pet };
  const xp = totalXp(), open = P.unlockedHats(xp);
  const draw = () => {
    drawPet($('wardpet'), 'happy', look);
    swatches($('wcoats'), P.COATS, look.coat, k => { look.coat = k; draw(); }, 'coat');
    swatches($('wsweaters'), P.SWEATERS, look.sweater, k => { look.sweater = k; draw(); }, 'sweater');
    swatches($('wrooms'), Object.fromEntries(Object.entries(ROOMS).map(([k, [c]]) => [k, c])), look.room, k => { look.room = k; draw(); }, 'room');
    $('wardstage').style.background = `radial-gradient(120% 90% at 50% 100%, ${ROOMS[look.room][0]}, ${ROOMS[look.room][1]})`;
    $('whats').replaceChildren(...P.HATS.map(([id, name, need]) => {
      const locked = !open.includes(id);
      const b = el('button', { type: 'button', className: 'hatbtn', disabled: locked, ariaLabel: locked ? `${name}, unlocks at ${need} XP` : name },
        id === 'none' ? el('span', { className: 'nohat', textContent: '🚫' }) : el('img', { src: `art/hat-${id}.png`, alt: '', onerror() { this.replaceWith(el('span', { className: 'nohat', textContent: '🎩' })); } }),
        el('small', { textContent: locked ? `🔒 ${need} XP` : name }));
      b.setAttribute('aria-pressed', id === look.hat);
      b.onclick = () => { look.hat = id; draw(); };
      return b;
    }));
  };
  $('wardtitle').textContent = first ? 'Meet your new food buddy' : `Dress up ${S.pet.name}`;
  $('wardintro').hidden = !first;
  $('wardxp').textContent = `${xp} XP earned · more hats unlock as you log`;
  $('wname').value = S.onboarded ? S.pet.name : '';
  $('wowner').value = S.owner || '';
  $('wardsave').textContent = first ? "Let's eat" : 'Save look';
  $('wardclose').hidden = first && PR.list.length === 1;
  draw();
  $('wardform').onsubmit = e => {
    e.preventDefault();
    const owner = $('wowner').value.trim(), name = $('wname').value.trim();
    if (!owner) { $('wowner').focus(); return; }
    if (!name) { $('wname').focus(); return; }
    S.owner = owner; S.pet = { ...look, name }; if (first) S.onboarded = true; save();
    $('wardrobe').close(); lastMood = null; render();
    const pet = $('petbox'); pet.classList.remove('bounce'); void pet.offsetWidth; pet.classList.add('bounce');
    if (first) { tune(FANFARE); confetti(); } else tune(DING);
  };
  $('wardrobe').oncancel = e => { e.preventDefault(); if (!$('wardclose').hidden) $('wardclose').click(); };
  $('wardrobe').showModal();
}
$('dressup').onclick = () => openWardrobe(false);

// ---------- who's eating? ----------
function switchTo(id) {
  PR.last = id; setJSON(PROFILES, PR);
  S = load(id); lastMood = null; render();
  if (!S.onboarded || !S.owner) openWardrobe(true);

}
function openWho() {
  $('wholist').replaceChildren(...PR.list.map(id => {
    const p = id === PR.last ? S : load(id);
    const box = petBox(); drawPet(box, 'happy', p.pet);
    const b = el('button', { type: 'button', className: 'whorow' }, box,
      el('span', {}, el('b', { textContent: p.owner || 'New person' }), el('small', { textContent: `${p.pet.name} · 🔥 ${L.streak(p.days, today())}` })),
      id === PR.last ? el('span', { className: 'here', textContent: 'Using now' }) : '');
    b.onclick = () => { $('whosheet').close(); if (id !== PR.last) { switchTo(id); toast(`Hi ${load(id).owner || 'there'}! 👋`); } };
    return b;
  }));
  $('whosheet').showModal();
}
$('who').onclick = openWho;
$('whoclose').onclick = () => $('whosheet').close();
$('addperson').onclick = () => {
  const id = 'p' + Date.now().toString(36);
  PR.prev = PR.last; PR.list.push(id); $('whosheet').close(); switchTo(id);
};
$('wardclose').onclick = () => {
  $('wardrobe').close();
  if (!S.onboarded) { // backed out of adding a new person: forget them
    const gone = PR.last; PR.list = PR.list.filter(id => id !== gone);
    try { localStorage.removeItem(pkey(gone)); } catch {}
    switchTo(PR.list.includes(PR.prev) ? PR.prev : PR.list[0]);
  }
};

document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastMood = null; render(); } });
render();
if (!S.onboarded || !S.owner) openWardrobe(true);

// In Safari (not opened from the Home Screen) show how to install, since only the installed app hides the address bar.
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
let hideTip = false; try { hideTip = !!sessionStorage.getItem('munch-hidetip'); } catch {}
$('installtip').hidden = standalone || hideTip;
$('tipclose').onclick = () => { $('installtip').hidden = true; try { sessionStorage.setItem('munch-hidetip', '1'); } catch {} };
navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear saved data
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
