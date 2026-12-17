'use strict';
/* บันทึกละหมาดกอฎอ
   - ตั้งจำนวนที่ขาดของแต่ละเวลาเอง แล้วกด +1 ทุกครั้งที่ชดได้
   - ทุกครั้งที่กดเก็บเป็นรายการในสมุด (log) ไม่ใช่ตัวเลขก้อนเดียว
     เพราะรวมข้อมูลจากหลายเครื่องได้ง่าย: เอาทุกรายการของทุกเครื่องมารวมกัน ไม่มีอะไรทับกัน
   - ย้อนกลับ = เพิ่มรายการ −1 (ไม่ลบของเก่า) ด้วยเหตุผลเดียวกัน
   - เก็บในเครื่อง (localStorage) และไฟล์ qada.json ในพื้นที่ซ่อนของแอปใน Google Drive */

const KEY = 'qada-data-v1';
const APP_VERSION = '2026121701';

const PRAYERS = [
  { k: 'fajr', name: 'ศุบฮิ' },
  { k: 'dhuhr', name: 'ซุฮ์รี' },
  { k: 'asr', name: 'อัศริ' },
  { k: 'maghrib', name: 'มัฆริบ' },
  { k: 'isha', name: 'อิชาอ์' },
  { k: 'witr', name: 'วิเตร', note: 'วาญิบ' },
];
const NAME = Object.fromEntries(PRAYERS.map(p => [p.k, p.name]));

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const $ = id => document.getElementById(id);
const fmt = n => Number(n).toLocaleString('th-TH');
const dayKey = t => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* ---------- ข้อมูล ----------
   targets: จำนวนที่ขาดของแต่ละเวลา
   log:     [{ id, p: 'fajr', d: 1 หรือ -1, t: เวลาที่กด }]
   cfgAt:   เวลาที่แก้ targets/opts ล่าสุด ใช้ตัดสินว่าเครื่องไหนใหม่กว่า */
function emptyData() {
  return { targets: Object.fromEntries(PRAYERS.map(p => [p.k, 0])), log: [], opts: { vibrate: true }, cfgAt: 0 };
}
function clean(d) {
  const e = emptyData();
  if (!d || typeof d !== 'object') return e;
  for (const p of PRAYERS) e.targets[p.k] = Math.max(0, parseInt(d.targets && d.targets[p.k], 10) || 0);
  e.log = Array.isArray(d.log) ? d.log.filter(x => x && x.id && NAME[x.p] && (x.d === 1 || x.d === -1) && x.t) : [];
  e.opts = Object.assign(e.opts, d.opts);
  e.cfgAt = Number(d.cfgAt) || 0;
  return e;
}
let data = load();
function load() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return emptyData(); }
}
function save(kind) {
  if (kind === 'cfg') data.cfgAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
  gsync.queue();
}

const doneOf = k => data.log.reduce((s, x) => x.p === k ? s + x.d : s, 0);
const leftOf = k => Math.max(0, data.targets[k] - doneOf(k));
const totalTarget = () => PRAYERS.reduce((s, p) => s + data.targets[p.k], 0);
const totalDone = () => PRAYERS.reduce((s, p) => s + Math.max(0, Math.min(doneOf(p.k), data.targets[p.k])), 0);
const hasTargets = () => totalTarget() > 0;
const pctOf = (d, t) => t ? Math.floor(d / t * 1000) / 10 : 0;

/* รวมข้อมูลสองชุด: สมุดเอาทุกรายการ (ไม่ซ้ำ id), จำนวนที่ขาดเอาชุดที่แก้ล่าสุด */
function merge(a, b) {
  const seen = new Map();
  for (const x of a.log) seen.set(x.id, x);
  for (const x of b.log) seen.set(x.id, x);
  const newer = (b.cfgAt || 0) > (a.cfgAt || 0) ? b : a;
  return {
    targets: Object.assign({}, newer.targets),
    opts: Object.assign({}, newer.opts),
    cfgAt: newer.cfgAt,
    log: [...seen.values()].sort((x, y) => x.t - y.t),
  };
}
const sameData = (a, b) => a.log.length === b.log.length && a.cfgAt === b.cfgAt;

