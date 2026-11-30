/* ระบบบัญชีรายรับ-รายจ่าย ค่ายปรับพฤติกรรมนักเรียน */
(() => {
  'use strict';

  // ================= Config & State =================
  const API_URL = ((window.CONFIG && window.CONFIG.API_URL) || '').trim();
  const DEMO = !API_URL || /[?&]demo=1/.test(location.search);
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const S = {
    token: LS.get('ca_token') || '',
    user: null, settings: {}, categories: [], years: [], year: 0,
    students: [], parentsByStudent: {}, myStudents: [], cache: {},
  };
  const DEFAULT_LOGO = 'img/logo.png';
  const METHODS = ['เงินสด', 'โอนเงิน', 'อื่นๆ'];
  const METHOD_LABEL = 'วิธีการสนับสนุนกิจกรรม';

  // ================= Helpers =================
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const money = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sum = (arr, k = 'amount') => arr.reduce((a, b) => a + (Number(b[k]) || 0), 0);
  const active = (r) => r.status !== 'cancelled';
  const curBE = () => new Date().getFullYear() + 543;
  const isStaff = () => S.user && ['staff', 'assistant', 'admin'].indexOf(S.user.role) >= 0;
  const isAdmin = () => S.user && S.user.role === 'admin';
  const canManage = () => S.user && (S.user.role === 'admin' || S.user.role === 'assistant');
  /** สิทธิ์แก้ไข/ยกเลิก/จัดการรูป — ผู้ช่วยแอดมินต้องได้รับอนุญาตจากแอดมินแยกรายรับ/รายจ่าย */
  const canEdit = (type) => {
    if (!S.user) return false;
    if (S.user.role === 'admin' || S.user.role === 'staff') return true;
    if (S.user.role === 'assistant') return !!(S.user.perms && S.user.perms[type === 'expense' ? 'editExpense' : 'editIncome']);
    return false;
  };
  const logo = () => S.settings.logo_data || DEFAULT_LOGO;
  const TH_M = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const TH_MS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  function todayISO() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  function thDate(d, short) {
    if (!d) return '-';
    const p = String(d).slice(0, 10).split('-').map(Number);
    if (!p[0] || !p[1]) return esc(d);
    return short ? `${p[2]} ${TH_MS[p[1] - 1]} ${String(p[0] + 543).slice(-2)}` : `${p[2]} ${TH_M[p[1] - 1]} ${p[0] + 543}`;
  }
  function normPhone(p) {
    let s = String(p || '').replace(/\D/g, '');
    if (s.length === 9 && s[0] !== '0') s = '0' + s;
    return s;
  }
  function fmtPhone(p) {
    const s = normPhone(p);
    if (s.length === 10) return `${s.slice(0, 3)}-${s.slice(3, 6)}-${s.slice(6)}`;
    if (s.length === 9) return `${s.slice(0, 2)}-${s.slice(2, 5)}-${s.slice(5)}`;
    return s;
  }
  function classOf(o) { return [o.grade, o.room].filter(Boolean).join('/'); }
  /** รายการในบิลรายจ่าย (รองรับข้อมูลแบบเดิมที่มีรายการเดียว) */
  function expLines(r) {
    try {
      const a = JSON.parse(r.items || '');
      if (Array.isArray(a) && a.length) return a.map((l) => ({ item: l.item || '', category: l.category || '', amount: Number(l.amount) || 0 }));
    } catch (e) {}
    return [{ item: r.item || '', category: r.category || '', amount: Number(r.amount) || 0 }];
  }

  function bahtText(num) {
    const N = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const U = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
    function readInt(str) {
      str = String(str).replace(/^0+/, '');
      if (!str) return '';
      if (str.length > 6) return readInt(str.slice(0, -6)) + 'ล้าน' + readInt(str.slice(-6));
      let out = '';
      const len = str.length;
      for (let i = 0; i < len; i++) {
        const d = +str[i], pos = len - i - 1;
        if (d === 0) continue;
        if (pos === 0 && d === 1 && len > 1) out += 'เอ็ด';
        else if (pos === 1 && d === 2) out += 'ยี่';
        else if (pos === 1 && d === 1) out += '';
        else out += N[d];
        out += U[pos];
      }
      return out;
    }
    const v = Math.round(Math.abs(Number(num) || 0) * 100);
    const baht = Math.floor(v / 100), st = v % 100;
    if (!baht && !st) return 'ศูนย์บาทถ้วน';
    let s = '';
    if (baht) s += readInt(String(baht)) + 'บาท';
    s += st ? readInt(String(st)) + 'สตางค์' : 'ถ้วน';
    return s;
  }

  // ================= Icons =================
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    in: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7.5 12.5 12 17l4.5-4.5"/>',
    ex: '<circle cx="12" cy="12" r="9"/><path d="M12 17V7M7.5 11.5 12 7l4.5 4.5"/>',
    receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    report: '<path d="M4 20V11M10 20V5M16 20v-7M21 20H3"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4a4 4 0 0 1 0 8M22 21c0-3-2-5-4-5.5"/>',
    parent: '<circle cx="8" cy="7" r="3.5"/><circle cx="17" cy="10" r="2.5"/><path d="M2 21c0-3.5 2.5-6 6-6s6 2.5 6 6M14.5 21c0-2 1.2-4.5 2.5-4.5s4 1.5 4 4.5"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>',
    wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><circle cx="16" cy="14" r="1.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M16 7l3 3M14 9l2 2"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>',
    undo: '<path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 7"/>',
    swap: '<path d="M17 3l4 4-4 4M3 7h18M7 21l-4-4 4-4M21 17H3"/>',
    crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    pen: '<path d="M3 21c3-1 5-3 7-6l8-8a2.1 2.1 0 0 0-3-3l-8 8c-3 2-5 4-6 7z"/><path d="M14 6l3 3"/><path d="M15 21h6"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  };
  const ic = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ''}</svg>`;

  // ================= API =================
  async function api(action, data = {}) {
    if (DEMO) {
      try { return await window.DemoAPI.call(action, data, S.token); }
      catch (e) { if (e.message === 'SESSION_EXPIRED') { sessionExpired(); throw new Error('หมดเวลาการใช้งาน'); } throw e; }
    }
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, token: S.token, data }),
      });
    } catch (e) {
      throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต');
    }
    let j;
    try { j = await res.json(); } catch (e) { throw new Error('เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (ตรวจสอบการ Deploy Apps Script)'); }
    if (!j.ok) {
      if (j.error === 'SESSION_EXPIRED') { sessionExpired(); throw new Error('หมดเวลาการใช้งาน'); }
      throw new Error(j.error || 'เกิดข้อผิดพลาด');
    }
    return j.data;
  }
  function sessionExpired() {
    if (!S.user) return;
    toast('หมดเวลาการใช้งาน กรุณาเข้าสู่ระบบใหม่', 'err');
    clearSession();
    renderLogin();
  }
  function setToken(t) { S.token = t || ''; if (t) LS.set('ca_token', t); else LS.del('ca_token'); }
  function clearSession() { setToken(''); S.user = null; S.cache = {}; }

  // ================= UI primitives =================
  function toast(msg, type = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = (type === 'ok' ? ic('check') : type === 'err' ? ic('alert') : '') + `<span>${esc(msg)}</span>`;
    el.querySelectorAll('svg').forEach((s) => { s.style.width = '18px'; s.style.height = '18px'; });
    $('#toastRoot').appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 3200);
    setTimeout(() => el.remove(), 3600);
  }

  const OPEN_MODALS = [];
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || ddState) return;
    const top = OPEN_MODALS[OPEN_MODALS.length - 1];
    if (top && top.dismissable) top.close();
  });
  function closeAllModals() { OPEN_MODALS.slice().reverse().forEach((m) => { if (m.dismissable) m.close(); }); }
  function modal({ title, body = '', footer = '', size = '', onClose, dismissable = true }) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true">
      <div class="modal-h"><h3>${title}</h3><button class="btn icon ghost" data-x aria-label="ปิด">${ic('x')}</button></div>
      <div class="modal-b"></div>
      ${footer !== null ? '<div class="modal-f"></div>' : ''}</div>`;
    const b = $('.modal-b', bg), f = $('.modal-f', bg);
    if (typeof body === 'string') b.innerHTML = body; else b.appendChild(body);
    if (f) { if (typeof footer === 'string') f.innerHTML = footer; else f.appendChild(footer); if (!footer) f.remove(); }
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      OPEN_MODALS.splice(OPEN_MODALS.indexOf(entry), 1);
      bg.remove(); hideDD();
      if (updateFound && !OPEN_MODALS.length && !$('#updateBar')) setTimeout(() => onUpdate(updateFound), 300);
      if (!$('.modal-bg')) document.body.style.overflow = '';
      onClose && onClose();
    };
    const entry = { close, dismissable, bg };
    OPEN_MODALS.push(entry);
    $('[data-x]', bg).onclick = () => close();
    if (dismissable) bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
    $('#modalRoot').appendChild(bg);
    document.body.style.overflow = 'hidden';
    return { el: bg, body: b, foot: f, close };
  }

  function confirmBox({ title = 'ยืนยัน', html = '', ok = 'ยืนยัน', cancel = 'ยกเลิก', icon = 'alert', tone = '' }) {
    return new Promise((resolve) => {
      let done = false;
      const m = modal({
        title, size: '',
        body: `<div class="confirm-box"><div class="big-ico" style="${tone === 'pink' ? 'background:var(--pink);color:var(--pink-d)' : tone === 'mint' ? 'background:var(--mint);color:var(--mint-d)' : ''}">${ic(icon)}</div>${html}</div>`,
        footer: `<button class="btn ghost" data-no>${cancel}</button><button class="btn ${tone}" data-ok>${ok}</button>`,
        onClose: () => { if (!done) resolve(false); },
      });
      $('[data-no]', m.el).onclick = () => { done = true; m.close(); resolve(false); };
      $('[data-ok]', m.el).onclick = () => { done = true; m.close(); resolve(true); };
    });
  }

  function promptBox({ title, label, value = '', ok = 'บันทึก', type = 'text', textarea = false }) {
    return new Promise((resolve) => {
      let done = false;
      const m = modal({
        title,
        body: `<div class="field"><label>${label}</label>${textarea ? `<textarea class="input" id="pv">${esc(value)}</textarea>` : `<input class="input" id="pv" type="${type}" value="${esc(value)}">`}</div>`,
        footer: `<button class="btn ghost" data-no>ยกเลิก</button><button class="btn" data-ok>${ok}</button>`,
        onClose: () => { if (!done) resolve(null); },
      });
      const inp = $('#pv', m.el);
      setTimeout(() => inp.focus(), 50);
      $('[data-no]', m.el).onclick = () => { done = true; m.close(); resolve(null); };
      $('[data-ok]', m.el).onclick = () => { done = true; const v = inp.value; m.close(); resolve(v); };
    });
  }

  async function busy(btn, fn) {
    if (!btn) return fn();
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner" style="width:18px;height:18px;border-width:3px;border-color:rgba(255,255,255,.4);border-top-color:currentColor"></span> กำลังดำเนินการ...`;
    try { return await fn(); }
    catch (e) { toast(e.message || String(e), 'err'); throw e; }
    finally { btn.disabled = false; btn.innerHTML = old; }
  }
  const quiet = (p) => p.catch(() => {});

  // ================= Libraries (lazy) =================
  const LIBS = {
    xlsx: ['js/vendor/xlsx.full.min.js', () => window.XLSX],
    h2c: ['js/vendor/html2canvas.min.js', () => window.html2canvas],
    pdf: ['js/vendor/jspdf.umd.min.js', () => window.jspdf],
  };
  const libLoading = {};
  function lib(name) {
    const [src, get] = LIBS[name];
    if (get()) return Promise.resolve(get());
    if (!libLoading[name]) {
      libLoading[name] = new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = src; s.onload = () => res(get()); s.onerror = () => rej(new Error('โหลดไฟล์ระบบไม่สำเร็จ: ' + src));
        document.head.appendChild(s);
      });
    }
    return libLoading[name];
  }

  // ================= Images =================
  function compressImage(file, max = 1600, q = 0.82) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type) && !/\.(jpe?g|png|gif|webp|heic|heif|bmp)$/i.test(file.name)) {
        reject(new Error('รองรับเฉพาะไฟล์รูปภาพ: ' + file.name)); return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', q));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('อ่านไฟล์รูปไม่ได้: ' + file.name)); };
      img.src = url;
    });
  }
  async function filesToDataUrls(fileList) {
    const out = [];
    for (const f of Array.from(fileList)) out.push(await compressImage(f));
    return out;
  }
  function imagesLoaded(root) {
    const imgs = $$('img', root);
    return Promise.all(imgs.map((i) => (i.complete ? 1 : new Promise((r) => { i.onload = i.onerror = r; }))));
  }

  // ================= ลายเซ็น: เขียนบนจอ / ถ่ายรูป / เลือกไฟล์ → ตัดขอบเหลือแต่ลายเซ็น =================
  const SIG_MAX_W = 700, SIG_MAX_H = 260;
  function fitCanvas(src, maxW = SIG_MAX_W, maxH = SIG_MAX_H) {
    const k = Math.min(1, maxW / src.width, maxH / src.height);
    if (k >= 1) return src;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  /** ตัดขอบโปร่งใสออกจากภาพที่วาด */
  function trimDrawn(canvas) {
    const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const pad = Math.round(Math.max(w, h) * 0.01) + 4;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const c = document.createElement('canvas');
    c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
    c.getContext('2d').drawImage(canvas, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    return fitCanvas(c).toDataURL('image/png');
  }
  function loadImageFile(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('อ่านไฟล์รูปไม่ได้')); };
      img.src = url;
    });
  }
  /**
   * แยกลายเซ็นออกจากรูปถ่าย/ไฟล์
   * 1) หาเส้นหมึกที่เข้มกว่าพื้นรอบข้าง (ทนแสงไม่สม่ำเสมอ/เงาจางๆ)
   * 2) แยกเป็นกลุ่มเส้น แล้วตัด "สิ่งแวดล้อม" ทิ้ง: ขอบกระดาษ/ขอบโต๊ะ (เส้นยาวเกือบเต็มรูป), เงาและวัตถุทึบ (ปากกา นิ้ว),
   *    สิ่งที่โดนขอบรูปตัด, ตัวพิมพ์ที่เรียงเป็นแถว, จุดเปื้อนเล็กๆ
   * 3) อัตโนมัติ: เลือกกลุ่มเส้นรอบเส้นที่ใหญ่ที่สุด · ครอบเอง: ใช้ทุกเส้นที่ผ่านการกรองในกรอบ
   * 4) ทำพื้นหลังโปร่งใส แล้วตัดภาพให้ชิดลายเซ็นจริง
   * strength 0.5–2: มาก = เก็บเส้นจางได้มากขึ้น · region = กรอบครอบเอง {x,y,w,h} สัดส่วน 0–1
   */
  function extractSignature(img, strength = 1, region = null, keepFrame = false) {
    const NW = img.naturalWidth, NH = img.naturalHeight;
    const sx = region ? region.x * NW : 0, sy = region ? region.y * NH : 0, sw = region ? region.w * NW : NW, sh = region ? region.h * NH : NH;
    const k = Math.min(1, 1400 / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    const px = cx.getImageData(0, 0, w, h).data;
    const N = w * h, lum = new Float32Array(N);
    for (let i = 0; i < N; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    // ค่าเฉลี่ยความสว่างรอบจุด (integral image)
    const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += lum[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row; } }
    const r = Math.max(10, Math.round(Math.min(w, h) / 18));
    const mean = new Float32Array(N);
    for (let y = 0; y < h; y++) {
      const ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1);
        mean[y * w + x] = (I[yb * W1 + xb] - I[ya * W1 + xb] - I[yb * W1 + xa] + I[ya * W1 + xa]) / ((yb - ya) * (xb - xa));
      }
    }
    const C = 18 / strength;
    const mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (lum[i] < mean[i] - C && lum[i] < 215) mask[i] = 1;
    // กลุ่มเส้น (connected components)
    const lab = new Int32Array(N), stack = new Int32Array(N), comps = [null];
    for (let i = 0; i < N; i++) {
      if (!mask[i] || lab[i]) continue;
      const id = comps.length; let sp = 0; stack[sp++] = i; lab[i] = id;
      const c = { id, x0: w, y0: h, x1: 0, y1: 0, area: 0, edge: 0 };
      while (sp) {
        const p = stack[--sp], x = p % w, y = (p - x) / w;
        c.area++;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mask[p - 1] || !mask[p + 1] || !mask[p - w] || !mask[p + w]) c.edge++;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx; if (mask[q] && !lab[q]) { lab[q] = id; stack[sp++] = q; }
        }
      }
      comps.push(c);
    }
    const minArea = Math.max(8, N * 0.00003);
    const bw = (c) => c.x1 - c.x0 + 1, bh = (c) => c.y1 - c.y0 + 1;
    const density = (c) => c.area / (bw(c) * bh(c));
    const touches = (c) => c.x0 <= 1 || c.y0 <= 1 || c.x1 >= w - 2 || c.y1 >= h - 2;
    // ความกว้างเส้นโดยประมาณ = 2 × พื้นที่ ÷ จำนวนจุดขอบ (เส้นลายเซ็นบาง · ปากกา/นิ้ว/เงาหนา)
    const strokeW = (c) => (2 * c.area) / Math.max(1, c.edge);
    const isEnv = (c) => {
      const sW = bw(c) / w, sH = bh(c) / h, big = Math.max(bw(c), bh(c));
      if (!region && (sW > 0.9 || sH > 0.9)) return true;                       // ขอบกระดาษ/ขอบโต๊ะ
      if (c.area > 120 && density(c) > 0.42) return true;                       // ก้อนทึบ
      if (c.area > 80 && strokeW(c) > Math.max(9, big * 0.05)) return true;     // วัตถุหนา เช่น ปากกา นิ้ว เงา
      if (!region && touches(c)) return true;                                   // ของที่โดนขอบรูปตัด (อยู่นอกกระดาษ)
      if (region && touches(c) && (sW > 0.97 || sH > 0.97)) return true;        // เส้นตรงยาวพาดทั้งกรอบ
      return false;
    };
    let cand = comps.slice(1).filter((c) => c.area >= minArea && !isEnv(c)).sort((a, b) => b.area - a.area);
    // ตัวพิมพ์ที่เรียงเป็นแถว: กลุ่มเล็กๆ ขนาดเท่ากันหลายตัวในแนวเดียวกัน
    const rowsOf = {};
    cand.forEach((c) => { const key = Math.round((c.y0 + c.y1) / 2 / Math.max(6, bh(c))) + ':' + Math.round(bh(c) / 4); (rowsOf[key] = rowsOf[key] || []).push(c); });
    const printed = new Set();
    Object.values(rowsOf).forEach((g) => {
      if (g.length < 6) return;
      const hs = g.map(bh), avg = hs.reduce((a, b) => a + b, 0) / hs.length;
      if (hs.every((v) => Math.abs(v - avg) < avg * 0.35) && g.every((c) => density(c) > 0.3)) g.forEach((c) => printed.add(c.id));
    });
    cand = cand.filter((c) => !printed.has(c.id));
    if (!cand.length && !keepFrame) return null;
    const used = new Set();
    let sel;
    if (region) {
      cand.forEach((c) => { if (c.area >= minArea * 2 || cand.length < 4) used.add(c.id); });
      if (!used.size && cand.length) used.add(cand[0].id);
    } else {
      used.add(cand[0].id);
      sel = { x0: cand[0].x0, y0: cand[0].y0, x1: cand[0].x1, y1: cand[0].y1 };
      const gap = Math.max(14, Math.max(w, h) * 0.06);
      for (let changed = true; changed;) {
        changed = false;
        for (const c of cand) {
          if (used.has(c.id)) continue;
          const dx = Math.max(0, c.x0 - sel.x1, sel.x0 - c.x1), dy = Math.max(0, c.y0 - sel.y1, sel.y0 - c.y1);
          if (dx <= gap && dy <= gap * 0.6) {
            used.add(c.id); changed = true;
            sel.x0 = Math.min(sel.x0, c.x0); sel.y0 = Math.min(sel.y0, c.y0); sel.x1 = Math.max(sel.x1, c.x1); sel.y1 = Math.max(sel.y1, c.y1);
          }
        }
      }
    }
    // หน้ากากเฉพาะเส้นที่เลือก (ขยาย 2px ให้ขอบเส้นเนียน)
    const keep = new Uint8Array(N);
    let X0 = w, Y0 = h, X1 = -1, Y1 = -1;
    for (let i = 0; i < N; i++) {
      if (!lab[i] || !used.has(lab[i])) continue;
      const x = i % w, y = (i - x) / w;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h) keep[ny * w + nx] = 1;
      }
    }
    // สร้างภาพพื้นโปร่งใส + หาขอบเขตจริงของหมึก
    const full = new Uint8ClampedArray(N);
    for (let i = 0; i < N; i++) {
      if (!keep[i]) continue;
      const a = Math.max(0, Math.min(1, (mean[i] - lum[i] - C * 0.35) / (C * 1.1)));
      if (a < 0.08) continue;
      full[i] = Math.round(a * 255);
      if (a > 0.3) { const x = i % w, y = (i - x) / w; if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y; }
    }
    if (X1 < 0 && !keepFrame) return null;
    const pad = 4;
    if (keepFrame) { X0 = 0; Y0 = 0; X1 = w - 1; Y1 = h - 1; } // ได้กรอบแบบไหนเอาแบบนั้น
    else { X0 = Math.max(0, X0 - pad); Y0 = Math.max(0, Y0 - pad); X1 = Math.min(w - 1, X1 + pad); Y1 = Math.min(h - 1, Y1 + pad); }
    const ow = X1 - X0 + 1, oh = Y1 - Y0 + 1;
    const out = document.createElement('canvas'); out.width = ow; out.height = oh;
    const ox = out.getContext('2d'), od = ox.createImageData(ow, oh);
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
      const a = full[(y + Y0) * w + (x + X0)], o = (y * ow + x) * 4;
      od.data[o] = 22; od.data[o + 1] = 28; od.data[o + 2] = 70; od.data[o + 3] = a;
    }
    ox.putImageData(od, 0, 0);
    // กรอบเทียบกับรูปเต็ม (ใช้เป็นจุดเริ่มของ "ครอบเอง")
    const rx = (region ? region.x : 0) + (X0 / w) * (region ? region.w : 1), ry = (region ? region.y : 0) + (Y0 / h) * (region ? region.h : 1);
    const rect = region || { x: rx, y: ry, w: (ow / w), h: (oh / h) };
    return { data: fitCanvas(out).toDataURL('image/png'), rect };
  }

  /** ตัดรูปตามกรอบ โดยไม่แต่งภาพ (ภาพตามที่ครอบ) */
  function rawCrop(img, r) {
    const NW = img.naturalWidth, NH = img.naturalHeight;
    const sx = r.x * NW, sy = r.y * NH, sw = Math.max(1, r.w * NW), sh = Math.max(1, r.h * NH);
    const c = document.createElement('canvas'); c.width = Math.round(sw); c.height = Math.round(sh);
    c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    return fitCanvas(c).toDataURL('image/jpeg', 0.92);
  }

  /** กรอบครอบรูปแบบลากได้: ลากในกรอบ = เลื่อน · ลากมุม = ย่อ/ขยาย · ลากนอกกรอบ = วาดกรอบใหม่ */
  function cropEditor(holder, img, rect, onChange) {
    const cv = document.createElement('canvas'); cv.className = 'crop-cv';
    holder.innerHTML = ''; holder.appendChild(cv);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const dw = Math.max(200, (holder.clientWidth || 332) - 12);
    const scale = Math.min(dw / img.naturalWidth, 380 / img.naturalHeight);
    const W = Math.round(img.naturalWidth * scale), H = Math.round(img.naturalHeight * scale);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const ctx = cv.getContext('2d');
    let r = Object.assign({ x: 0.1, y: 0.3, w: 0.8, h: 0.4 }, rect || {});
    const HS = 16; // ขนาดจุดจับมุม (px)
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.drawImage(img, 0, 0, W, H);
      const x = r.x * W, y = r.y * H, w = r.w * W, h = r.h * H;
      ctx.fillStyle = 'rgba(30,20,60,.5)';
      ctx.fillRect(0, 0, W, y); ctx.fillRect(0, y + h, W, H - y - h); ctx.fillRect(0, y, x, h); ctx.fillRect(x + w, y, W - x - w, h);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
      ctx.fillStyle = '#7b62c9';
      [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].forEach(([a, b]) => { ctx.fillRect(a - HS / 2, b - HS / 2, HS, HS); ctx.strokeRect(a - HS / 2, b - HS / 2, HS, HS); });
    };
    const clamp = () => {
      r.w = Math.max(0.04, Math.min(1, r.w)); r.h = Math.max(0.03, Math.min(1, r.h));
      r.x = Math.max(0, Math.min(1 - r.w, r.x)); r.y = Math.max(0, Math.min(1 - r.h, r.y));
    };
    let mode = null, start = null, r0 = null;
    const pt = (e) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) / W, y: (e.clientY - b.top) / H }; };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault(); cv.setPointerCapture(e.pointerId);
      const p = pt(e), tx = (HS * 1.2) / W, ty = (HS * 1.2) / H;
      start = p; r0 = Object.assign({}, r);
      const near = (cx, cy) => Math.abs(p.x - cx) < tx && Math.abs(p.y - cy) < ty;
      if (near(r.x, r.y)) mode = 'tl'; else if (near(r.x + r.w, r.y)) mode = 'tr'; else if (near(r.x, r.y + r.h)) mode = 'bl'; else if (near(r.x + r.w, r.y + r.h)) mode = 'br';
      else if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) mode = 'move';
      else { mode = 'br'; r = { x: p.x, y: p.y, w: 0.04, h: 0.03 }; r0 = Object.assign({}, r); }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!mode) return; e.preventDefault();
      const p = pt(e), dx = p.x - start.x, dy = p.y - start.y;
      if (mode === 'move') { r.x = r0.x + dx; r.y = r0.y + dy; }
      if (mode === 'tl') { r.x = Math.min(r0.x + dx, r0.x + r0.w - 0.04); r.y = Math.min(r0.y + dy, r0.y + r0.h - 0.03); r.w = r0.x + r0.w - r.x; r.h = r0.y + r0.h - r.y; }
      if (mode === 'tr') { r.y = Math.min(r0.y + dy, r0.y + r0.h - 0.03); r.w = r0.w + dx; r.h = r0.y + r0.h - r.y; }
      if (mode === 'bl') { r.x = Math.min(r0.x + dx, r0.x + r0.w - 0.04); r.w = r0.x + r0.w - r.x; r.h = r0.h + dy; }
      if (mode === 'br') { r.w = r0.w + dx; r.h = r0.h + dy; }
      clamp(); draw();
    });
    ['pointerup', 'pointercancel'].forEach((ev) => cv.addEventListener(ev, () => {
      if (!mode) return;
      mode = null;
      onChange && onChange(Object.assign({}, r)); // ปล่อยนิ้ว → ใช้กรอบใหม่ทันที
    }));
    clamp(); draw();
    return { get: () => Object.assign({}, r) };
  }

  /** หน้าต่างเซ็นชื่อ → คืนค่า data URL ของลายเซ็น (PNG พื้นโปร่งใส) หรือ null ถ้ายกเลิก */
  function captureSignature(title = 'ลายเซ็น', current = '') {
    return new Promise((resolve) => {
      let result = null, done = false, img = null, level = 0, manual = null, autoRect = null, crop = null;
      const m = modal({
        title: `${ic('pen')} ${esc(title)}`, size: 'lg',
        body: `${current ? `<div class="sig-current"><span class="small">ลายเซ็นปัจจุบัน (ยังใช้อยู่จนกว่าจะกด "ใช้ลายเซ็นนี้")</span><div class="sig-box"><img src="${current}" alt=""></div></div>` : ''}
          <div class="tabs" style="max-width:460px"><button class="tab active" data-st="draw">${ic('pen')} เซ็นบนหน้าจอ</button><button class="tab" data-st="cam">${ic('camera')} ถ่ายรูป</button><button class="tab" data-st="file">${ic('image')} เลือกไฟล์</button></div>
          <div id="sgDraw"><div class="sig-pad"><canvas id="sgCanvas"></canvas><div class="sig-guide">เซ็นชื่อในกรอบนี้</div></div>
            <div style="display:flex;justify-content:space-between;margin-top:8px"><span class="small">ใช้นิ้ว ปากกา หรือเมาส์</span><button class="btn sm ghost" id="sgClear">${ic('trash')} ล้าง</button></div></div>
          <div id="sgPhoto" style="display:none">
            <p class="small" style="margin-top:0">ถ่ายรูปหรือเลือกรูปลายเซ็นบนกระดาษสีอ่อน ระบบจะครอบตรงลายเซ็นให้ (กด "ครอบเอง" เพื่อปรับกรอบ) · แถบเลื่อนกึ่งกลาง = ภาพตามที่ครอบ · เลื่อนแถบ = ตัดพื้นหลังเหลือแต่ลายเซ็น</p>
            <input type="file" accept="image/*" capture="environment" id="sgCamF" hidden><input type="file" accept="image/*" id="sgFileF" hidden>
            <div class="sig-preview" id="sgPrev"><span class="small">ยังไม่ได้เลือกรูป</span></div>
            <div id="sgAdj" style="display:none;margin-top:10px">
              <div class="sig-slider"><span>ตัดพื้นหลังมาก<br>เส้นบางลง</span><input type="range" min="-10" max="10" step="1" value="0" id="sgStr"><span>ตัดพื้นหลัง<br>เส้นเข้มขึ้น</span></div>
              <div class="small" id="sgLvl" style="text-align:center;margin:2px 0 8px"></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center"><button class="btn sm soft" id="sgCropBtn">${ic('crop')} ครอบเอง</button><button class="btn sm ghost" id="sgMid">${ic('undo')} กลับกึ่งกลาง</button><button class="btn sm ghost" id="sgRe">${ic('camera')} เลือกรูปใหม่</button></div>
            </div>
            <div id="sgCrop" style="display:none;margin-top:10px">
              <p class="small" style="margin:0 0 6px">ลากในกรอบเพื่อเลื่อน · ลากมุมสีม่วงเพื่อย่อ/ขยาย · ลากนอกกรอบเพื่อวาดกรอบใหม่ · ปล่อยนิ้วแล้วภาพตัวอย่างด้านบนจะเปลี่ยนตามทันที</p>
              <div class="crop-holder" id="sgCropBox"></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><button class="btn sm mint" id="sgCropOk">${ic('check')} เสร็จ (ซ่อนกรอบ)</button><button class="btn sm ghost" id="sgCropAuto">${ic('refresh')} กลับไปครอบอัตโนมัติ</button></div>
            </div>
          </div>`,
        footer: `<button class="btn ghost" data-c>ยกเลิก</button><button class="btn mint" data-ok>${ic('check')} ใช้ลายเซ็นนี้</button>`,
        onClose: () => { if (!done) resolve(null); },
      });
      // --- วาด ---
      const cv = $('#sgCanvas', m.el), pad = cv.parentElement;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      let ctx, drawing = false, last = null, inked = false;
      const sizeCanvas = () => {
        const rw = pad.clientWidth, rh = Math.max(180, Math.min(260, Math.round(rw * 0.42)));
        cv.width = Math.round(rw * dpr); cv.height = Math.round(rh * dpr); cv.style.height = rh + 'px';
        ctx = cv.getContext('2d'); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#161c46'; ctx.lineWidth = 2.6 * dpr;
        inked = false; $('.sig-guide', pad).style.display = '';
      };
      requestAnimationFrame(sizeCanvas);
      const pos = (e) => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * dpr, y: (e.clientY - b.top) * dpr }; };
      cv.addEventListener('pointerdown', (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); drawing = true; last = pos(e); ctx.beginPath(); ctx.arc(last.x, last.y, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fillStyle = '#161c46'; ctx.fill(); inked = true; $('.sig-guide', pad).style.display = 'none'; });
      cv.addEventListener('pointermove', (e) => {
        if (!drawing) return; e.preventDefault();
        const p = pos(e), mid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p;
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => cv.addEventListener(ev, () => (drawing = false)));
      $('#sgClear', m.el).onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); inked = false; $('.sig-guide', pad).style.display = ''; };
      // --- รูป ---
      let mode = 'draw';
      // กรอบที่ใช้: ครอบเอง หรือกรอบที่ระบบหาให้ (ขยายขอบเล็กน้อยกันเส้นขาด)
      const frame = () => {
        if (manual) return manual;
        if (!autoRect) return { x: 0, y: 0, w: 1, h: 1 };
        const p = 0.015, x = Math.max(0, autoRect.x - p), y = Math.max(0, autoRect.y - p);
        return { x, y, w: Math.min(1 - x, autoRect.w + p * 2), h: Math.min(1 - y, autoRect.h + p * 2) };
      };
      // แถบเลื่อน: กึ่งกลาง (0) = ภาพตามที่ครอบ · เลื่อนออกจากกลาง = ตัดพื้นหลังเหลือแต่ลายเซ็น (ซ้ายเส้นบาง ขวาเส้นเข้ม)
      const strengthOf = (v) => (v > 0 ? 1 + v * 0.1 : 1 + v * 0.05);
      const showPreview = () => {
        const prev = $('#sgPrev', m.el);
        if (!img) { result = null; return; }
        const f = frame();
        if (level === 0) result = rawCrop(img, f);
        else { const out = extractSignature(img, strengthOf(level), f, true); result = out ? out.data : null; }
        prev.innerHTML = result ? `<img src="${result}" alt="ลายเซ็น"><span class="sig-badge ${manual ? 'new' : ''}" style="position:absolute;top:6px;left:6px">${manual ? 'ครอบเอง' : 'ครอบอัตโนมัติ'}${level === 0 ? ' · ภาพตามที่ครอบ' : ' · ตัดพื้นหลังแล้ว'}</span>` : '<span class="small" style="color:var(--pink-d)">ไม่พบเส้นลายเซ็น ลองเลื่อนแถบไปทางขวา หรือกด "ครอบเอง"</span>';
        $('#sgLvl', m.el).textContent = level === 0 ? 'กึ่งกลาง: ภาพตามที่ครอบ (ยังไม่ตัดพื้นหลัง) — เลื่อนแถบเพื่อตัดพื้นหลังเหลือแต่ลายเซ็น' : level > 0 ? `ตัดพื้นหลังแล้ว · เส้นเข้มขึ้น +${level}` : `ตัดพื้นหลังแล้ว · เส้นบางลง ${level}`;
        $('#sgAdj', m.el).style.display = '';
      };
      const pick = async (f) => {
        if (!f) return;
        try {
          img = await loadImageFile(f); manual = null; crop = null; level = 0; $('#sgStr', m.el).value = 0;
          const a = extractSignature(img, 1); autoRect = a ? a.rect : null; // หากรอบลายเซ็นให้อัตโนมัติ
          $('#sgCrop', m.el).style.display = 'none'; showPreview();
        } catch (e) { toast(e.message, 'err'); }
      };
      $('#sgCropBtn', m.el).onclick = () => {
        $('#sgCrop', m.el).style.display = '';
        // เปิดกรอบครอบเอง = ใช้กรอบนี้ทันที และทุกครั้งที่ลากเสร็จ ภาพตัวอย่างเปลี่ยนตาม
        crop = cropEditor($('#sgCropBox', m.el), img, frame(), (r) => { manual = r; showPreview(); });
        manual = crop.get(); showPreview();
        $('#sgCropBox', m.el).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      };
      $('#sgMid', m.el).onclick = () => { level = 0; $('#sgStr', m.el).value = 0; showPreview(); };
      $('#sgCropOk', m.el).onclick = () => { manual = crop.get(); $('#sgCrop', m.el).style.display = 'none'; showPreview(); $('#sgPrev', m.el).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      $('#sgCropAuto', m.el).onclick = () => { manual = null; crop = null; $('#sgCrop', m.el).style.display = 'none'; showPreview(); };
      $('#sgCamF', m.el).onchange = (e) => { pick(e.target.files[0]); e.target.value = ''; };
      $('#sgFileF', m.el).onchange = (e) => { pick(e.target.files[0]); e.target.value = ''; };
      $('#sgStr', m.el).oninput = (e) => { level = +e.target.value; showPreview(); };
      $('#sgRe', m.el).onclick = () => (mode === 'cam' ? $('#sgCamF', m.el) : $('#sgFileF', m.el)).click();
      $$('[data-st]', m.el).forEach((t) => (t.onclick = () => {
        mode = t.dataset.st;
        $$('[data-st]', m.el).forEach((x) => x.classList.toggle('active', x === t));
        $('#sgDraw', m.el).style.display = mode === 'draw' ? '' : 'none';
        $('#sgPhoto', m.el).style.display = mode === 'draw' ? 'none' : '';
        if (mode === 'draw') requestAnimationFrame(sizeCanvas);
        else if (!img) (mode === 'cam' ? $('#sgCamF', m.el) : $('#sgFileF', m.el)).click();
      }));
      $('[data-c]', m.el).onclick = () => m.close();
      $('[data-ok]', m.el).onclick = () => {
        // กรอบครอบเองยังเปิดอยู่ → ใช้กรอบล่าสุดเสมอ
        if (mode !== 'draw' && crop && $('#sgCrop', m.el).style.display !== 'none') { manual = crop.get(); showPreview(); }
        const out = mode === 'draw' ? (inked ? trimDrawn(cv) : null) : result;
        if (!out) { toast(mode === 'draw' ? 'กรุณาเซ็นชื่อก่อน' : 'ยังไม่มีลายเซ็นจากรูป', 'err'); return; }
        done = true; m.close(); resolve(out);
      };
    });
  }

  // ================= Downloads / share / print =================
  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  async function shareBlob(blob, name, title) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title, text: title }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    downloadBlob(blob, name);
    toast('อุปกรณ์นี้ไม่รองรับการแชร์ไฟล์ จึงดาวน์โหลดไฟล์ให้แทน');
  }
  async function printHTML(html, page) {
    const pa = $('#printArea');
    pa.innerHTML = `<style>@page{${page}}</style>` + html;
    await imagesLoaded(pa);
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    await sleep(150);
    window.print();
    const clear = () => { pa.innerHTML = ''; window.removeEventListener('afterprint', clear); };
    window.addEventListener('afterprint', clear);
  }

  // ================= QR & Receipt =================
  function qrDataUrl(text) {
    try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createDataURL(5, 2); }
    catch (e) { return ''; }
  }

  function receiptHTML(type, r) {
    const s = S.settings;
    const isIn = type === 'income';
    const qr = r.folder_url ? qrDataUrl(r.folder_url) : '';
    const n = Number(r.image_count) || 0;
    const box = isIn
      ? `<div><span class="k">ได้รับเงินจาก</span> <b>${esc(r.parent_name || '-')}</b> <span style="color:#888">(ผู้ปกครอง)</span></div>
         <div><span class="k">ชื่อนักเรียน</span> <b>${esc(r.student_name)}</b></div>
         <div><span class="k">รหัสนักเรียน</span> ${esc(r.student_id)} &nbsp; <span class="k" style="min-width:0">ชั้น</span> ${esc(classOf(r) || '-')}</div>`
      : `<div><span class="k">จ่ายให้</span> <b>${esc(r.payee || '-')}</b></div>`;
    const lines = isIn ? [{ item: r.item, amount: r.amount }] : expLines(r);
    const sg = r.sigs || {};
    const sign = (img, name, label) => `<div class="r-sign"><div class="sig">${img ? `<img src="${img}" alt="">` : ''}</div><div class="line">( ${esc(name || '..............................')} )</div>${label}</div>`;
    const time = r.time || String(r.created_at || '').slice(11, 16);
    const signs = isIn
      ? sign(sg.student, r.student_name, 'ผู้จ่ายเงิน (นักเรียน)') + sign(sg.parent, r.parent_name, 'ผู้จ่ายเงิน (ผู้ปกครอง)') +
        sign(sg.receiver, r.receiver_name || r.recorded_by, `ผู้รับเงิน${r.receiver_position ? `<br><span style="font-size:8pt">${esc(r.receiver_position)}</span>` : ''}`)
      : sign('', r.payee, 'ผู้รับเงิน') + sign('', r.recorded_by, 'ผู้จ่ายเงิน');
    return `<div class="receipt${lines.length > 8 ? ' compact' : ''}">
      ${r.status === 'cancelled' ? '<div class="r-stamp">ยกเลิก</div>' : ''}
      <div class="r-head">
        <img src="${esc(logo())}" alt="">
        <div class="t">
          <div class="r-title">${isIn ? 'ใบเสร็จรับเงิน' : 'ใบสำคัญจ่าย'}</div>
          <div class="r-org"><b>${esc(s.school_name || '')}</b><br>${esc(s.camp_name || '')}<br>${esc(s.group_name || '')}${s.address ? '<br>' + esc(s.address) : ''}</div>
        </div>
        <div class="qr">${qr ? `<img src="${qr}" alt="QR">สแกนดูหลักฐาน<br>รูปแนบ ${n} รูป` : ''}</div>
      </div>
      <div class="r-meta"><div>เลขที่ <b class="no">${esc(r.receipt_no)}</b></div><div>วันที่ <b>${thDate(r.date)}</b>${isIn && time ? ` เวลา <b>${esc(time)} น.</b>` : ''}</div></div>
      <div class="r-box">${box}</div>
      <table>
        <thead><tr><th style="width:12mm">ลำดับ</th><th>รายการ</th>${isIn ? '' : '<th style="width:28mm">หมวดหมู่</th>'}<th class="r-num" style="width:30mm">จำนวนเงิน (บาท)</th></tr></thead>
        <tbody>${lines.map((l, i) => `<tr><td style="text-align:center">${i + 1}</td><td>${esc(l.item)}</td>${isIn ? '' : `<td>${esc(l.category || '-')}</td>`}<td class="r-num">${money(l.amount)}</td></tr>`).join('')}</tbody>
        <tfoot><tr class="r-total"><td colspan="${isIn ? 2 : 3}" style="text-align:right">รวมเงินทั้งสิ้น</td><td class="r-num">${money(r.amount)}</td></tr></tfoot>
      </table>
      <div class="r-words">( ${bahtText(r.amount)} )</div>
      <div class="r-note">${isIn ? `${METHOD_LABEL}: <b>${esc(r.method || '-')}</b>` : ''}${r.note ? `${isIn ? ' &nbsp;·&nbsp; ' : ''}หมายเหตุ: ${esc(r.note)}` : ''}</div>
      <div class="r-foot"><div class="r-signs3">${signs}</div></div>
      <div class="r-printed">ออกโดยระบบบัญชี${esc(s.camp_name || 'ค่าย')} · บันทึกโดย ${esc(r.recorded_by || '-')} เมื่อ ${esc(r.created_at || '')}</div>
    </div>`;
  }

  function fitReceipt(view) {
    if (!view) return;
    const sc = $('.receipt-scale', view);
    const rc = sc && sc.firstElementChild;
    if (!rc) return;
    sc.style.transform = 'none'; sc.style.height = 'auto'; sc.style.width = 'auto';
    const w = rc.offsetWidth, h = rc.offsetHeight;
    const avail = view.clientWidth - 28;
    const k = Math.min(1, avail / w);
    sc.style.width = w + 'px';
    sc.style.height = h * k + 'px';
    sc.style.transform = `scale(${k})`;
    sc.style.marginLeft = Math.max(0, (avail - w * k) / 2) + 'px';
  }
  window.addEventListener('resize', () => $$('.receipt-view').forEach(fitReceipt));

  async function receiptsPdf(items, onProgress) {
    const [h2c, jsp] = await Promise.all([lib('h2c'), lib('pdf')]);
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const pdf = new jsp.jsPDF({ unit: 'mm', format: 'a5', orientation: 'portrait', compress: true });
    const ra = $('#renderArea');
    ra.classList.add('on');
    try {
      for (let i = 0; i < items.length; i++) {
        ra.innerHTML = receiptHTML(items[i].type, items[i].r);
        await imagesLoaded(ra);
        const canvas = await h2c(ra.firstElementChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
        const img = canvas.toDataURL('image/jpeg', 0.92);
        if (i) pdf.addPage('a5', 'portrait');
        let w = 148, h = (148 * canvas.height) / canvas.width;
        if (h > 210) { w = (w * 210) / h; h = 210; }
        pdf.addImage(img, 'JPEG', (148 - w) / 2, 0, w, h);
        onProgress && onProgress(i + 1, items.length);
        await sleep(10);
      }
    } finally { ra.classList.remove('on'); ra.innerHTML = ''; }
    return pdf;
  }

  function progressModal(title) {
    const m = modal({ title, body: `<div class="small" id="pgText">กำลังเตรียม...</div><div class="progress"><div id="pgBar"></div></div>`, footer: null, dismissable: false });
    $('[data-x]', m.el).style.display = 'none';
    return {
      set(i, n, text) { $('#pgBar', m.el).style.width = (n ? (i / n) * 100 : 0) + '%'; $('#pgText', m.el).textContent = text || `${i} / ${n}`; },
      close: m.close,
    };
  }

  /** ดึงลายเซ็นของใบเสร็จรายรับที่ยังไม่มี (ใช้ตอนพิมพ์/ทำ PDF หลายใบ) */
  async function ensureSigs(items) {
    const need = items.filter((x) => x.type === 'income' && !x.r.sigs);
    if (!need.length || !isStaff()) return;
    for (let i = 0; i < need.length; i += 40) {
      const chunk = need.slice(i, i + 40);
      const map = await api('receiptSigs', { nos: chunk.map((x) => x.r.receipt_no) });
      chunk.forEach((x) => (x.r.sigs = map[x.r.receipt_no] || {}));
    }
  }
  async function exportReceipts(items, filename, mode) {
    if (!items.length) { toast('ไม่มีใบเสร็จ', 'err'); return; }
    try { await ensureSigs(items); } catch (e) { toast('โหลดลายเซ็นไม่สำเร็จ: ' + e.message, 'err'); }
    if (mode === 'print') {
      await printHTML(items.map((x) => receiptHTML(x.type, x.r)).join(''), 'size: A5 portrait; margin: 0');
      return;
    }
    const pg = items.length > 1 ? progressModal('กำลังสร้างไฟล์ PDF') : null;
    try {
      const pdf = await receiptsPdf(items, (i, n) => pg && pg.set(i, n, `สร้างใบเสร็จ ${i} / ${n}`));
      const blob = pdf.output('blob');
      if (mode === 'share') await shareBlob(blob, filename, filename.replace('.pdf', ''));
      else downloadBlob(blob, filename);
    } catch (e) { toast(e.message, 'err'); }
    finally { pg && pg.close(); }
  }

  // ================= อัปเดตอัตโนมัติ =================
  const APP_VERSION = window.APP_VERSION || '';
  let updateFound = null;
  async function checkUpdate(manual) {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      const j = await r.json();
      if (j.version && APP_VERSION && j.version !== APP_VERSION) { onUpdate(j); return true; }
      if (manual) toast(`ใช้เวอร์ชันล่าสุดอยู่แล้ว (${APP_VERSION})`, 'ok');
    } catch (e) { if (manual) toast('ตรวจสอบอัปเดตไม่ได้ ลองใหม่ภายหลัง', 'err'); }
    return false;
  }
  function onUpdate(j) {
    updateFound = j;
    // ถ้าไม่ได้เปิดหน้าต่างกรอกข้อมูลค้างอยู่ → อัปเดตทันที
    if (!OPEN_MODALS.length) {
      toast(`มีเวอร์ชันใหม่ ${j.version} กำลังอัปเดต...`, 'ok');
      setTimeout(() => location.reload(), 1200);
      return;
    }
    // กำลังกรอกข้อมูลอยู่ → แจ้งเตือนให้กดเองเมื่อพร้อม (ข้อมูลที่กรอกจะได้ไม่หาย)
    if ($('#updateBar')) return;
    const bar = document.createElement('div');
    bar.id = 'updateBar'; bar.className = 'update-bar';
    bar.innerHTML = `${ic('refresh')}<span>มีเวอร์ชันใหม่ ${esc(j.version)}${j.notes ? ' · ' + esc(j.notes) : ''}<br><small>บันทึกงานที่ทำอยู่ให้เสร็จก่อน แล้วกดอัปเดต</small></span><button class="btn sm mint">อัปเดตเลย</button><button class="btn icon sm ghost" aria-label="ปิด">${ic('x')}</button>`;
    $('.btn.mint', bar).onclick = () => location.reload();
    $('.btn.ghost', bar).onclick = () => bar.remove();
    document.body.appendChild(bar);
  }
  // ตรวจทุก 5 นาที และทุกครั้งที่กลับมาเปิดแอป/สลับกลับมาที่แท็บ
  setInterval(() => checkUpdate(), 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) checkUpdate(); });

  // ================= Boot =================
  async function boot() {
    try { const info = await api('publicInfo'); S.settings = info.settings || {}; }
    catch (e) { S.bootError = e.message; }
    if (S.token) {
      try { await loadBootstrap(); renderShell(); route(); return; }
      catch (e) { clearSession(); }
    }
    renderLogin();
  }

  async function loadBootstrap() {
    const b = await api('bootstrap');
    S.user = b.user;
    S.settings = b.settings || S.settings;
    S.categories = b.categories || [];
    S.incomeCategories = b.incomeCategories || [];
    S.receivers = b.receivers || [];
    S.myReceiverId = b.myReceiverId || '';
    S.years = b.years && b.years.length ? b.years : [curBE()];
    if (S.years.indexOf(curBE()) < 0) S.years.unshift(curBE());
    if (!S.year) S.year = S.years[0];
    S.students = b.students || [];
    S.parentsByStudent = b.parentsByStudent || {};
    S.myStudents = b.myStudents || [];
    document.title = `บัญชี${S.settings.camp_name || 'ค่าย'}`;
  }

  // ================= Login =================
  function renderLogin(tab = 'login') {
    const s = S.settings;
    $('#app').innerHTML = `<div class="login-wrap"><div class="login-card">
      <div class="login-head">
        <img src="${esc(logo())}" alt="โลโก้">
        <h1>${esc(s.camp_name || 'ค่ายปรับพฤติกรรมนักเรียน')}</h1>
        <p>${esc(s.school_name || '')}</p>
        <p style="margin-top:2px">ระบบบัญชีรายรับ-รายจ่าย</p>
      </div>
      ${DEMO ? `<div class="demo-banner"><b>โหมดทดลอง</b> (ยังไม่ได้ใส่ API_URL) ข้อมูลเก็บในเครื่องนี้เท่านั้น<br>
        แอดมิน: <b>admin / admin123</b><br>ผู้บันทึก: <b>10001 / 0812345678</b> · นักเรียน: <b>10002 / 0898765432</b><br>
        ผู้ปกครอง: <b>10002 / 0811111111</b> · เข้าครั้งแรก: <b>10003</b> + เบอร์ใดก็ได้<br>ผู้ช่วยแอดมิน: <b>teacher1 / 1234</b> (แก้ไขรายรับได้ รายจ่ายไม่ได้)</div>` : ''}
      ${S.bootError ? `<div class="demo-banner" style="background:var(--pink);color:var(--pink-d)">${esc(S.bootError)}</div>` : ''}
      <div class="tabs">
        <button class="tab ${tab === 'login' ? 'active' : ''}" data-tab="login">นักเรียน / ผู้ปกครอง</button>
        <button class="tab ${tab === 'register' ? 'active' : ''}" data-tab="register">ลงทะเบียนผู้ปกครอง</button>
        <button class="tab ${tab === 'admin' ? 'active' : ''}" data-tab="admin">แอดมิน / ผู้ช่วย</button>
      </div>
      <div id="loginBody"></div>
    </div></div>`;
    $$('.tab').forEach((t) => (t.onclick = () => renderLogin(t.dataset.tab)));
    const body = $('#loginBody');

    if (tab === 'login') {
      body.innerHTML = `<form id="fLogin" autocomplete="on">
        <div class="field"><label>รหัสนักเรียน</label><input class="input" name="sid" id="lSid" inputmode="numeric" autocomplete="username" required placeholder="กรอกรหัสนักเรียน"></div>
        <div class="field"><label>รหัสผ่าน (เบอร์โทรศัพท์)</label><input class="input" name="phone" id="lPhone" type="password" inputmode="tel" autocomplete="current-password" required placeholder="0xxxxxxxxx">
          <span class="hint">นักเรียนใช้เบอร์ของนักเรียน · ผู้ปกครองใช้เบอร์ที่ลงทะเบียนไว้ · เข้าครั้งแรกให้กรอกเบอร์ของตนเองเพื่อตั้งเป็นรหัสผ่าน</span></div>
        <button class="btn block" type="submit">${ic('key')} เข้าสู่ระบบ</button></form>`;
      $('#fLogin').onsubmit = async (e) => {
        e.preventDefault();
        const btn = $('button[type=submit]', e.target);
        const sid = $('#lSid').value.trim(), phone = normPhone($('#lPhone').value);
        await quiet(busy(btn, async () => {
          const r = await api('login', { student_id: sid, phone });
          if (r.needConfirm) {
            const st = r.student;
            const ok = await confirmBox({
              title: 'ยืนยันข้อมูลเข้าใช้งานครั้งแรก', icon: 'user', tone: 'mint', ok: 'ใช่ บันทึกเลย', cancel: 'ไม่ใช่ กรอกใหม่',
              html: `<p>กรุณาตรวจสอบว่าชื่อและเบอร์โทรถูกต้อง<br>เบอร์นี้จะใช้เป็นรหัสผ่านของคุณ</p>
                <div class="info">ชื่อ: <b>${esc(st.name)}</b><br>รหัสนักเรียน: <b>${esc(st.student_id)}</b><br>ชั้น: <b>${esc(classOf(st) || '-')}</b><br>เบอร์โทร (รหัสผ่าน): <b>${esc(fmtPhone(r.phone))}</b></div>`,
            });
            if (!ok) {
              $('#lSid').value = ''; $('#lPhone').value = ''; $('#lSid').focus();
              return;
            }
            const r2 = await api('confirmStudentPhone', { student_id: st.student_id, phone: r.phone });
            await afterLogin(r2, 'บันทึกเบอร์โทรเรียบร้อย ยินดีต้อนรับ');
            return;
          }
          await afterLogin(r);
        }));
      };
    }

    if (tab === 'register') {
      body.innerHTML = `<form id="fReg">
        <div class="grid2">
          <div class="field"><label>ชื่อผู้ปกครอง</label><input class="input" id="rFn" required></div>
          <div class="field"><label>นามสกุล</label><input class="input" id="rLn" required></div>
        </div>
        <div class="field"><label>เบอร์โทรศัพท์ (ใช้เป็นรหัสผ่าน)</label><input class="input" id="rPh" inputmode="tel" required placeholder="0xxxxxxxxx"></div>
        <div class="field"><label>รหัสนักเรียนที่ดูแล</label><input class="input" id="rSid" inputmode="numeric" required>
          <span class="hint">มีบุตรหลานหลายคน? ลงทะเบียนซ้ำด้วยเบอร์เดิมเพื่อเพิ่มนักเรียน หรือเพิ่มภายหลังในเมนูใบเสร็จ</span></div>
        <button class="btn mint block" type="submit">${ic('check')} ลงทะเบียน</button></form>`;
      $('#fReg').onsubmit = async (e) => {
        e.preventDefault();
        const btn = $('button[type=submit]', e.target);
        const d = { first_name: $('#rFn').value.trim(), last_name: $('#rLn').value.trim(), phone: normPhone($('#rPh').value), student_id: $('#rSid').value.trim() };
        if (d.phone.length < 9 || d.phone.length > 10) { toast('เบอร์โทรไม่ถูกต้อง', 'err'); return; }
        await quiet(busy(btn, async () => {
          const st = await api('lookupStudent', { student_id: d.student_id });
          const ok = await confirmBox({
            title: 'ยืนยันนักเรียนในความดูแล', icon: 'parent', tone: 'mint', ok: 'ใช่ ลงทะเบียน', cancel: 'ไม่ใช่ เปลี่ยนรหัส',
            html: `<p>นักเรียนเจ้าของรหัสนี้ใช่ผู้ที่ท่านดูแลอยู่หรือไม่?</p>
              <div class="info">ชื่อนักเรียน: <b>${esc(st.name)}</b><br>รหัสนักเรียน: <b>${esc(st.student_id)}</b><br>ชั้น: <b>${esc(classOf(st) || '-')}</b></div>`,
          });
          if (!ok) { $('#rSid').value = ''; $('#rSid').focus(); return; }
          const r = await api('registerParent', d);
          await afterLogin(r, 'ลงทะเบียนสำเร็จ');
        }));
      };
    }

    if (tab === 'admin') {
      body.innerHTML = `<form id="fAdm">
        <div class="field"><label>ชื่อผู้ใช้</label><input class="input" id="aU" autocomplete="username" required></div>
        <div class="field"><label>รหัสผ่าน</label><input class="input" id="aP" type="password" autocomplete="current-password" required></div>
        <button class="btn pink block" type="submit">${ic('key')} เข้าสู่ระบบผู้ดูแล</button>
        <p class="small" style="text-align:center;margin-bottom:0">ผู้ช่วยแอดมินใช้ชื่อผู้ใช้และรหัสผ่านที่แอดมินสร้างให้</p></form>`;
      $('#fAdm').onsubmit = async (e) => {
        e.preventDefault();
        const btn = $('button[type=submit]', e.target);
        await quiet(busy(btn, async () => afterLogin(await api('adminLogin', { username: $('#aU').value, password: $('#aP').value }))));
      };
    }
  }

  async function afterLogin(r, msg) {
    setToken(r.token);
    await loadBootstrap();
    renderShell();
    if (location.hash !== '#/dashboard') location.hash = '#/dashboard'; // hashchange จะเรียก route เอง
    else route();
    toast(msg || `ยินดีต้อนรับ ${S.user.name}`, 'ok');
  }

  async function doLogout() {
    const ok = await confirmBox({ title: 'ออกจากระบบ', html: '<p>ต้องการออกจากระบบใช่หรือไม่?</p>', ok: 'ออกจากระบบ', icon: 'logout', tone: 'pink' });
    if (!ok) return;
    quiet(api('logout'));
    clearSession();
    location.hash = '';
    renderLogin();
  }

  // ================= Shell & routing =================
  function navItems() {
    const u = S.user, items = [['dashboard', 'home', 'ภาพรวม'], ['income', 'in', 'รายรับ'], ['expense', 'ex', 'รายจ่าย']];
    if (u.type === 'student' || u.type === 'parent') items.push(['my', 'receipt', u.type === 'parent' ? 'ใบเสร็จบุตรหลาน' : 'ใบเสร็จของฉัน']);
    if (isStaff()) items.push(['reports', 'report', 'รายงาน & ใบเสร็จ'], ['receivers', 'pen', 'ผู้รับเงิน & ลายเซ็น']);
    if (canManage()) items.push(isAdmin() ? 'ผู้ดูแลระบบ' : 'จัดการข้อมูล', ['students', 'users', 'ฐานข้อมูลนักเรียน'], ['parents', 'parent', 'ผู้ปกครอง']);
    if (isAdmin()) items.push(['assistants', 'key', 'ผู้ช่วยแอดมิน'], ['incomecats', 'tag', 'หมวดหมู่รายรับ'], ['categories', 'tag', 'หมวดหมู่รายจ่าย'], ['settings', 'settings', 'ตั้งค่าระบบ']);
    return items;
  }
  function roleLabel() {
    const u = S.user;
    if (u.role === 'admin') return '<span class="role-badge admin">ผู้ดูแลระบบ</span>';
    if (u.role === 'staff') return '<span class="role-badge staff">ผู้บันทึก</span>';
    if (u.role === 'assistant') return '<span class="role-badge staff">ผู้ช่วยแอดมิน</span>';
    return `<span class="role-badge">${u.type === 'parent' ? 'ผู้ปกครอง' : 'นักเรียน'} · ดูอย่างเดียว</span>`;
  }

  function renderShell() {
    const s = S.settings, u = S.user;
    $('#app').innerHTML = `<div class="shell" id="shell">
      <aside class="sidebar">
        <div class="brand"><img src="${esc(logo())}" alt=""><div><b>${esc(s.camp_name || 'ค่ายปรับพฤติกรรม')}</b><small>${esc(s.school_name || '')}</small></div></div>
        <nav class="nav">${navItems().map((it) => (typeof it === 'string' ? `<div class="sep">${it}</div>` : `<a href="#/${it[0]}" data-page="${it[0]}">${ic(it[1])}<span>${it[2]}</span></a>`)).join('')}</nav>
        <div class="small" style="text-align:center;margin-top:auto;padding:6px">เวอร์ชัน ${esc(APP_VERSION || '-')}</div>
        <div class="user-box" style="margin-top:0">
          <div class="avatar">${esc((u.name || '?').trim().charAt(0))}</div>
          <div class="meta"><b>${esc(u.name)}</b>${roleLabel()}</div>
          ${u.type === 'assistant' ? `<button class="btn icon ghost" id="btnPw" title="เปลี่ยนรหัสผ่าน">${ic('key')}</button>` : ''}
          <button class="btn icon ghost" id="btnLogout" title="ออกจากระบบ">${ic('logout')}</button>
        </div>
      </aside>
      <div class="scrim" id="scrim"></div>
      <div style="min-width:0">
        <header class="topbar"><button class="btn icon ghost" id="btnMenu" aria-label="เมนู">${ic('menu')}</button><img src="${esc(logo())}" alt=""><b>${esc(s.camp_name || '')}</b></header>
        <main class="main" id="main"></main>
      </div></div>`;
    $('#btnLogout').onclick = doLogout;
    if ($('#btnPw')) $('#btnPw').onclick = changeMyPassword;
    $('#btnMenu').onclick = () => $('#shell').classList.add('nav-open');
    $('#scrim').onclick = () => $('#shell').classList.remove('nav-open');
    $$('.nav a').forEach((a) => (a.onclick = () => $('#shell').classList.remove('nav-open')));
  }

  const PAGES = {};
  function route() {
    if (!S.user) return;
    closeAllModals();
    const page = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'dashboard';
    const allowed = navItems().filter((x) => typeof x !== 'string').map((x) => x[0]);
    const p = allowed.indexOf(page) >= 0 ? page : 'dashboard';
    $$('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === p));
    window.scrollTo(0, 0);
    S.rid = (S.rid || 0) + 1;
    Promise.resolve(PAGES[p]()).catch((e) => {
      if (e instanceof Stale) return;
      const m = $('#main');
      if (m && S.user) m.insertAdjacentHTML('beforeend', `<div class="card empty">${ic('alert')}<div>${esc(e.message)}</div><button class="btn soft sm" style="margin-top:10px" onclick="location.reload()">${ic('refresh')} ลองใหม่</button></div>`);
    });
  }
  window.addEventListener('hashchange', route);

  function setMain(html) { const m = $('#main'); if (m) m.innerHTML = html; return m; }
  function pageHead(title, icon, tone, actions = '') {
    const colors = { lav: ['var(--lav)', 'var(--lav-d)'], mint: ['var(--mint)', 'var(--mint-d)'], pink: ['var(--pink)', 'var(--pink-d)'], sky: ['var(--sky)', 'var(--sky-d)'], peach: ['var(--peach)', 'var(--peach-d)'] }[tone] || ['var(--lav)', 'var(--lav-d)'];
    return `<div class="page-head"><h2><span class="ico" style="background:${colors[0]};color:${colors[1]}">${ic(icon)}</span>${title}</h2><div class="actions">${actions}</div></div>`;
  }
  const loadingCard = () => `<div class="card empty"><div class="spinner" style="margin:0 auto 10px"></div>กำลังโหลดข้อมูล...</div>`;
  function yearSelect(id = 'yearSel') {
    return `<select class="input" id="${id}" style="width:auto;min-width:140px" title="ปี พ.ศ.">${S.years.map((y) => `<option value="${y}" ${y === S.year ? 'selected' : ''}>ปี พ.ศ. ${y}</option>`).join('')}</select>`;
  }
  function bindYear(rerender) {
    const el = $('#yearSel');
    if (el) el.onchange = () => { S.year = Number(el.value); route(); };
  }
  // ยกเลิกการวาดหน้าที่ล้าสมัย (ผู้ใช้เปลี่ยนหน้าระหว่างโหลด)
  class Stale extends Error {}
  function guard() { const id = S.rid; return (v) => { if (id !== S.rid) throw new Stale('stale'); return v; }; }
  async function loadTx(force) {
    const y = S.year;
    if (!force && S.cache[y]) return S.cache[y];
    const [inc, exp, bal] = await Promise.all([api('listIncome', { year: y }), api('listExpense', { year: y }), api('balances')]);
    S.cache[y] = { inc, exp, bal };
    return S.cache[y];
  }
  function invalidate() { S.cache = {}; }
  /** ยอดของปีที่เลือก: ยอดยกมา รายรับ รายจ่าย คงเหลือยกไป */
  function balOf(bal, y) {
    return (bal || []).find((b) => b.year === y) || { year: y, opening: 0, opening_manual: false, auto_opening: 0, income: 0, expense: 0, closing: 0 };
  }
  function emptyHTML(text, icon = 'file') { return `<div class="empty">${ic(icon)}<div>${text}</div></div>`; }

  // ================= Dashboard =================
  PAGES.dashboard = async function () {
    setMain(pageHead('ภาพรวม', 'home', 'lav', yearSelect() + `<button class="btn icon ghost" id="btnRef" title="รีเฟรช">${ic('refresh')}</button>`) + loadingCard());
    bindYear(PAGES.dashboard);
    $('#btnRef').onclick = () => { invalidate(); route(); };
    const ok = guard();
    const { inc, exp, bal } = ok(await loadTx());
    const B = balOf(bal, S.year);
    const ai = inc.filter(active), ae = exp.filter(active);
    const ti = sum(ai), te = sum(ae);
    const mi = Array(12).fill(0), me = Array(12).fill(0);
    ai.forEach((r) => { const m = Number(String(r.date).slice(5, 7)); if (m) mi[m - 1] += Number(r.amount); });
    ae.forEach((r) => { const m = Number(String(r.date).slice(5, 7)); if (m) me[m - 1] += Number(r.amount); });
    const mx = Math.max(1, ...mi, ...me);
    const cats = {};
    ae.forEach((r) => expLines(r).forEach((l) => { const c = l.category || 'ไม่ระบุหมวดหมู่'; cats[c] = (cats[c] || 0) + Number(l.amount); }));
    const catList = Object.entries(cats).sort((a, b) => b[1] - a[1]);
    const recent = [...ai.map((r) => ({ ...r, t: 'in' })), ...ae.map((r) => ({ ...r, t: 'ex' }))]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 8);
    const mineCount = inc.filter((r) => r.mine).length;

    const main = $('#main');
    $('.card', main).remove();
    main.insertAdjacentHTML('beforeend', `
      ${S.user.role === 'viewer' && S.myStudents.length ? `<div class="card"><h3>${S.user.type === 'parent' ? 'นักเรียนในความดูแล' : 'ข้อมูลของฉัน'}</h3><div class="kid-chips">${S.myStudents.map((k) => `<div class="kid"><b>${esc(k.name)}</b> · ${esc(k.student_id)} · ชั้น ${esc(classOf(k) || '-')}</div>`).join('')}</div>
        <div style="margin-top:12px"><a class="btn soft sm" href="#/my">${ic('receipt')} ดูใบเสร็จ (${mineCount} ใบในปีนี้)</a></div></div>` : ''}
      <div class="stats">
        <div class="stat sky"><div class="lbl">${ic('undo')} ยอดยกมา</div><div class="val">${money(B.opening)}</div><div class="sub">จากปี ${S.year - 1}${B.opening_manual ? ' (กำหนดเอง)' : ''}</div></div>
        <div class="stat mint"><div class="lbl">${ic('in')} รายรับรวม</div><div class="val">${money(ti)}</div><div class="sub">${ai.length} ใบเสร็จ · ${new Set(ai.map((r) => r.student_id)).size} คน</div></div>
        <div class="stat pink"><div class="lbl">${ic('ex')} รายจ่ายรวม</div><div class="val">${money(te)}</div><div class="sub">${ae.length} รายการ</div></div>
        <div class="stat lav"><div class="lbl">${ic('wallet')} คงเหลือ</div><div class="val">${money(B.opening + ti - te)}</div><div class="sub">ยกไปปี ${S.year + 1}</div></div>
      </div>
      <div class="two-col">
        <div class="card"><h3>รายรับ-รายจ่ายรายเดือน ปี ${S.year}</h3>
          <div class="chart">${TH_MS.map((m, i) => `<div class="m"><div class="bars"><div class="bar in" style="height:${(mi[i] / mx) * 100}%" title="รายรับ ${money(mi[i])}"></div><div class="bar ex" style="height:${(me[i] / mx) * 100}%" title="รายจ่าย ${money(me[i])}"></div></div><span>${m}</span></div>`).join('')}</div>
          <div class="legend"><span><i style="background:var(--mint-d)"></i>รายรับ</span><span><i style="background:var(--pink-d)"></i>รายจ่าย</span></div>
        </div>
        <div class="card"><h3>รายจ่ายตามหมวดหมู่</h3>
          ${catList.length ? catList.map(([c, v]) => `<div class="catbar"><div class="t"><span>${esc(c)}</span><b>${money(v)}</b></div><div class="track"><div class="fill" style="width:${(v / te) * 100}%"></div></div></div>`).join('') : emptyHTML('ยังไม่มีรายจ่าย', 'tag')}
        </div>
      </div>
      <div class="card"><h3>รายการล่าสุด</h3>
        ${recent.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>เลขที่</th><th>วันที่</th><th>รายละเอียด</th><th class="num">จำนวนเงิน</th></tr></thead><tbody>
          ${recent.map((r) => `<tr><td data-label="เลขที่"><span class="no">${esc(r.receipt_no)}</span></td><td data-label="วันที่">${thDate(r.date, true)}</td>
            <td data-label="รายละเอียด">${r.t === 'in' ? `<span class="pill mint">รับ</span> ${esc(r.student_name)} · ${esc(r.item)}` : `<span class="pill pink">จ่าย</span> ${esc(r.item)}${r.payee ? ' · ' + esc(r.payee) : ''}`}</td>
            <td data-label="จำนวนเงิน" class="num ${r.t === 'in' ? 'amt-in' : 'amt-ex'}">${r.t === 'in' ? '+' : '-'}${money(r.amount)}</td></tr>`).join('')}
        </tbody></table></div>` : emptyHTML('ยังไม่มีรายการในปีนี้')}
      </div>`);
  };

  // ================= Income list =================
  PAGES.income = async function () {
    const staff = isStaff();
    setMain(pageHead('รายรับ', 'in', 'mint', yearSelect() + (staff ? `<button class="btn mint" id="btnAddIn">${ic('plus')} บันทึกรายรับ</button>` : '')) +
      `<div class="card"><div class="toolbar">
        <div class="search">${ic('search')}<input class="input" id="qIn" placeholder="ค้นหา เลขที่ / รหัส / ชื่อนักเรียน / ผู้ปกครอง"></div>
        <select class="input" id="fCls"><option value="">ทุกชั้น/ห้อง</option></select>
        <select class="input" id="fSt"><option value="active">รายการปกติ</option><option value="cancelled">ยกเลิกแล้ว</option><option value="">ทั้งหมด</option></select>
      </div><div id="inList">${loadingCard()}</div></div>`);
    bindYear(PAGES.income);
    if (staff) $('#btnAddIn').onclick = () => openIncomeEntry();
    const ok = guard();
    const { inc } = ok(await loadTx());
    const classes = [...new Set(inc.map(classOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    $('#fCls').insertAdjacentHTML('beforeend', classes.map((c) => `<option>${esc(c)}</option>`).join(''));
    const draw = () => {
      const q = $('#qIn').value.trim().toLowerCase(), st = $('#fSt').value, cl = $('#fCls').value;
      const list = inc.filter((r) => (!st || (st === 'active' ? active(r) : !active(r))) && (!cl || classOf(r) === cl) &&
        (!q || [r.receipt_no, r.student_id, r.student_name, r.parent_name, r.item].join(' ').toLowerCase().includes(q)));
      $('#inList').innerHTML = list.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>
          <th>เลขที่</th><th>วันที่</th><th>นักเรียน</th><th>ชั้น</th><th>ผู้ปกครอง</th><th>รายการ</th><th class="num">จำนวนเงิน</th><th>รูป</th><th></th></tr></thead><tbody>
        ${list.map((r) => {
          const canView = staff || r.mine;
          return `<tr class="${active(r) ? '' : 'cancelled'}">
          <td data-label="เลขที่"><span class="no">${esc(r.receipt_no)}</span>${active(r) ? '' : ' <span class="pill pink">ยกเลิก</span>'}${r.mine && !staff ? ' <span class="pill sky">ของฉัน</span>' : ''}</td>
          <td data-label="วันที่">${thDate(r.date, true)}</td>
          <td data-label="นักเรียน"><b>${esc(r.student_name)}</b><div class="small">${esc(r.student_id)}</div></td>
          <td data-label="ชั้น">${esc(classOf(r) || '-')}</td>
          <td data-label="ผู้ปกครอง">${esc(r.parent_name || (staff || r.mine ? '-' : '•••'))}</td>
          <td data-label="รายการ">${esc(r.item)}<div class="small">${esc(r.method || '')}</div></td>
          <td data-label="จำนวนเงิน" class="num amt-in">${money(r.amount)}</td>
          <td data-label="รูป"><span class="pill ${r.image_count ? 'mint' : 'gray'}">${ic('image', '').replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px"')} ${r.image_count || 0}</span></td>
          <td class="acts">${canView ? `<button class="btn sm soft" data-view="${esc(r.receipt_no)}">${ic('receipt')} ใบเสร็จ</button>` : ''}
            ${canEdit('income') ? (active(r) ? `<button class="btn icon sm ghost" data-edit="${esc(r.receipt_no)}" title="แก้ไข">${ic('edit')}</button><button class="btn icon sm danger-soft" data-cancel="${esc(r.receipt_no)}" title="ยกเลิกใบเสร็จ">${ic('ban')}</button>` : `<button class="btn icon sm ghost" data-restore="${esc(r.receipt_no)}" title="คืนสถานะ">${ic('undo')}</button>`) : ''}</td></tr>`;
        }).join('')}
        </tbody><tfoot><tr><td colspan="6" data-label="" style="text-align:right">รวม ${list.filter(active).length} รายการ (ไม่นับที่ยกเลิก)</td><td class="num amt-in" data-label="ยอดรวม">${money(sum(list.filter(active)))}</td><td colspan="2"></td></tr></tfoot></table></div>`
        : emptyHTML('ไม่พบรายการรายรับ', 'in');
      $$('[data-view]').forEach((b) => (b.onclick = () => openReceipt('income', b.dataset.view)));
      $$('[data-edit]').forEach((b) => (b.onclick = () => openIncomeEdit(inc.find((x) => x.receipt_no === b.dataset.edit))));
      $$('[data-cancel]').forEach((b) => (b.onclick = () => cancelTx('income', b.dataset.cancel)));
      $$('[data-restore]').forEach((b) => (b.onclick = () => restoreTx('income', b.dataset.restore)));
    };
    ['input', 'change'].forEach((ev) => { $('#qIn').addEventListener(ev, draw); });
    $('#fSt').onchange = draw; $('#fCls').onchange = draw;
    draw();
  };

  async function cancelTx(type, no) {
    const reason = await promptBox({ title: `ยกเลิกใบเสร็จ ${no}`, label: 'เหตุผลการยกเลิก (ข้อมูลยังเก็บไว้ แต่ไม่นำไปคิดยอด)', ok: 'ยืนยันยกเลิก', textarea: true });
    if (reason === null) return;
    try {
      await api(type === 'income' ? 'cancelIncome' : 'cancelExpense', { receipt_no: no, reason });
      toast('ยกเลิกใบเสร็จแล้ว', 'ok'); invalidate(); route();
    } catch (e) { toast(e.message, 'err'); }
  }
  async function restoreTx(type, no) {
    if (!(await confirmBox({ title: 'คืนสถานะใบเสร็จ', html: `<p>คืนสถานะใบเสร็จ <b>${esc(no)}</b> ให้กลับมานับยอดหรือไม่?</p>`, icon: 'undo', tone: 'mint' }))) return;
    try {
      await api(type === 'income' ? 'cancelIncome' : 'cancelExpense', { receipt_no: no, restore: true });
      toast('คืนสถานะแล้ว', 'ok'); invalidate(); route();
    } catch (e) { toast(e.message, 'err'); }
  }

  // ================= ช่องค้นหาแบบมีรายการให้เลือก =================
  let ddState = null;
  function hideDD() { $('#dropdownRoot').innerHTML = ''; ddState = null; }
  function searchStudents(q) {
    q = q.trim().toLowerCase();
    if (!q) return S.students.slice(0, 30);
    const exact = [], starts = [], has = [];
    for (const s of S.students) {
      if (s.student_id.toLowerCase() === q) exact.push(s);
      else if (s.student_id.toLowerCase().startsWith(q) || String(s.first_name || '').toLowerCase().startsWith(q)) starts.push(s);
      else if ((s.student_id + ' ' + s.name + ' ' + (s.last_name || '')).toLowerCase().includes(q)) has.push(s);
      if (starts.length > 40) break;
    }
    return exact.concat(starts, has).slice(0, 40);
  }
  /**
   * source(q) → [{ html, value }] · onPick(value) · onEnter() เมื่อกด Enter แล้วไม่มีรายการให้เลือก
   * empty = ข้อความเมื่อไม่พบ (ว่าง = ไม่ต้องแสดงกล่อง)
   */
  function attachSearch(input, { source, onPick, onEnter, empty = '' }) {
    const show = () => {
      const list = source(input.value) || [];
      if (!list.length && !empty) { if (ddState && ddState.input === input) hideDD(); return; }
      const r = input.getBoundingClientRect();
      const width = Math.max(r.width, 300);
      const left = Math.min(r.left, window.innerWidth - width - 8);
      const below = window.innerHeight - r.bottom;
      const pos = below > 240 || below > r.top ? `top:${r.bottom + 4}px` : `bottom:${window.innerHeight - r.top + 4}px`;
      $('#dropdownRoot').innerHTML = `<div class="dd" style="${pos};left:${Math.max(8, left)}px;width:${width}px">${list.length ? list.map((o, i) => `<div class="opt ${i === 0 ? 'hl' : ''}" data-i="${i}">${o.html}</div>`).join('') : `<div class="none">${empty}</div>`}</div>`;
      ddState = { input, list, hl: 0 };
      $$('#dropdownRoot .opt').forEach((o) => o.addEventListener('mousedown', (e) => { e.preventDefault(); pick(list[+o.dataset.i]); }));
    };
    const pick = (o) => { if (!o) return; hideDD(); onPick(o.value); };
    input.addEventListener('focus', show);
    input.addEventListener('input', show);
    input.addEventListener('blur', () => setTimeout(() => { if (ddState && ddState.input === input) hideDD(); }, 120));
    input.addEventListener('keydown', (e) => {
      const open = ddState && ddState.input === input && ddState.list.length;
      if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const opts = $$('#dropdownRoot .opt');
        ddState.hl = Math.max(0, Math.min(opts.length - 1, ddState.hl + (e.key === 'ArrowDown' ? 1 : -1)));
        opts.forEach((o, i) => o.classList.toggle('hl', i === ddState.hl));
        opts[ddState.hl] && opts[ddState.hl].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (open) pick(ddState.list[ddState.hl]);
        else { hideDD(); onEnter && onEnter(); }
      } else if (e.key === 'Escape') hideDD();
    });
  }
  const studentOpt = (s) => ({ value: s, html: `<b>${esc(s.student_id)}</b><span>${esc(s.name)}</span><small>${esc(classOf(s))}</small>` });
  function attachStudentSearch(input, onPick, onEnter) {
    attachSearch(input, { source: (q) => searchStudents(q).map(studentOpt), onPick, onEnter, empty: 'ไม่พบนักเรียน' });
  }
  document.addEventListener('scroll', (e) => { if (ddState && !(e.target.closest && e.target.closest('.dd'))) hideDD(); }, true);

  /** Enter → ไปช่องถัดไป (ใช้กับ input / select) */
  function enterTo(el, next) {
    if (!el) return;
    el.setAttribute('enterkeyhint', 'next');
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const n = typeof next === 'function' ? next() : next;
      if (n) n.focus();
    });
  }

  function thumbsHTML(imgs) {
    return imgs.map((d, i) => `<div class="th"><img src="${d}" alt=""><button type="button" data-rm="${i}" title="ลบ">×</button></div>`).join('');
  }
  /** ปุ่มแนบรูป: ถ่ายด้วยกล้อง / เลือกจากเครื่อง */
  function photoButtonsHTML(size = 'sm') {
    return `<div class="photo-btns"><button type="button" class="btn ${size} ghost" data-cam>${ic('camera')} ถ่ายรูป</button><button type="button" class="btn ${size} ghost" data-gal>${ic('image')} เลือกรูป</button>
      <input type="file" accept="image/*" capture="environment" data-camf hidden><input type="file" accept="image/*" multiple data-galf hidden></div>`;
  }
  function bindPhotoButtons(root, onFiles, onNext) {
    const cam = $('[data-cam]', root), gal = $('[data-gal]', root), camf = $('[data-camf]', root), galf = $('[data-galf]', root);
    cam.onclick = () => camf.click();
    gal.onclick = () => galf.click();
    [camf, galf].forEach((f) => (f.onchange = async () => {
      if (!f.files.length) return;
      try { await onFiles(f.files); } catch (err) { toast(err.message, 'err'); }
      f.value = '';
    }));
    [cam, gal].forEach((b) => b.addEventListener('keydown', (e) => {
      if ((e.key === 'ArrowDown' || e.key === 'ArrowRight' && b === gal) && onNext) { e.preventDefault(); onNext(); }
    }));
    return cam;
  }

  /** ตัวเลือกผู้รับเงิน */
  function defaultReceiverId() {
    const last = LS.get('ca_last_receiver');
    if (last && S.receivers.some((r) => r.receiver_id === last)) return last;
    return S.myReceiverId || (S.receivers[0] && S.receivers[0].receiver_id) || '';
  }
  function receiverSelect(attrs, value) {
    return `<select class="input" ${attrs}><option value="">— ไม่ระบุ (ใช้ชื่อผู้บันทึก) —</option>${S.receivers.map((r) => `<option value="${esc(r.receiver_id)}" ${r.receiver_id === value ? 'selected' : ''}>${esc(r.name)}${r.position ? ' · ' + esc(r.position) : ''}${r.has_sig ? ' ✍' : ''}</option>`).join('')}</select>`;
  }

  /** ช่อง "รายการ" ของรายรับ: เลือกจากหมวดหมู่รายรับที่แอดมินตั้งไว้ (ถ้ายังไม่มีหมวดหมู่ = พิมพ์เอง) */
  const DEFAULT_INCOME_ITEM = 'ค่าเข้าร่วมกิจกรรมค่ายปรับพฤติกรรม';
  const defaultIncomeItem = () => (S.incomeCategories && S.incomeCategories[0]) || DEFAULT_INCOME_ITEM;
  function incomeItemField(attrs, value, cls = '') {
    const cats = S.incomeCategories || [];
    if (!cats.length) return `<input class="input ${cls}" ${attrs} value="${esc(value)}" placeholder="รายการ">`;
    const opts = cats.slice();
    if (value && opts.indexOf(value) < 0) opts.unshift(value);
    return `<select class="input ${cls}" ${attrs}>${opts.map((c) => `<option ${c === value ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`;
  }

  /**
   * บล็อกลายเซ็นแบ่งครึ่ง: ซ้ายนักเรียน ขวาผู้ปกครอง
   * st = { student: { orig, neu }, parent: { orig, neu } } · names() → { student, parent }
   */
  function mountSigHalves(getEl, st, names) {
    const half = (role, label, name, disabled) => {
      const x = st[role], cur = x.neu || x.orig;
      return `<div class="sig-half ${disabled ? 'disabled' : ''}"><h4>${label}</h4><div class="who">${esc(name || (disabled ? 'ไม่มีชื่อผู้ปกครอง' : '-'))}</div>
        <div class="sig-box">${cur ? `<img src="${cur}" alt="">` : '<span class="small">ยังไม่มีลายเซ็น</span>'}</div>
        <div style="min-height:18px">${x.neu ? '<span class="sig-badge new">ลายเซ็นใหม่ (ยังไม่บันทึก)</span>' : x.orig ? '<span class="sig-badge">ลายเซ็นเดิม</span>' : ''}</div>
        <div class="btns">${disabled ? '' : `<button type="button" class="btn sm soft" data-sign="${role}">${ic('pen')} ${cur ? 'เปลี่ยนลายเซ็น' : 'เซ็นชื่อ'}</button>`}
          ${x.neu ? `<button type="button" class="btn sm ghost" data-undo="${role}">${ic('undo')} ${x.orig ? 'ใช้อันเดิม' : 'ยกเลิก'}</button>` : ''}</div></div>`;
    };
    const draw = () => {
      const el = getEl(); if (!el) return;
      const n = names();
      el.innerHTML = half('student', 'นักเรียน', n.student, false) + half('parent', 'ผู้ปกครอง', n.parent, !String(n.parent || '').trim());
      $$('[data-sign]', el).forEach((b) => (b.onclick = async () => {
        const role = b.dataset.sign, x = st[role];
        const img = await captureSignature(`ลายเซ็น${role === 'student' ? 'นักเรียน: ' + n.student : 'ผู้ปกครอง: ' + n.parent}`, x.neu || x.orig);
        if (img) { x.neu = img; draw(); }
      }));
      $$('[data-undo]', el).forEach((b) => (b.onclick = () => { st[b.dataset.undo].neu = ''; draw(); }));
    };
    return { draw };
  }

  /**
   * ขั้นตอนลายเซ็นตอนกดบันทึกรายรับ: ครึ่งซ้ายนักเรียน ครึ่งขวาผู้ปกครอง
   * มีลายเซ็นเดิม → แสดงไว้ · เปลี่ยนได้ · ยกเลิกการเปลี่ยนกลับไปใช้อันเดิมได้
   * คืนค่า { result: 'saved' | 'all' | 'cancel', res }
   */
  function signatureStep(row, idx, total, save) {
    return new Promise((resolve) => {
      let done = false;
      const st = { student: { orig: '', neu: '' }, parent: { orig: '', neu: '' } };
      const m = modal({
        title: `${ic('pen')} ลายเซ็นผู้จ่ายเงิน ${total > 1 ? `(${idx + 1}/${total})` : ''}`, size: 'lg', dismissable: false,
        body: `<div class="small" style="margin-bottom:10px"><b style="color:var(--text)">${esc(row.student.name)}</b> (${esc(row.student.student_id)}) · ${esc(row.item)} · <b class="amt-in">${money(row.amount)}</b> บาท</div>
          <div class="sig-halves" id="sgH">${loadingCard()}</div>
          <p class="small" style="margin-bottom:0">เปลี่ยนลายเซ็นแล้ว ใบเสร็จเก่ายังใช้ลายเซ็นเดิม ส่วนลายเซ็นใหม่จะใช้กับใบต่อไป</p>`,
        footer: `<button class="btn ghost" data-stop>หยุด</button>${total - idx > 1 ? `<button class="btn soft" data-all title="ใบที่เหลือใช้ลายเซ็นเดิมของแต่ละคน">บันทึกที่เหลือทั้งหมด</button>` : ''}<button class="btn mint" data-save>${ic('check')} บันทึกใบเสร็จนี้</button>`,
        onClose: () => { if (!done) resolve({ result: 'cancel' }); },
      });
      $('[data-x]', m.el).onclick = () => m.close();
      const W = mountSigHalves(() => $('#sgH', m.el), st, () => ({ student: row.student.name, parent: row.parent }));
      api('currentSigs', { student_id: row.student.student_id, parent_name: row.parent })
        .then((c) => { st.student.orig = c.student || ''; st.parent.orig = c.parent || ''; W.draw(); })
        .catch(() => W.draw());
      const payload = () => {
        const one = (x) => (x.neu ? { image: x.neu } : x.orig ? { keep: true } : null);
        return { sig_student: one(st.student), sig_parent: String(row.parent || '').trim() ? one(st.parent) : null };
      };
      const go = (result) => async (e) => {
        await quiet(busy(e.currentTarget, async () => {
          const res = await save(payload());
          done = true; m.close(); resolve({ result, res });
        }));
      };
      $('[data-save]', m.el).onclick = go('saved');
      if ($('[data-all]', m.el)) $('[data-all]', m.el).onclick = go('all');
      $('[data-stop]', m.el).onclick = () => m.close();
    });
  }

  // ================= Income entry (multi-row) =================
  function openIncomeEntry() {
    if (!S.students.length) { toast('ยังไม่มีข้อมูลนักเรียนในระบบ กรุณาให้แอดมินนำเข้าก่อน', 'err'); return; }
    const rows = [];
    let seq = 0;
    // คู่ ผู้ปกครอง → นักเรียน สำหรับค้นหาจากชื่อผู้ปกครอง
    const stuMap = {}; S.students.forEach((s) => (stuMap[s.student_id] = s));
    const pairs = [];
    Object.keys(S.parentsByStudent).forEach((id) => (S.parentsByStudent[id] || []).forEach((p) => { if (stuMap[id]) pairs.push({ parent: p, student: stuMap[id] }); }));
    const m = modal({
      title: `${ic('in').replace('<svg', '<svg style="width:22px;vertical-align:-5px;color:var(--mint-d)"')} บันทึกรายรับ`, size: 'xl', dismissable: false,
      body: `<div class="entry-defaults"><div class="grid4">
          <div class="field"><label>วันที่รับเงิน</label><input type="date" class="input" id="eDate" value="${todayISO()}"></div>
          <div class="field"><label>รายการ (ค่าเริ่มต้น)</label>${incomeItemField('id="eItem"', defaultIncomeItem())}</div>
          <div class="field"><label>จำนวนเงิน (ค่าเริ่มต้น)</label><input type="number" class="input" id="eAmt" min="0" step="0.01" placeholder="0.00"></div>
          <div class="field"><label>${METHOD_LABEL} (ค่าเริ่มต้น)</label><select class="input" id="eMethod">${METHODS.map((x) => `<option>${x}</option>`).join('')}</select></div>
        </div><div class="grid2"><div class="field"><label>ผู้รับเงิน (ลงชื่อในใบเสร็จ)</label>${receiverSelect('id="eRcv"', defaultReceiverId())}</div>
          <div class="field"><label>&nbsp;</label><span class="small" style="padding-top:10px">${S.receivers.length ? 'เลือกได้ว่าใครเป็นผู้รับเงินของใบเสร็จชุดนี้' : 'ยังไม่มีรายชื่อผู้รับเงิน · ตั้งได้ที่เมนู "ผู้รับเงิน & ลายเซ็น"'}</span></div></div><div class="small" style="padding-bottom:12px">ค่าเริ่มต้นจะถูกใส่ให้ทุกแถวที่เพิ่มใหม่ · แต่ละแถวออกใบเสร็จ 1 ใบต่อนักเรียน 1 คน · กด <b>Enter</b> เพื่อไปช่องถัดไป ·
          ค้นหาจาก<b>ชื่อผู้ปกครอง</b>ก่อนก็ได้ ระบบจะแสดงนักเรียนที่ผูกไว้ให้เลือก${!(S.incomeCategories || []).length ? ` · <span style="color:var(--pink-d)">ยังไม่มีหมวดหมู่รายรับ${isAdmin() ? ' (เพิ่มได้ที่เมนู "หมวดหมู่รายรับ")' : ' (ให้แอดมินเพิ่ม)'} จึงพิมพ์รายการเองได้</span>` : ''}</div></div>
        <div class="table-wrap"><table class="tbl responsive entry-table"><thead><tr>
          <th>#</th><th style="min-width:230px">นักเรียน (ค้นหาจากรหัส/ชื่อ)</th><th style="min-width:190px">ชื่อผู้ปกครอง</th><th style="min-width:170px">รายการ</th>
          <th style="min-width:110px">จำนวนเงิน</th><th style="min-width:130px">${METHOD_LABEL}</th><th style="min-width:130px">หมายเหตุ</th><th style="min-width:190px">รูปแนบ</th><th></th></tr></thead>
          <tbody id="eBody"></tbody></table></div>
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:12px">
          <button class="btn soft" id="eAdd">${ic('plus')} เพิ่มแถว</button>
          <div>รวม <b id="eCount">0</b> รายการ เป็นเงิน <b class="amt-in" id="eSum">0.00</b> บาท</div></div>`,
      footer: `<button class="btn ghost" data-close>ยกเลิก</button><button class="btn mint" id="eSave">${ic('check')} บันทึกและออกใบเสร็จ</button>`,
    });
    const body = $('#eBody', m.el);
    const updateSum = () => {
      const valid = rows.filter((r) => r.student && Number(r.amount) > 0);
      $('#eCount', m.el).textContent = valid.length;
      $('#eSum', m.el).textContent = money(sum(valid));
      $$('tr', body).forEach((tr, i) => { $('.rowno', tr).textContent = i + 1; });
    };
    // ไปแถวถัดไป (สร้างใหม่ถ้าเป็นแถวสุดท้าย)
    const nextRowStudent = (row) => {
      const i = rows.indexOf(row);
      const tr = i < rows.length - 1 ? $(`tr[data-key="${rows[i + 1].key}"]`, body) : addRow();
      const inp = $('[data-f=stu]', tr); inp.focus(); inp.scrollIntoView({ block: 'nearest' });
    };
    const addRow = () => {
      const row = { key: ++seq, student: null, parent: '', parentAuto: false, item: $('#eItem', m.el).value, amount: $('#eAmt', m.el).value, method: $('#eMethod', m.el).value, note: '', images: [] };
      rows.push(row);
      const tr = document.createElement('tr');
      tr.dataset.key = row.key;
      tr.innerHTML = `<td class="rowno" data-label="#"></td>
        <td data-label="นักเรียน"><input class="input sm" data-f="stu" placeholder="พิมพ์รหัสหรือชื่อ..." autocomplete="off"><div data-picked></div></td>
        <td data-label="ชื่อผู้ปกครอง"><input class="input sm" data-f="parent" placeholder="ชื่อผู้ปกครอง (ค้นหาได้)" autocomplete="off"></td>
        <td data-label="รายการ">${incomeItemField('data-f="item"', row.item, 'sm')}</td>
        <td data-label="จำนวนเงิน"><input class="input sm" data-f="amount" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(row.amount)}" placeholder="0.00"></td>
        <td data-label="${METHOD_LABEL}"><select class="input sm" data-f="method">${METHODS.map((x) => `<option ${x === row.method ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
        <td data-label="หมายเหตุ"><input class="input sm" data-f="note"></td>
        <td data-label="รูปแนบ">${photoButtonsHTML()}<div class="thumbs" data-thumbs></div></td>
        <td data-label=""><button class="btn icon sm danger-soft" data-del title="ลบแถว">${ic('trash')}</button></td>`;
      body.appendChild(tr);
      const f = (k) => $(`[data-f=${k}]`, tr);
      const stuIn = f('stu'), picked = $('[data-picked]', tr), parentIn = f('parent');

      const setStudent = (s, fromParent) => {
        row.student = s;
        stuIn.value = `${s.student_id} ${s.name}`;
        const dup = rows.filter((r) => r !== row && r.student && r.student.student_id === s.student_id).length;
        const noParent = !(S.parentsByStudent[s.student_id] || []).length;
        picked.innerHTML = `<span class="stu-picked">${ic('check').replace('<svg', '<svg style="width:14px"')} ชั้น ${esc(classOf(s) || '-')}</span>${dup ? ' <span class="stu-picked err">ซ้ำกับแถวอื่น</span>' : ''}${noParent ? '<div class="small" style="margin-top:3px">ยังไม่มีผู้ปกครองในระบบ · ชื่อที่พิมพ์จะถูกบันทึกไว้ใช้ครั้งต่อไป</div>' : ''}`;
        updateSum();
        if (fromParent) return;
        const ps = S.parentsByStudent[s.student_id] || [];
        if (!parentIn.value || row.parentAuto) { parentIn.value = ps[0] || ''; row.parent = parentIn.value; row.parentAuto = !!ps[0]; }
        // ผู้ปกครอง 1 คน → ข้ามไปช่องรายการ · หลายคนหรือยังไม่มี → ไปช่องผู้ปกครองเพื่อเลือก/พิมพ์
        (ps.length === 1 ? f('item') : parentIn).focus();
      };
      attachStudentSearch(stuIn, (s) => setStudent(s));
      stuIn.addEventListener('input', () => { if (row.student) { row.student = null; picked.innerHTML = ''; updateSum(); } });
      stuIn.addEventListener('blur', () => setTimeout(() => {
        if (!row.student && stuIn.value.trim()) picked.innerHTML = '<span class="stu-picked err">ยังไม่ได้เลือกนักเรียนจากรายการ</span>';
      }, 200));

      attachSearch(parentIn, {
        source: (q) => {
          q = q.trim().toLowerCase();
          if (row.student) {
            const ps = S.parentsByStudent[row.student.student_id] || [];
            const list = q && q !== String(row.parent).toLowerCase() ? ps.filter((p) => p.toLowerCase().includes(q)) : ps;
            return list.map((p) => ({ value: { parent: p, student: row.student }, html: `<span>${esc(p)}</span><small>ผู้ปกครองของ ${esc(row.student.name)}</small>` }));
          }
          if (!q) return [];
          return pairs.filter((x) => x.parent.toLowerCase().includes(q)).slice(0, 40)
            .map((x) => ({ value: x, html: `<span><b style="min-width:0;color:var(--text)">${esc(x.parent)}</b> → ${esc(x.student.name)} <span class="small">(${esc(x.student.student_id)})</span></span><small>${esc(classOf(x.student))}</small>` }));
        },
        onPick: (x) => {
          parentIn.value = x.parent; row.parent = x.parent; row.parentAuto = false;
          if (!row.student || row.student.student_id !== x.student.student_id) setStudent(x.student, true);
          f('item').focus();
        },
        onEnter: () => f('item').focus(),
      });
      parentIn.addEventListener('input', () => { row.parent = parentIn.value; row.parentAuto = false; });
      parentIn.setAttribute('enterkeyhint', 'next');

      f('item').addEventListener('input', (e) => (row.item = e.target.value));
      f('item').addEventListener('change', (e) => { row.item = e.target.value; if (e.target.tagName === 'SELECT') f('amount').focus(); });
      f('amount').oninput = (e) => { row.amount = e.target.value; row._autoAmt = false; updateSum(); };
      f('method').onchange = (e) => { row.method = e.target.value; f('note').focus(); };
      f('note').oninput = (e) => (row.note = e.target.value);
      // ลำดับ Enter: นักเรียน → (ผู้ปกครอง) → รายการ → จำนวนเงิน → วิธีการสนับสนุน → หมายเหตุ → แนบรูป
      enterTo(f('item'), f('amount'));
      enterTo(f('amount'), f('method'));
      enterTo(f('method'), f('note'));
      const thumbs = $('[data-thumbs]', tr);
      const drawThumbs = () => {
        thumbs.innerHTML = thumbsHTML(row.images);
        $$('[data-rm]', thumbs).forEach((b) => (b.onclick = () => { row.images.splice(+b.dataset.rm, 1); drawThumbs(); }));
      };
      const camBtn = bindPhotoButtons(tr, async (files) => {
        row.images.push(...(await filesToDataUrls(files))); drawThumbs();
        nextRowStudent(row); // แนบรูปเสร็จ → ไปแถวถัดไป
      }, () => nextRowStudent(row));
      enterTo(f('note'), camBtn);
      $('[data-del]', tr).onclick = () => {
        rows.splice(rows.indexOf(row), 1); tr.remove();
        if (!rows.length) addRow();
        updateSum();
      };
      updateSum();
      return tr;
    };
    addRow();
    setTimeout(() => $('[data-f=stu]', body).focus(), 80);
    $('#eAdd', m.el).onclick = () => { const tr = addRow(); $('[data-f=stu]', tr).focus(); };
    $('#eAmt', m.el).oninput = (e) => { /* ใส่ให้แถวที่ยังว่าง */
      rows.forEach((r) => { if (!r.amount || r._autoAmt) { r.amount = e.target.value; r._autoAmt = true; const tr = $(`tr[data-key="${r.key}"]`, body); $('[data-f=amount]', tr).value = r.amount; } });
      updateSum();
    };
    $('[data-close]', m.el).onclick = async () => {
      if (rows.some((r) => r.student) && !(await confirmBox({ title: 'ปิดหน้าบันทึก', html: '<p>ข้อมูลที่ยังไม่บันทึกจะหายไป ต้องการปิดหรือไม่?</p>', ok: 'ปิด', tone: 'pink' }))) return;
      m.close();
    };
    $('[data-x]', m.el).onclick = $('[data-close]', m.el).onclick;

    $('#eSave', m.el).onclick = async () => {
      const date = $('#eDate', m.el).value || todayISO();
      const todo = rows.filter((r) => r.student || r.images.length); // แถวที่ยังไม่ได้เลือกนักเรียน (มีแค่ยอดเริ่มต้น) = ข้าม
      if (!todo.length) { toast('ยังไม่มีรายการให้บันทึก', 'err'); return; }
      const bad = todo.find((r) => !r.student || !(Number(r.amount) > 0) || !String(r.item).trim());
      if (bad) {
        const i = rows.indexOf(bad) + 1;
        toast(`แถวที่ ${i}: ${!bad.student ? 'ยังไม่ได้เลือกนักเรียน' : !String(bad.item).trim() ? 'กรุณากรอกรายการ' : 'จำนวนเงินต้องมากกว่า 0'}`, 'err');
        return;
      }
      const rcv = ($('#eRcv', m.el) || {}).value || '';
      LS.set('ca_last_receiver', rcv);
      const done = [];
      let failed = null, stopped = false, bulk = false, pg = null;
      const afterSave = (r, res) => {
        done.push(res);
        // ระบบบันทึกชื่อผู้ปกครองให้แล้ว → ใช้ได้ทันทีในแถวถัดไป
        const pn = String(r.parent || '').trim();
        if (pn && !(S.parentsByStudent[res.student_id] || []).length) S.parentsByStudent[res.student_id] = [pn];
        rows.splice(rows.indexOf(r), 1);
        const tr = $(`tr[data-key="${r.key}"]`, body); tr && tr.remove();
      };
      for (let i = 0; i < todo.length; i++) {
        const r = todo[i];
        const base = { date, student_id: r.student.student_id, parent_name: r.parent, item: r.item, amount: Number(r.amount), method: r.method, note: r.note, images: r.images, receiver_id: rcv };
        try {
          if (!bulk) {
            const out = await signatureStep(r, i, todo.length, (sig) => api('saveIncome', Object.assign({}, base, sig)));
            if (out.result === 'cancel') { stopped = true; break; }
            afterSave(r, out.res);
            if (out.result === 'all' && i < todo.length - 1) { bulk = true; pg = progressModal('กำลังบันทึกรายการที่เหลือ'); }
          } else {
            pg.set(i, todo.length, `บันทึก ${i + 1} / ${todo.length}: ${r.student.name}${r.images.length ? ` (อัปโหลดรูป ${r.images.length} รูป)` : ''}`);
            afterSave(r, await api('saveIncome', Object.assign({}, base, { sig_student: { keep: true }, sig_parent: { keep: true } })));
          }
        } catch (e) { failed = { row: r, error: e.message }; break; }
      }
      if (pg) pg.close();
      invalidate();
      if (failed) toast(`บันทึกไม่สำเร็จ (${failed.row.student.name}): ${failed.error}`, 'err');
      if (failed || stopped) { if (!rows.length) addRow(); updateSum(); }
      else m.close();
      if (done.length) { route(); showSavedReceipts('income', done); }
    };
  }

  function showSavedReceipts(type, list) {
    const items = list.map((r) => ({ type, r }));
    const m = modal({
      title: `บันทึกสำเร็จ ${list.length} รายการ`, size: 'lg',
      body: `<div class="confirm-box" style="padding-bottom:6px"><div class="big-ico" style="background:var(--mint);color:var(--mint-d)">${ic('check')}</div>
        <p>ออกเลขที่ใบเสร็จเรียบร้อย</p></div>
        <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>เลขที่</th><th>${type === 'income' ? 'นักเรียน' : 'รายการ'}</th><th class="num">จำนวนเงิน</th><th></th></tr></thead><tbody>
        ${list.map((r) => `<tr><td data-label="เลขที่"><span class="no">${esc(r.receipt_no)}</span></td><td data-label="${type === 'income' ? 'นักเรียน' : 'รายการ'}">${esc(type === 'income' ? r.student_name : r.item)}</td><td data-label="จำนวนเงิน" class="num">${money(r.amount)}</td>
          <td class="acts"><button class="btn sm soft" data-v="${esc(r.receipt_no)}">${ic('receipt')} ดู</button></td></tr>`).join('')}</tbody></table></div>`,
      footer: `<button class="btn ghost" data-pdf>${ic('download')} PDF ทั้งหมด</button><button class="btn" data-print>${ic('print')} พิมพ์ใบเสร็จทั้งหมด</button>`,
    });
    $$('[data-v]', m.el).forEach((b) => (b.onclick = () => openReceipt(type, b.dataset.v)));
    $('[data-print]', m.el).onclick = () => exportReceipts(items, '', 'print');
    $('[data-pdf]', m.el).onclick = (e) => busy(e.currentTarget, () => exportReceipts(items, `ใบเสร็จ_${list[0].receipt_no}${list.length > 1 ? '_' + list[list.length - 1].receipt_no : ''}.pdf`, 'download'));
  }

  function openIncomeEdit(r) {
    if (!r) return;
    let student = S.students.find((s) => s.student_id === r.student_id) || { student_id: r.student_id, name: r.student_name, grade: r.grade, room: r.room };
    const m = modal({
      title: `แก้ไขรายรับ ${esc(r.receipt_no)}`,
      body: `<div class="field"><label>นักเรียน</label><input class="input" id="uStu" value="${esc(student.student_id + ' ' + student.name)}" autocomplete="off"><span class="hint" id="uCls">ชั้น ${esc(classOf(student) || '-')}</span></div>
        <div class="field"><label>ชื่อผู้ปกครอง</label><input class="input" id="uPar" value="${esc(r.parent_name)}" list="uPl"><datalist id="uPl">${(S.parentsByStudent[r.student_id] || []).map((p) => `<option value="${esc(p)}">`).join('')}</datalist></div>
        <div class="grid3"><div class="field"><label>วันที่</label><input type="date" class="input" id="uDate" value="${esc(r.date)}"></div>
          <div class="field"><label>เวลารับเงิน</label><input type="time" class="input" id="uTime" value="${esc(r.time || String(r.created_at || '').slice(11, 16))}"></div>
          <div class="field"><label>จำนวนเงิน</label><input type="number" step="0.01" class="input" id="uAmt" value="${esc(r.amount)}"></div></div>
        <div class="field"><label>ผู้รับเงิน</label>${receiverSelect('id="uRcv"', r.receiver_id || '')}<span class="hint">เปลี่ยนผู้รับเงิน = ใช้ชื่อและลายเซ็นปัจจุบันของคนใหม่</span></div>
        <div class="field"><label>รายการ</label>${incomeItemField('id="uItem"', r.item)}</div>
        <div class="grid2"><div class="field"><label>${METHOD_LABEL}</label><select class="input" id="uMet">${METHODS.map((x) => `<option ${x === r.method ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
          <div class="field"><label>หมายเหตุ</label><input class="input" id="uNote" value="${esc(r.note)}"></div></div>
        <div class="field"><label>ลายเซ็นผู้จ่ายเงินในใบเสร็จนี้</label><div class="sig-halves" id="uSig">${loadingCard()}</div></div>
        <div class="small">เลขที่ใบเสร็จจะไม่เปลี่ยน · จัดการรูปแนบได้ที่หน้าใบเสร็จ</div>`,
      footer: `<button class="btn ghost" data-c>ยกเลิก</button><button class="btn mint" data-s>${ic('check')} บันทึกการแก้ไข</button>`,
      size: 'lg',
    });
    // บล็อกลายเซ็น: แสดงลายเซ็นเดิมของใบเสร็จนี้ก่อน เปลี่ยนได้ ยกเลิกการเปลี่ยนได้
    const sigSt = { student: { orig: '', neu: '' }, parent: { orig: '', neu: '' } };
    const SW = mountSigHalves(() => $('#uSig', m.el), sigSt, () => ({ student: student.name, parent: $('#uPar', m.el).value }));
    api('getReceipt', { type: 'income', receipt_no: r.receipt_no })
      .then((x) => { sigSt.student.orig = (x.sigs || {}).student || ''; sigSt.parent.orig = (x.sigs || {}).parent || ''; SW.draw(); })
      .catch(() => SW.draw());
    $('#uPar', m.el).addEventListener('change', () => SW.draw());
    attachStudentSearch($('#uStu', m.el), (s) => { student = s; $('#uStu', m.el).value = `${s.student_id} ${s.name}`; $('#uCls', m.el).textContent = 'ชั้น ' + (classOf(s) || '-'); });
    $('[data-c]', m.el).onclick = m.close;
    $('[data-s]', m.el).onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const parentName = $('#uPar', m.el).value.trim();
      if (sigSt.parent.neu && !parentName) throw new Error('กรุณากรอกชื่อผู้ปกครองก่อนแนบลายเซ็นผู้ปกครอง');
      await api('updateIncome', { receipt_no: r.receipt_no, student_id: student.student_id, parent_name: parentName, date: $('#uDate', m.el).value, time: $('#uTime', m.el).value, receiver_id: $('#uRcv', m.el).value, amount: Number($('#uAmt', m.el).value), item: $('#uItem', m.el).value, method: $('#uMet', m.el).value, note: $('#uNote', m.el).value });
      for (const role of ['student', 'parent']) {
        if (sigSt[role].neu) await api('signReceipt', { receipt_no: r.receipt_no, role, image: sigSt[role].neu });
      }
      toast('แก้ไขเรียบร้อย', 'ok'); m.close(); invalidate(); route();
    }));
  }

  // ================= Expense =================
  PAGES.expense = async function () {
    const staff = isStaff();
    setMain(pageHead('รายจ่าย', 'ex', 'pink', yearSelect() + (staff ? `<button class="btn pink" id="btnAddEx">${ic('plus')} บันทึกรายจ่าย</button>` : '')) +
      `<div class="card"><div class="toolbar">
        <div class="search">${ic('search')}<input class="input" id="qEx" placeholder="ค้นหา เลขที่ / รายการ / ผู้รับเงิน"></div>
        <select class="input" id="fCat"><option value="">ทุกหมวดหมู่</option>${S.categories.map((c) => `<option>${esc(c)}</option>`).join('')}</select>
        <select class="input" id="fSt"><option value="active">รายการปกติ</option><option value="cancelled">ยกเลิกแล้ว</option><option value="">ทั้งหมด</option></select>
      </div><div id="exList">${loadingCard()}</div></div>`);
    bindYear(PAGES.expense);
    if (staff) $('#btnAddEx').onclick = () => openExpenseForm();
    const ok = guard();
    const { exp } = ok(await loadTx());
    const draw = () => {
      const q = $('#qEx').value.trim().toLowerCase(), st = $('#fSt').value, cat = $('#fCat').value;
      const list = exp.filter((r) => (!st || (st === 'active' ? active(r) : !active(r))) && (!cat || expLines(r).some((l) => l.category === cat)) &&
        (!q || [r.receipt_no, r.item, r.payee, r.category, r.note].join(' ').toLowerCase().includes(q)));
      $('#exList').innerHTML = list.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>
          <th>เลขที่</th><th>วันที่</th><th>รายการ</th><th>หมวดหมู่</th><th class="num">จำนวนเงิน</th><th>ผู้รับเงิน/ร้านค้า</th><th>รูป</th><th></th></tr></thead><tbody>
        ${list.map((r) => {
          const L = expLines(r);
          const cats = [...new Set(L.map((l) => l.category).filter(Boolean))];
          return `<tr class="${active(r) ? '' : 'cancelled'}">
          <td data-label="เลขที่"><span class="no">${esc(r.receipt_no)}</span>${active(r) ? '' : ' <span class="pill pink">ยกเลิก</span>'}</td>
          <td data-label="วันที่">${thDate(r.date, true)}</td>
          <td data-label="รายการ" style="text-align:left">${L.length > 1 ? `<b>${L.length} รายการ</b><ul class="lines-mini">${L.map((l) => `<li>${esc(l.item)} · ${money(l.amount)}</li>`).join('')}</ul>` : `<b>${esc(L[0].item)}</b>`}${r.note ? `<div class="small">${esc(r.note)}</div>` : ''}</td>
          <td data-label="หมวดหมู่">${cats.length ? cats.map((c) => `<span class="pill peach" style="margin:1px">${esc(c)}</span>`).join(' ') : '-'}</td>
          <td data-label="จำนวนเงิน" class="num amt-ex">${money(r.amount)}</td>
          <td data-label="ผู้รับเงิน">${esc(r.payee || '-')}</td>
          <td data-label="รูป"><span class="pill ${r.image_count ? 'mint' : 'gray'}">${ic('image').replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px"')} ${r.image_count || 0}</span></td>
          <td class="acts"><button class="btn sm soft" data-view="${esc(r.receipt_no)}">${ic('receipt')} ใบเสร็จ</button>
            ${canEdit('expense') ? (active(r) ? `<button class="btn icon sm ghost" data-edit="${esc(r.receipt_no)}" title="แก้ไข">${ic('edit')}</button><button class="btn icon sm danger-soft" data-cancel="${esc(r.receipt_no)}" title="ยกเลิก">${ic('ban')}</button>` : `<button class="btn icon sm ghost" data-restore="${esc(r.receipt_no)}" title="คืนสถานะ">${ic('undo')}</button>`) : ''}</td></tr>`;
        }).join('')}
        </tbody><tfoot><tr><td colspan="4" data-label="" style="text-align:right">รวม ${list.filter(active).length} บิล (ไม่นับที่ยกเลิก)</td><td class="num amt-ex" data-label="ยอดรวม">${money(sum(list.filter(active)))}</td><td colspan="3"></td></tr></tfoot></table></div>`
        : emptyHTML('ไม่พบรายการรายจ่าย', 'ex');
      $$('[data-view]').forEach((b) => (b.onclick = () => openReceipt('expense', b.dataset.view)));
      $$('[data-edit]').forEach((b) => (b.onclick = () => openExpenseForm(exp.find((x) => x.receipt_no === b.dataset.edit))));
      $$('[data-cancel]').forEach((b) => (b.onclick = () => cancelTx('expense', b.dataset.cancel)));
      $$('[data-restore]').forEach((b) => (b.onclick = () => restoreTx('expense', b.dataset.restore)));
    };
    $('#qEx').addEventListener('input', draw);
    $('#fSt').onchange = draw; $('#fCat').onchange = draw;
    draw();
  };

  /**
   * บันทึกรายจ่าย 1 บิล: รายการ หมวดหมู่ จำนวนเงิน (หลายบรรทัด) → หมายเหตุ → แนบรูปบิล → ผู้รับเงิน → บันทึก
   */
  function openExpenseForm(r) {
    const edit = !!r;
    r = r || { date: todayISO(), payee: '', note: '' };
    const lines = edit ? expLines(r).map((l) => Object.assign({}, l)) : [];
    const images = [];
    let seq = 0;
    const catOpts = (sel) => `<option value="">— หมวดหมู่ —</option>${S.categories.map((c) => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('')}${sel && S.categories.indexOf(sel) < 0 ? `<option selected>${esc(sel)}</option>` : ''}`;
    const m = modal({
      title: edit ? `แก้ไขรายจ่าย ${esc(r.receipt_no)}` : `${ic('ex').replace('<svg', '<svg style="width:22px;vertical-align:-5px;color:var(--pink-d)"')} บันทึกรายจ่าย`, size: 'lg', dismissable: false,
      body: `<div class="grid3"><div class="field"><label>วันที่ตามบิล</label><input type="date" class="input" id="xDate" value="${esc(r.date)}"></div></div>
        <div class="small" style="margin:-6px 0 8px">ใส่ทุกรายการในบิลจากร้านค้าให้ครบ · กด <b>Enter</b> ที่ช่องจำนวนเงินเพื่อเพิ่มบรรทัดถัดไป · กด Enter ที่ช่องรายการที่ว่างเพื่อไปช่องหมายเหตุ</div>
        <div class="table-wrap"><table class="tbl responsive entry-table line-table"><thead><tr><th>#</th><th style="min-width:220px">รายการ</th><th style="min-width:160px">หมวดหมู่</th><th style="min-width:120px">จำนวนเงิน</th><th></th></tr></thead><tbody id="xLines"></tbody></table></div>
        <button class="btn soft sm" id="xAddLine" style="margin-top:8px">${ic('plus')} เพิ่มรายการ</button>
        <div class="exp-total"><span>รวมทั้งบิล <span id="xCount">0</span> รายการ</span><b><span id="xSum">0.00</span> บาท</b></div>
        ${!S.categories.length ? '<p class="small" style="margin-top:-8px">ยังไม่มีหมวดหมู่ แอดมินเพิ่มได้ที่เมนู "หมวดหมู่รายจ่าย"</p>' : ''}
        <div class="field"><label>หมายเหตุ</label><input class="input" id="xNote" value="${esc(r.note || '')}" placeholder="เช่น ใช้ในกิจกรรมวันที่ 1"></div>
        ${edit ? '<p class="small">จัดการรูปบิล (เพิ่ม/เปลี่ยน/ลบ) ได้ที่หน้าใบเสร็จ</p>' : `<div class="field"><label>แนบรูปบิล / หลักฐานการจ่าย (ได้หลายรูป)</label><div id="xPhotos">${photoButtonsHTML('')}</div><div class="thumbs" id="xThumbs"></div></div>`}
        <div class="field"><label>ผู้รับเงิน / ร้านค้า</label><input class="input" id="xPayee" value="${esc(r.payee || '')}" placeholder="เช่น ร้านป้าแดง"></div>`,
      footer: `<button class="btn ghost" data-c>ยกเลิก</button><button class="btn pink" data-s>${ic('check')} ${edit ? 'บันทึกการแก้ไข' : 'บันทึกและออกใบเสร็จ'}</button>`,
    });
    const tb = $('#xLines', m.el), note = $('#xNote', m.el), payee = $('#xPayee', m.el), saveBtn = $('[data-s]', m.el);
    const update = () => {
      const valid = lines.filter((l) => l.item && Number(l.amount) > 0);
      $('#xCount', m.el).textContent = valid.length;
      $('#xSum', m.el).textContent = money(sum(lines));
      $$('tr', tb).forEach((tr, i) => ($('.rowno', tr).textContent = i + 1));
    };
    const addLine = (l) => {
      l = l || { item: '', category: '', amount: '' };
      l.key = ++seq;
      lines.push(l);
      const tr = document.createElement('tr');
      tr.dataset.key = l.key;
      tr.innerHTML = `<td class="rowno" data-label="#"></td>
        <td data-label="รายการ"><input class="input sm" data-f="item" value="${esc(l.item)}" placeholder="เช่น ข้าวกล่อง 40 กล่อง"></td>
        <td data-label="หมวดหมู่"><select class="input sm" data-f="cat">${catOpts(l.category)}</select></td>
        <td data-label="จำนวนเงิน"><input class="input sm" data-f="amt" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(l.amount)}" placeholder="0.00"></td>
        <td data-label=""><button class="btn icon sm danger-soft" data-del title="ลบรายการ">${ic('trash')}</button></td>`;
      tb.appendChild(tr);
      const item = $('[data-f=item]', tr), cat = $('[data-f=cat]', tr), amt = $('[data-f=amt]', tr);
      item.oninput = () => (l.item = item.value);
      cat.onchange = () => { l.category = cat.value; amt.focus(); };
      amt.oninput = () => { l.amount = amt.value; update(); };
      item.setAttribute('enterkeyhint', 'next');
      item.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        // บรรทัดสุดท้ายว่าง → จบรายการ ไปหมายเหตุ
        if (!item.value.trim() && lines.indexOf(l) === lines.length - 1 && lines.length > 1) { removeLine(l, tr); note.focus(); return; }
        cat.focus();
      });
      enterTo(cat, amt);
      enterTo(amt, () => {
        const i = lines.indexOf(l);
        if (i < lines.length - 1) return $('[data-f=item]', $(`tr[data-key="${lines[i + 1].key}"]`, tb));
        return $('[data-f=item]', addLine());
      });
      $('[data-del]', tr).onclick = () => { removeLine(l, tr); if (!lines.length) addLine(); };
      update();
      return tr;
    };
    const removeLine = (l, tr) => { lines.splice(lines.indexOf(l), 1); tr.remove(); update(); };
    const start = lines.splice(0);
    (start.length ? start : [null]).forEach((l) => addLine(l));
    setTimeout(() => $('[data-f=item]', tb).focus(), 80);
    $('#xAddLine', m.el).onclick = () => $('[data-f=item]', addLine()).focus();

    if (!edit) {
      const drawThumbs = () => {
        const t = $('#xThumbs', m.el);
        t.innerHTML = thumbsHTML(images);
        $$('[data-rm]', t).forEach((b) => (b.onclick = () => { images.splice(+b.dataset.rm, 1); drawThumbs(); }));
      };
      const camBtn = bindPhotoButtons($('#xPhotos', m.el), async (files) => { images.push(...(await filesToDataUrls(files))); drawThumbs(); payee.focus(); }, () => payee.focus());
      enterTo(note, camBtn);
    } else enterTo(note, payee);
    enterTo(payee, saveBtn);

    const close = async () => {
      if (!edit && (lines.some((l) => l.item || l.amount) || images.length) && !(await confirmBox({ title: 'ปิดหน้าบันทึก', html: '<p>ข้อมูลที่ยังไม่บันทึกจะหายไป ต้องการปิดหรือไม่?</p>', ok: 'ปิด', tone: 'pink' }))) return;
      m.close();
    };
    $('[data-c]', m.el).onclick = close;
    $('[data-x]', m.el).onclick = close;
    saveBtn.onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const items = lines.filter((l) => String(l.item).trim() || Number(l.amount)).map((l) => ({ item: String(l.item).trim(), category: l.category || '', amount: Number(l.amount) }));
      if (!items.length) throw new Error('กรุณากรอกรายการอย่างน้อย 1 รายการ');
      const bi = items.findIndex((l) => !l.item || !(l.amount > 0));
      if (bi >= 0) throw new Error(`รายการที่ ${bi + 1}: ${!items[bi].item ? 'กรุณากรอกชื่อรายการ' : 'จำนวนเงินต้องมากกว่า 0'}`);
      const d = { date: $('#xDate', m.el).value || todayISO(), items, note: note.value.trim(), payee: payee.value.trim() };
      if (edit) {
        await api('updateExpense', Object.assign(d, { receipt_no: r.receipt_no }));
        toast('แก้ไขเรียบร้อย', 'ok'); m.close(); invalidate(); route();
      } else {
        const res = await api('saveExpense', Object.assign(d, { images }));
        toast(`บันทึกแล้ว เลขที่ ${res.receipt_no}`, 'ok'); m.close(); invalidate(); route();
        openReceipt('expense', res.receipt_no);
      }
    }));
  }

  // ================= Receipt modal =================
  async function openReceipt(type, no) {
    const m = modal({ title: `${type === 'income' ? 'ใบเสร็จรับเงิน' : 'ใบสำคัญจ่าย'} <span class="no">${esc(no)}</span>`, size: 'xl', body: loadingCard(), footer: null });
    let r;
    try { r = await api('getReceipt', { type, receipt_no: no }); }
    catch (e) { m.body.innerHTML = emptyHTML(esc(e.message), 'alert'); return; }
    const staff = canEdit(type); // จัดการรูปได้เมื่อมีสิทธิ์แก้ไขรายการประเภทนี้
    const draw = () => {
      m.body.innerHTML = `<div class="receipt-layout">
        <div><div class="receipt-view"><div class="receipt-scale">${receiptHTML(type, r)}</div></div></div>
        <div>
          <div class="card" style="box-shadow:none;background:#faf8ff">
            <h3>${ic('receipt').replace('<svg', '<svg style="width:18px;vertical-align:-3px"')} ใบเสร็จ</h3>
            <div style="display:grid;gap:8px">
              <button class="btn" data-a="print">${ic('print')} พิมพ์ใบเสร็จ</button>
              <button class="btn sky" data-a="download">${ic('download')} ดาวน์โหลด PDF</button>
              <button class="btn mint" data-a="share">${ic('share')} แชร์</button>
              ${r.folder_url ? `<a class="btn ghost" href="${esc(r.folder_url)}" target="_blank" rel="noopener">${ic('eye')} เปิดโฟลเดอร์รูปใน Drive</a>` : ''}
            </div>
            ${r.status === 'cancelled' ? `<p class="small" style="color:var(--pink-d)">ยกเลิกแล้ว: ${esc(r.cancel_reason)}</p>` : ''}
            ${r.updated_at ? `<p class="small">แก้ไขล่าสุด ${esc(r.updated_at)}</p>` : ''}
          </div>
          ${type === 'income' ? sigCardHTML(r) : ''}
          <div class="card" style="box-shadow:none">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">
              <h3 style="margin:0;white-space:nowrap">${ic('image').replace('<svg', '<svg style="width:18px;vertical-align:-3px"')} รูปหลักฐาน (${r.images.length})</h3>
              ${staff ? `<div id="addImgBtns">${photoButtonsHTML()}</div>` : ''}
            </div>
            ${r.images.length ? `<div class="gallery">${r.images.map((im) => `<div class="gi"><a href="${esc(im.url)}" target="_blank" rel="noopener"><img src="${esc(im.thumb)}" alt="${esc(im.name)}" loading="lazy" referrerpolicy="no-referrer"></a>
              <div class="cap"><span title="${esc(im.name)}">${esc(im.name)}</span>${staff ? `<div class="btns"><label class="att-btn" style="position:relative"><button type="button" title="เปลี่ยนรูป">${ic('swap').replace('<svg', '<svg style="width:12px;height:12px"')}</button><input type="file" accept="image/*" data-rep="${esc(im.id)}" style="position:absolute;inset:0;opacity:0"></label><button type="button" class="del" data-delimg="${esc(im.id)}" title="ลบรูป">${ic('trash').replace('<svg', '<svg style="width:12px;height:12px"')}</button></div>` : ''}</div></div>`).join('')}</div>`
              : emptyHTML('ยังไม่มีรูปแนบ', 'image')}
            <p class="small" style="margin-bottom:0">ชื่อโฟลเดอร์และไฟล์ใน Drive ใช้เลขที่ใบเสร็จ เช่น ${esc(r.receipt_no)}(1), ${esc(r.receipt_no)}(2)</p>
          </div>
        </div></div>`;
      const view = $('.receipt-view', m.el);
      requestAnimationFrame(() => fitReceipt(view));
      imagesLoaded(view).then(() => fitReceipt(view));
      const fname = `${r.receipt_no}.pdf`;
      $('[data-a=print]', m.el).onclick = () => exportReceipts([{ type, r }], fname, 'print');
      $('[data-a=download]', m.el).onclick = (e) => quiet(busy(e.currentTarget, () => exportReceipts([{ type, r }], fname, 'download')));
      $('[data-a=share]', m.el).onclick = (e) => quiet(busy(e.currentTarget, () => exportReceipts([{ type, r }], fname, 'share')));
      $$('[data-rsign]', m.el).forEach((b) => (b.onclick = async () => {
        const role = b.dataset.rsign;
        const img = await captureSignature(role === 'student' ? `ลายเซ็นนักเรียน: ${r.student_name}` : `ลายเซ็นผู้ปกครอง${r.parent_name ? ': ' + r.parent_name : ''}`, ((r.sigs || {})[role]) || '');
        if (!img) return;
        try { r.sigs = await api('signReceipt', { receipt_no: r.receipt_no, role, image: img }); toast('บันทึกลายเซ็นแล้ว', 'ok'); invalidate(); draw(); }
        catch (e) { toast(e.message, 'err'); }
      }));
      if (!staff) return;
      const refreshImgs = (imgs) => { r.images = imgs; r.image_count = imgs.length; invalidate(); draw(); };
      const addBox = $('#addImgBtns', m.el);
      if (addBox) bindPhotoButtons(addBox, async (files) => {
        const pg = progressModal(`กำลังอัปโหลด ${files.length} รูป`);
        try {
          pg.set(0, 1, 'กำลังย่อขนาดรูป...');
          const imgs = await filesToDataUrls(files);
          pg.set(0.5, 1, 'กำลังอัปโหลดไปยัง Google Drive...');
          const res = await api('addImages', { type, receipt_no: r.receipt_no, images: imgs });
          if (!r.folder_url) { const fresh = await api('getReceipt', { type, receipt_no: r.receipt_no }); r.folder_url = fresh.folder_url; r.folder_id = fresh.folder_id; }
          refreshImgs(res); toast('เพิ่มรูปแล้ว', 'ok');
        } catch (err) { toast(err.message, 'err'); }
        finally { pg.close(); }
      });
      $$('[data-rep]', m.el).forEach((inp) => (inp.onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const pg = progressModal('กำลังเปลี่ยนรูป');
        try {
          const img = await compressImage(f);
          refreshImgs(await api('replaceImage', { type, receipt_no: r.receipt_no, file_id: inp.dataset.rep, image: img }));
          toast('เปลี่ยนรูปแล้ว', 'ok');
        } catch (err) { toast(err.message, 'err'); }
        finally { pg.close(); }
      }));
      $$('[data-delimg]', m.el).forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox({ title: 'ลบรูป', html: '<p>ลบรูปนี้ออกจากใบเสร็จ?<br><span class="small">รูปจะถูกย้ายไปถังขยะของ Google Drive (กู้คืนได้ภายใน 30 วัน) และเรียงชื่อไฟล์ใหม่</span></p>', ok: 'ลบรูป', icon: 'trash', tone: 'pink' }))) return;
        try { refreshImgs(await api('deleteImage', { type, receipt_no: r.receipt_no, file_id: b.dataset.delimg })); toast('ลบรูปแล้ว', 'ok'); }
        catch (err) { toast(err.message, 'err'); }
      }));
    };
    draw();
  }

  /** การ์ดลายเซ็นในหน้าใบเสร็จรายรับ: ผู้บันทึกแนบให้ได้ทั้งสองฝั่ง · นักเรียน/ผู้ปกครองเซ็นของตัวเองได้ */
  function sigCardHTML(r) {
    const sg = r.sigs || {}, u = S.user, live = r.status !== 'cancelled';
    const canStu = live && (isStaff() || (u.type === 'student' && u.id === r.student_id));
    const canPar = live && (isStaff() ? !!r.parent_name : u.type === 'parent' && (u.studentIds || []).indexOf(r.student_id) >= 0);
    const cell = (lbl, name, img, role, can) => `<div><div class="lbl">${lbl}</div><div class="sig-box">${img ? `<img src="${img}" alt="">` : '<span class="small">ยังไม่มี</span>'}</div>
      <div class="small" style="margin:3px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(name || '-')}</div>
      ${can ? `<button class="btn sm soft block" data-rsign="${role}">${ic('pen')} ${img ? 'เปลี่ยน' : 'เซ็นชื่อ'}</button>` : ''}</div>`;
    return `<div class="card" style="box-shadow:none"><h3>${ic('pen').replace('<svg', '<svg style="width:18px;vertical-align:-3px"')} ลายเซ็น</h3>
      <div class="sig-three">${cell('นักเรียน', r.student_name, sg.student, 'student', canStu)}${cell('ผู้ปกครอง', r.parent_name, sg.parent, 'parent', canPar)}${cell('ผู้รับเงิน', r.receiver_name || r.recorded_by, sg.receiver, '', false)}</div>
      ${(u.type === 'student' || u.type === 'parent') && (canStu || canPar) ? '<p class="small" style="margin-bottom:0">เซ็นชื่อของคุณในใบเสร็จนี้ได้ ลายเซ็นจะถูกเก็บไว้ใช้ครั้งต่อไปด้วย</p>' : ''}</div>`;
  }

  // ================= My receipts (viewer) =================
  PAGES.my = async function () {
    const parent = S.user.type === 'parent';
    setMain(pageHead(parent ? 'ใบเสร็จของบุตรหลาน' : 'ใบเสร็จของฉัน', 'receipt', 'sky', parent ? `<button class="btn sky" id="btnKid">${ic('plus')} เพิ่มนักเรียนในความดูแล</button>` : '') +
      `<div class="card"><h3>${parent ? 'นักเรียนในความดูแล' : 'ข้อมูลนักเรียน'}</h3><div class="kid-chips">${S.myStudents.map((k) => `<div class="kid"><b>${esc(k.name)}</b> · ${esc(k.student_id)} · ชั้น ${esc(classOf(k) || '-')}</div>`).join('') || '<span class="small">-</span>'}</div></div>
       <div id="myList">${loadingCard()}</div>`);
    if (parent) $('#btnKid').onclick = addKid;
    const ok = guard();
    const list = ok(await api('myReceipts'));
    $('#myList').innerHTML = list.length ? `<div class="list-cards">${list.map((r) => `<div class="rcard" data-v="${esc(r.receipt_no)}">
        <div class="top"><span class="no">${esc(r.receipt_no)}</span>${active(r) ? `<span class="pill mint">ชำระแล้ว</span>` : '<span class="pill pink">ยกเลิก</span>'}</div>
        <div class="amt">${money(r.amount)} <small style="font-size:14px;color:var(--muted)">บาท</small></div>
        <div>${esc(r.item)}</div>
        <div class="small">${esc(r.student_name)} · ${thDate(r.date)} · รูป ${r.image_count || 0}</div></div>`).join('')}</div>`
      : `<div class="card">${emptyHTML('ยังไม่มีใบเสร็จ', 'receipt')}</div>`;
    $$('[data-v]').forEach((c) => (c.onclick = () => openReceipt('income', c.dataset.v)));
  };

  async function addKid() {
    const sid = await promptBox({ title: 'เพิ่มนักเรียนในความดูแล', label: 'รหัสนักเรียน', ok: 'ค้นหา' });
    if (!sid) return;
    try {
      const st = await api('lookupStudent', { student_id: sid.trim() });
      const ok = await confirmBox({ title: 'ยืนยันนักเรียน', icon: 'parent', tone: 'mint', ok: 'ใช่ เพิ่ม', cancel: 'ไม่ใช่',
        html: `<p>นักเรียนคนนี้ใช่ผู้ที่ท่านดูแลอยู่หรือไม่?</p><div class="info">ชื่อ: <b>${esc(st.name)}</b><br>รหัส: <b>${esc(st.student_id)}</b><br>ชั้น: <b>${esc(classOf(st) || '-')}</b></div>` });
      if (!ok) { addKid(); return; }
      await api('addMyStudent', { student_id: st.student_id });
      await loadBootstrap(); invalidate();
      toast('เพิ่มนักเรียนแล้ว', 'ok'); route();
    } catch (e) { toast(e.message, 'err'); }
  }

  // ================= Reports =================
  PAGES.reports = async function () {
    setMain(pageHead('รายงาน & ใบเสร็จ', 'report', 'peach', yearSelect()) + loadingCard());
    bindYear(PAGES.reports);
    const ok = guard();
    const { inc, exp, bal } = ok(await loadTx());
    const B = balOf(bal, S.year);
    const ai = inc.filter(active), ae = exp.filter(active);
    const classes = [...new Set(ai.map(classOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    const main = $('#main');
    $('.card', main).remove();
    main.insertAdjacentHTML('beforeend', `
      <div class="stats">
        <div class="stat sky"><div class="lbl">${ic('undo')} ยอดยกมา</div><div class="val">${money(B.opening)}</div><div class="sub">จากปี ${S.year - 1}${B.opening_manual ? ' (กำหนดเอง)' : ''}</div></div>
        <div class="stat mint"><div class="lbl">${ic('in')} รายรับ</div><div class="val">${money(sum(ai))}</div><div class="sub">${ai.length} ใบ</div></div>
        <div class="stat pink"><div class="lbl">${ic('ex')} รายจ่าย</div><div class="val">${money(sum(ae))}</div><div class="sub">${ae.length} ใบ</div></div>
        <div class="stat lav"><div class="lbl">${ic('wallet')} คงเหลือยกไป</div><div class="val">${money(B.opening + sum(ai) - sum(ae))}</div><div class="sub">ไปปี ${S.year + 1}</div></div>
      </div>
      <div class="card"><h3>${ic('undo').replace('<svg', '<svg style="width:18px;vertical-align:-3px"')} ยกยอดข้ามปี</h3>
        <p class="small" style="margin-top:-4px">ยอดยกมา = คงเหลือปลายปีก่อน (ระบบคำนวณให้อัตโนมัติ)${isAdmin() ? ' · แอดมินกำหนดยอดยกมาเองได้ เช่น ปีแรกที่มีเงินเดิมอยู่ก่อนใช้ระบบ' : ''}</p>
        <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>ปี พ.ศ.</th><th class="num">ยอดยกมา</th><th class="num">รายรับ</th><th class="num">รายจ่าย</th><th class="num">คงเหลือยกไป</th>${isAdmin() ? '<th></th>' : ''}</tr></thead><tbody>
        ${(bal || []).slice().reverse().map((b) => `<tr${b.year === S.year ? ' style="font-weight:600"' : ''}><td data-label="ปี พ.ศ.">${b.year}${b.year === S.year ? ' <span class="pill">ปีที่เลือก</span>' : ''}</td>
          <td data-label="ยอดยกมา" class="num">${money(b.opening)}${b.opening_manual ? ' <span class="pill peach">กำหนดเอง</span>' : ''}</td>
          <td data-label="รายรับ" class="num amt-in">${money(b.income)}</td><td data-label="รายจ่าย" class="num amt-ex">${money(b.expense)}</td>
          <td data-label="คงเหลือยกไป" class="num"><b>${money(b.closing)}</b></td>
          ${isAdmin() ? `<td class="acts"><button class="btn sm ghost" data-ob="${b.year}">${ic('edit')} ยอดยกมา</button>${b.opening_manual ? `<button class="btn sm soft" data-oa="${b.year}" title="กลับไปใช้ยอดที่ระบบคำนวณ (${money(b.auto_opening)})">อัตโนมัติ</button>` : ''}</td>` : ''}</tr>`).join('')}
        </tbody></table></div></div>
      <div class="card"><h3>รายงานประจำปี ${S.year}</h3>
        <p class="small">รวมรายรับ รายจ่าย และสรุปยอด (ไม่นับรายการที่ยกเลิก)</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="btn" id="rpPrint">${ic('print')} พิมพ์รายงาน</button>
          <button class="btn sky" id="rpXls">${ic('download')} ดาวน์โหลด Excel</button>
          <button class="btn mint" id="rpShare">${ic('share')} แชร์ไฟล์ Excel</button>
        </div></div>
      <div class="two-col" style="grid-template-columns:1fr 1fr">
        <div class="card"><h3>${ic('in').replace('<svg', '<svg style="width:18px;vertical-align:-3px;color:var(--mint-d)"')} ใบเสร็จรายรับทั้งหมด</h3>
          <div class="grid2"><div class="field"><label>ชั้น/ห้อง</label><select class="input" id="bCls"><option value="">ทุกชั้น/ห้อง</option>${classes.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
            <div class="field"><label>เดือน</label><select class="input" id="bMonIn"><option value="">ทุกเดือน</option>${TH_M.map((x, i) => `<option value="${i + 1}">${x}</option>`).join('')}</select></div></div>
          <p class="small" id="bInfoIn"></p>
          <div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn sm" data-b="in-print">${ic('print')} พิมพ์</button><button class="btn sm sky" data-b="in-download">${ic('download')} PDF</button><button class="btn sm mint" data-b="in-share">${ic('share')} แชร์</button></div></div>
        <div class="card"><h3>${ic('ex').replace('<svg', '<svg style="width:18px;vertical-align:-3px;color:var(--pink-d)"')} ใบสำคัญจ่ายทั้งหมด</h3>
          <div class="grid2"><div class="field"><label>หมวดหมู่</label><select class="input" id="bCat"><option value="">ทุกหมวดหมู่</option>${[...new Set(ae.flatMap((r) => expLines(r).map((l) => l.category)).filter(Boolean))].map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
            <div class="field"><label>เดือน</label><select class="input" id="bMonEx"><option value="">ทุกเดือน</option>${TH_M.map((x, i) => `<option value="${i + 1}">${x}</option>`).join('')}</select></div></div>
          <p class="small" id="bInfoEx"></p>
          <div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn sm" data-b="ex-print">${ic('print')} พิมพ์</button><button class="btn sm sky" data-b="ex-download">${ic('download')} PDF</button><button class="btn sm mint" data-b="ex-share">${ic('share')} แชร์</button></div></div>
      </div>
      <div class="card"><div class="tabs" style="max-width:380px"><button class="tab active" data-t="in">รายรับ</button><button class="tab" data-t="ex">รายจ่าย</button><button class="tab" data-t="sum">สรุปรายเดือน</button></div><div id="rpTable"></div></div>`);

    const month = (r) => Number(String(r.date).slice(5, 7));
    const selIn = () => ai.filter((r) => (!$('#bCls').value || classOf(r) === $('#bCls').value) && (!$('#bMonIn').value || month(r) === +$('#bMonIn').value));
    const selEx = () => ae.filter((r) => (!$('#bCat').value || expLines(r).some((l) => l.category === $('#bCat').value)) && (!$('#bMonEx').value || month(r) === +$('#bMonEx').value));
    const info = () => {
      const a = selIn(), b = selEx();
      $('#bInfoIn').textContent = `${a.length} ใบ รวม ${money(sum(a))} บาท`;
      $('#bInfoEx').textContent = `${b.length} ใบ รวม ${money(sum(b))} บาท`;
    };
    ['bCls', 'bMonIn', 'bCat', 'bMonEx'].forEach((id) => ($('#' + id).onchange = info));
    info();
    $$('[data-b]').forEach((b) => (b.onclick = (e) => {
      const [t, mode] = b.dataset.b.split('-');
      const list = t === 'in' ? selIn() : selEx();
      const items = list.slice().reverse().map((r) => ({ type: t === 'in' ? 'income' : 'expense', r }));
      const name = `${t === 'in' ? 'ใบเสร็จรายรับ' : 'ใบสำคัญจ่าย'}_${S.year}${t === 'in' && $('#bCls').value ? '_' + $('#bCls').value.replace(/\//g, '-') : ''}.pdf`;
      if (mode === 'print') exportReceipts(items, name, 'print');
      else quiet(busy(e.currentTarget, () => exportReceipts(items, name, mode)));
    }));

    const drawTable = (t) => {
      $$('[data-t]').forEach((b) => b.classList.toggle('active', b.dataset.t === t));
      let html = '';
      if (t === 'in') html = reportTableIn(inc, true);
      else if (t === 'ex') html = reportTableEx(exp, true);
      else html = reportMonthly(ai, ae, true, B.opening);
      $('#rpTable').innerHTML = html;
    };
    $$('[data-t]').forEach((b) => (b.onclick = () => drawTable(b.dataset.t)));
    drawTable('in');

    $$('[data-ob]').forEach((b) => (b.onclick = async () => {
      const y = +b.dataset.ob, cur = balOf(bal, y);
      const v = await promptBox({ title: `ยอดยกมาต้นปี ${y}`, label: `จำนวนเงิน (บาท) · ระบบคำนวณได้ ${money(cur.auto_opening)} จากคงเหลือปี ${y - 1}`, value: cur.opening, type: 'number', ok: 'บันทึกยอดยกมา' });
      if (v === null || v === '') return;
      try { await api('setOpeningBalance', { year: y, amount: Number(v) }); toast(`ตั้งยอดยกมาปี ${y} แล้ว`, 'ok'); invalidate(); route(); }
      catch (e) { toast(e.message, 'err'); }
    }));
    $$('[data-oa]').forEach((b) => (b.onclick = async () => {
      const y = +b.dataset.oa;
      if (!(await confirmBox({ title: 'ใช้ยอดยกมาอัตโนมัติ', html: `<p>ยกเลิกยอดที่กำหนดเองของปี ${y}<br>แล้วใช้คงเหลือปลายปี ${y - 1} ที่ระบบคำนวณ (<b>${money(balOf(bal, y).auto_opening)}</b> บาท)</p>`, icon: 'undo', tone: 'mint' }))) return;
      try { await api('setOpeningBalance', { year: y, amount: null }); toast('ใช้ยอดอัตโนมัติแล้ว', 'ok'); invalidate(); route(); }
      catch (e) { toast(e.message, 'err'); }
    }));

    $('#rpPrint').onclick = () => printHTML(reportHTML(inc, exp, B.opening), 'size: A4 portrait; margin: 12mm');
    const makeXls = async () => {
      const X = await lib('xlsx');
      const wb = X.utils.book_new();
      const rowsIn = inc.slice().reverse().map((r) => ({ 'เลขที่': r.receipt_no, 'วันที่': thDate(r.date), 'รหัสนักเรียน': r.student_id, 'ชื่อนักเรียน': r.student_name, 'ชั้น': r.grade, 'ห้อง': r.room, 'ผู้ปกครอง': r.parent_name, 'รายการ': r.item, 'จำนวนเงิน': Number(r.amount), [METHOD_LABEL]: r.method, 'หมายเหตุ': r.note, 'จำนวนรูป': r.image_count, 'ลิงก์รูป': r.folder_url, 'ผู้บันทึก': r.recorded_by, 'สถานะ': active(r) ? 'ปกติ' : 'ยกเลิก' }));
      const rowsEx = exp.slice().reverse().map((r) => ({ 'เลขที่': r.receipt_no, 'วันที่': thDate(r.date), 'รายการ': r.item, 'ผู้รับเงิน': r.payee, 'หมวดหมู่': r.category, 'จำนวนเงิน': Number(r.amount), 'หมายเหตุ': r.note, 'จำนวนรูป': r.image_count, 'ลิงก์รูป': r.folder_url, 'ผู้บันทึก': r.recorded_by, 'สถานะ': active(r) ? 'ปกติ' : 'ยกเลิก' }));
      let run = B.opening;
      const rowsSum = [{ 'เดือน': `ยอดยกมาจากปี ${S.year - 1}`, 'รายรับ': '', 'รายจ่าย': '', 'คงเหลือสะสม': B.opening }];
      TH_M.forEach((mn, i) => { const a = sum(ai.filter((r) => month(r) === i + 1)), b = sum(ae.filter((r) => month(r) === i + 1)); run += a - b; rowsSum.push({ 'เดือน': mn, 'รายรับ': a, 'รายจ่าย': b, 'คงเหลือสะสม': Math.round(run * 100) / 100 }); });
      rowsSum.push({ 'เดือน': 'รวมทั้งปี', 'รายรับ': sum(ai), 'รายจ่าย': sum(ae), 'คงเหลือสะสม': '' });
      rowsSum.push({ 'เดือน': `คงเหลือยกไปปี ${S.year + 1}`, 'รายรับ': '', 'รายจ่าย': '', 'คงเหลือสะสม': Math.round((B.opening + sum(ai) - sum(ae)) * 100) / 100 });
      X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rowsSum), 'สรุป');
      X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rowsIn.length ? rowsIn : [{ 'เลขที่': '' }]), 'รายรับ');
      X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rowsEx.length ? rowsEx : [{ 'เลขที่': '' }]), 'รายจ่าย');
      const rowsLines = [];
      exp.slice().reverse().forEach((r) => expLines(r).forEach((l, i) => rowsLines.push({ 'เลขที่': r.receipt_no, 'วันที่': thDate(r.date), 'ลำดับ': i + 1, 'รายการ': l.item, 'หมวดหมู่': l.category, 'จำนวนเงิน': Number(l.amount), 'ผู้รับเงิน': r.payee, 'สถานะ': active(r) ? 'ปกติ' : 'ยกเลิก' })));
      X.utils.book_append_sheet(wb, X.utils.json_to_sheet(rowsLines.length ? rowsLines : [{ 'เลขที่': '' }]), 'รายจ่ายแยกรายการ');
      const catSum = {};
      ae.forEach((r) => expLines(r).forEach((l) => { const c = l.category || 'ไม่ระบุหมวดหมู่'; catSum[c] = (catSum[c] || 0) + Number(l.amount); }));
      X.utils.book_append_sheet(wb, X.utils.json_to_sheet(Object.keys(catSum).length ? Object.entries(catSum).map(([c, v]) => ({ 'หมวดหมู่': c, 'จำนวนเงิน': Math.round(v * 100) / 100 })) : [{ 'หมวดหมู่': '' }]), 'สรุปตามหมวดหมู่');
      const out = X.write(wb, { bookType: 'xlsx', type: 'array' });
      return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    };
    const xname = `รายงานรายรับรายจ่าย_${S.year}.xlsx`;
    $('#rpXls').onclick = (e) => quiet(busy(e.currentTarget, async () => downloadBlob(await makeXls(), xname)));
    $('#rpShare').onclick = (e) => quiet(busy(e.currentTarget, async () => shareBlob(await makeXls(), xname, `รายงานรายรับรายจ่าย ปี ${S.year}`)));
  };

  function reportTableIn(inc, screen) {
    const list = inc.slice().reverse();
    if (!list.length) return emptyHTML('ไม่มีรายรับ');
    return `<div class="table-wrap"><table class="${screen ? 'tbl responsive' : ''}"><thead><tr><th>ที่</th><th>เลขที่</th><th>วันที่</th><th>นักเรียน</th><th>ชั้น</th><th>ผู้ปกครอง</th><th>รายการ</th><th class="num">จำนวนเงิน</th></tr></thead><tbody>
      ${list.map((r, i) => `<tr class="${active(r) ? '' : 'cancelled'}"><td data-label="ที่">${i + 1}</td><td data-label="เลขที่">${esc(r.receipt_no)}</td><td data-label="วันที่">${thDate(r.date, true)}</td><td data-label="นักเรียน">${esc(r.student_name)} (${esc(r.student_id)})</td><td data-label="ชั้น">${esc(classOf(r))}</td><td data-label="ผู้ปกครอง">${esc(r.parent_name)}</td><td data-label="รายการ">${esc(r.item)}${active(r) ? '' : ' (ยกเลิก)'}</td><td data-label="จำนวนเงิน" class="num">${money(r.amount)}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="7" data-label="รวมรายรับ" style="text-align:right">รวมรายรับ (ไม่นับยกเลิก)</td><td class="num" data-label="ยอดรวม">${money(sum(list.filter(active)))}</td></tr></tfoot></table></div>`;
  }
  function reportTableEx(exp, screen) {
    const list = exp.slice().reverse();
    if (!list.length) return emptyHTML('ไม่มีรายจ่าย');
    return `<div class="table-wrap"><table class="${screen ? 'tbl responsive' : ''}"><thead><tr><th>ที่</th><th>เลขที่</th><th>วันที่</th><th>รายการ</th><th>ผู้รับเงิน</th><th>หมวดหมู่</th><th class="num">จำนวนเงิน</th></tr></thead><tbody>
      ${list.map((r, i) => `<tr class="${active(r) ? '' : 'cancelled'}"><td data-label="ที่">${i + 1}</td><td data-label="เลขที่">${esc(r.receipt_no)}</td><td data-label="วันที่">${thDate(r.date, true)}</td><td data-label="รายการ" style="text-align:left">${expLines(r).length > 1 ? expLines(r).map((l) => `${esc(l.item)} (${money(l.amount)})`).join('<br>') : esc(r.item)}${active(r) ? '' : ' (ยกเลิก)'}</td><td data-label="ผู้รับเงิน">${esc(r.payee)}</td><td data-label="หมวดหมู่">${esc(r.category)}</td><td data-label="จำนวนเงิน" class="num">${money(r.amount)}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="6" data-label="รวมรายจ่าย" style="text-align:right">รวมรายจ่าย (ไม่นับยกเลิก)</td><td class="num" data-label="ยอดรวม">${money(sum(list.filter(active)))}</td></tr></tfoot></table></div>`;
  }
  function reportMonthly(ai, ae, screen, opening = 0) {
    const month = (r) => Number(String(r.date).slice(5, 7));
    let bal = opening;
    return `<div class="table-wrap"><table class="${screen ? 'tbl responsive' : ''}"><thead><tr><th>เดือน</th><th class="num">รายรับ</th><th class="num">รายจ่าย</th><th class="num">คงเหลือสะสม</th></tr></thead><tbody>
      <tr style="background:#f1f8ff"><td data-label="">ยอดยกมาจากปี ${S.year - 1}</td><td data-label="รายรับ" class="num">-</td><td data-label="รายจ่าย" class="num">-</td><td data-label="คงเหลือสะสม" class="num"><b>${money(opening)}</b></td></tr>
      ${TH_M.map((mn, i) => { const a = sum(ai.filter((r) => month(r) === i + 1)), b = sum(ae.filter((r) => month(r) === i + 1)); bal += a - b; return `<tr><td data-label="เดือน">${mn}</td><td data-label="รายรับ" class="num">${money(a)}</td><td data-label="รายจ่าย" class="num">${money(b)}</td><td data-label="คงเหลือสะสม" class="num">${money(bal)}</td></tr>`; }).join('')}
      </tbody><tfoot><tr><td data-label="">รวมทั้งปี</td><td class="num" data-label="รายรับ">${money(sum(ai))}</td><td class="num" data-label="รายจ่าย">${money(sum(ae))}</td><td class="num" data-label="คงเหลือยกไป">${money(opening + sum(ai) - sum(ae))}</td></tr></tfoot></table></div>`;
  }
  function reportHTML(inc, exp, opening = 0) {
    const s = S.settings, ai = inc.filter(active), ae = exp.filter(active);
    return `<div class="report">
      <div class="rp-head"><img src="${esc(logo())}" alt=""><div><h1>รายงานรายรับ-รายจ่าย ประจำปี พ.ศ. ${S.year}</h1><div><b>${esc(s.camp_name || '')}</b> · ${esc(s.school_name || '')}</div><div>${esc(s.group_name || '')}</div></div></div>
      <div class="sum"><div style="background:#dcefff">ยอดยกมาจากปี ${S.year - 1}<br><b>${money(opening)}</b> บาท</div><div style="background:#d5f3e7">รายรับรวม<br><b>${money(sum(ai))}</b> บาท</div><div style="background:#fde0ea">รายจ่ายรวม<br><b>${money(sum(ae))}</b> บาท</div><div style="background:#e9e1fb">คงเหลือยกไปปี ${S.year + 1}<br><b>${money(opening + sum(ai) - sum(ae))}</b> บาท</div></div>
      <h2>สรุปรายเดือน</h2>${reportMonthly(ai, ae, false, opening)}
      <h2>รายละเอียดรายรับ</h2>${reportTableIn(inc, false)}
      <h2>รายละเอียดรายจ่าย</h2>${reportTableEx(exp, false)}
      <div class="signs"><div><div class="line"></div>ผู้จัดทำรายงาน</div><div><div class="line"></div>หัวหน้า${esc(s.group_name || 'กลุ่มบริหารงาน')}</div></div>
      <p style="font-size:8pt;color:#999;text-align:right;margin-top:20px">พิมพ์เมื่อ ${thDate(todayISO())}</p></div>`;
  }

  // ================= Students (admin) =================
  PAGES.students = async function () {
    setMain(pageHead('ฐานข้อมูลนักเรียน', 'users', 'sky',
      `<button class="btn ghost" id="sExp">${ic('download')} ส่งออก Excel</button><button class="btn sky" id="sImp">${ic('upload')} นำเข้าจาก Excel</button><button class="btn" id="sAdd">${ic('plus')} เพิ่มนักเรียน</button>`) +
      `<div class="card"><div class="toolbar">
        <div class="search">${ic('search')}<input class="input" id="qS" placeholder="ค้นหา รหัส / ชื่อ / นามสกุล / เบอร์"></div>
        <select class="input" id="fG"><option value="">ทุกชั้น</option></select>
        <select class="input" id="fR"><option value="">ทั้งหมด</option><option value="staff">เฉพาะผู้บันทึก</option><option value="nophone">ยังไม่ตั้งเบอร์</option><option value="phone">ตั้งเบอร์แล้ว</option></select>
      </div><div id="sList">${loadingCard()}</div></div>`);
    $('#sAdd').onclick = () => openStudentForm();
    $('#sImp').onclick = openImport;
    const ok = guard();
    let all = ok(await api('listStudents'));
    const grades = [...new Set(all.map((s) => s.grade).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    $('#fG').insertAdjacentHTML('beforeend', grades.map((g) => `<option>${esc(g)}</option>`).join(''));
    $('#sExp').onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const X = await lib('xlsx');
      const ws = X.utils.json_to_sheet(all.map((s) => ({ 'รหัสนักเรียน': s.student_id, 'คำนำหน้า': s.prefix || '', 'ชื่อ': s.first_name, 'นามสกุล': s.last_name, 'ชั้น': s.grade, 'ห้อง': s.room, 'เบอร์โทร': s.phone, 'สิทธิ์': s.role === 'staff' ? 'ผู้บันทึก' : 'ดูอย่างเดียว' })));
      const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'นักเรียน');
      X.writeFile(wb, 'ฐานข้อมูลนักเรียน.xlsx');
    }));
    let limit = 200;
    const draw = () => {
      const q = $('#qS').value.trim().toLowerCase(), g = $('#fG').value, f = $('#fR').value;
      const list = all.filter((s) => (!g || s.grade === g) &&
        (!f || (f === 'staff' ? s.role === 'staff' : f === 'nophone' ? !s.phone : !!s.phone)) &&
        (!q || [s.student_id, s.prefix, s.first_name, s.last_name, s.phone].join(' ').toLowerCase().includes(q)));
      const shown = list.slice(0, limit);
      $('#sList').innerHTML = `<p class="small">ทั้งหมด ${all.length} คน · แสดง ${shown.length} จาก ${list.length} · ผู้บันทึก ${all.filter((s) => s.role === 'staff').length} คน</p>` + (list.length ? `<div class="table-wrap"><table class="tbl responsive compact-m"><thead><tr>
        <th>รหัส</th><th>ชื่อ - นามสกุล</th><th>ชั้น</th><th>ห้อง</th><th>เบอร์โทร (รหัสผ่าน)</th><th>สิทธิ์บันทึกรายรับ-รายจ่าย</th><th></th></tr></thead><tbody>
        ${shown.map((s) => `<tr><td data-label="รหัส" class="d-only"><span class="no">${esc(s.student_id)}</span></td><td data-label="ชื่อ">${s.prefix ? `<span class="small">${esc(s.prefix)}</span>` : ''}<b>${esc(s.first_name)} ${esc(s.last_name)}</b>
            <div class="m-only small"><span class="no">${esc(s.student_id)}</span> · ${esc(classOf(s) || '-')} · ${s.phone ? esc(fmtPhone(s.phone)) : 'ยังไม่ตั้งเบอร์'}${s.role === 'staff' ? ' · <span style="color:var(--mint-d)">ผู้บันทึก</span>' : ''}</div></td>
          <td data-label="ชั้น" class="d-only">${esc(s.grade)}</td><td data-label="ห้อง" class="d-only">${esc(s.room)}</td>
          <td data-label="เบอร์โทร" class="d-only">${s.phone ? esc(fmtPhone(s.phone)) : '<span class="pill gray">ยังไม่ตั้ง</span>'}</td>
          <td data-label="สิทธิ์บันทึก">${isAdmin() ? `<label class="switch" title="ให้สิทธิ์บันทึก"><input type="checkbox" data-role="${esc(s.student_id)}" ${s.role === 'staff' ? 'checked' : ''}><span></span></label> ` : ''}<span class="small d-only">${s.role === 'staff' ? 'ผู้บันทึก' : 'ดูอย่างเดียว'}</span></td>
          <td class="acts"><button class="btn icon sm ghost" data-ed="${esc(s.student_id)}" title="แก้ไข">${ic('edit')}</button>${s.phone ? `<button class="btn icon sm ghost" data-rp="${esc(s.student_id)}" title="รีเซ็ตเบอร์ (ให้ตั้งใหม่)">${ic('phone')}</button>` : ''}<button class="btn icon sm danger-soft" data-dl="${esc(s.student_id)}" title="ลบ">${ic('trash')}</button></td></tr>`).join('')}
        </tbody></table></div>${list.length > limit ? `<div style="text-align:center;margin-top:12px"><button class="btn soft" id="sMore">แสดงเพิ่ม</button></div>` : ''}` : emptyHTML('ไม่พบนักเรียน — เริ่มต้นด้วยปุ่ม "นำเข้าจาก Excel"', 'users'));
      const more = $('#sMore'); if (more) more.onclick = () => { limit += 300; draw(); };
      $$('[data-role]').forEach((c) => (c.onchange = async () => {
        try {
          const res = await api('setRole', { student_id: c.dataset.role, role: c.checked ? 'staff' : 'viewer' });
          Object.assign(all.find((s) => s.student_id === res.student_id), res);
          toast(c.checked ? 'ให้สิทธิ์ผู้บันทึกแล้ว' : 'ยกเลิกสิทธิ์ผู้บันทึกแล้ว', 'ok'); draw();
        } catch (e) { toast(e.message, 'err'); c.checked = !c.checked; }
      }));
      $$('[data-ed]').forEach((b) => (b.onclick = () => openStudentForm(all.find((s) => s.student_id === b.dataset.ed))));
      $$('[data-rp]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox({ title: 'รีเซ็ตเบอร์โทร', html: `<p>ล้างเบอร์โทรของรหัส <b>${esc(b.dataset.rp)}</b><br>นักเรียนจะตั้งเบอร์ใหม่ได้เมื่อเข้าระบบครั้งถัดไป</p>`, ok: 'รีเซ็ต', icon: 'phone' }))) return;
        try { const res = await api('resetPhone', { student_id: b.dataset.rp }); Object.assign(all.find((s) => s.student_id === res.student_id), res); toast('รีเซ็ตแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      }));
      $$('[data-dl]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox({ title: 'ลบนักเรียน', html: `<p>ลบรหัส <b>${esc(b.dataset.dl)}</b> ออกจากฐานข้อมูล?<br><span class="small">ใบเสร็จที่ออกไปแล้วยังอยู่ครบ</span></p>`, ok: 'ลบ', icon: 'trash', tone: 'pink' }))) return;
        try { await api('deleteStudent', { student_id: b.dataset.dl }); all = all.filter((s) => s.student_id !== b.dataset.dl); await quiet(loadBootstrap()); toast('ลบแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      }));
    };
    $('#qS').addEventListener('input', () => { limit = 200; draw(); });
    $('#fG').onchange = draw; $('#fR').onchange = draw;
    draw();
  };

  function openStudentForm(s) {
    const edit = !!s;
    s = s || { student_id: '', prefix: '', first_name: '', last_name: '', grade: '', room: '', phone: '' };
    const m = modal({
      title: edit ? 'แก้ไขข้อมูลนักเรียน' : 'เพิ่มนักเรียน',
      body: `<div class="field"><label>รหัสนักเรียน</label><input class="input" id="sId" value="${esc(s.student_id)}"></div>
        <div class="grid3"><div class="field"><label>คำนำหน้า</label><input class="input" id="sPx" list="pxList" value="${esc(s.prefix || '')}" placeholder="ด.ช. / ด.ญ. / นาย"><datalist id="pxList">${['ด.ช.', 'ด.ญ.', 'นาย', 'นางสาว', 'นาง', 'เด็กชาย', 'เด็กหญิง'].map((x) => `<option value="${x}">`).join('')}</datalist></div>
          <div class="field"><label>ชื่อ</label><input class="input" id="sFn" value="${esc(s.first_name)}"></div><div class="field"><label>นามสกุล</label><input class="input" id="sLn" value="${esc(s.last_name)}"></div></div>
        <div class="grid2"><div class="field"><label>ชั้น</label><input class="input" id="sG" value="${esc(s.grade)}" placeholder="เช่น ม.1"></div><div class="field"><label>ห้อง</label><input class="input" id="sR" value="${esc(s.room)}" placeholder="เช่น 2"></div></div>
        <div class="field"><label>เบอร์โทร (รหัสผ่าน)</label><input class="input" id="sP" inputmode="tel" value="${esc(s.phone)}" placeholder="เว้นว่างไว้ให้นักเรียนตั้งเองตอนเข้าครั้งแรก"></div>`,
      footer: `<button class="btn ghost" data-c>ยกเลิก</button><button class="btn" data-s>${ic('check')} บันทึก</button>`,
    });
    $('[data-c]', m.el).onclick = m.close;
    $('[data-s]', m.el).onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const d = { original_id: edit ? s.student_id : '', student_id: $('#sId', m.el).value.trim(), prefix: $('#sPx', m.el).value.trim(), first_name: $('#sFn', m.el).value, last_name: $('#sLn', m.el).value, grade: $('#sG', m.el).value, room: $('#sR', m.el).value, phone: normPhone($('#sP', m.el).value) };
      if (!d.student_id) throw new Error('กรุณากรอกรหัสนักเรียน');
      await api('saveStudent', d);
      toast('บันทึกแล้ว', 'ok'); m.close(); await quiet(loadBootstrap()); route();
    }));
  }

  // ================= Excel import with column mapping =================
  const SYS_FIELDS = [
    { k: 'student_id', label: 'รหัสนักเรียน', req: true, re: /รหัส|เลขประจำตัว|student.?id|^id$/i },
    { k: 'prefix', label: 'คำนำหน้า', hint: 'ไม่บังคับ', re: /คำนำหน้า|^คำนำ|prefix|^title$/i },
    { k: 'first_name', label: 'ชื่อ', re: /^ชื่อ$|ชื่อจริง|first|^name$/i },
    { k: 'last_name', label: 'นามสกุล', re: /นามสกุล|^สกุล|last|surname/i },
    { k: 'grade', label: 'ชั้น', re: /ชั้น|ระดับ|grade|class|level/i },
    { k: 'room', label: 'ห้อง', re: /ห้อง|room/i },
    { k: 'phone', label: 'เบอร์โทร', hint: 'ไม่บังคับ', re: /โทร|เบอร์|phone|tel|mobile/i },
  ];
  // ===== ตัวช่วยแยกข้อความ =====
  const PREFIX_RE = /^(เด็กชาย|เด็กหญิง|ด\.\s?ช\.|ด\.\s?ญ\.|นางสาว|น\.\s?ส\.|นาย|นาง|mr\.?|mrs\.?|miss|ms\.?)\s*/i;
  /** "ด.ช.กิตติ ใจงาม" → { first: "ด.ช.กิตติ", last: "ใจงาม" } (คำสุดท้ายคือนามสกุล) */
  function splitName(v) {
    const parts = String(v || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (parts.length < 2) return { first: parts.join(''), last: '' };
    // คำนำหน้าที่เว้นวรรคแยก เช่น "ด.ช. กิตติ ใจงาม" ให้ติดไปกับชื่อ
    const last = parts.pop();
    return { first: parts.join(' '), last };
  }
  /** "ม.1/3", "ม. 1-3", "ป.6 ห้อง 2", "1/3", "ม.1.3" → { grade: "ม.1", room: "3" } */
  function splitClass(v) {
    v = String(v || '').replace(/\s+/g, ' ').trim();
    let m = v.match(/^(.*?\d+)\s*(?:\/|-|\\|_|ห้อง|ห\.)\s*(\d+)\s*$/);
    if (!m) m = v.match(/^((?:ม|ป|อ|ปวช|ปวส)\.?\s?\d)\.(\d+)$/); // ม.1.3
    return m ? { grade: m[1].replace(/\s+/g, ''), room: m[2] } : { grade: v, room: '' };
  }
  /** "ด.ช.กิตติ" → { prefix: "ด.ช.", rest: "กิตติ" } */
  function splitPrefix(v) {
    v = String(v || '').trim();
    const m = v.match(PREFIX_RE);
    return m ? { prefix: m[1].replace(/\s+/g, ''), rest: v.slice(m[0].length).trim() } : { prefix: '', rest: v };
  }
  const SPLIT_OPTS = [
    ['all', 'ใช้ทั้งหมด'],
    ['name_prefix', 'แยกเอาคำนำหน้า (ด.ช.กิตติ → ด.ช.)'],
    ['name_first', 'แยกเอาชื่อ (ตัดนามสกุลออก)'],
    ['name_last', 'แยกเอานามสกุล (คำสุดท้าย)'],
    ['cls_grade', 'แยกเอาชั้น (ม.1/3 → ม.1)'],
    ['cls_room', 'แยกเอาห้อง (ม.1/3 → 3)'],
  ];

  function openImport() {
    const st = { wb: null, sheet: '', headerRow: 1, headers: [], data: [], map: {}, mode: 'upsert', notes: [] };
    SYS_FIELDS.forEach((f) => (st.map[f.k] = { cols: [], sep: ' ', part: 'all', pad: '', strip: false }));
    const m = modal({ title: `${ic('upload').replace('<svg', '<svg style="width:20px;vertical-align:-4px"')} นำเข้านักเรียนจาก Excel`, size: 'xl', body: '', footer: ' ' });
    const step1 = () => {
      m.body.innerHTML = `<label class="dropzone">${ic('file')}<h3 style="margin:8px 0 4px">เลือกไฟล์ Excel หรือ CSV</h3><div class="small">.xlsx · .xls · .csv — คอลัมน์ไม่ต้องตรงกับระบบ จะให้จับคู่ในขั้นถัดไป</div><input type="file" id="impFile" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"></label>`;
      if (m.foot) m.foot.style.display = 'none';
      $('#impFile', m.el).onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        m.body.innerHTML = loadingCard();
        try {
          const X = await lib('xlsx');
          const buf = await f.arrayBuffer();
          st.wb = X.read(buf, { type: 'array' });
          st.sheet = st.wb.SheetNames[0];
          st.fileName = f.name;
          loadSheet(); step2();
        } catch (err) { toast('อ่านไฟล์ไม่ได้: ' + err.message, 'err'); step1(); }
      };
    };
    const colLetter = (i) => { let s = ''; i++; while (i) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };
    const loadSheet = () => {
      const ws = st.wb.Sheets[st.sheet];
      const aoa = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
      const hr = Math.max(1, st.headerRow);
      const width = aoa.reduce((a, r) => Math.max(a, r.length), 0);
      const head = aoa[hr - 1] || [];
      st.headers = Array.from({ length: width }, (_, i) => (String(head[i] || '').trim() || `คอลัมน์ ${colLetter(i)}`));
      st.data = aoa.slice(hr).filter((r) => r.some((c) => String(c).trim()));
      // เดาการจับคู่จากชื่อหัวคอลัมน์
      SYS_FIELDS.forEach((f) => {
        st.map[f.k].cols = [];
        const used = new Set(SYS_FIELDS.filter((x) => x.k !== f.k).flatMap((x) => st.map[x.k].cols));
        let idx = st.headers.findIndex((h, i) => !used.has(i) && f.re.test(h) && !(f.k === 'first_name' && /สกุล/.test(h)) && !(f.k === 'student_id' && /ประชาชน/.test(h)));
        if (idx >= 0) st.map[f.k].cols = [idx];
        st.map[f.k].part = 'all';
        st.map[f.k].strip = false;
      });
      autoSplit();
    };
    // ตรวจหาคอลัมน์ที่รวม "ชื่อ-สกุล" หรือ "ชั้น/ห้อง" แล้วตั้งค่าแยกให้อัตโนมัติ
    const autoSplit = () => {
      st.notes = [];
      const mp = st.map;
      const sample = (c) => st.data.slice(0, 50).map((r) => String(r[c] === undefined ? '' : r[c]).trim()).filter(Boolean);
      const ratio = (c, test) => { const s = sample(c); return s.length ? s.filter(test).length / s.length : 0; };
      // ชื่อ-สกุล
      let nameCol = st.headers.findIndex((h) => /ชื่อ\s*[-–/]?\s*(นาม)?สกุล|ชื่อ\s*และ\s*(นาม)?สกุล|full.?name/i.test(h));
      if (nameCol < 0 && mp.first_name.cols.length === 1 && !mp.last_name.cols.length && ratio(mp.first_name.cols[0], (v) => /\S\s+\S/.test(v)) >= 0.6) nameCol = mp.first_name.cols[0];
      if (nameCol < 0 && !mp.first_name.cols.length) nameCol = st.headers.findIndex((h) => /^ชื่อ/.test(h));
      if (nameCol >= 0 && (!mp.last_name.cols.length || mp.last_name.cols[0] === nameCol) && ratio(nameCol, (v) => /\S\s+\S/.test(v)) >= 0.5) {
        mp.first_name.cols = [nameCol]; mp.first_name.part = 'name_first';
        mp.last_name.cols = [nameCol]; mp.last_name.part = 'name_last';
        st.notes.push(`คอลัมน์ "${st.headers[nameCol]}" มีชื่อและนามสกุลรวมกัน ระบบแยกให้แล้ว (คำสุดท้าย = นามสกุล)`);
      }
      // คำนำหน้าติดมากับชื่อ
      const fc = mp.first_name.cols[0];
      if (fc !== undefined && ratio(fc, (v) => PREFIX_RE.test(v)) >= 0.3) {
        mp.first_name.strip = true;
        if (!mp.prefix.cols.length) { mp.prefix.cols = [fc]; mp.prefix.part = 'name_prefix'; }
        st.notes.push(`คอลัมน์ "${st.headers[fc]}" มีคำนำหน้าติดมากับชื่อ ระบบแยกคำนำหน้าเก็บไว้ต่างหากแล้ว`);
      }
      // ชั้น/ห้อง
      const isCls = (v) => splitClass(v).room !== '';
      let clsCol = st.headers.findIndex((h) => /ชั้น\s*[/\-]?\s*ห้อง|class.?room/i.test(h));
      if (clsCol < 0 && mp.grade.cols.length === 1 && !mp.room.cols.length && ratio(mp.grade.cols[0], isCls) >= 0.6) clsCol = mp.grade.cols[0];
      if (clsCol < 0 && mp.room.cols.length === 1 && !mp.grade.cols.length && ratio(mp.room.cols[0], isCls) >= 0.6) clsCol = mp.room.cols[0];
      if (clsCol >= 0 && ratio(clsCol, isCls) >= 0.5) {
        mp.grade.cols = [clsCol]; mp.grade.part = 'cls_grade';
        mp.room.cols = [clsCol]; mp.room.part = 'cls_room';
        st.notes.push(`คอลัมน์ "${st.headers[clsCol]}" มีชั้นและห้องรวมกัน ระบบแยกให้แล้ว`);
      }
    };
    const val = (row, mp, k) => {
      let v = mp.cols.map((c) => String(row[c] === undefined ? '' : row[c]).trim()).filter(Boolean).join(mp.sep);
      if (mp.part === 'name_prefix') v = splitPrefix(v).prefix;
      if (mp.part === 'name_first') v = splitName(v).first;
      if (mp.part === 'name_last') v = splitName(v).last;
      if (mp.part === 'cls_grade') v = splitClass(v).grade;
      if (mp.part === 'cls_room') v = splitClass(v).room;
      if (mp.strip) v = splitPrefix(v).rest;
      v = v.trim();
      if (k === 'prefix') v = v.replace(/\s+/g, '');
      if (k === 'student_id' && mp.pad && /^\d+$/.test(v)) v = v.padStart(+mp.pad, '0');
      if (k === 'phone') v = normPhone(v);
      return v;
    };
    const mapped = () => st.data.map((r) => { const o = {}; SYS_FIELDS.forEach((f) => (o[f.k] = val(r, st.map[f.k], f.k))); return o; });
    const step2 = () => {
      if (m.foot) {
        m.foot.style.display = '';
        m.foot.innerHTML = `<button class="btn ghost" data-back>${ic('undo')} เลือกไฟล์ใหม่</button><button class="btn sky" data-go>${ic('upload')} นำเข้าข้อมูล</button>`;
      }
      const opts = (sel) => st.headers.map((h, i) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${esc(colLetter(i))} · ${esc(h)}</option>`).join('');
      m.body.innerHTML = `<div class="grid3">
          <div class="field"><label>ไฟล์</label><input class="input" value="${esc(st.fileName)}" disabled></div>
          <div class="field"><label>ชีต</label><select class="input" id="iSheet">${st.wb.SheetNames.map((n) => `<option ${n === st.sheet ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
          <div class="field"><label>หัวตารางอยู่แถวที่</label><input type="number" min="1" class="input" id="iHr" value="${st.headerRow}"></div></div>
        <div class="card" style="box-shadow:none;background:#faf8ff"><h3>จับคู่คอลัมน์ Excel → ฐานข้อมูลระบบ</h3>
          <p class="small" style="margin-top:-4px">กด "+ คอลัมน์" เพื่อรวมหลายคอลัมน์เป็นช่องเดียว (เช่น คำนำหน้า + ชื่อ) · ถ้าคอลัมน์เดียวมีหลายข้อมูลรวมกัน (เช่น คำนำหน้า+ชื่อ-สกุล, ชั้น/ห้อง) เลือกคอลัมน์เดียวกันให้ทั้งสองช่อง แล้วเลือก "แยกข้อความ"</p>
          ${st.notes.map((n) => `<div class="demo-banner" style="background:var(--mint);color:#1f6e57;margin-bottom:8px">${ic('check').replace('<svg', '<svg style="width:16px;vertical-align:-3px"')} ${esc(n)}</div>`).join('')}
          ${SYS_FIELDS.map((f) => { const mp = st.map[f.k]; return `<div class="map-row"><div class="sys">${f.label}${f.req ? ' <span style="color:var(--pink-d)">*</span>' : ''}${f.hint ? `<small>${f.hint}</small>` : ''}</div><div>
            <div class="chips">${mp.cols.map((c, j) => `<span class="chip">${esc(colLetter(c))} · ${esc(st.headers[c])}<button data-rmc="${f.k}:${j}" title="เอาออก">×</button></span>`).join('')}
              <span class="chip plus"><select class="input sm" data-addc="${f.k}" style="width:auto;min-width:150px"><option value="">+ ${mp.cols.length ? 'รวมคอลัมน์' : 'เลือกคอลัมน์'}</option>${opts(-1)}</select></span></div>
            <div class="map-opts">
              ${mp.cols.length > 1 ? `ตัวคั่น <select class="input" data-sep="${f.k}"><option value=" " ${mp.sep === ' ' ? 'selected' : ''}>เว้นวรรค</option><option value="" ${mp.sep === '' ? 'selected' : ''}>ติดกัน</option><option value="/" ${mp.sep === '/' ? 'selected' : ''}>/</option><option value="-" ${mp.sep === '-' ? 'selected' : ''}>-</option></select>` : ''}
              ${mp.cols.length && f.k !== 'student_id' && f.k !== 'phone' ? `แยกข้อความ <select class="input" data-part="${f.k}">${SPLIT_OPTS.map(([v, t]) => `<option value="${v}" ${mp.part === v ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}
              ${f.k === 'first_name' && mp.cols.length ? `<label style="display:inline-flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" data-strip ${mp.strip ? 'checked' : ''}> ตัดคำนำหน้าออก (ด.ช. ด.ญ. นาย นางสาว ...)</label>` : ''}
              ${f.k === 'student_id' && mp.cols.length ? `เติม 0 ข้างหน้าให้ครบ <input class="input" type="number" min="0" max="20" data-pad placeholder="-" value="${esc(mp.pad)}" style="width:70px"> หลัก` : ''}
            </div></div></div>`; }).join('')}
        </div>
        <h3>ตัวอย่างข้อมูลที่จะนำเข้า (${st.data.length} แถว)</h3>
        <div class="table-wrap"><table class="tbl"><thead><tr>${SYS_FIELDS.map((f) => `<th>${f.label}</th>`).join('')}</tr></thead><tbody>
          ${mapped().slice(0, 6).map((o) => `<tr>${SYS_FIELDS.map((f) => `<td>${esc(o[f.k]) || '<span class="small">-</span>'}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="6" class="small">ไม่มีข้อมูล</td></tr>`}
        </tbody></table></div>
        <div class="field" style="margin-top:14px"><label>ถ้ารหัสนักเรียนมีอยู่แล้วในระบบ</label>
          <select class="input" id="iMode"><option value="upsert" ${st.mode === 'upsert' ? 'selected' : ''}>อัปเดตข้อมูลเดิม (ชื่อ ชั้น ห้อง) — เบอร์และสิทธิ์เดิมยังอยู่</option><option value="skip" ${st.mode === 'skip' ? 'selected' : ''}>ข้าม ไม่แก้ข้อมูลเดิม</option></select></div>`;
      $('#iSheet', m.el).onchange = (e) => { st.sheet = e.target.value; loadSheet(); step2(); };
      $('#iHr', m.el).onchange = (e) => { st.headerRow = Math.max(1, +e.target.value || 1); loadSheet(); step2(); };
      $('#iMode', m.el).onchange = (e) => (st.mode = e.target.value);
      $$('[data-addc]', m.el).forEach((s) => (s.onchange = () => { if (s.value !== '') { st.map[s.dataset.addc].cols.push(+s.value); step2(); } }));
      $$('[data-rmc]', m.el).forEach((b) => (b.onclick = () => { const [k, j] = b.dataset.rmc.split(':'); st.map[k].cols.splice(+j, 1); step2(); }));
      $$('[data-sep]', m.el).forEach((s) => (s.onchange = () => { st.map[s.dataset.sep].sep = s.value; step2(); }));
      $$('[data-part]', m.el).forEach((s) => (s.onchange = () => { st.map[s.dataset.part].part = s.value; step2(); }));
      const strip = $('[data-strip]', m.el); if (strip) strip.onchange = () => { st.map.first_name.strip = strip.checked; step2(); };
      const pad = $('[data-pad]', m.el); if (pad) pad.onchange = () => { st.map.student_id.pad = pad.value; step2(); };
      if (!m.foot) return;
      $('[data-back]', m.el).onclick = step1;
      $('[data-go]', m.el).onclick = async () => {
        if (!st.map.student_id.cols.length) { toast('กรุณาเลือกคอลัมน์รหัสนักเรียน', 'err'); return; }
        const rows = mapped().filter((o) => o.student_id);
        if (!rows.length) { toast('ไม่พบข้อมูลที่มีรหัสนักเรียน', 'err'); return; }
        const ok = await confirmBox({ title: 'ยืนยันการนำเข้า', icon: 'upload', tone: 'sky', ok: 'นำเข้า', html: `<p>นำเข้านักเรียน <b>${rows.length}</b> แถว จากไฟล์ ${esc(st.fileName)}</p>` });
        if (!ok) return;
        const pg = progressModal('กำลังนำเข้าข้อมูล');
        const tot = { added: 0, updated: 0, skipped: 0 };
        try {
          const size = 400;
          for (let i = 0; i < rows.length; i += size) {
            pg.set(i, rows.length, `นำเข้า ${Math.min(i + size, rows.length)} / ${rows.length}`);
            const r = await api('importStudents', { rows: rows.slice(i, i + size), mode: st.mode });
            tot.added += r.added; tot.updated += r.updated; tot.skipped += r.skipped;
          }
          pg.close(); m.close();
          await quiet(loadBootstrap());
          route();
          confirmBox({ title: 'นำเข้าสำเร็จ', icon: 'check', tone: 'mint', ok: 'ตกลง', cancel: 'ปิด', html: `<div class="info">เพิ่มใหม่: <b>${tot.added}</b> คน<br>อัปเดต: <b>${tot.updated}</b> คน<br>ข้าม: <b>${tot.skipped}</b> คน</div>` });
        } catch (e) { pg.close(); toast(e.message, 'err'); }
      };
    };
    step1();
  }

  // ================= Parents (admin) =================
  PAGES.parents = async function () {
    setMain(pageHead('ผู้ปกครอง', 'parent', 'mint') + `<div class="card"><div class="toolbar"><div class="search">${ic('search')}<input class="input" id="qP" placeholder="ค้นหา ชื่อ / เบอร์ / รหัสนักเรียน"></div></div><div id="pList">${loadingCard()}</div></div>`);
    const ok = guard();
    let all = ok(await api('listParents'));
    const sMap = {}; S.students.forEach((s) => (sMap[s.student_id] = s));
    const draw = () => {
      const q = $('#qP').value.trim().toLowerCase();
      const list = all.filter((p) => !q || [p.first_name, p.last_name, p.phone, p.student_ids].join(' ').toLowerCase().includes(q));
      $('#pList').innerHTML = `<p class="small">ทั้งหมด ${all.length} คน</p>` + (list.length ? `<div class="table-wrap"><table class="tbl responsive compact-m"><thead><tr><th>ชื่อ - นามสกุล</th><th>เบอร์โทร</th><th>นักเรียนในความดูแล</th><th>ลงทะเบียน</th><th></th></tr></thead><tbody>
        ${list.map((p) => `<tr><td data-label="ชื่อ"><b>${esc(p.first_name)} ${esc(p.last_name)}</b>${p.phone ? '' : ' <span class="pill gray" title="บันทึกจากหน้ารายรับ ยังเข้าระบบไม่ได้จนกว่าผู้ปกครองจะลงทะเบียนเอง">ยังไม่ลงทะเบียน</span>'}
            <div class="m-only small">${p.phone ? esc(fmtPhone(p.phone)) : 'ยังไม่มีเบอร์'} · ${String(p.student_ids).split(',').filter(Boolean).map((id) => `${esc(id)} ${esc(((sMap[id] || {}).name || '').replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|นาย|นาง)/, ''))}`).join(', ')}</div></td>
          <td data-label="เบอร์" class="d-only">${p.phone ? esc(fmtPhone(p.phone)) : '<span class="small">— (บันทึกจากหน้ารายรับ)</span>'}</td>
          <td data-label="นักเรียน" class="d-only">${String(p.student_ids).split(',').filter(Boolean).map((id) => `<span class="pill sky" style="margin:2px">${esc(id)} ${esc((sMap[id] || {}).name || '')}</span>`).join('')}</td>
          <td data-label="ลงทะเบียน" class="d-only">${thDate(p.created_at, true)}</td>
          <td class="acts"><button class="btn icon sm danger-soft" data-dp="${esc(p.parent_id)}" title="ลบ">${ic('trash')}</button></td></tr>`).join('')}</tbody></table></div>` : emptyHTML('ยังไม่มีผู้ปกครองลงทะเบียน', 'parent'));
      $$('[data-dp]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox({ title: 'ลบผู้ปกครอง', html: '<p>ลบบัญชีผู้ปกครองนี้? (ลงทะเบียนใหม่ได้ภายหลัง)</p>', ok: 'ลบ', icon: 'trash', tone: 'pink' }))) return;
        try { await api('deleteParent', { parent_id: b.dataset.dp }); all = all.filter((p) => p.parent_id !== b.dataset.dp); toast('ลบแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      }));
    };
    $('#qP').addEventListener('input', draw);
    draw();
  };

  // ================= Categories (admin) =================
  // หมวดหมู่รายรับ / รายจ่าย (แอดมินเพิ่มเอง)
  function categoryPage(type) {
    const isIn = type === 'income';
    const key = isIn ? 'incomeCategories' : 'categories';
    const draw = () => {
      const list = S[key];
      setMain(pageHead(isIn ? 'หมวดหมู่รายรับ' : 'หมวดหมู่รายจ่าย', 'tag', isIn ? 'mint' : 'peach') + `<div class="card" style="max-width:640px">
        <p class="small" style="margin-top:0">${isIn ? 'รายการเหล่านี้จะเป็นตัวเลือกในช่อง "รายการ" ตอนบันทึกรายรับ เช่น ค่าเข้าร่วมกิจกรรมค่าย, เงินบริจาค' : 'ใช้เลือกหมวดหมู่ของแต่ละรายการในบิลรายจ่าย เช่น ค่าอาหาร, ค่าเดินทาง'}</p>
        <form id="cForm" class="toolbar"><input class="input" id="cName" placeholder="${isIn ? 'เช่น ค่าเข้าร่วมกิจกรรมค่าย' : 'เช่น ค่าอาหาร'}" style="flex:1;min-width:180px"><button class="btn ${isIn ? 'mint' : 'peach'}">${ic('plus')} เพิ่ม</button></form>
        ${list.length ? `<table class="tbl"><tbody>${list.map((c) => `<tr><td><span class="pill ${isIn ? 'mint' : 'peach'}">${esc(c)}</span></td><td class="acts"><button class="btn icon sm ghost" data-ec="${esc(c)}">${ic('edit')}</button><button class="btn icon sm danger-soft" data-dc="${esc(c)}">${ic('trash')}</button></td></tr>`).join('')}</tbody></table>` : emptyHTML('ยังไม่มีหมวดหมู่', 'tag')}
      </div>`);
      $('#cForm').onsubmit = async (e) => {
        e.preventDefault();
        const name = $('#cName').value.trim(); if (!name) return;
        await quiet(busy($('#cForm button'), async () => { S[key] = await api('saveCategory', { name, type }); toast('เพิ่มแล้ว', 'ok'); draw(); $('#cName').focus(); }));
      };
      $$('[data-ec]').forEach((b) => (b.onclick = async () => {
        const v = await promptBox({ title: 'แก้ไขหมวดหมู่', label: 'ชื่อหมวดหมู่', value: b.dataset.ec });
        if (!v || v === b.dataset.ec) return;
        try { S[key] = await api('saveCategory', { name: v, original: b.dataset.ec, type }); toast('แก้ไขแล้ว (รายการเดิมที่บันทึกไว้ยังใช้ชื่อเก่า)', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      }));
      $$('[data-dc]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox({ title: 'ลบหมวดหมู่', html: `<p>ลบหมวดหมู่ <b>${esc(b.dataset.dc)}</b>?<br><span class="small">รายการเดิมที่บันทึกไว้ยังแสดงชื่อเดิม</span></p>`, ok: 'ลบ', icon: 'trash', tone: 'pink' }))) return;
        try { S[key] = await api('deleteCategory', { name: b.dataset.dc, type }); toast('ลบแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      }));
    };
    draw();
  }
  PAGES.incomecats = () => categoryPage('income');
  PAGES.categories = () => categoryPage('expense');

  // ================= ผู้รับเงิน & ลายเซ็น =================
  const OWNER_LABEL = { admin: 'แอดมิน', assistant: 'ผู้ช่วยแอดมิน', student: 'นักเรียนผู้บันทึก', manual: 'แอดมินเพิ่ม' };
  function syncReceivers(all) {
    S.receivers = all.map((r) => ({ receiver_id: r.receiver_id, name: r.name, position: r.position, has_sig: r.has_sig }));
    S.myReceiverId = (all.find((r) => r.mine) || {}).receiver_id || '';
  }
  PAGES.receivers = async function () {
    setMain(pageHead('ผู้รับเงิน & ลายเซ็น', 'pen', 'lav', isAdmin() ? `<button class="btn" id="rvAdd">${ic('plus')} เพิ่มผู้รับเงิน</button>` : '') +
      `<div class="two-col" style="grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)"><div class="card" id="rvMine">${loadingCard()}</div><div class="card" id="rvAll">${loadingCard()}</div></div>`);
    const ok = guard();
    let all = ok(await api('listReceivers'));
    let newSig = '';
    const draw = () => {
      let mine = all.find((r) => r.mine) || { name: S.user.name, position: S.user.type === 'assistant' ? (S.user.detail || '') : '' };
      const cur = newSig || mine.sig || '';
      // เก็บค่าที่พิมพ์ไว้ก่อนวาดใหม่ (เช่น หลังเซ็นชื่อ)
      if ($('#rvN')) mine = Object.assign({}, mine, { name: $('#rvN').value, position: $('#rvP').value });
      $('#rvMine').innerHTML = `<h3>ลายเซ็นของฉัน (ผู้รับเงิน)</h3>
        <p class="small" style="margin-top:-4px">ตั้งชื่อและลายเซ็นของคุณ แล้วเลือกตัวเองเป็นผู้รับเงินตอนบันทึกรายรับ ลายเซ็นจะไปอยู่ท้ายใบเสร็จ</p>
        <div class="field"><label>ชื่อที่แสดงในใบเสร็จ</label><input class="input" id="rvN" value="${esc(mine.name || '')}"></div>
        <div class="field"><label>ตำแหน่ง (ไม่บังคับ)</label><input class="input" id="rvP" value="${esc(mine.position || '')}" placeholder="เช่น เหรัญญิก, ครูที่ปรึกษา"></div>
        <div class="field"><label>ลายเซ็น ${newSig ? '<span class="sig-badge new">ใหม่ (ยังไม่บันทึก)</span>' : ''}</label><div class="sig-box">${cur ? `<img src="${cur}" alt="">` : '<span class="small">ยังไม่มีลายเซ็น</span>'}</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn soft" id="rvSign">${ic('pen')} ${cur ? 'เปลี่ยนลายเซ็น' : 'เซ็นชื่อ'}</button>${newSig ? `<button class="btn ghost" id="rvUndo">${ic('undo')} ใช้อันเดิม</button>` : ''}<button class="btn mint" id="rvSave">${ic('check')} บันทึก</button></div>
        <p class="small" style="margin-bottom:0">เปลี่ยนลายเซ็นแล้ว ใบเสร็จที่ออกไปก่อนหน้ายังใช้ลายเซ็นเดิม</p>`;
      $('#rvAll').innerHTML = `<h3>รายชื่อผู้รับเงินทั้งหมด (${all.length})</h3>${all.length ? `<div class="table-wrap"><table class="tbl responsive compact-m"><tbody>
        ${all.map((r) => `<tr><td data-label="ชื่อ"><b>${esc(r.name)}</b>${r.mine ? ' <span class="pill sky">ฉัน</span>' : ''}<div class="small">${esc(r.position || '')}${r.position ? ' · ' : ''}${OWNER_LABEL[r.owner_type] || ''}</div></td>
          <td data-label="ลายเซ็น" style="width:130px">${r.sig ? `<img src="${r.sig}" alt="" style="max-height:38px;max-width:120px">` : '<span class="small">ยังไม่มีลายเซ็น</span>'}</td>
          <td class="acts">${isAdmin() ? `<button class="btn icon sm ghost" data-er="${esc(r.receiver_id)}" title="แก้ไข">${ic('edit')}</button><button class="btn icon sm danger-soft" data-dr="${esc(r.receiver_id)}" title="ลบ">${ic('trash')}</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : emptyHTML('ยังไม่มีผู้รับเงิน', 'pen')}`;
      $('#rvSign').onclick = async () => { const img = await captureSignature('ลายเซ็นผู้รับเงิน', cur); if (img) { newSig = img; draw(); } };
      if ($('#rvUndo')) $('#rvUndo').onclick = () => { newSig = ''; draw(); };
      $('#rvSave').onclick = (e) => quiet(busy(e.currentTarget, async () => {
        all = await api('saveReceiver', { mine: true, name: $('#rvN').value, position: $('#rvP').value, image: newSig || undefined });
        newSig = ''; syncReceivers(all); toast('บันทึกแล้ว', 'ok'); draw();
      }));
      $$('[data-er]').forEach((b) => (b.onclick = () => openReceiverForm(all.find((r) => r.receiver_id === b.dataset.er), (list) => { all = list; syncReceivers(all); draw(); })));
      $$('[data-dr]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox({ title: 'ลบผู้รับเงิน', html: '<p>ลบออกจากรายชื่อ? <br><span class="small">ใบเสร็จที่ออกไปแล้วยังมีชื่อและลายเซ็นเดิมอยู่ครบ</span></p>', ok: 'ลบ', icon: 'trash', tone: 'pink' }))) return;
        try { all = await api('deleteReceiver', { receiver_id: b.dataset.dr }); syncReceivers(all); toast('ลบแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      }));
    };
    if ($('#rvAdd')) $('#rvAdd').onclick = () => openReceiverForm(null, (list) => { all = list; syncReceivers(all); draw(); });
    draw();
  };
  function openReceiverForm(r, onDone) {
    let sig = '';
    const m = modal({
      title: r ? 'แก้ไขผู้รับเงิน' : 'เพิ่มผู้รับเงิน',
      body: `<div class="field"><label>ชื่อ - นามสกุล</label><input class="input" id="fN" value="${esc(r ? r.name : '')}"></div>
        <div class="field"><label>ตำแหน่ง (ไม่บังคับ)</label><input class="input" id="fP" value="${esc(r ? r.position : '')}"></div>
        <div class="field"><label>ลายเซ็น</label><div class="sig-box" id="fS">${r && r.sig ? `<img src="${r.sig}" alt="">` : '<span class="small">ยังไม่มีลายเซ็น</span>'}</div></div>
        <button class="btn soft" id="fSign">${ic('pen')} เซ็นชื่อ / เปลี่ยนลายเซ็น</button>`,
      footer: `<button class="btn ghost" data-c>ยกเลิก</button><button class="btn" data-s>${ic('check')} บันทึก</button>`,
    });
    $('#fSign', m.el).onclick = async () => { const img = await captureSignature('ลายเซ็นผู้รับเงิน'); if (img) { sig = img; $('#fS', m.el).innerHTML = `<img src="${img}" alt="">`; } };
    $('[data-c]', m.el).onclick = m.close;
    $('[data-s]', m.el).onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const list = await api('saveReceiver', { receiver_id: r ? r.receiver_id : '', name: $('#fN', m.el).value, position: $('#fP', m.el).value, image: sig || undefined });
      m.close(); toast('บันทึกแล้ว', 'ok'); onDone(list);
    }));
  }

  // ================= Assistants (admin) =================
  PAGES.assistants = async function () {
    setMain(pageHead('ผู้ช่วยแอดมิน', 'key', 'mint', `<button class="btn mint" id="aAdd">${ic('plus')} เพิ่มผู้ช่วยแอดมิน</button>`) +
      `<div class="card"><p class="small" style="margin-top:0">ผู้ช่วยแอดมิน (เช่น ครู) เข้าระบบที่แท็บ "แอดมิน / ผู้ช่วย" ด้วยชื่อผู้ใช้และรหัสผ่านที่ตั้งไว้ที่นี่<br>
        <b>ทำได้เสมอ:</b> เพิ่มรายรับ เพิ่มรายจ่าย รายงานและใบเสร็จ จัดการนักเรียนและผู้ปกครอง · <b>ต้องเปิดสิทธิ์:</b> แก้ไข/ยกเลิก/จัดการรูป ของรายรับ และของรายจ่าย (แยกกัน)</p>
        <div id="aList">${loadingCard()}</div></div>`);
    $('#aAdd').onclick = () => openAssistantForm();
    const ok = guard();
    let all = ok(await api('listAssistants'));
    const draw = () => {
      $('#aList').innerHTML = all.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>ชื่อ - นามสกุล</th><th>ชื่อผู้ใช้</th><th>ตำแหน่ง</th><th>เบอร์โทร</th><th>แก้ไขรายรับ</th><th>แก้ไขรายจ่าย</th><th>เปิดใช้งาน</th><th></th></tr></thead><tbody>
        ${all.map((a) => `<tr><td data-label="ชื่อ"><b>${esc(a.name)}</b></td><td data-label="ชื่อผู้ใช้"><span class="no">${esc(a.username)}</span></td><td data-label="ตำแหน่ง">${esc(a.position || '-')}</td><td data-label="เบอร์โทร">${esc(fmtPhone(a.phone) || '-')}</td>
          <td data-label="แก้ไขรายรับ"><label class="switch"><input type="checkbox" data-p="can_edit_income" data-u="${esc(a.username)}" ${a.can_edit_income ? 'checked' : ''}><span></span></label></td>
          <td data-label="แก้ไขรายจ่าย"><label class="switch"><input type="checkbox" data-p="can_edit_expense" data-u="${esc(a.username)}" ${a.can_edit_expense ? 'checked' : ''}><span></span></label></td>
          <td data-label="เปิดใช้งาน"><label class="switch"><input type="checkbox" data-p="active" data-u="${esc(a.username)}" ${a.active ? 'checked' : ''}><span></span></label></td>
          <td class="acts"><button class="btn icon sm ghost" data-ea="${esc(a.username)}" title="แก้ไข / ตั้งรหัสผ่านใหม่">${ic('edit')}</button><button class="btn icon sm danger-soft" data-da="${esc(a.username)}" title="ลบ">${ic('trash')}</button></td></tr>`).join('')}
        </tbody></table></div>` : emptyHTML('ยังไม่มีผู้ช่วยแอดมิน', 'key');
      $$('[data-p]').forEach((c) => (c.onchange = async () => {
        try {
          const res = await api('saveAssistant', { original: c.dataset.u, username: c.dataset.u, [c.dataset.p]: c.checked });
          Object.assign(all.find((a) => a.username === c.dataset.u), res);
          toast(c.checked ? 'เปิดสิทธิ์แล้ว' : 'ปิดสิทธิ์แล้ว', 'ok');
        } catch (e) { toast(e.message, 'err'); c.checked = !c.checked; }
      }));
      $$('[data-ea]').forEach((b) => (b.onclick = () => openAssistantForm(all.find((a) => a.username === b.dataset.ea))));
      $$('[data-da]').forEach((b) => (b.onclick = async () => {
        if (!(await confirmBox({ title: 'ลบผู้ช่วยแอดมิน', html: `<p>ลบบัญชี <b>${esc(b.dataset.da)}</b>?<br><span class="small">ถ้าเขากำลังใช้งานอยู่ จะถูกออกจากระบบทันที · รายการที่เคยบันทึกไว้ยังอยู่ครบ</span></p>`, ok: 'ลบ', icon: 'trash', tone: 'pink' }))) return;
        try { await api('deleteAssistant', { username: b.dataset.da }); all = all.filter((a) => a.username !== b.dataset.da); toast('ลบแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'err'); }
      }));
    };
    draw();
  };

  function openAssistantForm(a) {
    const edit = !!a;
    a = a || { username: '', name: '', position: '', phone: '', can_edit_income: false, can_edit_expense: false };
    const m = modal({
      title: edit ? 'แก้ไขผู้ช่วยแอดมิน' : 'เพิ่มผู้ช่วยแอดมิน',
      body: `<div class="grid2"><div class="field"><label>ชื่อ - นามสกุล</label><input class="input" id="aN" value="${esc(a.name)}" placeholder="เช่น ครูสมศรี ใจดี"></div>
          <div class="field"><label>ตำแหน่ง (ไม่บังคับ)</label><input class="input" id="aPo" value="${esc(a.position)}" placeholder="เช่น ครูที่ปรึกษา"></div></div>
        <div class="grid2"><div class="field"><label>ชื่อผู้ใช้ (ภาษาอังกฤษ/ตัวเลข)</label><input class="input" id="aU2" value="${esc(a.username)}" autocomplete="off" autocapitalize="off" placeholder="เช่น teacher1"></div>
          <div class="field"><label>เบอร์โทร (ไม่บังคับ)</label><input class="input" id="aPh" inputmode="tel" value="${esc(a.phone)}"></div></div>
        <div class="field"><label>${edit ? 'ตั้งรหัสผ่านใหม่ (เว้นว่าง = ใช้รหัสเดิม)' : 'รหัสผ่าน'}</label><input class="input" id="aPw" type="text" autocomplete="new-password" placeholder="อย่างน้อย 4 ตัว"></div>
        <div class="field"><label>สิทธิ์เพิ่มเติม</label>
          <label style="display:flex;gap:10px;align-items:center;margin:4px 0"><span class="switch"><input type="checkbox" id="aEi" ${a.can_edit_income ? 'checked' : ''}><span></span></span> แก้ไข / ยกเลิก / จัดการรูป ของรายรับ</label>
          <label style="display:flex;gap:10px;align-items:center;margin:4px 0"><span class="switch"><input type="checkbox" id="aEe" ${a.can_edit_expense ? 'checked' : ''}><span></span></span> แก้ไข / ยกเลิก / จัดการรูป ของรายจ่าย</label></div>`,
      footer: `<button class="btn ghost" data-c>ยกเลิก</button><button class="btn mint" data-s>${ic('check')} บันทึก</button>`,
    });
    $('[data-c]', m.el).onclick = m.close;
    $('[data-s]', m.el).onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const d = { original: edit ? a.username : '', username: $('#aU2', m.el).value.trim(), name: $('#aN', m.el).value.trim(), position: $('#aPo', m.el).value.trim(), phone: normPhone($('#aPh', m.el).value),
        password: $('#aPw', m.el).value, can_edit_income: $('#aEi', m.el).checked, can_edit_expense: $('#aEe', m.el).checked };
      if (!d.name) throw new Error('กรุณากรอกชื่อ-นามสกุล');
      if (!edit && !d.password) throw new Error('กรุณาตั้งรหัสผ่าน');
      await api('saveAssistant', d);
      m.close(); toast('บันทึกแล้ว', 'ok'); route();
      if (d.password) confirmBox({ title: 'แจ้งข้อมูลเข้าระบบ', icon: 'key', tone: 'mint', ok: 'ตกลง', cancel: 'ปิด', html: `<p>ส่งข้อมูลนี้ให้ผู้ช่วยแอดมิน</p><div class="info">เข้าที่แท็บ: <b>แอดมิน / ผู้ช่วย</b><br>ชื่อผู้ใช้: <b>${esc(d.username)}</b><br>รหัสผ่าน: <b>${esc(d.password)}</b></div>` });
    }));
  }

  function changeMyPassword() {
    const m = modal({
      title: 'เปลี่ยนรหัสผ่าน',
      body: `<div class="field"><label>รหัสผ่านเดิม</label><input class="input" type="password" id="cpO" autocomplete="current-password"></div>
        <div class="field"><label>รหัสผ่านใหม่</label><input class="input" type="password" id="cpN" autocomplete="new-password"></div>
        <div class="field"><label>ยืนยันรหัสผ่านใหม่</label><input class="input" type="password" id="cpN2" autocomplete="new-password"></div>`,
      footer: `<button class="btn ghost" data-c>ยกเลิก</button><button class="btn" data-s>${ic('check')} เปลี่ยนรหัสผ่าน</button>`,
    });
    $('[data-c]', m.el).onclick = m.close;
    $('[data-s]', m.el).onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const n = $('#cpN', m.el).value;
      if (n.length < 4) throw new Error('รหัสผ่านใหม่อย่างน้อย 4 ตัว');
      if (n !== $('#cpN2', m.el).value) throw new Error('รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน');
      await api('changeMyPassword', { old_password: $('#cpO', m.el).value, new_password: n });
      m.close(); toast('เปลี่ยนรหัสผ่านแล้ว', 'ok');
    }));
  }

  // ================= Settings (admin) =================
  PAGES.settings = async function () {
    const s = S.settings;
    let logoData = s.logo_data || '';
    setMain(pageHead('ตั้งค่าระบบ', 'settings', 'lav') + `<div class="two-col">
      <div class="card"><h3>ข้อมูลหัวใบเสร็จ</h3>
        <div class="field"><label>ชื่อโรงเรียน</label><input class="input" id="tSchool" value="${esc(s.school_name)}"></div>
        <div class="field"><label>ชื่อค่าย</label><input class="input" id="tCamp" value="${esc(s.camp_name)}"></div>
        <div class="field"><label>ชื่อกลุ่มบริหารงาน</label><input class="input" id="tGroup" value="${esc(s.group_name)}"></div>
        <div class="field"><label>ที่อยู่ / ข้อมูลเพิ่มเติม (ไม่บังคับ)</label><input class="input" id="tAddr" value="${esc(s.address)}"></div>
        <div class="field"><label>โลโก้</label><div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
          <img class="logo-prev" id="tLogo" src="${esc(logoData || DEFAULT_LOGO)}" alt="">
          <div style="display:grid;gap:8px"><label class="btn sm soft att-btn">${ic('upload')} เปลี่ยนโลโก้<input type="file" accept="image/*" id="tLogoF"></label><button class="btn sm ghost" id="tLogoR">ใช้โลโก้เริ่มต้น</button></div></div></div>
        <button class="btn" id="tSave">${ic('check')} บันทึกการตั้งค่า</button>
      </div>
      <div>
        <div class="card"><h3>บัญชีผู้ดูแลระบบ</h3>
          <div class="field"><label>ชื่อผู้ใช้ใหม่ (เว้นว่าง = ไม่เปลี่ยน)</label><input class="input" id="tU" autocomplete="off"></div>
          <div class="grid2"><div class="field"><label>รหัสผ่านใหม่</label><input class="input" type="password" id="tP1" autocomplete="new-password"></div>
            <div class="field"><label>ยืนยันรหัสผ่าน</label><input class="input" type="password" id="tP2" autocomplete="new-password"></div></div>
          <button class="btn pink" id="tAcc">${ic('key')} เปลี่ยนข้อมูลเข้าระบบ</button></div>
        <div class="card"><h3>ตัวอย่างหัวใบเสร็จ</h3><div class="receipt-view"><div class="receipt-scale" id="tPrev"></div></div></div>
        <div class="card"><h3>เวอร์ชันแอป</h3><p>เวอร์ชันที่ใช้อยู่: <b>${esc(APP_VERSION || '-')}</b></p><p class="small">แอปตรวจหาเวอร์ชันใหม่จากไฟล์ version.json ทุก 5 นาที และทุกครั้งที่เปิดแอป แล้วอัปเดตให้อัตโนมัติ</p><button class="btn sm soft" id="tUpd">${ic('refresh')} ตรวจสอบอัปเดตตอนนี้</button></div>
        <div class="card"><h3>การเชื่อมต่อ</h3><p class="small" style="word-break:break-all">${DEMO ? '<span class="pill peach">โหมดทดลอง</span> ยังไม่ได้ใส่ API_URL ใน js/config.js' : `<span class="pill mint">เชื่อมต่อแล้ว</span> ${esc(API_URL)}`}</p></div>
      </div></div>`);
    const preview = () => {
      const tmp = Object.assign({}, S.settings);
      S.settings = Object.assign({}, S.settings, { school_name: $('#tSchool').value, camp_name: $('#tCamp').value, group_name: $('#tGroup').value, address: $('#tAddr').value, logo_data: logoData });
      $('#tPrev').innerHTML = receiptHTML('income', { receipt_no: `IN-${S.year}-0001`, date: todayISO(), student_name: 'ตัวอย่าง นักเรียน', student_id: '10001', grade: 'ม.1', room: '1', parent_name: 'ตัวอย่าง ผู้ปกครอง', item: 'ค่าเข้าร่วมกิจกรรมค่าย', amount: 500, method: 'เงินสด', recorded_by: 'ผู้บันทึก', created_at: '', folder_url: 'https://drive.google.com/', image_count: 2 });
      S.settings = tmp;
      const v = $('#tPrev').parentElement; requestAnimationFrame(() => fitReceipt(v)); imagesLoaded(v).then(() => fitReceipt(v));
    };
    ['tSchool', 'tCamp', 'tGroup', 'tAddr'].forEach((id) => $('#' + id).addEventListener('input', preview));
    preview();
    $('#tLogoF').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        let size = 260, q = 0.9, d = '';
        // ลดขนาดจนเก็บในชีตได้ (< 45,000 ตัวอักษร)
        for (let i = 0; i < 8; i++) {
          d = await new Promise((res, rej) => {
            const url = URL.createObjectURL(f); const img = new Image();
            img.onload = () => { const k = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q)); };
            img.onerror = () => rej(new Error('อ่านรูปไม่ได้')); img.src = url;
          });
          if (d.length < 45000) break;
          size = Math.round(size * 0.85); q = Math.max(0.6, q - 0.05);
        }
        logoData = d; $('#tLogo').src = d; preview();
      } catch (err) { toast(err.message, 'err'); }
    };
    $('#tUpd').onclick = (e) => quiet(busy(e.currentTarget, () => checkUpdate(true)));
    $('#tLogoR').onclick = () => { logoData = ''; $('#tLogo').src = DEFAULT_LOGO; preview(); };
    $('#tSave').onclick = (e) => quiet(busy(e.currentTarget, async () => {
      await api('saveSettings', { school_name: $('#tSchool').value.trim(), camp_name: $('#tCamp').value.trim(), group_name: $('#tGroup').value.trim(), address: $('#tAddr').value.trim() });
      if (logoData !== (S.settings.logo_data || '')) await api('uploadLogo', { image: logoData });
      await loadBootstrap(); renderShell(); route(); toast('บันทึกการตั้งค่าแล้ว', 'ok');
    }));
    $('#tAcc').onclick = (e) => quiet(busy(e.currentTarget, async () => {
      const u = $('#tU').value.trim(), p1 = $('#tP1').value, p2 = $('#tP2').value;
      if (!u && !p1) throw new Error('กรุณากรอกข้อมูลที่ต้องการเปลี่ยน');
      if (p1 !== p2) throw new Error('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
      if (p1 && p1.length < 6) throw new Error('รหัสผ่านควรยาวอย่างน้อย 6 ตัวอักษร');
      await api('saveSettings', { admin_user: u, admin_pass: p1 });
      $('#tU').value = $('#tP1').value = $('#tP2').value = '';
      toast('เปลี่ยนข้อมูลเข้าระบบแล้ว', 'ok');
    }));
  };

  boot();
})();
