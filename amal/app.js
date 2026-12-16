'use strict';
/* อาม้าล: ตั้งเป้ารายวันของอาม้าลแต่ละอย่าง แยกตามประเภท แล้วกดบันทึกทุกครั้งที่ทำ
   - อาม้าลมี 2 แบบ: นับจำนวน (เช่น อ่านกุรอาน 2 หน้า) และ ทำ/ไม่ทำ (เช่น ละหมาดฎุฮา)
   - วันใหม่เริ่มหลังเที่ยงคืน ย้อนไปบันทึกวันก่อนๆ ได้
   - ทุกครั้งที่กดเก็บเป็นรายการในสมุด (log) รวมข้อมูลหลายเครื่องได้โดยไม่ทับกัน
   - เก็บในเครื่อง (localStorage) และไฟล์ amal.json ในพื้นที่ซ่อนของแอปใน Google Drive */

const KEY = 'amal-data-v1';
const APP_VERSION = '2026121601';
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
const valOf = (id, day) => Math.max(0, data.log.reduce((s, x) => x.a === id && x.day === day ? s + x.n : s, 0));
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
const firstDay = () => data.log.reduce((m, x) => x.day < m ? x.day : m, todayKey());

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

/* ---------- สถิติ ---------- */
function renderStats() {
  const today = todayKey(), its = activeOn(today);
  const doneToday = its.filter(it => valOf(it.id, today) >= it.target).length;
  const allDone = d => { const s = dayScore(d); return s !== null && s >= 1; };
  const start = firstDay();
  const avgOver = n => {
    const ss = []; for (let i = 0; i < n; i++) { const d = addDays(today, -i); if (d < start) break; const s = dayScore(d); if (s !== null) ss.push(s); }
    return ss.length ? ss.reduce((a, b) => a + b, 0) / ss.length : 0;
  };
  let full30 = 0; for (let i = 0; i < 30; i++) { const d = addDays(today, -i); if (d < start) break; if (allDone(d)) full30++; }

  $('statGrid').innerHTML = [
    [`${doneToday}/${its.length}`, 'วันนี้ครบเป้า'], [fmt(streak(allDone)) + ' วัน', 'ครบทุกอย่างต่อเนื่อง'],
    [pctTxt(avgOver(7)) + '%', 'เฉลี่ย 7 วัน'], [pctTxt(avgOver(30)) + '%', 'เฉลี่ย 30 วัน'],
    [fmt(full30) + ' วัน', 'ครบทุกอย่าง (30 วัน)'], [fmt(its.length), 'อาม้าลทั้งหมด'],
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');

  // ปฏิทิน 5 สัปดาห์ เริ่มวันอาทิตย์
  const end = keyToDate(today); end.setDate(end.getDate() + (6 - end.getDay()));
  const first = dayKey(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 34));
  const wd = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(w => `<div class="wd">${w}</div>`).join('');
  let cells = '';
  for (let i = 0; i < 35; i++) {
    const d = addDays(first, i), num = keyToDate(d).getDate();
    if (d > today) { cells += `<div class="c l0 future">${num}</div>`; continue; }
    const s = d < start ? null : dayScore(d);
    const lv = s === null || s === 0 ? 0 : s >= 1 ? 4 : s >= 0.67 ? 3 : s >= 0.34 ? 2 : 1;
    cells += `<div class="c l${lv} ${d === today ? 'today' : ''}" data-d="${d}">${num}</div>`;
  }
  $('calendar').innerHTML = wd + cells;

  $('statItems').innerHTML = active().map(it => {
    const rate = n => {
      let sum = 0, cnt = 0;
      for (let i = 0; i < n; i++) {
        const d = addDays(today, -i);
        if (d < start || (it.created && d < dayKey(it.created))) break;
        sum += ratioOf(it, d); cnt++;
      }
      return cnt ? sum / cnt : 0;
    };
    const st = streak(d => valOf(it.id, d) >= it.target);
    return `<div class="si-row"><div class="top"><b>${esc(it.name)}</b><span>${st ? `ต่อเนื่อง ${fmt(st)} วัน` : ''}</span></div>
      <div class="sub"><span>${esc(it.cat)}</span><span>7 วัน ${pctTxt(rate(7))}% · 30 วัน ${pctTxt(rate(30))}%</span></div></div>`;
  }).join('') || '<p class="muted small">ยังไม่มีอาม้าล</p>';
}
$('calendar').onclick = e => {
  const c = e.target.closest('[data-d]'); if (!c) return;
  viewDay = c.dataset.d; show('home'); renderHome();
};
$('btnStats').onclick = () => { renderStats(); show('stats'); };
$('btnStatsBack').onclick = () => { show('home'); renderHome(); };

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