/* ---------- Google Drive ----------
   ใช้ Client ID เดียวกับแอป "หนังสือ" (โดเมนเดียวกันบน GitHub Pages)
   เก็บไฟล์ qada.json ในพื้นที่ซ่อนของแอปใน Drive (appDataFolder) */
const G_CLIENT_ID = '922844618672-onl873lknucvqdbcou5ogio3vtqm1oub.apps.googleusercontent.com';
const G_SCOPES = 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.appdata';
const G_FILE = 'qada.json';
const KEY_GUSER = 'qada-guser', KEY_GTOKEN = 'qada-gtoken';
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

const gsync = {
  user: lsGet(KEY_GUSER),          // { email }
  tok: lsGet(KEY_GTOKEN),          // { token, exp }
  client: null, pending: null, fileId: null,
  state: 'idle',                   // idle | syncing | ok | need | error
  timer: null, busy: false, again: false,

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
      const b = 'qada' + Math.random().toString(36).slice(2);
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
      if (!sameData(merged, data)) {
        data = merged;
        try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
        refreshView();
      }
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

/* ---------- หน้าหลัก ---------- */
function renderHome() {
  $('today').textContent = new Date().toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long' });
  const has = hasTargets();
  $('empty').classList.toggle('hidden', has);
  $('summary').classList.toggle('hidden', !has);
  $('prayerList').classList.toggle('hidden', !has);
  if (!has) return;

  const T = totalTarget(), D = totalDone(), L = T - D, pct = pctOf(D, T);
  const today = dayKey(Date.now());
  const todayN = data.log.reduce((s, x) => dayKey(x.t) === today ? s + x.d : s, 0);
  $('summary').classList.toggle('done', L === 0);
  $('summary').innerHTML = L === 0
    ? `<div class="alldone">ชดครบทุกเวลาแล้ว อัลฮัมดุลิลลาฮ์</div><div class="sub"><span>รวม ${fmt(T)} ครั้ง</span></div>`
    : `<div class="big"><b>${fmt(L)}</b><span>ครั้งที่ยังเหลือ</span></div>
       <div class="bar"><i style="width:${pct}%"></i></div>
       <div class="sub"><span>ชดแล้ว ${fmt(D)} / ${fmt(T)} (${pct}%)</span><span>วันนี้ ${fmt(todayN)}</span></div>`;

  $('prayerList').innerHTML = PRAYERS.filter(p => data.targets[p.k] > 0).map(p => {
    const t = data.targets[p.k], d = Math.max(0, Math.min(doneOf(p.k), t)), l = t - d, w = t ? d / t * 100 : 0;
    return `<div class="p-card ${l === 0 ? 'done' : ''}" data-k="${p.k}">
      <div class="p-info">
        <div class="p-name">${p.name}<span class="p-pct">${pctOf(d, t)}%</span></div>
        <div class="p-left">${l === 0 ? 'ครบ ✓' : fmt(l) + '<small>เหลือ</small>'}</div>
        <div class="p-sub">ชดแล้ว ${fmt(d)} / ${fmt(t)}</div>
        <div class="bar"><i style="width:${w}%"></i></div>
      </div>
      <div class="p-btns">
        <button class="undo" data-a="undo" ${d > 0 ? '' : 'disabled'} aria-label="ย้อนกลับ ${p.name}">↶</button>
        <button class="plus" data-a="plus" aria-label="ชด${p.name}แล้ว 1 ครั้ง">${l === 0 ? '✓ ครบ' : '+1'}</button>
      </div>
    </div>`;
  }).join('');
}

$('prayerList').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const k = b.closest('.p-card').dataset.k;
  if (b.dataset.a === 'plus') {
    if (leftOf(k) === 0) { toast(`${NAME[k]} ครบแล้ว`); return; }
    // การ์ดยืนยันก่อนบันทึก กันกดพลาด
    if (!await ask({ title: `ชด${NAME[k]}แล้ว 1 ครั้ง?`,
      text: `เหลือ ${fmt(leftOf(k))} → ${fmt(leftOf(k) - 1)} ครั้ง`, ok: 'ยืนยัน' })) return;
    if (leftOf(k) === 0) return;
    data.log.push({ id: uid(), p: k, d: 1, t: Date.now() });
    save();
    const finished = leftOf(k) === 0;
    buzz(finished);
    renderHome();
    const nb = document.querySelector(`.p-card[data-k="${k}"] .plus`);
    if (nb) { nb.classList.add('bump'); setTimeout(() => nb.classList.remove('bump'), 100); }
    toast(finished ? `${NAME[k]} ครบแล้ว อัลฮัมดุลิลลาฮ์` : `${NAME[k]} +1 · เหลือ ${fmt(leftOf(k))}`);
  } else {
    if (Math.min(doneOf(k), data.targets[k]) <= 0) return;
    const d0 = Math.min(doneOf(k), data.targets[k]);
    if (!await ask({ title: `ย้อนกลับ${NAME[k]} 1 ครั้ง?`,
      text: `ชดแล้ว ${fmt(d0)} → ${fmt(d0 - 1)} ครั้ง`, ok: 'ย้อนกลับ', danger: true })) return;
    if (Math.min(doneOf(k), data.targets[k]) <= 0) return;
    data.log.push({ id: uid(), p: k, d: -1, t: Date.now() });
    save(); renderHome(); toast(`ย้อนกลับ ${NAME[k]} 1 ครั้ง`);
  }
});

