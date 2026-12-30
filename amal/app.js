'use strict';
/* อาม้าล: ตั้งเป้ารายวันของอาม้าลแต่ละอย่าง แยกตามประเภท แล้วกดบันทึกทุกครั้งที่ทำ
   - อาม้าลมี 2 แบบ: นับจำนวน (เช่น อ่านกุรอาน 2 หน้า) และ ทำ/ไม่ทำ (เช่น ละหมาดฎุฮา)
   - วันใหม่เริ่มหลังเที่ยงคืน ย้อนไปบันทึกวันก่อนๆ ได้
   - ทุกครั้งที่กดเก็บเป็นรายการในสมุด (log) รวมข้อมูลหลายเครื่องได้โดยไม่ทับกัน
   - เก็บในเครื่อง (localStorage) และไฟล์ amal.json ในพื้นที่ซ่อนของแอปใน Google Drive */

const KEY = 'amal-data-v1';
const APP_VERSION = '2026123001';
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
/* ไฟล์สรุปสำหรับวิดเจ็ต (เปิดเองในตั้งค่า): ไฟล์ข้อความธรรมดาใน Drive ที่วิดเจ็ตอ่านได้
   ใช้สิทธิ์ drive.file = แอปเห็นเฉพาะไฟล์ที่แอปสร้างเอง ไม่เห็นไฟล์อื่นใน Drive */
const G_WSCOPE = 'https://www.googleapis.com/auth/drive.file';
const W_FILE = 'amal-widget.txt', W_DAYS = 35;
const KEY_WIDGET = 'amal-widget-on';
const KEY_GUSER = 'amal-guser', KEY_GTOKEN = 'amal-gtoken';
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

// สรุปย้อนหลัง W_DAYS วัน: v = ยอดของแต่ละวัน เรียงจากเก่าไปใหม่ ตัวสุดท้ายคือวัน last, from = วันที่สร้างอาม้าล
function widgetSummary() {
  const last = todayKey(), days = Array.from({ length: W_DAYS }, (_, i) => addDays(last, i - W_DAYS + 1));
  return { app: 'amal', v: 1, last, first: firstDay(), items: active().map(it => ({
    name: it.name, cat: it.cat, kind: it.kind, target: it.target, unit: it.unit,
    from: it.created ? dayKey(it.created) : '', v: days.map(d => valOf(it.id, d)) })) };
}

