// Phone app: sign-in, daily entry, saved days, brazers (single + bulk photos), settings
{
let started = false, B = null, user = null, shop = localStorage.getItem('abl-shop') || '', W = null, cdT = null;
$$('.plant').forEach(e => e.textContent = CONFIG.PLANT);
const busy = on => $('#busy').hidden = !on;
const types = () => B.types, SW = () => B.types.filter(t => t.shiftwise);
const tName = id => B.types.find(t => String(t.id) === String(id))?.name || '—';
const brz = id => B.brazers.find(b => String(b.id) === String(id));
const shopBrazers = () => B.brazers.filter(b => b.shop === shop);
const yday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return ymd(d); };
const sunOff = () => B?.set?.sunday_off !== false;
const sunYday = () => new Date(Date.now() - 864e5).getDay() === 0;                 // yesterday was Sunday
const sat = () => { const d = new Date(); d.setDate(d.getDate() - 2); return ymd(d); };
const lastWork = () => sunYday() && sunOff() ? sat() : yday();                     // default date for the entry
const fail = e => { console.error(e); toast(e?.message || 'Something went wrong'); busy(false); };

/* ---------- photos: shrink on the phone, then upload to Supabase Storage ---------- */
function shrink(file, max = 1280) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { const sc = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error('Could not read photo')), 'image/jpeg', .8); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('Could not read photo: ' + file.name)); };
    im.src = u;
  });
}
async function upload(file) {
  const fd = new FormData(); fd.append('file', await shrink(file), 'photo.jpg');
  return (await api('/api/photo', { method: 'POST', form: fd })).url;
}

/* ---------- dialog ---------- */
function dlg({ title, fields = [], ok = 'Save', danger = false, text = '' }) {
  return new Promise(res => {
    const d = $('#dlg');
    d.innerHTML = `<form class="dc"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${fields.map(f => `<label>${f.type === 'check' ? `<input type="checkbox" name="${f.k}" ${f.value ? 'checked' : ''}>` : ''}${esc(f.label)}${f.type === 'file' ? `<input type="file" name="${f.k}" accept="image/*">` : f.type === 'check' ? '' : `<input name="${f.k}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.req ? 'required' : ''}>`}</label>`).join('')}<div class="bt"><button type="button" class="btn ghost" data-x>Cancel</button><button class="btn ${danger ? 'danger' : ''}">${esc(ok)}</button></div></form>`;
    d.hidden = false; const fm = d.querySelector('form'); (fm.querySelector('input:not([type=checkbox])') || fm.querySelector('.btn:last-child')).focus();
    d.querySelector('[data-x]').onclick = () => { d.hidden = true; res(null); };
    fm.onsubmit = e => { e.preventDefault(); const o = {}; for (const f of fields) { const el = fm.elements[f.k]; o[f.k] = f.type === 'check' ? el.checked : f.type === 'file' ? (el.files[0] || null) : el.value.trim(); } d.hidden = true; res(o); };
  });
}

