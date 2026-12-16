'use strict';
/* อาม้าล: ตั้งเป้ารายวันของอาม้าลแต่ละอย่าง แยกตามประเภท แล้วกดบันทึกทุกครั้งที่ทำ
   - อาม้าลมี 2 แบบ: นับจำนวน (เช่น อ่านกุรอาน 2 หน้า) และ ทำ/ไม่ทำ (เช่น ละหมาดฎุฮา)
   - วันใหม่เริ่มหลังเที่ยงคืน ย้อนไปบันทึกวันก่อนๆ ได้
   - ทุกครั้งที่กดเก็บเป็นรายการในสมุด (log) รวมข้อมูลหลายเครื่องได้โดยไม่ทับกัน
   - เก็บในเครื่อง (localStorage) และไฟล์ amal.json ในพื้นที่ซ่อนของแอปใน Google Drive */

const KEY = 'amal-data-v1';
const APP_VERSION = '2026121701';
const DEFAULT_CATS = ['ละหมาด', 'ซิเกร์', 'อัลกุรอาน', 'อื่นๆ'];

const $ = id => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fmt = n => Number(n).toLocaleString('th-TH');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const todayKey = () => dayKey(Date.now());
const keyToDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = keyToDate(k); d.setDate(d.getDate() + n); return dayKey(d); };
const pctTxt = p => Math.floor(p * 1000) / 10;

/* ---------- ข้อมูล ----------
   items: [{ id, name, cat, kind: 'count'|'check', target, unit, step, order, created, at, del }]
          at = เวลาที่แก้ล่าสุด ใช้ตัดสินว่าเครื่องไหนใหม่กว่า, del = ลบแล้ว (เก็บไว้ให้เครื่องอื่นรู้)
   log:   [{ id, a: id ของอาม้าล, day: 'YYYY-MM-DD', n: +step หรือ -step, t }]
   opts:  ตั้งค่า, optAt = เวลาที่แก้ตั้งค่าล่าสุด */
function seedItems() {
  // id คงที่ เปิดหลายเครื่องพร้อมกันครั้งแรกจะไม่ได้อาม้าลตัวอย่างซ้ำ
  const s = [
    ['seed-duha', 'ละหมาดฎุฮา', 'ละหมาด', 'check'],
    ['seed-tahajjud', 'ละหมาดตะฮัจญุด', 'ละหมาด', 'check'],
    ['seed-rawatib', 'ละหมาดซุนนะฮ์ก่อน-หลังฟัรฎู', 'ละหมาด', 'count', 12, 'ร็อกอะฮ์', 2],
    ['seed-morning', 'ซิเกร์เช้า', 'ซิเกร์', 'check'],
    ['seed-evening', 'ซิเกร์เย็น', 'ซิเกร์', 'check'],
    ['seed-istighfar', 'อิสติฆฟาร', 'ซิเกร์', 'count', 100, 'ครั้ง', 10],
    ['seed-quran', 'อ่านอัลกุรอาน', 'อัลกุรอาน', 'count', 2, 'หน้า', 1],
    ['seed-sadaqah', 'ศอดาเกาะฮ์', 'อื่นๆ', 'check'],
  ];
  return s.map(([id, name, cat, kind, target = 1, unit = '', step = 1], i) =>
    ({ id, name, cat, kind, target, unit, step, order: i, created: 0, at: 1, del: false }));
}
function emptyData() { return { items: seedItems(), log: [], opts: { vibrate: true, confirm: true }, optAt: 0 }; }
function cleanItem(x) {
  if (!x || !x.id || !x.name) return null;
  const kind = x.kind === 'check' ? 'check' : 'count';
  return {
    id: String(x.id), name: String(x.name).slice(0, 60), cat: String(x.cat || 'อื่นๆ').slice(0, 30), kind,
    target: kind === 'check' ? 1 : Math.max(1, parseInt(x.target, 10) || 1),
    unit: kind === 'check' ? '' : String(x.unit || '').slice(0, 20),
    step: kind === 'check' ? 1 : Math.max(1, parseInt(x.step, 10) || 1),
    order: Number(x.order) || 0, created: Number(x.created) || 0, at: Number(x.at) || 0, del: !!x.del,
  };
}
function clean(d) {
  const e = emptyData();
  if (!d || typeof d !== 'object') return e;
  if (Array.isArray(d.items)) e.items = d.items.map(cleanItem).filter(Boolean);
  e.log = Array.isArray(d.log) ? d.log.filter(x => x && x.id && x.a && /^\d{4}-\d\d-\d\d$/.test(x.day) && Number.isFinite(x.n) && x.n !== 0) : [];
  e.opts = Object.assign(e.opts, d.opts);
  e.optAt = Number(d.optAt) || 0;
  return e;
}
let data = load();
function load() {
  try { const s = localStorage.getItem(KEY); return s ? clean(JSON.parse(s)) : emptyData(); } catch (e) { return emptyData(); }
}
function persist() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} }
function save() { persist(); gsync.queue(); }

/* รวมข้อมูลสองชุด: อาม้าลเอาตัวที่แก้ล่าสุดของแต่ละ id, สมุดเอาทุกรายการ, ตั้งค่าเอาชุดที่แก้ล่าสุด */
function merge(a, b) {
  const items = new Map();
  for (const x of [...a.items, ...b.items]) { const o = items.get(x.id); if (!o || x.at > o.at) items.set(x.id, x); }
  const log = new Map();
  for (const x of [...a.log, ...b.log]) log.set(x.id, x);
  const o = (b.optAt || 0) > (a.optAt || 0) ? b : a;
  return { items: [...items.values()], log: [...log.values()].sort((x, y) => x.t - y.t), opts: Object.assign({}, o.opts), optAt: o.optAt };
}
const sig = d => d.log.length + '|' + d.optAt + '|' + d.items.map(x => x.id + ':' + x.at).sort().join(',');
const sameData = (a, b) => sig(a) === sig(b);

