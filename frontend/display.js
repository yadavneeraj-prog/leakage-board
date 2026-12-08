// Display: display.html?shop=Assembly — no sign-in, read-only, refreshes itself
{
const P = new URLSearchParams(location.search);
let B = null, days = [], shop = P.get('shop') || '', idx = 0, timer = null, paused = false, slides = [], lastDay = ymd(new Date());
$('#plant').textContent = CONFIG.PLANT;
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const secs = () => +(ls('abl-secs') || B?.set.slide_seconds || 10);
const brz = id => B.brazers.find(b => String(b.id) === String(id));
const tName = id => B.types.find(t => String(t.id) === String(id))?.name || '';
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o.length ? o : [[]]; };
// Last day = yesterday. If yesterday was a Sunday holiday with nothing saved, the last day is Saturday.
let LAST = null;
const lastDate = () => new Date(LAST || Date.now() - 864e5);
async function findLast() {
  const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(12, 0, 0, 0);
  if (y.getDay() === 0 && B.set.sunday_off !== false) {
    let sundayEntry = null; try { sundayEntry = await api(`/api/day?shop=${encodeURIComponent(shop)}&day=${ymd(y)}`); } catch (e) {}
    if (!sundayEntry) y.setDate(y.getDate() - 1);
  }
  LAST = y.getTime();
}
const perf = n => n === 0 ? ['p0', 'Excellent'] : n === 1 ? ['p1', 'Good'] : ['p2', 'Poor'];

async function refresh() {
  try {
    B = await loadBase();
    if (!B.shops.includes(shop)) shop = B.shops[0] || '';
    await findLast(); const r = monthRange(lastDate());
    days = await api(`/api/days?shop=${encodeURIComponent(shop)}&from=${r.from}&to=${r.to}`);
    $('#err').hidden = true;
  } catch (e) { console.error(e); $('#err').hidden = false; if (!B) { $('#stage').innerHTML = '<div class="empty" style="height:100%">Waking up the server… (can take up to a minute)</div>'; return setTimeout(refresh, 10000); } }
  $('#dShop').innerHTML = B.shops.map(s => `<option ${s === shop ? 'selected' : ''}>${esc(s)}</option>`).join('');
  build();
}

function monthData() {
  const now = lastDate(), r = monthRange(now), Bz = B.brazers.filter(b => b.shop === shop);
  const pIds = B.types.filter(t => t.shiftwise).map(t => String(t.id)), pTot = Array(r.days + 1).fill(0);
  const grid = new Map(Bz.map(b => [String(b.id), Array(r.days + 1).fill(0)])), dayTot = Array(r.days + 1).fill(0), cat = new Map(B.types.map(t => [String(t.id), 0]));
  for (const d of days) { const n = +d.day.slice(8); dayTot[n] += d.total; pTot[n] += pIds.reduce((a, k) => a + (+d.types[k] || 0), 0);
    for (const t of B.types) cat.set(String(t.id), cat.get(String(t.id)) + (+d.types[t.id] || 0));
    for (const it of d.items) if (grid.has(String(it.brazer_id))) grid.get(String(it.brazer_id))[n] += (+it.count || 1); }
  return { now, ...r, Bz, grid, dayTot, cat, total: dayTot.reduce((a, b) => a + b, 0), pTot, pTotal: pTot.reduce((a, b) => a + b, 0), today: now.getDate() };
}