/* ---------- auth ---------- */
let mode = 'in';
$$('.seg button').forEach(b => b.onclick = () => { mode = b.dataset.mode; $$('.seg button').forEach(x => x.classList.toggle('on', x === b)); $('#nameRow').hidden = mode !== 'up'; $('#aGo').textContent = mode === 'up' ? 'Create account' : 'Sign in'; $('#aMsg').textContent = ''; });
$('#authForm').onsubmit = async e => {
  e.preventDefault(); const email = $('#aEmail').value.trim(), password = $('#aPass').value;
  if (password.length < 6) return $('#aMsg').textContent = 'Password needs at least 6 characters.';
  $('#aGo').disabled = true; $('#aMsg').textContent = mode === 'up' ? 'Creating account…' : 'Signing in…';
  try { signedIn(await api(mode === 'up' ? '/auth/signup' : '/auth/login', { method: 'POST', body: { email, password, name: $('#aName').value.trim() } })); $('#aMsg').textContent = ''; }
  catch (err) { $('#aMsg').textContent = err.message; }
  $('#aGo').disabled = false;
};
$('#forgot').onclick = async () => {
  const email = $('#aEmail').value.trim(); if (!email) return $('#aMsg').textContent = 'Type your email above first.';
  try { await api('/auth/forgot', { method: 'POST', body: { email } }); $('#aMsg').textContent = 'If that email has an account, a reset link was sent.'; } catch (err) { $('#aMsg').textContent = err.message; }
};
function signedIn(r) { localStorage.setItem('abl-token', r.token); localStorage.setItem('abl-user', JSON.stringify(r.user)); user = r.user; start(); }
function signedOut() { localStorage.removeItem('abl-token'); localStorage.removeItem('abl-user'); location.reload(); }
$('#logout').onclick = signedOut;
addEventListener('signedout', () => { toast('Please sign in again'); setTimeout(() => location.reload(), 1200); });
(async () => {
  const m = location.hash.match(/^#reset=([a-f0-9]+)$/);
  if (m) { history.replaceState(null, '', location.pathname); $('#login').hidden = false;
    const v = await dlg({ title: 'Set a new password', fields: [{ k: 'p', label: 'New password (6+ characters)', type: 'password', req: 1 }] });
    if (v?.p) { try { signedIn(await api('/auth/reset', { method: 'POST', body: { token: m[1], password: v.p } })); toast('Password changed'); return; } catch (err) { $('#aMsg').textContent = err.message; } } }
  try { user = JSON.parse(localStorage.getItem('abl-user')); } catch (e) {}
  if (token() && user) start(); else $('#login').hidden = false;
})();

async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  if (started) return; started = true;
  $('#who').textContent = user.name || user.email;
  $('#tab-log').innerHTML = '<h2>Loading…</h2><p class="mut">Connecting to the server.</p>';
  await reload(); resetW(); drawW();
}
async function reload() {
  for (let n = 1; ; n++) {
    try { B = await loadBase(); break; }
    catch (e) {
      if (!token()) return;   // signed out meanwhile
      $('#tab-log').innerHTML = `<h2>Connecting to the server…</h2><p class="note">The free Render server sleeps when nobody uses it and takes up to a minute to wake up. Trying again automatically (attempt ${n}).</p><p class="mut" style="margin:0">${esc(e.message)}</p><button class="btn ghost" id="retryNow" style="justify-self:start">Try now</button>`;
      showTab('log');
      await new Promise(r => { const t = setTimeout(r, 6000); $('#retryNow').onclick = () => { clearTimeout(t); r(); }; });
    }
  }
  if (!B.shops.includes(shop)) shop = B.shops[0] || '';
  $('#shop').innerHTML = B.shops.map(s => `<option ${s === shop ? 'selected' : ''}>${esc(s)}</option>`).join('');
  drawRec(); drawBrz(); drawSet();
}