/* ---------- คำนวณ ---------- */
const active = () => data.items.filter(x => !x.del).sort((a, b) => a.order - b.order);
// อาม้าลที่มีอยู่แล้วในวันนั้น (ไม่นับวันก่อนสร้าง)
const activeOn = day => active().filter(x => !x.created || dayKey(x.created) <= day);
// ดัชนียอดของแต่ละอาม้าลในแต่ละวัน สร้างใหม่เมื่อสมุดเปลี่ยน (หน้าสถิติรายปีเรียกบ่อยมาก)
let vIdx = null, vLog = null, vLen = -1;
function valOf(id, day) {
  if (vLog !== data.log || vLen !== data.log.length) {
    vIdx = new Map(); vLog = data.log; vLen = data.log.length;
    for (const x of data.log) { const k = x.a + '|' + x.day; vIdx.set(k, (vIdx.get(k) || 0) + x.n); }
  }
  return Math.max(0, vIdx.get(id + '|' + day) || 0);
}
const ratioOf = (it, day) => Math.min(1, valOf(it.id, day) / it.target);
const dayScore = day => { const its = activeOn(day); return its.length ? its.reduce((s, it) => s + ratioOf(it, day), 0) / its.length : null; };
function catsInOrder(list) {
  const seen = []; for (const x of list) if (!seen.includes(x.cat)) seen.push(x.cat); return seen;
}
// วันต่อเนื่องที่ทำครบ: ถ้าวันนี้ยังไม่ครบ เริ่มนับจากเมื่อวาน (วันนี้ยังไม่จบ)
function streak(test) {
  let d = todayKey(), n = 0;
  if (!test(d)) d = addDays(d, -1);
  for (let i = 0; i < 3650 && test(d); i++) { n++; d = addDays(d, -1); }
  return n;
}
// วันแรกที่มีการบันทึก (ย้อนไปบันทึกวันก่อนๆ ได้ จึงหาค่าน้อยสุด ไม่ใช่รายการแรก)
let fdLog = null, fdLen = -1, fdVal = null;
const firstDay = () => {
  if (fdLog !== data.log || fdLen !== data.log.length) { fdLog = data.log; fdLen = data.log.length; fdVal = data.log.reduce((m, x) => x.day < m ? x.day : m, '9999'); }
  const t = todayKey(); return fdVal < t ? fdVal : t;
};

/* ---------- Google Drive ----------
   ใช้ Client ID เดียวกับแอป "หนังสือ" (โดเมนเดียวกันบน GitHub Pages)
   เก็บไฟล์ amal.json ในพื้นที่ซ่อนของแอปใน Drive (appDataFolder) */
const G_CLIENT_ID = '922844618672-onl873lknucvqdbcou5ogio3vtqm1oub.apps.googleusercontent.com';
const G_SCOPES = 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.appdata';
const G_FILE = 'amal.json';
const KEY_GUSER = 'amal-guser', KEY_GTOKEN = 'amal-gtoken';
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