const gsync = {
  widget: !!lsGet(KEY_WIDGET), wId: null, wSent: '', wState: 'idle',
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
          this.tok = { wide: String(r.scope || '').split(' ').includes(G_WSCOPE), token: r.access_token, exp: Date.now() + (Number(r.expires_in || 3600) - 60) * 1000 };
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
      this.client.requestAccessToken({ scope: this.widget ? G_SCOPES + ' ' + G_WSCOPE : G_SCOPES, prompt: this.user ? '' : 'consent', login_hint: this.user ? this.user.email : undefined });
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
    this.user = this.tok = this.fileId = this.wId = null; this.wSent = ''; this.wState = 'idle'; lsSet(KEY_GUSER, null); lsSet(KEY_GTOKEN, null);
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
    const r = await this.upload(id, { name: G_FILE, parents: ['appDataFolder'] }, 'application/json', body0);
    if (!id) this.fileId = (await r.json()).id;
  },
  async upload(id, meta, type, text) {
    if (id) return this.api('https://www.googleapis.com/upload/drive/v3/files/' + id + '?uploadType=media',
      { method: 'PATCH', headers: { 'Content-Type': type }, body: text });
    const b = 'amal' + Math.random().toString(36).slice(2);
    return this.api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b },
        body: '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) + '\r\n--' + b +
          '\r\nContent-Type: ' + type + '\r\n\r\n' + text + '\r\n--' + b + '--' });
  },
  async findWidget() {
    if (this.wId) return this.wId;
    const q = encodeURIComponent("name='" + W_FILE + "' and trashed=false");
    const j = await (await this.api('https://www.googleapis.com/drive/v3/files?spaces=drive&orderBy=createdTime&fields=files(id)&q=' + q)).json();
    return this.wId = j.files && j.files[0] ? j.files[0].id : null;
  },
  // เขียนไฟล์วิดเจ็ตเมื่อสรุปเปลี่ยน ถ้าพลาดไม่กระทบการซิงก์หลัก
  async pushWidget() {
    if (!this.widget) return;
    if (!this.tok || !this.tok.wide) { this.wState = 'need'; return; }
    const sum = JSON.stringify(widgetSummary());
    if (sum === this.wSent) return;
    const text = JSON.stringify(Object.assign({ at: new Date().toISOString() }, JSON.parse(sum)));
    try {
      const id = await this.findWidget();
      try { await this.sendWidget(id, text); } catch (e) {
        if (e.message !== 'drive_404') throw e;   // ไฟล์ถูกลบไปแล้ว สร้างใหม่
        this.wId = null; await this.sendWidget(null, text);
      }
      this.wSent = sum; this.wState = 'ok';
    } catch (e) { if (e.message === 'need_login') throw e; this.wState = 'error'; }
  },
  async sendWidget(id, text) {
    const r = await this.upload(id, { name: W_FILE, mimeType: 'text/plain' }, 'text/plain; charset=UTF-8', text);
    if (!id) this.wId = (await r.json()).id;
  },
  async setWidget(on) {
    this.wSent = '';
    if (on) {
      this.widget = true;
      try {
        if (!this.hasToken() || !this.tok.wide) await this.login();
        if (!this.tok.wide) throw new Error('no_scope');
      } catch (e) {
        this.widget = false; toast(e.message === 'no_scope' ? 'ยังไม่ได้ติ๊กอนุญาตให้สร้างไฟล์ใน Drive' : 'ยังไม่ได้เปิด ลองอีกครั้ง');
        renderAccount(); return;
      }
      lsSet(KEY_WIDGET, true); await this.sync();
    } else {
      this.widget = false; this.wState = 'idle'; lsSet(KEY_WIDGET, null);
      try { if (this.tok && this.tok.wide) { const id = await this.findWidget(); if (id) await this.api('https://www.googleapis.com/drive/v3/files/' + id, { method: 'DELETE' }); } }
      catch (e) { toast('ปิดแล้ว แต่ลบไฟล์ ' + W_FILE + ' ใน Drive ไม่ได้'); }
      this.wId = null;
    }
    renderAccount();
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
      await this.pushWidget();
      this.state = 'ok';
    } catch (e) {
      this.state = e.message === 'need_login' ? 'need' : 'error';
    }
    this.busy = false; setStatus(); renderAccount();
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
  $('optWidget').checked = gsync.widget;
  $('wNote').textContent = !gsync.widget ? 'สร้างไฟล์ ' + W_FILE + ' ใน Drive ของคุณ ให้วิดเจ็ตอ่านไปวาดกราฟ'
    : { ok: '✓ อัปเดตไฟล์ ' + W_FILE + ' แล้ว', need: 'ต้องอนุญาตอีกครั้ง: ปิดแล้วเปิดสวิตช์นี้ใหม่', error: 'เขียนไฟล์ไม่สำเร็จ กดซิงก์ตอนนี้เพื่อลองใหม่' }[gsync.wState] || 'จะอัปเดตไฟล์ ' + W_FILE + ' เมื่อซิงก์';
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
    <div class="sub"><span>${doneN === its.length ? 'ครบเป้าทุกอย่างแล้ว อัลฮัมดุลิลลาฮ์' : `ครบเป้าแล้ว ${doneN} อย่าง เหลืออีก ${its.length - doneN} อย่าง`}</span><span class="go">สถิติ ›</span></div>`;

  $('itemList').innerHTML = catsInOrder(its).map(cat => {
    const list = its.filter(x => x.cat === cat);
    const cDone = list.filter(it => valOf(it.id, viewDay) >= it.target).length;
    const cPct = list.reduce((s, it) => s + ratioOf(it, viewDay), 0) / list.length;
    const open = drawerOpen(cat, cDone === list.length);
    return `<div class="drawer ${open ? '' : 'closed'}">
      <div class="dr-head" data-toggle="${esc(cat)}" role="button" aria-expanded="${open}">
        <span class="chev">▾</span><span class="dr-name">${esc(cat)}</span><span class="dr-count">${cDone}/${list.length}</span>
        <button class="dr-chart" data-cat="${esc(cat)}">กราฟ</button>
      </div>
      <div class="dr-bar"><i style="width:${cPct * 100}%"></i></div>
      <div class="grid">` + list.map(it => {
      const v = valOf(it.id, viewDay), done = v >= it.target, r = Math.min(1, v / it.target);
      const count = it.kind === 'check'
        ? (done ? 'ทำแล้ว ✓' : 'ยังไม่ได้ทำ')
        : `<b>${fmt(v)}</b> / ${fmt(it.target)} ${esc(it.unit)}`;
      const plusLbl = it.kind === 'check' ? (done ? '✓ ทำแล้ว' : 'ทำแล้ว') : `+${fmt(it.step)}`;
      return `<div class="a-card ${done ? 'done' : ''}" data-id="${esc(it.id)}">
        <div class="a-info" data-open>
          <div class="a-top"><div class="a-name">${esc(it.name)}</div><div class="a-pct">${pctTxt(r)}%</div></div>
          <div class="a-count">${count}</div>
          <div class="bar"><i style="width:${r * 100}%"></i></div>
        </div>
        <div class="a-btns">
          <button class="undo" data-a="undo" ${v > 0 ? '' : 'disabled'} aria-label="ย้อนกลับ ${esc(it.name)}">↶</button>
          <button class="plus" data-a="plus">${plusLbl}</button>
        </div>
      </div>`;
    }).join('') + '</div></div>';
  }).join('');
}

/* ลิ้นชักประเภท: ปิดเองเมื่อทำครบทุกอย่าง เปิดเมื่อยังไม่ครบ
   ถ้าผู้ใช้กดเปิด/ปิดเอง จะจำไว้ จนกว่าสถานะ "ครบ/ไม่ครบ" ของประเภทนั้นจะเปลี่ยน */
const KEY_DRAWER = 'amal-drawers';
const drawerPref = lsGet(KEY_DRAWER) || {};
function drawerOpen(cat, allDone) {
  const p = drawerPref[cat];
  return p && p.done === allDone ? p.open : !allDone;
}
function toggleDrawer(cat) {
  const list = activeOn(viewDay).filter(x => x.cat === cat);
  const allDone = list.length > 0 && list.every(it => valOf(it.id, viewDay) >= it.target);
  drawerPref[cat] = { open: !drawerOpen(cat, allDone), done: allDone };
  lsSet(KEY_DRAWER, drawerPref);
  renderHome();
}

$('itemList').addEventListener('click', async e => {
  // แตะหัวข้อประเภท = กราฟของประเภท, แตะตัวการ์ด (ไม่ใช่ปุ่ม) = กราฟของอาม้าลนั้น
  const ch = e.target.closest('[data-cat]');
  if (ch) return openStats({ type: 'cat', cat: ch.dataset.cat });
  const tg = e.target.closest('[data-toggle]');
  if (tg) return toggleDrawer(tg.dataset.toggle);
  const info = e.target.closest('[data-open]');
  if (info) return openStats({ type: 'item', id: info.closest('.a-card').dataset.id });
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
   หน้าเดียว 3 ระดับ: ภาพรวม (เส้นละประเภท + เรดาร์) → ประเภท (เส้นละอาม้าล) → อาม้าลเดียว (เส้นเดียว)
   ช่วงเวลา: สัปดาห์ = 7 จุด (จุดละวัน เริ่มวันเสาร์), เดือน = จุดละสัปดาห์ (4–5 จุด), ปี = 12 จุด (จุดละเดือน) */
const MODES = [['week', 'สัปดาห์'], ['month', 'เดือน'], ['year', 'ปี']];
const WEEK_TH = ['ส', 'อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ'];
const MONTH_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const COLORS = ['#30d158', '#0a84ff', '#ff9f0a', '#ff375f', '#bf5af2', '#64d2ff', '#ffd60a', '#ac8e68'];
let stMode = 'week', stAnchor = todayKey(), stStack = [];
const stScope = () => stStack[stStack.length - 1];

/* --- ช่วงเวลา --- */
const weekStart = k => addDays(k, -((keyToDate(k).getDay() + 1) % 7));
function periodRange(mode = stMode, anchor = stAnchor) {
  const d = keyToDate(anchor);
  if (mode === 'week') { const s = weekStart(anchor); return [s, addDays(s, 6)]; }
  if (mode === 'month') return [dayKey(new Date(d.getFullYear(), d.getMonth(), 1)), dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
}
function shiftAnchor(anchor, dir, mode = stMode) {
  const d = keyToDate(anchor);
  if (mode === 'week') return addDays(anchor, 7 * dir);
  if (mode === 'month') return dayKey(new Date(d.getFullYear(), d.getMonth() + dir, 1));
  return dayKey(new Date(d.getFullYear() + dir, 0, 1));
}
function periodLabel() {
  const [s, e] = periodRange(), sd = keyToDate(s), ed = keyToDate(e);
  if (stMode === 'year') return `ปี ${sd.getFullYear() + 543}`;
  if (stMode === 'month') return sd.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  const sameM = sd.getMonth() === ed.getMonth();
  return `${sd.getDate()}${sameM ? '' : ' ' + MONTH_TH[sd.getMonth()]} – ${ed.getDate()} ${MONTH_TH[ed.getMonth()]} ${String(ed.getFullYear() + 543).slice(2)}`;
}
// วันที่ใช้คิดสถิติ: ในช่วง, ตั้งแต่วันแรกที่มีบันทึก, ไม่เกินวันนี้
function daysIn(s, e) {
  const out = [], start = firstDay(), today = todayKey();
  for (let d = s > start ? s : start; d <= e && d <= today; d = addDays(d, 1)) out.push(d);
  return out;
}
// จุดบนกราฟของช่วงที่เลือก
function buckets() {
  const [s, e] = periodRange(), today = todayKey();
  if (stMode === 'week') return WEEK_TH.map((l, i) => { const d = addDays(s, i); return { l, s: d, e: d, now: d === today, go: 'd:' + d }; });
  if (stMode === 'year') {
    const y = keyToDate(s).getFullYear();
    return MONTH_TH.map((l, m) => {
      const ms = dayKey(new Date(y, m, 1)), me = dayKey(new Date(y, m + 1, 0));
      return { l: l.slice(0, -1), s: ms, e: me, now: today >= ms && today <= me, go: 'm:' + ms };
    });
  }
  // เดือน: ตัดเป็นสัปดาห์ (เสาร์–ศุกร์) เฉพาะวันในเดือน
  const out = [];
  for (let d = s; d <= e;) {
    let we = addDays(weekStart(d), 6); if (we > e) we = e;
    const a = keyToDate(d).getDate(), b = keyToDate(we).getDate();
    out.push({ l: a === b ? `${a}` : `${a}–${b}`, s: d, e: we, now: today >= d && today <= we, go: 'w:' + d });
    d = addDays(we, 1);
  }
  return out;
}

/* --- ค่าของวัน --- */
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const nn = a => a.filter(x => x !== null);
const existsOn = (it, d) => !it.created || d >= dayKey(it.created);
const itemScore = it => d => existsOn(it, d) ? ratioOf(it, d) : null;
const catItems = cat => active().filter(x => x.cat === cat);
const catScore = cat => d => mean(nn(catItems(cat).map(it => itemScore(it)(d))));
const avgOver = (fn, days) => mean(nn(days.map(fn)));
function longest(test) {
  let best = 0, run = 0;
  for (let d = firstDay(), t = todayKey(); d <= t; d = addDays(d, 1)) { if (test(d)) { if (++run > best) best = run; } else run = 0; }
  return best;
}
const lvOf = s => s === null || s === 0 ? 0 : s >= 1 ? 4 : s >= 0.67 ? 3 : s >= 0.34 ? 2 : 1;

// ข้อมูลของขอบเขตที่เลือก: ชื่อ, ค่าต่อวัน, วันที่ "ครบ", เส้นกราฟ
function scopeInfo(sc) {
  if (sc.type === 'item') {
    const it = data.items.find(x => x.id === sc.id && !x.del); if (!it) return null;
    const unitMode = it.kind === 'count';
    return {
      title: it.name, it,
      info: `${it.cat} · ${it.kind === 'check' ? 'ทำ / ไม่ทำ' : `เป้าวันละ ${fmt(it.target)} ${it.unit}`}`,
      score: itemScore(it), met: d => valOf(it.id, d) >= it.target,
      series: [{ name: it.name, color: COLORS[0], fn: unitMode ? (d => existsOn(it, d) ? valOf(it.id, d) : null) : itemScore(it), pctFn: itemScore(it) }],
      unit: unitMode ? it.unit : null, target: unitMode ? it.target : null,
      items: [it],
    };
  }
  if (sc.type === 'cat') {
    const list = catItems(sc.cat); if (!list.length) return null;
    return {
      title: sc.cat, info: `${list.length} อาม้าล`,
      score: catScore(sc.cat),
      met: d => { const l = list.filter(it => existsOn(it, d)); return l.length > 0 && l.every(it => valOf(it.id, d) >= it.target); },
      series: list.map((it, i) => ({ name: it.name, color: COLORS[i % COLORS.length], fn: itemScore(it), id: it.id })),
      items: list,
    };
  }
  const cats = catsInOrder(active());
  return {
    title: 'ภาพรวม', info: `${cats.length} ประเภท · ${active().length} อาม้าล`,
    score: dayScore, met: d => { const x = dayScore(d); return x !== null && x >= 1; },
    series: cats.map((c, i) => ({ name: c, color: COLORS[i % COLORS.length], fn: catScore(c), cat: c })),
    items: active(), cats,
  };
}

/* --- กราฟเส้น (SVG) --- */
// เส้นโค้งแบบ monotone: โค้งนุ่มแต่ไม่พุ่งเกินจุดจริง
function smoothPath(pts) {
  if (pts.length === 1) return '';
  const n = pts.length, dx = [], m = [], t = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let p = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    p += ` C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + t[i] * h).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - t[i + 1] * h).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return p;
}
// ค่าสูงสุดของแกนตั้งที่แบ่ง 4 ช่องได้เลขกลมๆ (ช่องละ 1, 2, 2.5, 5 × 10ⁿ)
const niceMax = v => {
  if (v <= 0) return 4;
  const raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= raw) return Math.max(4, k * p * 4);
  return 40 * p;
};