/* ---------- tabs + shop menu ---------- */
$$('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
function showTab(t) { if (t === 'log' && W && W.step === 'done' && $('#tab-log').hidden) { clearInterval(cdT); resetW(); drawW(); } $$('.tabs button').forEach(x => x.classList.toggle('on', x.dataset.tab === t)); ['log', 'rec', 'brz', 'set'].forEach(k => $('#tab-' + k).hidden = k !== t); }
$('#shop').onchange = e => { shop = e.target.value; localStorage.setItem('abl-shop', shop); clearInterval(cdT); resetW(); drawW(); drawRec(); drawBrz(); drawSet(); };
const menu = $('#menu'); let menuFor = null;
document.addEventListener('click', e => {
  const kb = e.target.closest('[data-kebab]');
  if (kb) { e.preventDefault(); menuFor = kb.dataset.kebab; const r = kb.getBoundingClientRect(); menu.style.top = (r.bottom + scrollY + 4) + 'px'; menu.style.left = Math.max(8, r.right - 150 + scrollX) + 'px'; menu.hidden = false; return; }
  const it = e.target.closest('#menu button'); menu.hidden = true; if (it && menuFor === 'shop') shopAct(it.dataset.k);
});
async function shopAct(k) {
  try {
    if (k === 'add') { const v = await dlg({ title: 'Add shop', fields: [{ k: 'n', label: 'Shop name', req: 1 }] }); if (!v?.n) return; await api('/api/shops', { method: 'POST', body: { name: v.n } }); shop = v.n; }
    if (k === 'edit') { const old = shop, v = await dlg({ title: 'Rename shop', fields: [{ k: 'n', label: 'Shop name', value: old, req: 1 }] }); if (!v?.n || v.n === old) return; busy(true);
      await api('/api/shops', { method: 'PATCH', body: { old, name: v.n } }); shop = v.n; }
    if (k === 'del') { if (B.shops.length < 2) return toast('Keep at least one shop'); const v = await dlg({ title: `Delete ${shop}?`, text: 'Its brazers and all saved days are deleted too. This cannot be undone.', ok: 'Delete', danger: true }); if (!v) return; busy(true);
      await api('/api/shops/' + encodeURIComponent(shop), { method: 'DELETE' }); shop = ''; }
    localStorage.setItem('abl-shop', shop); await reload(); resetW(); drawW(); busy(false);
  } catch (e) { fail(e); }
}

/* ---------- daily entry: total → split by type → process day/night → photos → save ---------- */
const tSum = () => types().reduce((a, t) => a + (+W.types[t.id] || 0), 0);
const pTot = () => SW().reduce((a, t) => a + (+W.types[t.id] || 0), 0);
const pName = () => SW().map(t => t.name).join(' + ') || 'Process leakage';
const splitTxt = (s, t) => s === t ? 'All split' : `${s} of ${t} split — ${s < t ? t - s + ' left' : s - t + ' too many'}`;
const newRow = () => ({ brazer_id: '', count: 1, shift: 'Day', remark: '', photo_url: null, bphoto_url: null, type_id: SW()[0]?.id ?? null });
function resetW(date) { W = { step: 1, date: date || lastWork(), total: 0, types: {}, p_day: 0, p_night: 0, night_on: true, items: [], existing: false }; }
async function loadDay(date) {
  resetW(date); busy(true);
  try { const ex = await api(`/api/day?shop=${encodeURIComponent(shop)}&day=${date}`);
    if (ex) W = { step: 1, date, total: ex.total, types: { ...ex.types }, p_day: ex.p_day, p_night: ex.p_night, night_on: ex.night_on, items: ex.items.map(i => ({ ...i })), existing: true };
  } catch (e) { fail(e); }
  busy(false); drawW();
}
const head = (n, t) => `<div class="steps">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div><p class="stp">Step ${n} of 5 · ${t} · ${esc(shop)} shop</p>`;
function drawW() {
  const el = $('#tab-log'); if (!B) return;
  if (W.step === 'done') {
    el.innerHTML = `<h2>Saved</h2><div class="sum"><span>${esc(nice(W.date))} · ${esc(shop)} shop</span><b>${W.total}</b></div>
    <label>Display link<div style="display:flex;gap:6px"><input id="lnk" readonly value="${esc(displayLink(shop))}"><button type="button" class="btn" data-copy="${esc(displayLink(shop))}">Copy</button></div></label>
    <p class="note ${W.mail === 'sent' ? 'ok' : ''}" id="mailSt">${W.mail === 'sent' ? 'Link emailed to the report address.' : W.mail === 'off' ? 'Email is not set up on the server yet (see README).' : 'Email not sent: ' + esc(W.mail)}</p>
    <p class="note" id="cd">Slideshow opens in 3 seconds… <button type="button" class="link" id="cdx">Cancel</button></p>
    <div class="nav"><button type="button" class="btn ghost" id="newE">New entry</button><a class="btn" style="display:grid;place-items:center;text-decoration:none" href="${esc(displayLink(shop))}" id="play">Play slideshow</a></div>`; return;
  }
  if (W.step === 1) el.innerHTML = `${head(1, 'Total')}<h2>Daily leakage entry</h2>
    <label>Date (last day)<input type="date" id="wDate" value="${esc(W.date)}" max="${yday()}"></label>
    ${sunYday() && (W.date === yday() || W.date === sat()) ? `<div style="display:grid;gap:6px"><b style="font-size:15px">Yesterday was Sunday. Was it a working day?</b><div class="seg2"><button type="button" data-sun="0" class="${W.date === sat() ? 'on' : ''}">Holiday — fill Saturday</button><button type="button" data-sun="1" class="${W.date === yday() ? 'on' : ''}">Working — fill Sunday</button></div></div>` : ''}
    ${W.existing ? '<p class="note">This date is already saved. Saving again updates only this day.</p>' : ''}
    <label>Total leakage on this day?<input type="number" id="wTotal" min="0" inputmode="numeric" value="${W.total}" style="font-size:28px;font-weight:700;min-height:60px"></label>
    <div class="nav"><button class="btn" data-go="2">Next</button></div>`;
  if (W.step === 2) { const t = W.total, s = tSum(); el.innerHTML = `${head(2, 'Split by type')}<h2>Of ${t} leakages, how many of each?</h2>
    ${types().map(c => `<div class="tr"><span>${esc(c.name)}</span><button type="button" class="st" data-dec="${c.id}" aria-label="Less">−</button><input type="number" min="0" inputmode="numeric" data-ty="${c.id}" value="${+W.types[c.id] || 0}" aria-label="${esc(c.name)}"><button type="button" class="st" data-inc="${c.id}" aria-label="More">+</button></div>`).join('')}
    <div class="sum ${s === t ? '' : 'bad'}" id="sBox"><span id="sTxt">${splitTxt(s, t)}</span><b id="sNum">${s}/${t}</b></div>
    <div class="nav"><button type="button" class="btn ghost" data-go="1">Back</button><button class="btn" data-go="3">Next</button></div>`; }
  if (W.step === 3) { const p = pTot(), s = W.p_day + (W.night_on ? W.p_night : 0); el.innerHTML = `${head(3, 'Day / night')}<h2>Of ${p} ${esc(pName().toLowerCase())}, how many in each shift?</h2>
    <label>Day shift<input type="number" id="wPDay" min="0" inputmode="numeric" value="${W.p_day}"></label>
    <div style="display:grid;gap:6px"><b style="font-size:15px">Did the night shift run?</b><div class="seg2"><button type="button" data-night="1" class="${W.night_on ? 'on' : ''}">Yes</button><button type="button" data-night="0" class="${W.night_on ? '' : 'on'}">No — skip</button></div></div>
    ${W.night_on ? `<label>Night shift<input type="number" id="wPNight" min="0" inputmode="numeric" value="${W.p_night}"></label>` : ''}
    <div class="sum ${s === p ? '' : 'bad'}" id="sBox"><span id="sTxt">${splitTxt(s, p)}</span><b id="sNum">${s}/${p}</b></div>
    <div class="nav"><button type="button" class="btn ghost" data-go="2">Back</button><button class="btn" data-go="4">Next</button></div>`; }
  if (W.step === 4) { const Bz = shopBrazers(), named = W.items.reduce((a, x) => a + (x.brazer_id ? (+x.count || 1) : 0), 0); el.innerHTML = `${head(4, 'Photos')}<h2>${esc(pName())} — photos</h2>
    <p class="mut" style="margin:0">Everything here is optional. One section per person; if one person has several leakages, set the count. Tap + to add another person.</p>
    ${W.items.map((it, i) => `<div class="it"><div class="ih"><b>Person ${i + 1}</b><button type="button" class="btn ghost x" data-rm="${i}">Remove</button></div>
      <label>Brazer name<select data-ib="${i}"><option value="">Select brazer…</option>${Bz.map(b => `<option value="${b.id}" ${String(b.id) === String(it.brazer_id) ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}<option value="__new">+ Add new brazer</option></select></label>
      <div class="g2"><label>Leakages by this person<input type="number" min="1" inputmode="numeric" data-ic="${i}" value="${+it.count || 1}"></label>
      ${W.night_on && W.p_night ? `<label>Shift<select data-is="${i}"><option ${it.shift !== 'Night' ? 'selected' : ''}>Day</option><option ${it.shift === 'Night' ? 'selected' : ''}>Night</option></select></label>` : ''}</div>
      <div class="ph2"><label class="up">Brazer photo<input type="file" accept="image/*" data-ibp="${i}">${pic(it.bphoto_url || brz(it.brazer_id)?.photo_url, '', 'Tap to add photo')}</label>
      <label class="up">Leakage photo<input type="file" accept="image/*" data-ilp="${i}">${pic(it.photo_url, '', 'Tap to add photo')}</label></div>
      <label>Leakage point / remark<input data-ir="${i}" value="${esc(it.remark || '')}" placeholder="e.g. Pin hole at U-bend joint"></label></div>`).join('')}
    <button type="button" class="btn ghost" id="addRow" style="font-size:18px">+ Add person</button>
    <p class="mut" style="margin:0">Names given for ${named} of ${pTot()} process leakages.</p>
    <div class="nav"><button type="button" class="btn ghost" data-go="3">Back</button><button class="btn" data-go="5">Review</button></div>`; }
  if (W.step === 5) el.innerHTML = `${head(5, 'Check and save')}<h2>${esc(nice(W.date))}</h2>
    <div class="rv"><div><small>Total</small><b>${W.total}</b></div>${types().map(c => `<div><small>${esc(c.name)}</small><b>${+W.types[c.id] || 0}</b></div>`).join('')}${pTot() ? `<div><small>Process · day</small><b>${W.p_day}</b></div><div><small>Process · night</small><b>${W.night_on ? W.p_night : 'Off'}</b></div>` : ''}</div>
    <div>${W.items.map(it => `<div class="ri">${pic(it.bphoto_url || brz(it.brazer_id)?.photo_url)}${pic(it.photo_url)}<span><b>${esc(brz(it.brazer_id)?.name || 'No name')}${(+it.count || 1) > 1 ? ' × ' + it.count : ''}</b><br><small class="mut">${it.shift ? it.shift + ' shift' : ''}${it.remark ? ' · ' + esc(it.remark) : ''}</small></span></div>`).join('') || `<p class="mut">${W.total ? 'No names or photos added.' : 'Zero leakage day.'}</p>`}</div>
    <div class="nav"><button type="button" class="btn ghost" data-go="${W.total ? (pTot() ? 4 : 2) : 1}">Back</button><button class="btn" id="wSave">${W.existing ? 'Update day' : 'Save day'}</button></div>`;
}
function goStep(n) {
  const up = n > W.step;
  if (up && W.step === 1) { const t = +$('#wTotal').value; if (!Number.isInteger(t) || t < 0) return toast('Enter the total as a whole number'); W.total = t; if (t === 0) { W.types = {}; W.p_day = W.p_night = 0; W.items = []; W.step = 5; return drawW(); } }
  if (up && W.step === 2) { if (tSum() !== W.total) toast(`Note: split is ${tSum()}, total is ${W.total}`); if (!pTot()) { W.p_day = W.p_night = 0; W.items = []; n = 5; } else if (!W.night_on || W.p_day + W.p_night !== pTot()) { W.p_day = W.night_on && W.p_day + W.p_night > 0 ? Math.min(W.p_day, pTot()) : pTot(); W.p_night = pTot() - W.p_day; } }
  if (up && W.step === 3) { if (!W.night_on) W.p_night = 0; if (W.p_day + W.p_night !== pTot()) toast(`Note: day + night is ${W.p_day + W.p_night}, process is ${pTot()}`); if (!W.items.length) W.items = [newRow()]; }
  W.step = n; drawW(); scrollTo({ top: 0 });
}
function upSplit() { const [s, t] = W.step === 2 ? [tSum(), W.total] : [W.p_day + (W.night_on ? W.p_night : 0), pTot()]; $('#sNum').textContent = `${s}/${t}`; $('#sBox').classList.toggle('bad', s !== t); $('#sTxt').textContent = splitTxt(s, t); }
const L = $('#tab-log');
L.addEventListener('click', e => {
  const t = e.target.closest('button,a'); if (!t) return; const d = t.dataset;
  if (d.go) goStep(+d.go);
  if (d.sun) loadDay(d.sun === '1' ? yday() : sat());
  if (d.night) { W.night_on = d.night === '1'; if (!W.night_on) { W.p_day = pTot(); W.p_night = 0; } drawW(); }
  if (d.inc || d.dec) { const id = d.inc || d.dec; W.types[id] = Math.max(0, (+W.types[id] || 0) + (d.inc ? 1 : -1)); $(`[data-ty="${id}"]`).value = W.types[id]; upSplit(); }
  if (t.id === 'addRow') { W.items.push(newRow()); drawW(); $$('.it').pop()?.scrollIntoView({ block: 'center' }); }
  if (d.rm) { W.items.splice(+d.rm, 1); drawW(); }
  if (t.id === 'wSave') saveDay();
  if (t.id === 'cdx') { clearInterval(cdT); $('#cd').textContent = 'Auto-open cancelled.'; }
  if (t.id === 'newE') { clearInterval(cdT); resetW(); drawW(); }
  if (t.id === 'play') clearInterval(cdT);
});
L.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'wTotal') W.total = Math.max(0, +t.value || 0);
  if (t.id === 'wPDay' || t.id === 'wPNight') { W[t.id === 'wPDay' ? 'p_day' : 'p_night'] = Math.max(0, +t.value || 0); upSplit(); }
  if (d.ty) { W.types[d.ty] = Math.max(0, +t.value || 0); upSplit(); }
  if (d.ir) W.items[+d.ir].remark = t.value;
  if (d.ic) W.items[+d.ic].count = Math.max(1, +t.value || 1);
});
L.addEventListener('change', async e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'wDate' && t.value) { if (t.value > yday()) { toast("Today's entry isn't allowed — pick yesterday or earlier"); t.value = yday(); } loadDay(t.value); }
  if (d.is) W.items[+d.is].shift = t.value;
  if (d.ib) { const i = +d.ib; if (t.value === '__new') { const b = await addBrazer(); W.items[i].brazer_id = b ? b.id : ''; } else { const it = W.items[i], b = brz(t.value); it.brazer_id = t.value;
      if (b && it.bphoto_url && it.bphoto_url !== b.photo_url) { try { await api('/api/brazers/' + b.id, { method: 'PATCH', body: { photo_url: it.bphoto_url } }); b.photo_url = it.bphoto_url; } catch (er) { fail(er); } }
      it.bphoto_url = null; } drawW(); }
  if ((d.ibp || d.ilp) && t.files[0]) {
    const i = +(d.ibp || d.ilp); busy(true);
    try {
      if (d.ilp) W.items[i].photo_url = await upload(t.files[0]);
      else { const url = await upload(t.files[0]); W.items[i].bphoto_url = url; const b = brz(W.items[i].brazer_id); if (b) { await api('/api/brazers/' + b.id, { method: 'PATCH', body: { photo_url: url } }); b.photo_url = url; } }
    } catch (err) { fail(err); }
    busy(false); drawW();
  }
});
async function saveDay() {
  const items = W.items.filter(x => x.brazer_id || x.photo_url || x.bphoto_url || x.remark).map(x => ({ ...x, count: +x.count || 1 }));
  for (const x of items) { const b = brz(x.brazer_id); if (b && x.bphoto_url && x.bphoto_url !== b.photo_url) { try { await api('/api/brazers/' + b.id, { method: 'PATCH', body: { photo_url: x.bphoto_url } }); b.photo_url = x.bphoto_url; } catch (er) {} } }
  const row = { shop, day: W.date, total: W.total, types: W.types, p_day: W.p_day, p_night: W.night_on ? W.p_night : 0, night_on: W.night_on, items };
  busy(true); $('#busy').textContent = 'Saving and emailing…';
  let r; try { r = await api('/api/day', { method: 'PUT', body: row }); } catch (e) { $('#busy').textContent = 'Working…'; return fail(e); }
  busy(false); $('#busy').textContent = 'Working…';
  W = { step: 'done', date: W.date, total: W.total, mail: r.mail }; drawW(); drawRec(); scrollTo({ top: 0 }); startCountdown();
}
function startCountdown() {
  let n = 3; clearInterval(cdT);
  cdT = setInterval(() => { const c = $('#cd'); if (!c || W.step !== 'done') return clearInterval(cdT); n--;
    if (n <= 0) { clearInterval(cdT); location.href = displayLink(shop); } else c.firstChild.textContent = `Slideshow opens in ${n} second${n > 1 ? 's' : ''}… `; }, 1000);
}
/* ---------- saved days ---------- */
let recCache = [];
async function drawRec() {
  if (!B) return; const el = $('#tab-rec'); el.innerHTML = '<h2>Saved days</h2><p class="mut">Loading…</p>';
  let H = []; try { H = await api('/api/history?shop=' + encodeURIComponent(shop)); recCache = H; } catch (e) { return fail(e); }
  el.innerHTML = `<h2>Saved days — ${esc(shop)}</h2><p class="mut" style="margin:0">Every day stays saved with its names and photos. Tap Edit to correct a day.</p>
   <div class="scroll"><table class="rec"><thead><tr><th>Date</th><th>Total</th><th>Split</th><th>Photos</th><th></th></tr></thead><tbody>${H.map(r => `<tr><td style="white-space:nowrap">${esc(nice(r.day))}</td><td class="n"><b>${r.total}</b></td><td class="mut" style="font-size:13px">${types().map(c => `${esc(c.name.replace(/ leakage$/i, ''))} ${+r.types[c.id] || 0}`).join(' · ')}<br>Process day ${r.p_day} · night ${r.night_on ? r.p_night : 'off'}</td><td>${r.items.map(i => i.photo_url || i.bphoto_url).filter(Boolean).slice(0, 3).map(p => pic(p)).join(' ')}</td><td style="white-space:nowrap"><button class="btn ghost x" data-view="${r.id}">View</button> <button class="btn ghost x" data-edit="${esc(r.day)}">Edit</button> <button class="btn ghost x" data-del="${r.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">No days saved yet.</td></tr>'}</tbody></table></div>`;
}
$('#tab-rec').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.view) { const r = recCache.find(x => x.id === t.dataset.view); if (!r) return; const d = $('#dlg');
    d.innerHTML = `<div class="dc" style="max-height:90vh;overflow:auto"><h3>${esc(nice(r.day))}</h3><p class="mut">${esc(shop)} shop · saved by ${esc(r.saved_by || '')}</p>
      <div class="rv"><div><small>Total</small><b>${r.total}</b></div>${types().map(c => `<div><small>${esc(c.name)}</small><b>${+r.types[c.id] || 0}</b></div>`).join('')}<div><small>Process · day</small><b>${r.p_day}</b></div><div><small>Process · night</small><b>${r.night_on ? r.p_night : 'Off'}</b></div></div>
      <div>${r.items.map(it => `<div class="ri">${pic(it.bphoto_url || brz(it.brazer_id)?.photo_url)}${pic(it.photo_url)}<span><b>${esc(brz(it.brazer_id)?.name || 'No name')}${(+it.count || 1) > 1 ? ' × ' + it.count : ''}</b><br><small class="mut">${it.shift ? it.shift + ' shift' : ''}${it.remark ? ' · ' + esc(it.remark) : ''}</small></span></div>`).join('') || '<p class="mut">No names or photos for this day.</p>'}</div>
      <div class="bt"><button class="btn ghost" data-x>Close</button><button class="btn" data-x data-goedit="${esc(r.day)}">Edit this day</button></div></div>`;
    d.hidden = false; d.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => { d.hidden = true; if (b.dataset.goedit) { await loadDay(b.dataset.goedit); showTab('log'); scrollTo({ top: 0 }); } }); }
  if (t.dataset.edit) { await loadDay(t.dataset.edit); showTab('log'); scrollTo({ top: 0 }); }
  if (t.dataset.del) { const v = await dlg({ title: 'Delete this day?', text: 'Its counts, names and photo links are removed.', ok: 'Delete', danger: true }); if (!v) return; try { await api('/api/day/' + t.dataset.del, { method: 'DELETE' }); toast('Day deleted'); drawRec(); } catch (er) { fail(er); } }
});