const gsync = {
  user: lsGet(KEY_GUSER), tok: lsGet(KEY_GTOKEN),
  client: null, pending: null, fileId: null,
  state: 'idle', timer: null, busy: false, again: false,

  hasToken() { return this.tok && this.tok.exp > Date.now(); },
  ready() {
    return new Promise((res, rej) => {
      const t0 = Date.now();
      const chk = () => (window.google && google.accounts && google.accounts.oauth2) ? res()
        : Date.now() - t0 > 8000 ? rej(new Error('gis_timeout')) : setTimeout(chk, 100);
      chk();
    });
  },
  async init() {
    try {
      await this.ready();
      this.client = google.accounts.oauth2.initTokenClient({
        client_id: G_CLIENT_ID, scope: G_SCOPES,
        callback: r => {
          const p = this.pending; this.pending = null; if (!p) return;
          if (r.error) return p.rej(new Error(r.error));
          this.tok = { token: r.access_token, exp: Date.now() + (Number(r.expires_in || 3600) - 60) * 1000 };
          lsSet(KEY_GTOKEN, this.tok); p.res();
        },
        error_callback: e => { const p = this.pending; this.pending = null; if (p) p.rej(new Error((e && e.type) || 'popup_closed')); },
      });
    } catch (e) {}
    if (this.user) { if (this.hasToken()) this.sync(); else { this.state = 'need'; setStatus(); } }
  },
  // ต้องเรียกจากการกดปุ่มเท่านั้น ไม่งั้น Safari บล็อกหน้าต่างล็อกอิน
  login() {
    if (!this.client) return Promise.reject(new Error('gis_not_ready'));
    return new Promise((res, rej) => {
      this.pending = { res, rej };
      this.client.requestAccessToken({ prompt: this.user ? '' : 'consent', login_hint: this.user ? this.user.email : undefined });
    });
  },
  async signIn() {
    try {
      await this.login();
      const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + this.tok.token } });
      const p = r.ok ? await r.json() : {};
      this.user = { email: p.email || '' }; lsSet(KEY_GUSER, this.user);
      await this.sync();
      toast('บันทึกใน Google Drive แล้ว');
    } catch (e) {
      const m = { popup_closed: 'ปิดหน้าต่างล็อกอินก่อนเสร็จ', popup_failed_to_open: 'เบราว์เซอร์บล็อกหน้าต่างล็อกอิน ลองกดอีกครั้ง',
        access_denied: 'ยังไม่ได้อนุญาตให้แอปใช้ Drive', gis_not_ready: 'ระบบล็อกอินของ Google ยังไม่พร้อม ลองรีเฟรชหน้า' };
      toast(m[e.message] || 'ล็อกอินไม่สำเร็จ ลองอีกครั้ง');
    }
    renderAccount(); setStatus();
  },
  signOut() {
    if (this.tok && window.google && google.accounts) google.accounts.oauth2.revoke(this.tok.token, () => {});
    this.user = this.tok = this.fileId = null; lsSet(KEY_GUSER, null); lsSet(KEY_GTOKEN, null);
    this.state = 'idle'; renderAccount(); setStatus();
  },
  async api(url, opts = {}) {
    if (!this.hasToken()) throw new Error('need_login');
    const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({}, opts.headers, { Authorization: 'Bearer ' + this.tok.token }) }));
    if (r.status === 401) { this.tok = null; lsSet(KEY_GTOKEN, null); throw new Error('need_login'); }
    if (!r.ok) throw new Error('drive_' + r.status);
    return r;
  },
  async findFile() {
    if (this.fileId) return this.fileId;
    const q = encodeURIComponent("name='" + G_FILE + "' and trashed=false");
    const j = await (await this.api('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id)&q=' + q)).json();
    this.fileId = j.files && j.files[0] ? j.files[0].id : null;
    return this.fileId;
  },
  async push(d) {
    const body0 = JSON.stringify(Object.assign({ v: 1 }, d));
    const id = await this.findFile();
    if (id) {
      await this.api('https://www.googleapis.com/upload/drive/v3/files/' + id + '?uploadType=media',
        { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: body0 });
    } else {
      const b = 'amal' + Math.random().toString(36).slice(2);
      const body = '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify({ name: G_FILE, parents: ['appDataFolder'] }) + '\r\n--' + b +
        '\r\nContent-Type: application/json\r\n\r\n' + body0 + '\r\n--' + b + '--';
      const j = await (await this.api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
        { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body })).json();
      this.fileId = j.id;
    }
  },
  // ดึงของใน Drive มารวมกับในเครื่อง แล้วส่งกลับถ้าในเครื่องมีของที่ Drive ยังไม่มี
  async sync() {
    if (!this.user) return;
    if (!this.hasToken()) { this.state = 'need'; setStatus(); return; }
    if (this.busy) { this.again = true; return; }
    clearTimeout(this.timer); this.timer = null;
    this.busy = true; this.state = 'syncing'; setStatus();
    try {
      const id = await this.findFile();
      let remote = null;
      if (id) remote = clean(await (await this.api('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media')).json());
      const merged = remote ? merge(data, remote) : data;
      if (!sameData(merged, data)) { data = merged; persist(); refreshView(); }
      if (!remote || !sameData(merged, remote)) await this.push(merged);
      this.state = 'ok';
    } catch (e) {
      this.state = e.message === 'need_login' ? 'need' : 'error';
    }
    this.busy = false; setStatus();
    if (this.again) { this.again = false; this.queue(); }
  },
  queue() {
    if (!this.user) return;
    if (!this.hasToken()) { this.state = 'need'; setStatus(); return; }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.sync(), 1500);
  },
};

function renderAccount() {
  $('gSignedOut').hidden = !!gsync.user;
  $('gSignedIn').hidden = !gsync.user;
  if (gsync.user) $('gEmail').textContent = gsync.user.email || 'บัญชี Google';
}
function setStatus() {
  const el = $('syncNote');
  el.onclick = null; el.classList.remove('tap');
  if (gsync.user) {
    const m = { syncing: 'กำลังบันทึกลง Google Drive…', ok: '✓ บันทึกใน Google Drive แล้ว',
      error: 'บันทึกลง Drive ไม่สำเร็จ แตะเพื่อลองใหม่', need: 'แตะเพื่อเชื่อม Google Drive อีกครั้ง', idle: 'Google Drive' };
    el.textContent = m[gsync.state] || '';
    if (gsync.state === 'need' || gsync.state === 'error') {
      el.classList.add('tap');
      el.onclick = () => gsync.state === 'need' ? gsync.signIn() : gsync.sync();
    }
  } else { el.textContent = 'บันทึกแค่ในเครื่องนี้ แตะเพื่อเก็บใน Google Drive'; el.classList.add('tap'); el.onclick = () => gsync.signIn(); }
}

/* ---------- เครื่องมือหน้าจอ ---------- */
function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id)); }
let toastT;
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 1800);
}
function ask({ title, text = '', area = false, value = '', ok = 'ตกลง', danger = false, cancel = true }) {
  return new Promise(res => {
    const m = $('modal'), ta = $('mArea');
    $('mTitle').textContent = title; $('mText').textContent = text;
    ta.hidden = !area; ta.value = value;
    $('mOk').textContent = ok; $('mOk').classList.toggle('danger', danger);
    $('mCancel').hidden = !cancel;
    m.classList.remove('hidden');
    if (area) { ta.focus(); if (value) ta.select(); }
    const done = v => { m.classList.add('hidden'); $('mOk').onclick = $('mCancel').onclick = null; res(v); };
    $('mOk').onclick = () => done(area ? ta.value : true);
    $('mCancel').onclick = () => done(area ? null : false);
  });
}
/* สั่น: Android ใช้ navigator.vibrate, iPhone (iOS 18+) สั่นเมื่อสวิตช์ถูกกดภายใน click */
function iosTick() {
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true'); label.style.display = 'none';
  const inp = document.createElement('input'); inp.type = 'checkbox'; inp.setAttribute('switch', '');
  label.appendChild(inp); document.head.appendChild(label); label.click(); label.remove();
}
function buzz(strong) {
  if (!data.opts.vibrate) return;
  if (navigator.vibrate) { navigator.vibrate(strong ? [60, 60, 120] : 20); return; }
  iosTick(); if (strong) setTimeout(iosTick, 150);
}
const thDay = (k, o) => keyToDate(k).toLocaleDateString('th-TH', o);