function lineChart(info, bks) {
  const W = 340, H = 210, L = 34, R = 10, T = 14, B = 26, pw = W - L - R, ph = H - T - B;
  const unit = info.unit != null;
  // ค่าแต่ละจุด = เฉลี่ยของวันในจุดนั้น
  const vals = info.series.map(s => bks.map(b => avgOver(s.fn, daysIn(b.s, b.e))));
  let max = 1;
  if (unit) max = niceMax(Math.max(info.target * 1.15, ...nn(vals.flat())));
  const fmtY = v => unit ? fmt(Math.round(v * 10) / 10) : Math.round(v * 100) + '%';
  const x = i => L + (bks.length === 1 ? pw / 2 : pw * i / (bks.length - 1));
  const y = v => T + ph - (v / max) * ph;
  let g = '';
  for (let k = 0; k <= 4; k++) {
    const v = max * k / 4, yy = y(v);
    g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="gl ${k === 0 ? 'base' : ''}"/><text x="${L - 6}" y="${yy + 3.5}" class="ya">${fmtY(v)}</text>`;
  }
  if (unit) g += `<line x1="${L}" x2="${W - R}" y1="${y(info.target)}" y2="${y(info.target)}" class="goal"/><text x="${W - R}" y="${y(info.target) - 5}" class="goal-t">เป้า ${fmt(info.target)}</text>`;
  bks.forEach((b, i) => { g += `<text x="${x(i)}" y="${H - 8}" class="xa ${b.now ? 'now' : ''}">${b.l}</text>`; });
  // เส้นแต่ละชุด: ตัดเส้นตรงจุดที่ไม่มีข้อมูล
  vals.forEach((vs, si) => {
    const c = info.series[si].color;
    let seg = [];
    const flush = () => { if (seg.length > 1) g += `<path d="${smoothPath(seg)}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`; seg = []; };
    vs.forEach((v, i) => { if (v === null) flush(); else seg.push([x(i), y(Math.min(v, max))]); });
    flush();
    vs.forEach((v, i) => { if (v !== null) g += `<circle cx="${x(i)}" cy="${y(Math.min(v, max))}" r="3.2" fill="${c}" stroke="#1c1c1e" stroke-width="1.5"/>`; });
  });
  // พื้นที่แตะของแต่ละจุด
  const colW = pw / Math.max(1, bks.length - 1);
  bks.forEach((b, i) => {
    if (b.s > todayKey()) return;
    g += `<rect x="${x(i) - colW / 2}" y="${T}" width="${colW}" height="${ph + B}" fill="transparent" data-go="${b.go}"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="lc">${g}</svg>`;
}
function legendHTML(info, days) {
  return info.series.map(s => {
    const v = avgOver(s.pctFn || s.fn, days);
    const go = s.cat != null ? `data-cat="${esc(s.cat)}"` : s.id ? `data-item="${esc(s.id)}"` : '';
    return `<button class="lg" ${go}><i style="background:${s.color}"></i><span>${esc(s.name)}</span><b>${v === null ? '–' : pctTxt(v) + '%'}</b></button>`;
  }).join('');
}

/* --- กราฟเรดาร์: เทียบประเภท ช่วงนี้ (เขียว) กับช่วงก่อน (เทา) --- */
function radarChart(cats, days, prevDays) {
  const cur = cats.map(c => avgOver(catScore(c), days) || 0);
  const prev = cats.map(c => avgOver(catScore(c), prevDays) || 0);
  const hasPrev = prevDays.length > 0;
  if (cats.length < 3) {
    return cats.map((c, i) => `<div class="rbar"><div class="top"><b>${esc(c)}</b><span>${pctTxt(cur[i])}%</span></div>
      <div class="bar"><i style="width:${cur[i] * 100}%"></i></div>${hasPrev ? `<div class="bar prev"><i style="width:${prev[i] * 100}%"></i></div>` : ''}</div>`).join('')
      + (hasPrev ? '<div class="r-key muted small"><span><i class="k-cur"></i>ช่วงนี้</span><span><i class="k-prev"></i>ช่วงก่อน</span></div>' : '');
  }
  const W = 340, H = 300, cx = W / 2, cy = 150, R = 100, n = cats.length;
  const ang = i => -Math.PI / 2 + 2 * Math.PI * i / n;
  const pt = (i, v) => [cx + Math.cos(ang(i)) * R * v, cy + Math.sin(ang(i)) * R * v];
  const poly = vs => vs.map((v, i) => pt(i, Math.max(v, 0.02)).map(z => z.toFixed(1)).join(',')).join(' ');
  let g = '';
  for (const r of [0.25, 0.5, 0.75, 1]) g += `<polygon points="${cats.map((_, i) => pt(i, r).join(',')).join(' ')}" class="rg"/>`;
  cats.forEach((_, i) => { const [x, y] = pt(i, 1); g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="rg"/>`; });
  if (hasPrev) g += `<polygon points="${poly(prev)}" class="r-prev"/>`;
  g += `<polygon points="${poly(cur)}" class="r-cur"/>`;
  cur.forEach((v, i) => { const [x, y] = pt(i, Math.max(v, 0.02)); g += `<circle cx="${x}" cy="${y}" r="3.5" fill="#30d158"/>`; });
  cats.forEach((c, i) => {
    const [x, y] = pt(i, 1.2), cos = Math.cos(ang(i));
    const anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
    const diff = hasPrev ? Math.round((cur[i] - prev[i]) * 100) : 0;
    const dTxt = hasPrev && diff !== 0 ? `<tspan class="${diff > 0 ? 'up' : 'down'}"> ${diff > 0 ? '▲' : '▼'}${Math.abs(diff)}</tspan>` : '';
    g += `<text x="${x}" y="${y - 2}" text-anchor="${anchor}" class="rl" data-cat="${esc(c)}">${esc(c)}</text>
      <text x="${x}" y="${y + 13}" text-anchor="${anchor}" class="rv" data-cat="${esc(c)}">${pctTxt(cur[i])}%${dTxt}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="rc">${g}</svg>`
    + (hasPrev ? '<div class="r-key muted small"><span><i class="k-cur"></i>ช่วงนี้</span><span><i class="k-prev"></i>ช่วงก่อน</span></div>' : '');
}

/* --- ปฏิทิน (มุมมองเดือน) --- */
function calendarHTML(score) {
  const [s, e] = periodRange(), today = todayKey(), start = firstDay();
  const lead = (keyToDate(s).getDay() + 1) % 7;
  let cells = WEEK_TH.map(w => `<div class="wd">${w}</div>`).join('') + '<div></div>'.repeat(lead);
  for (let d = s; d <= e; d = addDays(d, 1)) {
    const n = keyToDate(d).getDate();
    if (d > today) { cells += `<div class="c future">${n}</div>`; continue; }
    const v = d < start ? null : score(d);
    cells += `<button class="c l${lvOf(v)} ${d === today ? 'today' : ''}" data-go="d:${d}">${n}</button>`;
  }
  return `<div class="cal">${cells}</div>
    <div class="cal-legend muted small"><span>น้อย</span><i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i><span>ครบ</span></div>`;
}

function summaryHTML(info, days) {
  const avg = avgOver(info.score, days);
  const counted = days.filter(d => info.score(d) !== null).length;
  return `<div class="st-sum">
    <div class="st-big"><b>${avg === null ? '–' : pctTxt(avg) + '%'}</b><span>เฉลี่ยช่วงนี้</span></div>
    <div class="st-mini">
      <div><b>${days.filter(info.met).length}<small> / ${counted}</small></b><span>วันที่ครบ</span></div>
      <div><b>${fmt(streak(info.met))}</b><span>ต่อเนื่องตอนนี้</span></div>
      <div><b>${fmt(longest(info.met))}</b><span>ต่อเนื่องสูงสุด</span></div>
    </div></div>`;
}
const sumOf = (it, days) => days.reduce((s, d) => s + valOf(it.id, d), 0);
function totalRow(it, days) {
  const dd = days.filter(d => existsOn(it, d)), sum = sumOf(it, dd), goal = it.target * dd.length;
  const r = goal ? Math.min(1, sum / goal) : 0;
  return `<div class="tot-row"><div class="top"><span>${esc(it.name)}</span><span><b>${fmt(sum)}</b> / ${fmt(goal)} ${esc(it.unit)}</span></div>
    <div class="bar"><i style="width:${r * 100}%"></i></div></div>`;
}

/* --- วาดหน้า --- */
function renderStats() {
  const sc = stScope(), info = sc && scopeInfo(sc);
  if (!info) { stStack.pop(); if (stStack.length) return renderStats(); show('home'); renderHome(); return; }
  const [s, e] = periodRange(), days = daysIn(s, e);
  const [ps, pe] = periodRange(stMode, shiftAnchor(stAnchor, -1)), prevDays = daysIn(ps, pe);
  const bks = buckets();

  $('stTitle').textContent = info.title;
  $('stInfo').textContent = info.info;
  $('stPeriod').innerHTML = `<div class="seg">${MODES.map(([v, l]) => `<button data-mode="${v}" class="${v === stMode ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="p-nav"><button class="day-arrow" data-shift="-1" aria-label="ก่อนหน้า">‹</button><b>${periodLabel()}</b>
    <button class="day-arrow" data-shift="1" aria-label="ถัดไป" ${e >= todayKey() ? 'disabled' : ''}>›</button></div>`;
  $('stSummary').innerHTML = summaryHTML(info, days);

  $('stRadarWrap').classList.toggle('hidden', sc.type !== 'all' || info.cats.length < 2);
  if (sc.type === 'all' && info.cats.length >= 2) $('stRadar').innerHTML = radarChart(info.cats, days, prevDays);

  $('stLineTitle').textContent = sc.type === 'all' ? 'แนวโน้มแต่ละประเภท' : sc.type === 'cat' ? 'แนวโน้มแต่ละอาม้าล' : 'แนวโน้ม';
  $('stLine').innerHTML = lineChart(info, bks);
  $('stLegend').innerHTML = legendHTML(info, days);

  $('stCal').classList.toggle('hidden', stMode !== 'month');
  if (stMode === 'month') $('stCal').innerHTML = calendarHTML(info.score);

  // รายการให้แตะลงไปดูต่อ
  $('stListWrap').classList.toggle('hidden', sc.type === 'item');
  if (sc.type === 'all') {
    $('stListTitle').textContent = 'แต่ละประเภท';
    $('stList').innerHTML = info.cats.map((c, i) => {
      const v = avgOver(catScore(c), days);
      return `<button class="si-row" data-cat="${esc(c)}"><div class="top"><b><i class="dot" style="background:${COLORS[i % COLORS.length]}"></i>${esc(c)}</b><span>${v === null ? '–' : pctTxt(v) + '%'}</span></div>
        <div class="bar"><i style="width:${(v || 0) * 100}%"></i></div>
        <div class="sub"><span>${catItems(c).length} อาม้าล</span><span class="chev">›</span></div></button>`;
    }).join('');
  } else if (sc.type === 'cat') {
    $('stListTitle').textContent = 'แต่ละอาม้าล';
    $('stList').innerHTML = info.series.map(sr => {
      const it = data.items.find(x => x.id === sr.id), v = avgOver(sr.fn, days);
      const st = streak(d => valOf(it.id, d) >= it.target);
      return `<button class="si-row" data-item="${esc(it.id)}"><div class="top"><b><i class="dot" style="background:${sr.color}"></i>${esc(it.name)}</b><span>${v === null ? '–' : pctTxt(v) + '%'}</span></div>
        <div class="sub"><span>${st ? `ต่อเนื่อง ${fmt(st)} วัน` : 'ยังไม่ต่อเนื่อง'}</span><span class="chev">›</span></div></button>`;
    }).join('');
  }

  const counts = info.items.filter(it => it.kind === 'count');
  $('stTotalsWrap').classList.toggle('hidden', !counts.length || !days.length);
  $('stTotals').innerHTML = counts.map(it => totalRow(it, days)).join('');

  $('stHistWrap').classList.toggle('hidden', sc.type !== 'item');
  if (sc.type === 'item') {
    const it = info.it;
    $('stHist').innerHTML = days.filter(d => existsOn(it, d)).reverse().map(d => {
      const v = valOf(it.id, d), ok = v >= it.target;
      const txt = it.kind === 'check' ? (ok ? 'ทำแล้ว' : 'ไม่ได้ทำ') : `${fmt(v)} / ${fmt(it.target)} ${esc(it.unit)}`;
      return `<button class="h-row ${ok ? 'ok' : ''}" data-go="d:${d}"><span>${thDay(d, { weekday: 'short', day: 'numeric', month: 'short' })}</span><span>${txt}${ok ? ' ✓' : ''}</span></button>`;
    }).join('') || '<p class="muted small">ไม่มีข้อมูลในช่วงนี้</p>';
  }
}

function openStats(scope) {
  stMode = 'week'; stAnchor = todayKey(); stStack = [scope];
  renderStats(); show('stats'); $('stBody').scrollTop = 0;
}
function pushStats(scope) { stStack.push(scope); renderStats(); $('stBody').scrollTop = 0; }

$('stBody').addEventListener('click', e => {
  const m = e.target.closest('[data-mode]'), sh = e.target.closest('[data-shift]');
  const cat = e.target.closest('[data-cat]'), item = e.target.closest('[data-item]'), go = e.target.closest('[data-go]');
  if (m) { stMode = m.dataset.mode; stAnchor = todayKey(); return renderStats(); }
  if (sh) { if (!sh.disabled) { stAnchor = shiftAnchor(stAnchor, Number(sh.dataset.shift)); renderStats(); } return; }
  if (cat) return pushStats({ type: 'cat', cat: cat.dataset.cat });
  if (item) return pushStats({ type: 'item', id: item.dataset.item });
  if (go) {
    const [k, v] = go.dataset.go.split(':');
    if (k === 'm') { stMode = 'month'; stAnchor = v; return renderStats(); }
    if (k === 'w') { stMode = 'week'; stAnchor = v; return renderStats(); }
    viewDay = v; show('home'); renderHome();
  }
});
$('summary').onclick = () => openStats({ type: 'all' });
$('btnStatsBack').onclick = () => {
  stStack.pop();
  if (stStack.length) { renderStats(); $('stBody').scrollTop = 0; } else { show('home'); renderHome(); }
};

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
$('optWidget').onchange = e => gsync.setWidget(e.target.checked);
$('btnGSignOut').onclick = async () => {
  if (await ask({ title: 'ออกจากระบบ Google?', text: 'ข้อมูลในเครื่องนี้ยังอยู่ ข้อมูลใน Drive ก็ยังอยู่', ok: 'ออกจากระบบ', danger: true })) gsync.signOut();
};

function refreshView() {
  if ($('home').classList.contains('active')) renderHome();
  else if ($('stats').classList.contains('active')) renderStats();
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