/* ---------- brazers: single add/edit + bulk photos named after the brazer ---------- */
async function addBrazer(name) {
  const v = await dlg({ title: `Add brazer — ${shop}`, fields: [{ k: 'n', label: 'Brazer name', value: name || '', req: 1 }, { k: 'p', label: 'Brazer photo (optional)', type: 'file' }] });
  if (!v?.n) return null; busy(true);
  try { const photo_url = v.p ? await upload(v.p) : null;
    const b = await api('/api/brazers', { method: 'POST', body: { shop, name: v.n, photo_url } }); B.brazers.push(b); busy(false); drawBrz(); return b;
  } catch (e) { fail(e); return null; }
}
function drawBrz() {
  if (!B) return; const list = shopBrazers();
  $('#tab-brz').innerHTML = `<h2>Brazers — ${esc(shop)}</h2>
   <button class="btn" id="bAdd" style="justify-self:start">+ Add brazer</button>
   <label class="drop">Bulk upload brazer photos<span class="mut" style="font-weight:400">Name each photo file after the brazer, e.g. <b>Anju.jpg</b> → brazer “Anju”. Select many photos at once.</span><input type="file" id="bulk" accept="image/*" multiple></label>
   <label style="display:flex;gap:10px;align-items:center;font-weight:500"><input type="checkbox" id="bulkNew" checked style="width:22px;height:22px;min-height:0">Add a new brazer when a photo name isn't in the list</label>
   <ol class="log" id="bulkLog" hidden></ol>
   <div class="lst">${list.map(b => `<div class="row">${pic(b.photo_url, '', '—')}<span>${esc(b.name)}</span><button class="btn ghost x" data-be="${b.id}">Edit</button><button class="btn ghost x" data-bd="${b.id}">Delete</button></div>`).join('') || '<p class="mut">No brazers yet.</p>'}</div>`;
}
$('#tab-brz').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'bAdd') addBrazer();
  if (t.dataset.be) { const b = brz(t.dataset.be), v = await dlg({ title: 'Edit brazer', fields: [{ k: 'n', label: 'Brazer name', value: b.name, req: 1 }, { k: 'p', label: 'New photo (optional)', type: 'file' }] }); if (!v?.n) return; busy(true);
    try { const patch = { name: v.n }; if (v.p) patch.photo_url = await upload(v.p); await api('/api/brazers/' + b.id, { method: 'PATCH', body: patch }); Object.assign(b, patch); } catch (er) { fail(er); } busy(false); drawBrz(); }
  if (t.dataset.bd) { const b = brz(t.dataset.bd), v = await dlg({ title: `Remove ${b.name}?`, text: 'Saved days keep their counts; this name leaves the brazer list.', ok: 'Remove', danger: true }); if (!v) return;
    try { await api('/api/brazers/' + b.id, { method: 'DELETE' }); B.brazers = B.brazers.filter(x => x !== b); drawBrz(); } catch (er) { fail(er); } }
});
$('#tab-brz').addEventListener('change', async e => {
  if (e.target.id !== 'bulk' || !e.target.files.length) return;
  const files = [...e.target.files], addNew = $('#bulkNew').checked, log = $('#bulkLog'); log.hidden = false; log.innerHTML = '';
  const line = t => { const li = document.createElement('li'); li.textContent = t; log.appendChild(li); li.scrollIntoView({ block: 'nearest' }); return li; };
  let ok = 0;
  for (const f of files) {
    const name = f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
    const li = line(`${name} — uploading…`);
    try {
      let b = shopBrazers().find(x => x.name.toLowerCase() === name.toLowerCase());
      if (!b && !addNew) { li.textContent = `${name} — skipped (not in list)`; continue; }
      const url = await upload(f);
      if (b) { await api('/api/brazers/' + b.id, { method: 'PATCH', body: { photo_url: url } }); b.photo_url = url; li.textContent = `${b.name} — photo updated`; }
      else { const nb = await api('/api/brazers', { method: 'POST', body: { shop, name, photo_url: url } }); B.brazers.push(nb); li.textContent = `${name} — new brazer added`; }
      ok++;
    } catch (er) { li.textContent = `${name} — failed: ${er.message}`; }
  }
  toast(`${ok} of ${files.length} photos done`);
  const keep = log.innerHTML; drawBrz(); $('#bulkLog').hidden = false; $('#bulkLog').innerHTML = keep;
});