/* ---------- หน้าหลัก ---------- */
let viewDay = todayKey();

function renderHome() {
  const today = todayKey();
  if (viewDay > today) viewDay = today;
  const diff = Math.round((keyToDate(today) - keyToDate(viewDay)) / 864e5);
  $('dayTitle').textContent = diff === 0 ? 'วันนี้' : diff === 1 ? 'เมื่อวาน' : thDay(viewDay, { weekday: 'long' });
  $('daySub').textContent = thDay(viewDay, { day: 'numeric', month: 'long', year: 'numeric' });
  $('dayNext').disabled = viewDay >= today;

  const its = activeOn(viewDay);
  const has = active().length > 0;
  $('empty').classList.toggle('hidden', has);
  $('summary').classList.toggle('hidden', !its.length);
  if (!its.length) { $('itemList').innerHTML = has ? '<p class="muted small" style="text-align:center">ยังไม่มีอาม้าลในวันนี้</p>' : ''; return; }

  const doneN = its.filter(it => valOf(it.id, viewDay) >= it.target).length;
  const score = dayScore(viewDay);
  $('summary').classList.toggle('done', doneN === its.length);
  $('summary').innerHTML = `
    <div class="big"><b>${doneN}<small> / ${its.length} อย่าง</small></b><span>${pctTxt(score)}%</span></div>
    <div class="bar"><i style="width:${score * 100}%"></i></div>
    <div class="sub">${doneN === its.length ? 'ครบเป้าทุกอย่างแล้ว อัลฮัมดุลิลลาฮ์' : `ครบเป้าแล้ว ${doneN} อย่าง เหลืออีก ${its.length - doneN} อย่าง`}</div>`;

  $('itemList').innerHTML = catsInOrder(its).map(cat => {
    const list = its.filter(x => x.cat === cat);
    const cDone = list.filter(it => valOf(it.id, viewDay) >= it.target).length;
    return `<div class="cat-h"><span>${esc(cat)}</span><span>${cDone}/${list.length}</span></div>` + list.map(it => {
      const v = valOf(it.id, viewDay), done = v >= it.target, r = Math.min(1, v / it.target);
      const count = it.kind === 'check'
        ? (done ? '<b>ทำแล้ว ✓</b>' : 'ยังไม่ได้ทำ')
        : `<b>${fmt(v)}</b> / ${fmt(it.target)} ${esc(it.unit)}`;
      const plusLbl = it.kind === 'check' ? (done ? '✓ ทำแล้ว' : 'ทำแล้ว') : (done ? `+${fmt(it.step)} (ครบแล้ว)` : `+${fmt(it.step)}`);
      return `<div class="a-card ${done ? 'done' : ''}" data-id="${esc(it.id)}">
        <div class="a-top"><div class="a-name">${esc(it.name)}</div><div class="a-pct">${pctTxt(r)}%</div></div>
        <div class="a-count">${count}</div>
        <div class="bar"><i style="width:${r * 100}%"></i></div>
        <div class="a-btns">
          <button class="undo" data-a="undo" ${v > 0 ? '' : 'disabled'}>↶ ย้อนกลับ</button>
          <button class="plus" data-a="plus">${plusLbl}</button>
        </div>
      </div>`;
    }).join('');
  }).join('');
}

$('itemList').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const it = data.items.find(x => x.id === b.closest('.a-card').dataset.id); if (!it) return;
  const day = viewDay, v = valOf(it.id, day), unit = it.unit ? ' ' + it.unit : '';
  const when = day === todayKey() ? '' : `\nบันทึกของ${thDay(day, { weekday: 'short', day: 'numeric', month: 'short' })}`;
  if (b.dataset.a === 'plus') {
    if (it.kind === 'check' && v >= 1) { toast(`${it.name} ทำแล้ว`); return; }
    const title = it.kind === 'check' ? `ทำ${it.name}แล้ว?` : `${it.name} +${fmt(it.step)}${unit}?`;
    const text = (it.kind === 'check' ? '' : `${fmt(v)} → ${fmt(v + it.step)} / ${fmt(it.target)}${unit}`) + when;
    if (data.opts.confirm && !await ask({ title, text: text.trim(), ok: 'ยืนยัน' })) return;
    if (it.kind === 'check' && valOf(it.id, day) >= 1) return;
    data.log.push({ id: uid(), a: it.id, day, n: it.step, t: Date.now() });
    save();
    const nv = valOf(it.id, day), reached = v < it.target && nv >= it.target;
    buzz(reached); renderHome();
    toast(reached ? `${it.name} ครบเป้าแล้ว` : `${it.name} ${fmt(nv)} / ${fmt(it.target)}${unit}`);
  } else {
    if (v <= 0) return;
    const n = Math.min(it.step, v);
    const title = it.kind === 'check' ? `ย้อนกลับ ${it.name}?` : `ย้อนกลับ ${it.name} −${fmt(n)}${unit}?`;
    const text = (it.kind === 'check' ? 'เปลี่ยนเป็นยังไม่ได้ทำ' : `${fmt(v)} → ${fmt(v - n)}${unit}`) + when;
    if (data.opts.confirm && !await ask({ title, text, ok: 'ย้อนกลับ', danger: true })) return;
    if (valOf(it.id, day) <= 0) return;
    data.log.push({ id: uid(), a: it.id, day, n: -Math.min(n, valOf(it.id, day)), t: Date.now() });
    save(); renderHome(); toast(`ย้อนกลับ ${it.name}`);
  }
});
$('dayPrev').onclick = () => { viewDay = addDays(viewDay, -1); renderHome(); };
$('dayNext').onclick = () => { if (viewDay < todayKey()) { viewDay = addDays(viewDay, 1); renderHome(); } };