function build() {
  if (!B) return;
  const D = monthData(), M = MON[D.m], out = [], mx = Math.max(1, ...B.types.map(t => D.cat.get(String(t.id)) || 0));
  const tr = days.find(d => d.day === ymd(D.now));   // D.now is the last day
  // 1 — month total, today, day/night, type boxes
  out.push(`<section class="sl s1"><div class="s1g"><div class="s1l"><h2>${M} Month Total Leakage</h2>
   <div class="boxes" style="--n:${B.types.length}">${B.types.map(t => { const n = D.cat.get(String(t.id)) || 0, p = D.total ? Math.round(n / D.total * 100) : 0; return `<div class="box"><span>${esc(t.name)}</span><b>${n}</b><i style="--w:${Math.round(n / mx * 100)}%"></i><small>${p}% of this month's leakage</small></div>`; }).join('')}
   <p class="tdl">Last day</p>${B.types.map(t => `<div class="box td2"><span>${esc(t.name)}</span><b>${tr ? (+tr.types[t.id] || 0) : 0}</b></div>`).join('')}</div></div>
   <div class="s1r"><div class="tot"><span>Total leakage</span><b>${D.total}</b></div><div class="tot"><span>Last day leakage</span><b>${tr ? tr.total : 0}</b></div>
   <div class="sh"><div class="tot sm"><span>Day shift</span><b>${tr ? tr.p_day : 0}</b></div><div class="tot sm"><span>Night shift</span><b>${tr ? (tr.night_on ? tr.p_night : 'Off') : 0}</b></div></div></div></div></section>`);
  // 2 — brazer × date report
  const dh = Array.from({ length: D.days }, (_, i) => `<th class="${i + 1 === D.today ? 'td' : ''}">${i + 1}</th>`).join('');
  chunk(D.Bz, 14).forEach((part, pi, all) => out.push(`<section class="sl s2"><h3>${M} ${D.y} — brazer-wise process leakage${all.length > 1 ? ` (${pi + 1}/${all.length})` : ''}</h3><table class="xl"><thead><tr><th class="sr">Sr</th><th class="nm">Brazer name</th>${dh}<th class="tt">Total</th></tr></thead><tbody>${part.map((b, i) => { const g = D.grid.get(String(b.id)), t = g.reduce((a, c) => a + c, 0);
    return `<tr><td>${pi * 14 + i + 1}</td><td class="nm">${esc(b.name)}</td>${g.slice(1).map((v, d) => `<td class="${v ? 'hit' : ''} ${d + 1 > D.today ? 'fu' : ''} ${d + 1 === D.today ? 'td' : ''}">${v || ''}</td>`).join('')}<td class="tt">${t}</td></tr>`; }).join('')}</tbody>
    <tfoot><tr><td></td><td class="nm">Process total</td>${D.pTot.slice(1).map((v, d) => `<td class="${d + 1 === D.today ? 'td' : ''}">${d + 1 > D.today ? '' : v}</td>`).join('')}<td class="tt">${D.pTotal}</td></tr></tfoot></table></section>`));
  // 3 — performance
  const ranked = D.Bz.map(b => ({ b, t: D.grid.get(String(b.id)).reduce((a, c) => a + c, 0) })).sort((a, b) => b.t - a.t || a.b.name.localeCompare(b.b.name));
  chunk(ranked, 6).forEach((part, pi, all) => out.push(`<section class="sl"><h3>Brazer performance — ${M} ${D.y}${all.length > 1 ? ` (${pi + 1}/${all.length})` : ''}</h3><table class="pf"><thead><tr><th>Sr</th><th>Brazer name</th><th style="text-align:right">Total leakage</th><th>Performance</th><th>Photo</th></tr></thead><tbody>${part.map((r, i) => { const [c, l] = perf(r.t);
    return `<tr><td>${pi * 6 + i + 1}</td><td>${esc(r.b.name)}</td><td class="n">${r.t}</td><td><span class="pb ${c}">${r.t} · ${l}</span></td><td>${pic(r.b.photo_url)}</td></tr>`; }).join('')}</tbody></table></section>`));
  // 4 — today's photos
  const TI = tr ? tr.items : [], per = new Map(), dl = D.now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  for (const it of TI) per.set(String(it.brazer_id), (per.get(String(it.brazer_id)) || 0) + (+it.count || 1));
  chunk(TI, 4).forEach((part, pi, all) => out.push(`<section class="sl"><div class="s4h"><span class="dt">${esc(dl)}${all.length > 1 ? ` <small style="font-size:.5em;color:var(--dmut)">(${pi + 1}/${all.length})</small>` : ''}</span></div>${part.length ? `<div class="lk">${part.map(it => { const b = brz(it.brazer_id);
    return `<figure><div class="pair"><div class="col">${pic(it.bphoto_url || b?.photo_url)}<b>${esc(b?.name || '—')}</b><small>Last day leakage: ${it.brazer_id ? per.get(String(it.brazer_id)) : (+it.count || 1)}</small></div><div class="col">${pic(it.photo_url, 'w')}<span>${esc(tName(it.type_id) || 'Process leakage')}${it.shift ? ` · ${esc(it.shift)} shift` : ''}${it.remark ? ' — ' + esc(it.remark) : ''}</span></div></div></figure>`; }).join('')}</div>` : `<div class="empty">${tr ? 'No process leakage photos for the last day' : "Last day's entry not filled yet"}</div>`}</section>`));
  $('#stage').innerHTML = out.join(''); slides = $$('#stage .sl'); idx %= slides.length;
  $('#dots').innerHTML = slides.map(() => '<i></i>').join(''); show(false); clock();
  if (!timer && !paused) run();
}
function show(restart = true) { slides.forEach((s, i) => s.classList.toggle('on', i === idx)); $$('#dots i').forEach((d, i) => d.classList.toggle('on', i === idx)); if (restart) run(); }
function run() { clearTimeout(timer); timer = null; const bar = $('#bar'); bar.style.transition = 'none'; bar.style.width = '0'; if (paused || !slides.length) return; void bar.offsetWidth;
  bar.style.transition = `width ${secs()}s linear`; bar.style.width = '100%'; timer = setTimeout(() => { idx = (idx + 1) % slides.length; show(); }, secs() * 1000); }
function clock() { $('#clk').textContent = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); $('#sVal').textContent = secs() + ' s'; }
function theme(t) { if (t) ls('abl-theme', t); t = ls('abl-theme') || 'copper'; $('#disp').dataset.th = t; $$('#thm button').forEach(b => b.classList.toggle('on', b.dataset.th === t)); }

$('#dNext').onclick = () => { idx = (idx + 1) % slides.length; show(); };
$('#dPrev').onclick = () => { idx = (idx - 1 + slides.length) % slides.length; show(); };
$('#dPause').onclick = () => { paused = !paused; $('#dPause').textContent = paused ? 'Play' : 'Pause'; run(); };
$('#dFull').onclick = () => { const p = document.documentElement.requestFullscreen?.(); p && p.catch(() => toast('Full screen not allowed')); };
$('#sMinus').onclick = () => { ls('abl-secs', Math.max(3, secs() - 1)); clock(); run(); };
$('#sPlus').onclick = () => { ls('abl-secs', Math.min(120, secs() + 1)); clock(); run(); };
$('#thm').onclick = e => { const b = e.target.closest('[data-th]'); if (b) theme(b.dataset.th); };
$('#dShop').onchange = e => { shop = e.target.value; idx = 0; history.replaceState(null, '', '?shop=' + encodeURIComponent(shop)); refresh(); };
document.addEventListener('keydown', e => { if (e.key === 'ArrowRight') $('#dNext').click(); if (e.key === 'ArrowLeft') $('#dPrev').click(); if (e.key === ' ') $('#dPause').click(); });
// hide the top bar after 5 s without mouse movement (clean TV view)
let idleT; const wake = () => { $('#disp').classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => $('#disp').classList.add('idle'), 5000); };
['mousemove', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, wake)); wake();

theme(); refresh();
// live: every 15 s ask the server if anything changed (tiny request); reload only when it did
let rev = null;
setInterval(async () => { try { const v = (await api('/api/version')).rev; if (rev !== null && v !== rev) refresh(); rev = v; $('#err').hidden = true; } catch (e) { $('#err').hidden = false; } }, 15000);
setInterval(refresh, 10 * 60 * 1000);                      // safety net
setInterval(() => { clock(); const d = ymd(new Date()); if (d !== lastDay) { lastDay = d; refresh(); } }, 30000); // new day / new month
}
