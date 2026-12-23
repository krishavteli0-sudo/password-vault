let key = null, vault = null, picking = false, idle;
const app = document.getElementById('app');
const $ = s => app.querySelector(s);
const say = t => document.getElementById('msg').textContent = t;
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const bars = n => document.querySelectorAll('#bars i').forEach((b, i) => b.classList.toggle('on', i < n));
const show = (html, n = 0) => { stopCam(); app.innerHTML = html; bars(n); say(''); };
const waitLeft = () => Math.ceil((+localStorage.until - Date.now()) / 1000);
function fail(text) {
  localStorage.fails = +(localStorage.fails || 0) + 1;
  if (+localStorage.fails >= 5) localStorage.until = Date.now() + 30000 * (localStorage.fails - 4);
  lock(); say(text);
}
const strength = p => [p.length >= 8, p.length >= 14, /[a-z]/.test(p) && /[A-Z]/.test(p), /\d/.test(p), /\W/.test(p)].filter(Boolean).length;

async function lock() {
  key = vault = null; picking = false; clearTimeout(idle); clearMedia();
  const meta = await dbGet('meta');
  passwordScreen(meta);
}
function passwordScreen(meta) {
  show(`<section><h2>${meta ? 'Master password' : 'Create master password'}</h2>
  <input id="pw" type="password" autocomplete="off" placeholder="At least 8 characters"><button class="alt" id="eye">Show password</button>
  <meter id="st" max="5" value="0"></meter>${meta ? '' : '<input id="pw2" type="password" placeholder="Repeat password">'}<button id="go">Continue</button></section>`);
  $('#eye').onclick = () => { const i = $('#pw'); i.type = i.type === 'password' ? 'text' : 'password'; };
  $('#pw').oninput = e => $('#st').value = strength(e.target.value);
  $('#go').onclick = async () => {
    if (waitLeft() > 0) return say(`Too many attempts. Wait ${waitLeft()} s`);
    const pw = $('#pw').value;
    if (!meta) {
      if (pw.length < 8 || pw !== $('#pw2').value) return say('Use 8+ characters and repeat it exactly');
      return patternScreen(null, pw);
    }
    $('#go').disabled = true;
    try { await open_(await deriveKey(pw, meta.salt1), meta.check); } catch { return fail('Wrong password'); }
    patternScreen(meta, pw);
  };
}
function patternScreen(meta, pw, first) {
  show(`<section><h2>${meta ? 'Draw your pattern' : first ? 'Draw it again' : 'Create a pattern'}</h2><canvas id="pat" width="270" height="270"></canvas><button class="alt" id="x">Cancel</button></section>`, 1);
  $('#x').onclick = lock;
  const c = $('#pat'), g = c.getContext('2d'), pos = i => [45 + (i % 3) * 90, 45 + (i / 3 | 0) * 90];
  let path = [], down = false;
  const draw = () => {
    g.clearRect(0, 0, 270, 270); g.strokeStyle = g.fillStyle = '#1f8bff'; g.lineWidth = 4;
    g.beginPath(); path.forEach(i => g.lineTo(...pos(i))); g.stroke();
    for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(...pos(i), path.includes(i) ? 16 : 8, 0, 7); g.fill(); }
  };
  const move = e => {
    if (!down) return;
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) * 270 / r.width, y = (e.clientY - r.top) * 270 / r.height;
    for (let i = 0; i < 9; i++) if (!path.includes(i) && Math.hypot(x - pos(i)[0], y - pos(i)[1]) < 30) path.push(i);
    draw();
  };
  c.onpointerdown = e => { down = true; path = []; c.setPointerCapture(e.pointerId); move(e); };
  c.onpointermove = move;
  c.onpointercancel = () => { down = false; path = []; draw(); };
  c.onpointerup = async () => {
    if (!down) return; down = false;
    const p = path.join('');
    if (p.length < 4) { path = []; draw(); return say('Connect at least 4 dots'); }
    if (!meta) {
      if (!first) return patternScreen(null, pw, p);
      if (p !== first) { patternScreen(null, pw); return say('Patterns did not match'); }
      return faceScreen(null, pw, p);
    }
    c.onpointerdown = null;
    const k = await deriveKey(pw + '|' + p, meta.salt2);
    let data; try { data = await openJSON(k, meta.box); } catch { return fail('Wrong pattern'); }
    faceScreen(meta, pw, p, k, data);
  };
  draw();
}
function faceScreen(meta, pw, pattern, k, data) {
  show(`<section><h2>${meta ? 'Face check' : 'Enroll your face'}</h2><div class="cam"><video playsinline muted></video><canvas></canvas></div>
  <button id="go">Start camera</button><button class="alt" id="x">Cancel</button></section>`, 2);
  $('#x').onclick = lock;
  $('#go').onclick = async () => {
    $('#go').disabled = true;
    try {
      const face = await scanFace($('video'), $('canvas'), say, data?.face);
      if (!meta) {
        const salt1 = rand(16), salt2 = rand(16);
        data = { face, items: [], media: [] };
        k = await deriveKey(pw + '|' + pattern, salt2);
        await dbPut('meta', { salt1, salt2, check: await seal(await deriveKey(pw, salt1), te.encode('ok')), box: await sealJSON(k, data) });
        navigator.storage?.persist?.();
      }
      localStorage.fails = 0; key = k; vault = data; dashboard();
    } catch (e) {
      if (e.message === 'cancelled') return;
      if (e.message === 'Face check failed') return fail(e.message);
      stopCam(); $('#go').disabled = false;
      say(e.name === 'NotAllowedError' ? 'Camera permission denied. Allow it in site settings' : 'Camera or models failed. Check internet and try again');
    }
  };
}
async function save() {
  const k = key, v = vault; if (!k) return;
  const meta = await dbGet('meta'); meta.box = await sealJSON(k, v); await dbPut('meta', meta);
}
function dashboard() {
  show(`<div class="row"><button id="a">Accounts</button><button id="m">Photos & videos</button><button class="alt" id="l">Lock</button></div><div id="tab"></div>`, 3);
  $('#a').onclick = accounts; $('#m').onclick = mediaTab; $('#l').onclick = lock;
  accounts(); touch();
}
function accounts() {
  $('#tab').innerHTML = `<input id="q" placeholder="Search accounts"><label><select id="cat"><option>All</option><option>Favorites</option><option>Social</option><option>Bank</option><option>Work</option><option>Other</option></select></label><button id="new">Add account</button><div id="list"></div>`;
  const list = () => {
    const q = $('#q').value.toLowerCase(), c = $('#cat').value;
    $('#list').innerHTML = vault.items.map((a, i) => ({ a, i })).filter(({ a }) =>
      (a.site + a.user).toLowerCase().includes(q) && (c === 'All' || (c === 'Favorites' ? a.fav : a.cat === c)))
      .map(({ a, i }) => `<div class="card" data-i="${i}"><b>${a.fav ? '★ ' : ''}${esc(a.site)}</b><br>${esc(a.user)}<div class="row">
      <button data-do="user">Copy user</button><button data-do="pass">Copy password</button><button class="alt" data-do="edit">Open</button></div></div>`).join('') || '<p>No accounts here yet.</p>';
  };
  $('#q').oninput = $('#cat').onchange = list; $('#new').onclick = () => edit(-1);
  $('#list').onclick = async e => {
    const d = e.target.dataset.do; if (!d) return;
    const i = +e.target.closest('[data-i]').dataset.i;
    if (d === 'edit') return edit(i);
    await navigator.clipboard.writeText(vault.items[i][d]); say('Copied');
  };
  list();
}
function edit(i) {
  const a = vault.items[i] || { site: '', user: '', pass: '', cat: 'Other' };
  $('#tab').innerHTML = `<section><input id="site" placeholder="Website or app" value="${esc(a.site)}"><input id="user" placeholder="Username or email" value="${esc(a.user)}">
  <input id="pass" type="password" placeholder="Password" value="${esc(a.pass)}"><meter id="st" max="5" value="${strength(a.pass)}"></meter>
  <div class="row"><button class="alt" id="eye">Show</button><button class="alt" id="gen">Generate</button></div>
  <select id="cat">${['Social', 'Bank', 'Work', 'Other'].map(c => `<option ${c === a.cat ? 'selected' : ''}>${c}</option>`).join('')}</select>
  <label><input type="checkbox" id="fav" style="width:auto" ${a.fav ? 'checked' : ''}> Favorite</label><button id="ok">Save</button>
  <div class="row"><button class="alt" id="back">Back</button>${i >= 0 ? '<button class="alt" id="del">Delete</button>' : ''}</div></section>`;
  const p = $('#pass');
  p.oninput = () => $('#st').value = strength(p.value);
  $('#eye').onclick = () => p.type = p.type === 'password' ? 'text' : 'password';
  $('#gen').onclick = () => {
    const s = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*?';
    let out = ''; while (out.length < 18) { const n = rand(1)[0]; if (n < s.length * Math.floor(256 / s.length)) out += s[n % s.length]; }
    p.value = out; p.oninput();
  };
  $('#ok').onclick = async () => {
    if (!$('#site').value) return say('Enter the website or app name');
    const item = { site: $('#site').value, user: $('#user').value, pass: p.value, cat: $('#cat').value, fav: $('#fav').checked };
    i < 0 ? vault.items.push(item) : vault.items[i] = item; await save(); accounts(); say('Saved');
  };
  $('#back').onclick = accounts;
  if (i >= 0) $('#del').onclick = async e => {
    if (e.target.textContent === 'Delete') return e.target.textContent = 'Tap again to delete';
    vault.items.splice(i, 1); await save(); accounts();
  };
}
function touch() { clearTimeout(idle); if (key) idle = setTimeout(() => { if (!document.querySelector('#view video:not(:paused)')) lock(); else touch(); }, 60000); }
['pointerdown', 'input'].forEach(e => document.addEventListener(e, touch));
document.addEventListener('visibilitychange', () => { if (document.hidden && !picking) lock(); });
addEventListener('focus', () => setTimeout(() => picking = false, 1000));
lock().catch(() => say('Storage is not available in this browser'));