/* ---------- จัดการอาม้าล ---------- */
function renderManage() {
  const its = active();
  $('manageList').innerHTML = its.length ? catsInOrder(its).map(cat => {
    const list = its.filter(x => x.cat === cat);
    return `<div class="cat-h"><span>${esc(cat)}</span></div>` + list.map((it, i) => `
      <div class="m-row" data-id="${esc(it.id)}">
        <button class="m-main" data-a="edit"><b>${esc(it.name)}</b><span>${it.kind === 'check' ? 'ทำ / ไม่ทำ' : `วันละ ${fmt(it.target)} ${esc(it.unit)} · กดทีละ ${fmt(it.step)}`}</span></button>
        <button class="mv" data-a="up" ${i === 0 ? 'disabled' : ''} aria-label="ขึ้น">↑</button>
        <button class="mv" data-a="down" ${i === list.length - 1 ? 'disabled' : ''} aria-label="ลง">↓</button>
      </div>`).join('');
  }).join('') : '<p class="muted">ยังไม่มีอาม้าล กด + เพิ่ม</p>';
}
$('manageList').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const it = data.items.find(x => x.id === b.closest('.m-row').dataset.id); if (!it) return;
  if (b.dataset.a === 'edit') return openEdit(it);
  // สลับลำดับกับอาม้าลข้างเคียงในประเภทเดียวกัน
  const list = active().filter(x => x.cat === it.cat), i = list.indexOf(it);
  const other = list[b.dataset.a === 'up' ? i - 1 : i + 1]; if (!other) return;
  const now = Date.now();
  active().forEach((x, k) => { if (x.order !== k) { x.order = k; x.at = now; } });   // จัดเลขลำดับให้ไม่ซ้ำก่อนสลับ
  [it.order, other.order] = [other.order, it.order];
  it.at = other.at = now;
  save(); renderManage();
});
$('btnManage').onclick = () => { renderManage(); show('manage'); };
$('btnManageBack').onclick = () => { show('home'); renderHome(); };

