// Shared helpers for the phone app (index.html) and the display (display.html)
const API = CONFIG.API_URL.replace(/\/$/, '');
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const nice = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); };
const monthRange = (d = new Date()) => { const y = d.getFullYear(), m = d.getMonth(), days = new Date(y, m + 1, 0).getDate(); return { y, m, days, from: `${y}-${pad(m + 1)}-01`, to: `${y}-${pad(m + 1)}-${pad(days)}` }; };
const pic = (src, cls = '', txt = 'No photo') => src ? `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy">` : `<span class="noph ${cls}">${esc(txt)}</span>`;
const displayLink = shop => new URL('display.html?shop=' + encodeURIComponent(shop), location.href).href;
const token = () => { try { return localStorage.getItem('abl-token') || ''; } catch (e) { return ''; } };

// Calls the Render backend. Render's free plan can take ~50 s to wake up, so one slow first call is normal.
async function api(path, { method = 'GET', body, form } = {}) {
  const h = {}; if (token()) h.authorization = 'Bearer ' + token();
  let b; if (form) b = form; else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 75000);   // don't hang forever while Render wakes up
  let r; try { r = await fetch(API + path, { method, headers: h, body: b, signal: ac.signal }); }
  catch (e) { throw new Error('Server not reachable. It may be waking up — try again in 30 seconds.'); }
  finally { clearTimeout(to); }
  if (r.status === 401 && token() && !path.startsWith('/auth')) { localStorage.removeItem('abl-token'); dispatchEvent(new Event('signedout')); }
  if (!r.ok) throw new Error((await r.text()) || 'Error ' + r.status);
  return (r.headers.get('content-type') || '').includes('json') ? r.json() : r.text();
}
const loadBase = () => api('/api/base');

function toast(t) { const el = $('#toast'); if (!el) return; el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2800); }