/* ---------- settings ---------- */
function drawSet() {
  if (!B) return; const secs = +B.set.slide_seconds || 10;
  $('#tab-set').innerHTML = `<h2>Settings</h2>
   <label>Time per slide: <span id="dv">${secs}</span> seconds<input type="range" id="dur" min="3" max="60" value="${secs}"></label>
   <p class="mut" style="margin:-6px 0 0">Saved for every display screen. Each screen can also change it with the − / + buttons on its top bar.</p>
   <label style="display:flex;gap:10px;align-items:center;font-weight:600"><input type="checkbox" id="sunOff" ${sunOff() ? 'checked' : ''} style="width:22px;height:22px;min-height:0">Sunday is normally a holiday</label>
   <p class="mut" style="margin:-6px 0 0">On: on Monday the form starts on Saturday, and the slides show Saturday as the last day (unless something was saved for Sunday). You can still choose "Working — fill Sunday" on any Monday.</p>
   <div><b>Display links</b><div class="lst" style="margin-top:8px">${B.shops.map(s => `<div class="row"><span>${esc(s)}</span><button class="btn ghost x" data-copy="${esc(displayLink(s))}">Copy link</button><a class="btn ghost x" style="display:grid;place-items:center;text-decoration:none" href="${esc(displayLink(s))}">Open</a></div>`).join('')}</div></div>
   <div><b>Leakage types (boxes on slide 1)</b><div class="lst" style="margin-top:8px">${types().map(c => `<div class="row"><span>${esc(c.name)}${c.shiftwise ? ' <span class="tag">Name + photo · day/night</span>' : ''}</span><button class="btn ghost x" data-te="${c.id}">Edit</button><button class="btn ghost x" data-td="${c.id}">Delete</button></div>`).join('')}</div>
   <button class="btn ghost" id="tAdd" style="margin-top:8px">+ Add type</button></div>
   <button class="btn ghost" id="mailTest" style="justify-self:start">Send a test email</button>`;
}
let durT;
$('#tab-set').addEventListener('change', e => { if (e.target.id !== 'sunOff') return; const v = e.target.checked; B.set.sunday_off = v;
  api('/api/settings/sunday_off', { method: 'PUT', body: { value: v } }).then(() => { toast(v ? 'Sunday set as holiday' : 'Sunday set as working day'); if (W.step === 1 && !W.existing) { resetW(); drawW(); } }).catch(fail); });