let editing = null, fCat = '', fKind = 'count', editFrom = 'manage';
function openEdit(it) {
  editing = it || null;
  editFrom = $('home').classList.contains('active') ? 'home' : 'manage';
  $('editTitle').textContent = it ? 'แก้อาม้าล' : 'เพิ่มอาม้าล';
  $('fName').value = it ? it.name : '';
  fCat = it ? it.cat : (catsInOrder(active())[0] || DEFAULT_CATS[0]);
  fKind = it ? it.kind : 'count';
  $('fTarget').value = it && it.kind === 'count' ? it.target : 1;
  $('fUnit').value = it ? it.unit : '';
  $('fStep').value = it && it.kind === 'count' ? it.step : 1;
  $('fNewCat').value = '';
  $('btnDelete').classList.toggle('hidden', !it);
  renderForm();
  show('edit');
  if (!it) setTimeout(() => $('fName').focus(), 50);
}
function renderForm() {
  const cats = catsInOrder(active());
  for (const c of DEFAULT_CATS) if (!cats.includes(c)) cats.push(c);
  if (fCat && !cats.includes(fCat)) cats.push(fCat);
  $('fCats').innerHTML = cats.map(c => `<button class="chip ${c === fCat ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('');
  $('fKind').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === fKind));
  $('countFields').classList.toggle('hidden', fKind !== 'count');
}
$('fCats').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; fCat = b.dataset.c; $('fNewCat').value = ''; renderForm(); };
$('fNewCat').oninput = () => { if ($('fNewCat').value.trim()) { fCat = ''; $('fCats').querySelectorAll('.chip').forEach(c => c.classList.remove('on')); } };
$('fKind').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; fKind = b.dataset.v; renderForm(); };
$('btnFirstAdd').onclick = () => openEdit(null);
$('btnAdd').onclick = () => openEdit(null);
function leaveEdit() { if (editFrom === 'home') { show('home'); renderHome(); } else { renderManage(); show('manage'); } }
$('btnEditCancel').onclick = leaveEdit;
$('btnEditSave').onclick = () => {
  const name = $('fName').value.trim();
  const cat = $('fNewCat').value.trim() || fCat;
  if (!name) { toast('ใส่ชื่ออาม้าลก่อน'); $('fName').focus(); return; }
  if (!cat) { toast('เลือกประเภทก่อน'); return; }
  const now = Date.now();
  const fields = cleanItem({
    id: editing ? editing.id : uid(), name, cat, kind: fKind,
    target: $('fTarget').value, unit: $('fUnit').value.trim(), step: $('fStep').value,
    order: editing ? editing.order : Math.max(-1, ...data.items.map(x => x.order)) + 1,
    created: editing ? editing.created : now, at: now,
  });
  if (editing) Object.assign(editing, fields); else data.items.push(fields);
  save(); leaveEdit(); toast('บันทึกแล้ว');
};
$('btnDelete').onclick = async () => {
  if (!editing) return;
  if (!await ask({ title: `ลบ "${editing.name}"?`, text: 'ประวัติที่บันทึกไว้ของอาม้าลนี้จะไม่แสดงอีก', ok: 'ลบ', danger: true })) return;
  editing.del = true; editing.at = Date.now();
  save(); leaveEdit(); toast('ลบแล้ว');
};

/* ---------- สถิติ ----------
   เลือกดูเป็น สัปดาห์ (เริ่มวันเสาร์) / เดือน / ปี แล้วเลื่อนช่วงด้วยลูกศร
   หน้าภาพรวมกับหน้ารายละเอียดใช้ช่วงเวลาชุดเดียวกัน */
const MODES = [['week', 'สัปดาห์'], ['month', 'เดือน'], ['year', 'ปี']];
const WEEK_TH = ['ส', 'อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ'];                 // เริ่มวันเสาร์
const MONTH_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
let stMode = 'week', stAnchor = todayKey(), stItem = null;

// ช่วงวันที่ของช่วงที่เลือก
function periodRange(mode = stMode, anchor = stAnchor) {
  const d = keyToDate(anchor);
  if (mode === 'week') { const s = addDays(anchor, -((d.getDay() + 1) % 7)); return [s, addDays(s, 6)]; }
  if (mode === 'month') return [dayKey(new Date(d.getFullYear(), d.getMonth(), 1)), dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
}
function periodLabel() {
  const [s, e] = periodRange(), sd = keyToDate(s), ed = keyToDate(e);
  const by = y => y + 543;
  if (stMode === 'year') return `ปี ${by(sd.getFullYear())}`;
  if (stMode === 'month') return sd.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  const sameM = sd.getMonth() === ed.getMonth();
  return `${sd.getDate()}${sameM ? '' : ' ' + MONTH_TH[sd.getMonth()]} – ${ed.getDate()} ${MONTH_TH[ed.getMonth()]} ${String(by(ed.getFullYear())).slice(2)}`;
}
function shiftPeriod(dir) {
  const d = keyToDate(stAnchor);
  if (stMode === 'week') stAnchor = addDays(stAnchor, 7 * dir);
  else if (stMode === 'month') stAnchor = dayKey(new Date(d.getFullYear(), d.getMonth() + dir, 1));
  else stAnchor = dayKey(new Date(d.getFullYear() + dir, 0, 1));
}
// วันที่ใช้คิดสถิติ: อยู่ในช่วง ตั้งแต่วันแรกที่มีบันทึก ไม่เกินวันนี้
function daysIn(s, e) {
  const out = [], start = firstDay(), today = todayKey();
  for (let d = s > start ? s : start; d <= e && d <= today; d = addDays(d, 1)) out.push(d);
  return out;
}
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
// ค่าของวัน: ภาพรวม = dayScore, อาม้าลเดียว = สัดส่วนที่ทำได้ (null = ยังไม่มีอาม้าลนี้ในวันนั้น)
const itemScore = it => d => (it.created && d < dayKey(it.created)) ? null : ratioOf(it, d);
function longest(test) {
  let best = 0, run = 0;
  for (let d = firstDay(), t = todayKey(); d <= t; d = addDays(d, 1)) { if (test(d)) { run++; if (run > best) best = run; } else run = 0; }
  return best;
}
const lvOf = s => s === null || s === 0 ? 0 : s >= 1 ? 4 : s >= 0.67 ? 3 : s >= 0.34 ? 2 : 1;

function periodHTML() {
  const [, e] = periodRange();
  return `<div class="seg">${MODES.map(([v, l]) => `<button data-mode="${v}" class="${v === stMode ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="p-nav"><button class="day-arrow" data-shift="-1" aria-label="ก่อนหน้า">‹</button>
    <b>${periodLabel()}</b>
    <button class="day-arrow" data-shift="1" aria-label="ถัดไป" ${e >= todayKey() ? 'disabled' : ''}>›</button></div>`;
}
document.querySelectorAll('[data-period]').forEach(el => el.addEventListener('click', e => {
  const m = e.target.closest('[data-mode]'), sh = e.target.closest('[data-shift]');
  if (m) { stMode = m.dataset.mode; stAnchor = todayKey(); }
  else if (sh && !sh.disabled) shiftPeriod(Number(sh.dataset.shift));
  else return;
  renderStatsView();
}));

function summaryHTML(score, days, met, test) {
  const avg = mean(days.map(score).filter(x => x !== null));
  const counted = days.filter(d => score(d) !== null).length;
  return `<div class="st-sum">
    <div class="st-big"><b>${avg === null ? '–' : pctTxt(avg) + '%'}</b><span>เฉลี่ยช่วงนี้</span></div>
    <div class="st-mini">
      <div><b>${met}<small> / ${counted}</small></b><span>วันที่ครบ</span></div>
      <div><b>${fmt(streak(test))}</b><span>ต่อเนื่องตอนนี้</span></div>
      <div><b>${fmt(longest(test))}</b><span>ต่อเนื่องสูงสุด</span></div>
    </div></div>`;
}

// กราฟ: สัปดาห์ = 7 แท่ง, เดือน = ปฏิทิน, ปี = 12 แท่ง
function chartHTML(score) {
  const [s, e] = periodRange(), today = todayKey(), start = firstDay();
  const val = d => d > today || d < start ? null : score(d);
  const bars = cols => `<div class="bars ${stMode === 'year' ? 'y12' : ''}">${cols.map(c => `
    <button class="bcol" ${c.go ? `data-go="${c.go}"` : 'disabled'}>
      <span class="bv">${c.v === null ? '' : Math.round(c.v * 100)}</span>
      <span class="btrack"><i class="lv${lvOf(c.v)}" style="height:${c.v === null ? 0 : Math.max(c.v * 100, c.v > 0 ? 4 : 0)}%"></i></span>
      <span class="bl ${c.now ? 'now' : ''}">${c.l}</span></button>`).join('')}</div>`;
  if (stMode === 'week') {
    return bars(Array.from({ length: 7 }, (_, i) => {
      const d = addDays(s, i), v = val(d);
      return { v, l: WEEK_TH[i], now: d === today, go: d <= today ? 'd:' + d : '' };
    }));
  }
  if (stMode === 'year') {
    const y = keyToDate(s).getFullYear();
    return bars(MONTH_TH.map((l, m) => {
      const ms = dayKey(new Date(y, m, 1)), me = dayKey(new Date(y, m + 1, 0));
      const v = mean(daysIn(ms, me).map(score).filter(x => x !== null));
      const nowM = today >= ms && today <= me;
      return { v, l: l.slice(0, -1), now: nowM, go: ms <= today ? 'm:' + ms : '' };
    }));
  }
  // เดือน: ปฏิทินเริ่มวันเสาร์
  const lead = (keyToDate(s).getDay() + 1) % 7;
  let cells = WEEK_TH.map(w => `<div class="wd">${w}</div>`).join('') + '<div></div>'.repeat(lead);
  for (let d = s; d <= e; d = addDays(d, 1)) {
    const v = val(d), n = keyToDate(d).getDate();
    cells += d > today ? `<div class="c future">${n}</div>`
      : `<button class="c l${lvOf(v)} ${d === today ? 'today' : ''}" data-go="d:${d}">${n}</button>`;
  }
  return `<div class="cal">${cells}</div>
    <div class="cal-legend muted small"><span>น้อย</span><i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>ครบ</span></div>`;
}
// แตะวัน = ไปหน้าบันทึกวันนั้น, แตะเดือน (มุมมองปี) = ดูเดือนนั้น
['stChart', 'dtChart'].forEach(id => $(id).addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  const [k, v] = b.dataset.go.split(':');
  if (k === 'm') { stMode = 'month'; stAnchor = v; renderStatsView(); }
  else { viewDay = v; show('home'); renderHome(); }
}));

const sumOf = (it, days) => days.reduce((s, d) => s + valOf(it.id, d), 0);
const itemDays = (it, days) => days.filter(d => !it.created || d >= dayKey(it.created));
function totalRow(it, days) {
  const dd = itemDays(it, days), sum = sumOf(it, dd), goal = it.target * dd.length;
  const r = goal ? Math.min(1, sum / goal) : 0;
  return `<div class="tot-row"><div class="top"><span>${esc(it.name)}</span><span><b>${fmt(sum)}</b> / ${fmt(goal)} ${esc(it.unit)}</span></div>
    <div class="bar"><i style="width:${r * 100}%"></i></div></div>`;
}

function renderStats() {
  const [s, e] = periodRange(), days = daysIn(s, e);
  const its = active();
  const allDone = d => { const x = dayScore(d); return x !== null && x >= 1; };
  $('stats').querySelector('[data-period]').innerHTML = periodHTML();
  $('stSummary').innerHTML = summaryHTML(dayScore, days, days.filter(allDone).length, allDone);
  $('stChart').innerHTML = chartHTML(dayScore);

  // แยกตามประเภท: เฉลี่ยของอาม้าลในประเภทนั้นในแต่ละวัน
  $('stCats').innerHTML = catsInOrder(its).map(cat => {
    const list = its.filter(x => x.cat === cat);
    const v = mean(days.map(d => mean(list.map(it => itemScore(it)(d)).filter(x => x !== null))).filter(x => x !== null));
    return `<div class="cat-row"><div class="top"><b>${esc(cat)}</b><span>${v === null ? '–' : pctTxt(v) + '%'}</span></div>
      <div class="bar"><i style="width:${(v || 0) * 100}%"></i></div><div class="muted small">${list.length} อาม้าล</div></div>`;
  }).join('') || '<p class="muted small">ยังไม่มีอาม้าล</p>';

  const counts = its.filter(it => it.kind === 'count');
  $('stTotalsWrap').classList.toggle('hidden', !counts.length || !days.length);
  $('stTotals').innerHTML = counts.map(it => totalRow(it, days)).join('');

  $('stItems').innerHTML = catsInOrder(its).map(cat =>
    `<div class="cat-h"><span>${esc(cat)}</span></div>` + its.filter(x => x.cat === cat).map(it => {
      const v = mean(days.map(itemScore(it)).filter(x => x !== null));
      const st = streak(d => valOf(it.id, d) >= it.target);
      return `<button class="si-row" data-id="${esc(it.id)}">
        <div class="top"><b>${esc(it.name)}</b><span>${v === null ? '–' : pctTxt(v) + '%'}</span></div>
        <div class="sub"><span>${st ? `ต่อเนื่อง ${fmt(st)} วัน` : 'ยังไม่ต่อเนื่อง'}</span><span class="chev">›</span></div></button>`;
    }).join('')).join('') || '<p class="muted small">ยังไม่มีอาม้าล</p>';
}
$('stItems').addEventListener('click', e => {
  const b = e.target.closest('[data-id]'); if (!b) return;
  stItem = b.dataset.id; renderDetail(); show('detail');
});

function renderDetail() {
  const it = data.items.find(x => x.id === stItem && !x.del);
  if (!it) { show('stats'); renderStats(); return; }
  const [s, e] = periodRange(), days = itemDays(it, daysIn(s, e));
  const met = d => valOf(it.id, d) >= it.target;
  $('dtTitle').textContent = it.name;
  $('dtInfo').textContent = `${it.cat} · ${it.kind === 'check' ? 'ทำ / ไม่ทำ' : `เป้าวันละ ${fmt(it.target)} ${it.unit}`}`;
  $('detail').querySelector('[data-period]').innerHTML = periodHTML();
  $('dtSummary').innerHTML = summaryHTML(itemScore(it), days, days.filter(met).length, met);
  $('dtChart').innerHTML = chartHTML(itemScore(it));
  $('dtTotalWrap').classList.toggle('hidden', it.kind !== 'count' || !days.length);
  $('dtTotal').innerHTML = it.kind === 'count' ? totalRow(it, days) : '';
  $('dtHistory').innerHTML = days.slice().reverse().map(d => {
    const v = valOf(it.id, d), ok = v >= it.target;
    const txt = it.kind === 'check' ? (ok ? 'ทำแล้ว' : 'ไม่ได้ทำ') : `${fmt(v)} / ${fmt(it.target)} ${esc(it.unit)}`;
    return `<button class="h-row ${ok ? 'ok' : ''}" data-d="${d}"><span>${thDay(d, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span>${txt}${ok ? ' ✓' : ''}</span></button>`;
  }).join('') || '<p class="muted small">ไม่มีข้อมูลในช่วงนี้</p>';
}
$('dtHistory').addEventListener('click', e => {
  const b = e.target.closest('[data-d]'); if (!b) return;
  viewDay = b.dataset.d; show('home'); renderHome();
});
function renderStatsView() { if ($('detail').classList.contains('active')) renderDetail(); else renderStats(); }

$('btnStats').onclick = () => { stMode = 'week'; stAnchor = todayKey(); renderStats(); show('stats'); $('stats').querySelector('.ed-body').scrollTop = 0; };
$('btnStatsBack').onclick = () => { show('home'); renderHome(); };
$('btnDetailBack').onclick = () => { renderStats(); show('stats'); };

/* ---------- ตั้งค่า ---------- */
$('btnSettings').onclick = () => {
  $('optVibrate').checked = data.opts.vibrate; $('optConfirm').checked = data.opts.confirm;
  renderAccount(); show('settings');
};
$('btnSetBack').onclick = () => { show('home'); renderHome(); };
$('appVersion').textContent = 'เวอร์ชัน ' + APP_VERSION;
$('optVibrate').onchange = e => { data.opts.vibrate = e.target.checked; data.optAt = Date.now(); save(); };
$('optConfirm').onchange = e => { data.opts.confirm = e.target.checked; data.optAt = Date.now(); save(); };
$('btnExport').onclick = async () => {
  const s = JSON.stringify(data);
  try { await navigator.clipboard.writeText(s); toast('คัดลอกข้อมูลแล้ว'); }
  catch (e) { ask({ title: 'คัดลอกข้อความนี้เก็บไว้', area: true, value: s, ok: 'ปิด', cancel: false }); }
};
$('btnImport').onclick = async () => {
  const s = await ask({ title: 'วางข้อมูลที่สำรองไว้', text: 'ข้อมูลที่วางจะรวมกับของเดิม ไม่ลบของเดิม', area: true, ok: 'นำเข้า' });
  if (!s) return;
  try {
    const d = JSON.parse(s);
    if (!d || !Array.isArray(d.items) || !Array.isArray(d.log)) throw 0;
    data = merge(data, clean(d)); save(); renderHome(); toast('นำเข้าแล้ว');
  } catch (e) { toast('ข้อมูลไม่ถูกต้อง'); }
};
$('btnGSignIn').onclick = () => gsync.signIn();
$('btnGSync').onclick = () => gsync.hasToken() ? gsync.sync() : gsync.signIn();
$('btnGSignOut').onclick = async () => {
  if (await ask({ title: 'ออกจากระบบ Google?', text: 'ข้อมูลในเครื่องนี้ยังอยู่ ข้อมูลใน Drive ก็ยังอยู่', ok: 'ออกจากระบบ', danger: true })) gsync.signOut();
};

function refreshView() {
  if ($('home').classList.contains('active')) renderHome();
  else if ($('stats').classList.contains('active')) renderStats();
  else if ($('detail').classList.contains('active')) renderDetail();
  else if ($('manage').classList.contains('active')) renderManage();
}

/* ---------- เริ่ม ---------- */
let lastToday = todayKey();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (gsync.timer) gsync.sync(); return; }
  // ข้ามเที่ยงคืนระหว่างปิดแอป: ถ้าดูวันนี้อยู่ ให้เลื่อนไปวันใหม่
  const t = todayKey();
  if (t !== lastToday) { if (viewDay === lastToday) viewDay = t; lastToday = t; }
  if (gsync.user && gsync.hasToken()) gsync.sync();
  refreshView();
});
renderHome();
setStatus();
renderAccount();
gsync.init();

// มีเวอร์ชันใหม่: ตัวช่วยใหม่เข้ามาคุมหน้าแล้ว โหลดหน้าใหม่ 1 ครั้งให้เห็นของใหม่ทันที
if ('serviceWorker' in navigator) {
  const hadSW = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSW || reloaded || !$('modal').classList.contains('hidden') || $('edit').classList.contains('active')) return;
    reloaded = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(reg => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); }))
    .catch(() => {});
}