/* ---------- ตั้งจำนวนที่ขาด ---------- */
function openSetup() {
  $('setupList').innerHTML = PRAYERS.map(p => {
    const d = doneOf(p.k);
    return `<label class="set-row">
      <span class="nm">${p.name}${p.note ? ` <small>${p.note}</small>` : ''}${d > 0 ? `<small>ชดไปแล้ว ${fmt(d)}</small>` : ''}</span>
      <input type="number" inputmode="numeric" min="0" data-k="${p.k}" value="${data.targets[p.k] || ''}" placeholder="0">
      <span class="unit">ครั้ง</span>
    </label>`;
  }).join('');
  show('setup');
}
$('btnFirstSetup').onclick = openSetup;
$('btnEditTargets').onclick = openSetup;
$('btnSetupCancel').onclick = () => { show('home'); renderHome(); };
$('btnSetupSave').onclick = async () => {
  const next = {};
  $('setupList').querySelectorAll('input').forEach(i => { next[i.dataset.k] = Math.max(0, parseInt(i.value, 10) || 0); });
  const low = PRAYERS.filter(p => next[p.k] < doneOf(p.k));
  if (low.length && !await ask({ title: 'ตัวเลขน้อยกว่าที่ชดไปแล้ว',
    text: low.map(p => `${p.name}: ใส่ ${fmt(next[p.k])} แต่ชดไปแล้ว ${fmt(doneOf(p.k))}`).join('\n') + '\n\nเวลาเหล่านี้จะแสดงว่าครบแล้ว',
    ok: 'บันทึก' })) return;
  data.targets = next; save('cfg');
  show('home'); renderHome(); toast('บันทึกแล้ว');
};