$('#tab-set').addEventListener('input', e => { if (e.target.id !== 'dur') return; const v = +e.target.value; $('#dv').textContent = v; B.set.slide_seconds = v;
  clearTimeout(durT); durT = setTimeout(() => api('/api/settings/slide_seconds', { method: 'PUT', body: { value: v } }).then(() => toast('Slide time saved')).catch(fail), 600); });
$('#tab-set').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  const tf = c => [{ k: 'n', label: 'Leakage type name', value: c?.name || '', req: 1 }, { k: 'p', label: 'Ask day/night, brazer name and photos for this type', type: 'check', value: c?.shiftwise }];
  try {
    if (t.id === 'tAdd') { const v = await dlg({ title: 'Add leakage type', fields: tf() }); if (v?.n) await api('/api/types', { method: 'POST', body: { name: v.n, shiftwise: v.p } }); }
    if (d.te) { const c = types().find(x => String(x.id) === d.te), v = await dlg({ title: 'Edit leakage type', fields: tf(c) }); if (v?.n) await api('/api/types/' + c.id, { method: 'PATCH', body: { name: v.n, shiftwise: v.p } }); }
    if (d.td) { if (types().length < 2) return toast('Keep at least one type'); const c = types().find(x => String(x.id) === d.td), v = await dlg({ title: `Delete “${c.name}”?`, text: 'Old days keep their totals; this box leaves the display.', ok: 'Delete', danger: true }); if (v) await api('/api/types/' + c.id, { method: 'DELETE' }); }
    if (t.id === 'mailTest') { toast('Sending…'); const r = (await api('/api/test-email', { method: 'POST', body: { shop } })).mail; toast(r === 'sent' ? 'Test email sent' : r === 'off' ? 'Email not set up on the server yet' : 'Email failed: ' + r); return; }
    if (t.id === 'tAdd' || d.te || d.td) { await reload(); drawW(); }
  } catch (er) { fail(er); }
});
document.addEventListener('click', e => { const t = e.target.closest('[data-copy]'); if (!t) return; const v = t.dataset.copy, done = () => { const o = t.textContent; t.textContent = 'Copied'; setTimeout(() => t.textContent = o, 1500); };
  try { navigator.clipboard.writeText(v).then(done, () => toast(v)); } catch (er) { toast(v); } });
}