/* ---------- สถิติ ---------- */
const thDate = (t, o) => new Date(t).toLocaleDateString('th-TH', o);
function renderStats() {
  const T = totalTarget(), D = totalDone(), L = T - D;
  const net = data.log.reduce((s, x) => s + x.d, 0);
  const first = data.log.length ? data.log[0].t : null;
  const days = first ? Math.max(1, Math.round((new Date(dayKey(Date.now())) - new Date(dayKey(first))) / 864e5) + 1) : 0;
  const avg = days ? net / days : 0;
  const today = dayKey(Date.now());
  const todayN = data.log.reduce((s, x) => dayKey(x.t) === today ? s + x.d : s, 0);
  let eta = '–';
  if (L === 0 && T > 0) eta = 'ครบแล้ว';
  else if (avg > 0) eta = thDate(Date.now() + Math.ceil(L / avg) * 864e5, { day: 'numeric', month: 'short', year: '2-digit' });

  $('statGrid').innerHTML = [
    [fmt(D), 'ชดแล้วทั้งหมด'], [fmt(L), 'ยังเหลือ'],
    [fmt(todayN), 'วันนี้'], [avg ? avg.toFixed(1) : '0', 'เฉลี่ยต่อวัน'],
    [days ? fmt(days) : '0', 'วันที่ใช้แอป'], [eta, 'คาดว่าครบ'],
  ].map(([b, s]) => `<div class="stat"><b>${b}</b><span>${s}</span></div>`).join('');

  $('statPrayers').innerHTML = PRAYERS.map(p => {
    const t = data.targets[p.k], d = Math.max(0, Math.min(doneOf(p.k), t));
    return `<div class="sp-row"><div class="top"><b>${p.name}</b><span>${fmt(d)} / ${fmt(t)} · ${pctOf(d, t)}%</span></div>
      <div class="bar"><i style="width:${t ? d / t * 100 : 0}%"></i></div></div>`;
  }).join('');

  // ประวัติรายวัน ใหม่สุดก่อน
  const byDay = new Map();
  for (const x of data.log) {
    const k = dayKey(x.t);
    if (!byDay.has(k)) byDay.set(k, {});
    const o = byDay.get(k); o[x.p] = (o[x.p] || 0) + x.d;
  }
  const keys = [...byDay.keys()].sort().reverse();
  const SHOW = 60;
  $('history').innerHTML = keys.length ? keys.slice(0, SHOW).map(k => {
    const o = byDay.get(k), sum = Object.values(o).reduce((a, b) => a + b, 0);
    const items = PRAYERS.filter(p => o[p.k]).map(p => `${p.name} ${o[p.k] > 0 ? '+' : ''}${o[p.k]}`).join(' · ');
    return `<div class="h-day"><div class="d">${thDate(k + 'T00:00', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' })}<span>${sum > 0 ? '+' : ''}${sum}</span></div>
      <div class="items">${items || 'ย้อนกลับทั้งหมด'}</div></div>`;
  }).join('') + (keys.length > SHOW ? `<div class="h-more">แสดง ${SHOW} วันล่าสุด</div>` : '')
    : '<p class="muted small">ยังไม่มีประวัติ</p>';
}
$('btnStats').onclick = () => { renderStats(); show('stats'); };
$('btnStatsBack').onclick = () => { show('home'); renderHome(); };

/* ---------- ตั้งค่า ---------- */
$('btnSettings').onclick = () => { $('optVibrate').checked = data.opts.vibrate; renderAccount(); show('settings'); };
$('btnSetBack').onclick = () => { show('home'); renderHome(); };
$('appVersion').textContent = 'เวอร์ชัน ' + APP_VERSION;
$('optVibrate').onchange = e => { data.opts.vibrate = e.target.checked; save('cfg'); };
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
    if (!d || !d.targets || !Array.isArray(d.log)) throw 0;
    const inc = clean(d); inc.cfgAt = Date.now();     // จำนวนที่ขาดใช้ของที่นำเข้า
    data = merge(data, inc); save(); renderHome(); toast('นำเข้าแล้ว');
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
}

/* เริ่ม */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (gsync.timer) gsync.sync(); return; }
  if (gsync.user && gsync.hasToken()) gsync.sync();      // กลับมาเปิดแอป ดึงของจากเครื่องอื่น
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
    if (!hadSW || reloaded || !$('modal').classList.contains('hidden')) return;
    reloaded = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(reg => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); }))
    .catch(() => {});
}
