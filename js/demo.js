/* โหมดทดลอง: จำลองการทำงานของ Apps Script ในเบราว์เซอร์ (ข้อมูลเก็บใน localStorage ของเครื่องนี้) */
(function () {
  const KEY = 'ca_demo_db_v4';
  const IMG = {}; // รูปเก็บในหน่วยความจำเท่านั้น
  const pad = (n, l) => String(n).padStart(l, '0');
  const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)} ${pad(d.getHours(), 2)}:${pad(d.getMinutes(), 2)}:${pad(d.getSeconds(), 2)}`; };
  const today = () => now().slice(0, 10);
  const normPhone = (p) => { let s = String(p || '').replace(/\D/g, ''); if (s.length === 9 && s[0] !== '0') s = '0' + s; return s; };
  const ids = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
  const name = (s) => ((s.prefix || '') + s.first_name + ' ' + s.last_name).trim();
  const pub = (s) => ({ student_id: s.student_id, name: name(s), prefix: s.prefix || '', first_name: s.first_name, last_name: s.last_name, grade: s.grade, room: s.room });
  const px = (p) => String(p || '').replace(/\s+/g, '');
  const yearOf = (no) => { const m = String(no).match(/^[A-Z]+-(\d{4})-/); return m ? +m[1] : 0; };
  const be = (d) => +String(d || today()).slice(0, 4) + 543;
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function seed() {
    const y = new Date().getFullYear();
    const st = [
      ['10001', 'สมชาย', 'ใจดี', 'ม.1', '1', '0812345678', 'staff'],
      ['10002', 'สมหญิง', 'รักเรียน', 'ม.1', '1', '0898765432', 'viewer'],
      ['10003', 'ธนากร', 'มีสุข', 'ม.1', '2', '', 'viewer'],
      ['10004', 'ปิยะนุช', 'แสงทอง', 'ม.2', '1', '', 'viewer'],
      ['10005', 'วรวุฒิ', 'ศรีสวัสดิ์', 'ม.2', '1', '', 'viewer'],
      ['10006', 'กมลชนก', 'บุญมา', 'ม.2', '3', '', 'viewer'],
      ['10007', 'ณัฐพล', 'ทองคำ', 'ม.3', '1', '', 'viewer'],
      ['10008', 'พิมพ์ชนก', 'วงศ์ใหญ่', 'ม.3', '2', '', 'viewer'],
      ['10009', 'อนุชา', 'พรหมมา', 'ม.3', '2', '', 'viewer'],
      ['10010', 'ศิริพร', 'จันทร์เพ็ญ', 'ม.4', '1', '', 'viewer'],
    ].map((r, i) => ({ student_id: r[0], prefix: [0, 2, 4, 6, 8].includes(i) ? 'ด.ช.' : 'ด.ญ.', first_name: r[1], last_name: r[2], grade: r[3], room: r[4], phone: r[5], role: r[6], phone_set_at: '', updated_at: '' }));
    const inc = [
      ['10002', 'นางสมใจ รักเรียน', 500, `${y}-${pad(Math.max(1, new Date().getMonth()), 2)}-05`],
      ['10004', 'นายประยุทธ แสงทอง', 500, `${y}-${pad(Math.max(1, new Date().getMonth()), 2)}-06`],
      ['10007', 'นางมาลี ทองคำ', 500, `${y}-${pad(new Date().getMonth() + 1, 2)}-02`],
    ].map((r, i) => {
      const s = st.find((x) => x.student_id === r[0]);
      return { receipt_no: `IN-${y + 543}-${pad(i + 1, 4)}`, date: r[3], student_id: s.student_id, student_name: name(s), grade: s.grade, room: s.room, parent_name: r[1], item: 'ค่าเข้าร่วมกิจกรรมค่ายปรับพฤติกรรม', amount: r[2], method: 'เงินสด', note: '', folder_id: '', folder_url: '', image_count: 0, recorded_by: 'สมชาย ใจดี', created_at: r[3] + ' 09:0' + i + ':00', updated_at: '', status: 'active', cancel_reason: '' };
    });
    const exp = [
      ['ค่าอาหารกลางวัน 40 ชุด', 'ร้านป้าแดง', 'ค่าอาหาร', 1200, `${y}-${pad(new Date().getMonth() + 1, 2)}-03`],
      ['ป้ายไวนิลค่าย', 'ร้านพิมพ์ดี', 'วัสดุอุปกรณ์', 450, `${y}-${pad(new Date().getMonth() + 1, 2)}-04`],
    ].map((r, i) => ({ receipt_no: `EX-${y + 543}-${pad(i + 1, 4)}`, date: r[4], item: r[0], payee: r[1], category: r[2], amount: r[3], note: '', folder_id: '', folder_url: '', image_count: 0, recorded_by: 'สมชาย ใจดี', created_at: r[4] + ' 10:00:00', updated_at: '', status: 'active', cancel_reason: '' }));
    // ข้อมูลปีที่แล้ว (สำหรับดูการยกยอด)
    inc.unshift({ receipt_no: `IN-${y + 542}-0001`, date: `${y - 1}-11-10`, student_id: '10001', student_name: 'ด.ช.สมชาย ใจดี', grade: 'ม.1', room: '1', parent_name: 'นายสมศักดิ์ ใจดี', item: 'ค่าเข้าร่วมกิจกรรมค่ายปรับพฤติกรรม', amount: 3000, method: 'เงินสด', note: '', folder_id: '', folder_url: '', image_count: 0, recorded_by: 'ผู้ดูแลระบบ', created_at: `${y - 1}-11-10 09:00:00`, updated_at: '', status: 'active', cancel_reason: '' });
    exp.unshift({ receipt_no: `EX-${y + 542}-0001`, date: `${y - 1}-11-20`, item: 'ค่าอาหารค่ายปีที่แล้ว', payee: 'ร้านป้าแดง', category: 'ค่าอาหาร', amount: 1800, note: '', folder_id: '', folder_url: '', image_count: 0, recorded_by: 'ผู้ดูแลระบบ', created_at: `${y - 1}-11-20 10:00:00`, updated_at: '', status: 'active', cancel_reason: '' });
    return {
      settings: { school_name: 'โรงเรียนตัวอย่างวิทยา', camp_name: 'ค่ายปรับพฤติกรรมนักเรียน', group_name: 'กลุ่มบริหารงานกิจการนักเรียน', address: '', logo_data: '', admin_user: 'admin', admin_pass: 'admin123' },
      students: st,
      parents: [{ parent_id: 'P1', first_name: 'สมใจ', last_name: 'รักเรียน', phone: '0811111111', student_ids: '10002', created_at: now() }],
      income: inc, expense: exp,
      categories: ['ค่าอาหาร', 'ค่าเดินทาง', 'วัสดุอุปกรณ์', 'ค่าวิทยากร', 'ค่าสถานที่'],
      sessions: {},
      assistants: [{ username: 'teacher1', password: '1234', name: 'ครูสมศรี ใจดี', position: 'ครูที่ปรึกษา', phone: '0822222222', can_edit_income: true, can_edit_expense: false, active: true, created_at: now() }],
    };
  }
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!db) db = seed();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
  save();

  const err = (m) => { throw new Error(m); };
  const findSt = (id) => db.students.find((s) => s.student_id === String(id || '').trim());
  const pubSettings = () => { const s = db.settings; return { school_name: s.school_name, camp_name: s.camp_name, group_name: s.group_name, address: s.address, logo_data: s.logo_data }; };
  const newSess = (sess) => { const t = 'demo-' + Math.random().toString(36).slice(2); db.sessions[t] = sess; save(); return { token: t, user: sess }; };
  const stSess = (s) => newSess({ type: 'student', id: s.student_id, name: name(s), role: s.role === 'staff' ? 'staff' : 'viewer', studentIds: [s.student_id], detail: s.grade + '/' + s.room });
  const paSess = (p) => newSess({ type: 'parent', id: p.parent_id, name: p.first_name + ' ' + p.last_name, role: 'viewer', studentIds: ids(p.student_ids), detail: 'ผู้ปกครอง' });
  const tbl = (t) => (t === 'expense' ? db.expense : db.income);
  const nextNo = (list, pre, y) => { const p = `${pre}-${y}-`; let mx = 0; list.forEach((r) => { if (r.receipt_no.indexOf(p) === 0) mx = Math.max(mx, parseInt(r.receipt_no.slice(p.length), 10)); }); return p + pad(mx + 1, 4); };
  const images = (no) => (IMG[no] || []).map((im, i) => ({ id: im.id, name: `${no}(${i + 1}).jpg`, idx: i + 1, thumb: im.data, url: im.data }));
  const attach = (row, imgs) => {
    row.folder_id = 'demo-' + row.receipt_no;
    row.folder_url = 'https://drive.google.com/drive/folders/DEMO-' + row.receipt_no;
    IMG[row.receipt_no] = (IMG[row.receipt_no] || []).concat((imgs || []).map((d) => ({ id: 'img' + Math.random().toString(36).slice(2), data: d })));
    row.image_count = IMG[row.receipt_no].length;
  };

  function lines(d) {
    const L = (Array.isArray(d.items) ? d.items : [{ item: d.item, category: d.category, amount: d.amount }])
      .map((l) => ({ item: String(l.item || '').trim(), category: l.category || '', amount: Math.round((Number(l.amount) || 0) * 100) / 100 })).filter((l) => l.item || l.amount);
    if (!L.length) err('กรุณากรอกรายการอย่างน้อย 1 รายการ');
    L.forEach((l, i) => { if (!l.item) err(`รายการที่ ${i + 1}: กรุณากรอกชื่อรายการ`); if (!(l.amount > 0)) err(`รายการที่ ${i + 1}: จำนวนเงินต้องมากกว่า 0`); });
    return { item: L.map((l) => l.item).join(', '), category: [...new Set(L.map((l) => l.category).filter(Boolean))].join(', '), amount: Math.round(L.reduce((a, l) => a + l.amount, 0) * 100) / 100, items: JSON.stringify(L) };
  }
  const R = {
    publicInfo: () => ({ settings: pubSettings() }),
    login: (d) => {
      const s = findSt(d.student_id); if (!s) err('ไม่พบรหัสนักเรียนนี้ในระบบ');
      const ph = normPhone(d.phone); if (ph.length < 9) err('กรุณากรอกเบอร์โทรให้ถูกต้อง');
      if (s.phone && s.phone === ph) return stSess(s);
      const p = db.parents.find((x) => x.phone === ph && ids(x.student_ids).includes(s.student_id));
      if (p) return paSess(p);
      if (!s.phone) return { needConfirm: true, student: pub(s), phone: ph };
      err('รหัสผ่าน (เบอร์โทร) ไม่ถูกต้อง');
    },
    confirmStudentPhone: (d) => { const s = findSt(d.student_id); if (!s) err('ไม่พบรหัสนักเรียน'); if (s.phone) err('รหัสนักเรียนนี้ตั้งเบอร์โทรไว้แล้ว'); s.phone = normPhone(d.phone); s.phone_set_at = now(); return stSess(s); },
    adminLogin: (d) => {
      if (d.username !== db.settings.admin_user || d.password !== db.settings.admin_pass) {
        const a = (db.assistants || []).find((x) => x.username.toLowerCase() === String(d.username).toLowerCase());
        if (a && a.active && a.password === d.password) return newSess({ type: 'assistant', id: a.username, name: a.name, role: 'assistant', studentIds: [], perms: { editIncome: a.can_edit_income, editExpense: a.can_edit_expense } });
        err('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      }
      return newSess({ type: 'admin', id: 'admin', name: 'ผู้ดูแลระบบ', role: 'admin', studentIds: [] }); },
    lookupStudent: (d) => { const s = findSt(d.student_id); if (!s) err('ไม่พบรหัสนักเรียนนี้ในระบบ'); return pub(s); },
    registerParent: (d) => {
      const s = findSt(d.student_id); if (!s) err('ไม่พบรหัสนักเรียนนี้ในระบบ');
      const ph = normPhone(d.phone);
      let p = db.parents.find((x) => x.phone === ph);
      if (p) { const l = ids(p.student_ids); if (!l.includes(s.student_id)) l.push(s.student_id); p.student_ids = l.join(','); p.first_name = d.first_name; p.last_name = d.last_name; }
      else { p = { parent_id: 'P' + Date.now(), first_name: d.first_name, last_name: d.last_name, phone: ph, student_ids: s.student_id, created_at: now() }; db.parents.push(p); }
      return paSess(p);
    },
    logout: (d, sess, t) => { delete db.sessions[t]; return true; },
    bootstrap: (d, sess) => {
      const yrs = new Set([new Date().getFullYear() + 543]);
      db.income.concat(db.expense).forEach((r) => yrs.add(yearOf(r.receipt_no)));
      Object.keys(db.settings.opening_balances || {}).forEach((y) => yrs.add(+y));
      const o = { user: sess, settings: pubSettings(), categories: db.categories.slice(), years: [...yrs].sort((a, b) => b - a) };
      if (sess.role !== 'viewer') {
        o.students = db.students.map(pub);
        o.parentsByStudent = {};
        db.parents.forEach((p) => ids(p.student_ids).forEach((id) => (o.parentsByStudent[id] = o.parentsByStudent[id] || []).push(p.first_name + ' ' + p.last_name)));
      }
      o.myStudents = db.students.filter((s) => (sess.studentIds || []).includes(s.student_id)).map(pub);
      return o;
    },
    listIncome: (d, sess) => {
      const staff = sess.role !== 'viewer';
      return db.income.filter((r) => !d.year || yearOf(r.receipt_no) === +d.year).map((r) => {
        const o = clone(r); o.mine = (sess.studentIds || []).includes(r.student_id);
        if (!staff && !o.mine) { o.parent_name = ''; o.folder_url = ''; o.note = ''; }
        return o;
      }).reverse();
    },
    listExpense: (d) => db.expense.filter((r) => !d.year || yearOf(r.receipt_no) === +d.year).map(clone).reverse(),
    myReceipts: (d, sess) => db.income.filter((r) => (sess.studentIds || []).includes(r.student_id)).map(clone).reverse(),
    getReceipt: (d, sess) => {
      const r = tbl(d.type).find((x) => x.receipt_no === d.receipt_no); if (!r) err('ไม่พบใบเสร็จ');
      if (d.type !== 'expense' && sess.role === 'viewer' && !(sess.studentIds || []).includes(r.student_id)) err('ดูได้เฉพาะใบเสร็จของตนเอง');
      const o = clone(r); o.images = images(r.receipt_no); return o;
    },
    receiptsBatch: (d) => tbl(d.type).filter((r) => yearOf(r.receipt_no) === +d.year && r.status !== 'cancelled').map(clone),
    addMyStudent: (d, sess) => {
      if (sess.type !== 'parent') err('สำหรับผู้ปกครองเท่านั้น');
      const s = findSt(d.student_id); if (!s) err('ไม่พบรหัสนักเรียนนี้ในระบบ');
      const p = db.parents.find((x) => x.parent_id === sess.id); const l = ids(p.student_ids); if (!l.includes(s.student_id)) l.push(s.student_id); p.student_ids = l.join(',');
      return { studentIds: l };
    },
    saveIncome: (d, sess) => {
      const s = findSt(d.student_id); if (!s) err('ไม่พบรหัสนักเรียน'); if (!(d.amount > 0)) err('จำนวนเงินต้องมากกว่า 0');
      const date = d.date || today();
      const r = { receipt_no: nextNo(db.income, 'IN', be(date)), date, student_id: s.student_id, student_name: name(s), grade: s.grade, room: s.room, parent_name: d.parent_name || '', item: d.item, amount: +d.amount, method: d.method, note: d.note || '', folder_id: '', folder_url: '', image_count: 0, recorded_by: sess.name, created_at: now(), updated_at: '', status: 'active', cancel_reason: '' };
      attach(r, d.images); db.income.push(r); return clone(r);
    },
    updateIncome: (d, sess) => {
      const r = db.income.find((x) => x.receipt_no === d.receipt_no); if (!r) err('ไม่พบใบเสร็จ');
      if (d.student_id && d.student_id !== r.student_id) { const s = findSt(d.student_id); if (!s) err('ไม่พบรหัสนักเรียน'); Object.assign(r, { student_id: s.student_id, student_name: name(s), grade: s.grade, room: s.room }); }
      ['date', 'parent_name', 'item', 'method', 'note'].forEach((k) => d[k] !== undefined && (r[k] = d[k]));
      if (d.amount !== undefined) { if (!(d.amount > 0)) err('จำนวนเงินต้องมากกว่า 0'); r.amount = +d.amount; }
      r.updated_at = now() + ' โดย ' + sess.name; return clone(r);
    },
    saveExpense: (d, sess) => {
      const L = lines(d);
      const date = d.date || today();
      const r = { receipt_no: nextNo(db.expense, 'EX', be(date)), date, item: L.item, payee: d.payee || '', category: L.category, amount: L.amount, items: L.items, note: d.note || '', folder_id: '', folder_url: '', image_count: 0, recorded_by: sess.name, created_at: now(), updated_at: '', status: 'active', cancel_reason: '' };
      attach(r, d.images); db.expense.push(r); return clone(r);
    },
    updateExpense: (d, sess) => {
      const r = db.expense.find((x) => x.receipt_no === d.receipt_no); if (!r) err('ไม่พบใบเสร็จ');
      ['date', 'payee', 'note'].forEach((k) => d[k] !== undefined && (r[k] = d[k]));
      if (d.items) Object.assign(r, lines(d));
      r.updated_at = now() + ' โดย ' + sess.name; return clone(r);
    },
    addImages: (d) => { const r = tbl(d.type).find((x) => x.receipt_no === d.receipt_no); attach(r, d.images); return images(r.receipt_no); },
    deleteImage: (d) => { const r = tbl(d.type).find((x) => x.receipt_no === d.receipt_no); IMG[r.receipt_no] = (IMG[r.receipt_no] || []).filter((i) => i.id !== d.file_id); r.image_count = IMG[r.receipt_no].length; return images(r.receipt_no); },
    replaceImage: (d) => { const r = tbl(d.type).find((x) => x.receipt_no === d.receipt_no); const im = (IMG[r.receipt_no] || []).find((i) => i.id === d.file_id); if (im) im.data = d.image; return images(r.receipt_no); },
    listStudents: () => clone(db.students),
    saveStudent: (d) => {
      const orig = d.original_id || d.student_id; const ex = findSt(orig);
      if (orig !== d.student_id && findSt(d.student_id)) err('รหัสนักเรียนนี้มีอยู่แล้ว');
      const v = { student_id: d.student_id, prefix: px(d.prefix), first_name: d.first_name, last_name: d.last_name, grade: d.grade, room: d.room };
      if (ex) { Object.assign(ex, v); if (d.phone) ex.phone = normPhone(d.phone); return clone(ex); }
      const o = Object.assign(v, { phone: normPhone(d.phone), role: 'viewer', phone_set_at: '', updated_at: now() }); db.students.push(o); return clone(o);
    },
    deleteStudent: (d) => { db.students = db.students.filter((s) => s.student_id !== d.student_id); return true; },
    importStudents: (d) => {
      let added = 0, updated = 0, skipped = 0;
      (d.rows || []).forEach((r) => {
        const id = String(r.student_id || '').trim(); if (!id) { skipped++; return; }
        const ex = findSt(id);
        if (ex) { if (d.mode === 'skip') { skipped++; return; } ['prefix', 'first_name', 'last_name', 'grade', 'room'].forEach((k) => r[k] && (ex[k] = k === 'prefix' ? px(r[k]) : r[k])); if (r.phone) ex.phone = normPhone(r.phone); updated++; }
        else { db.students.push({ student_id: id, prefix: px(r.prefix), first_name: r.first_name || '', last_name: r.last_name || '', grade: r.grade || '', room: r.room || '', phone: normPhone(r.phone), role: 'viewer', phone_set_at: '', updated_at: now() }); added++; }
      });
      return { added, updated, skipped, total: db.students.length };
    },
    setRole: (d) => { const s = findSt(d.student_id); s.role = d.role === 'staff' ? 'staff' : 'viewer'; return clone(s); },
    resetPhone: (d) => { const s = findSt(d.student_id); s.phone = ''; return clone(s); },
    listParents: () => clone(db.parents),
    deleteParent: (d) => { db.parents = db.parents.filter((p) => p.parent_id !== d.parent_id); return true; },
    saveCategory: (d) => { if (d.original) { const i = db.categories.indexOf(d.original); if (i >= 0) db.categories[i] = d.name; } else if (!db.categories.includes(d.name)) db.categories.push(d.name); return db.categories.slice(); },
    deleteCategory: (d) => { db.categories = db.categories.filter((c) => c !== d.name); return db.categories.slice(); },
    saveSettings: (d) => { ['school_name', 'camp_name', 'group_name', 'address'].forEach((k) => d[k] !== undefined && (db.settings[k] = d[k])); if (d.admin_user) db.settings.admin_user = d.admin_user; if (d.admin_pass) db.settings.admin_pass = d.admin_pass; return pubSettings(); },
    uploadLogo: (d) => { db.settings.logo_data = d.image || ''; return pubSettings(); },
  };
  const PUBLIC = ['publicInfo', 'login', 'confirmStudentPhone', 'adminLogin', 'lookupStudent', 'registerParent'];
  const pub_a = (a) => ({ username: a.username, name: a.name, position: a.position, phone: a.phone, can_edit_income: !!a.can_edit_income, can_edit_expense: !!a.can_edit_expense, active: !!a.active, created_at: a.created_at });
  R.listAssistants = () => db.assistants.map(pub_a);
  R.saveAssistant = (d) => {
    const ex = db.assistants.find((a) => a.username === (d.original || d.username));
    if (!/^[A-Za-z0-9._-]{3,30}$/.test(d.username || '')) err('ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ/ตัวเลข 3-30 ตัว');
    if (db.assistants.find((a) => a.username.toLowerCase() === d.username.toLowerCase() && a !== ex)) err('ชื่อผู้ใช้นี้มีอยู่แล้ว');
    if (ex) {
      ex.username = d.username;
      ['name', 'position', 'phone', 'can_edit_income', 'can_edit_expense', 'active'].forEach((k) => d[k] !== undefined && (ex[k] = d[k]));
      if (d.password) ex.password = d.password;
      return pub_a(ex);
    }
    if (!d.password || d.password.length < 4) err('กรุณาตั้งรหัสผ่านอย่างน้อย 4 ตัว');
    const o = { username: d.username, password: d.password, name: d.name, position: d.position || '', phone: d.phone || '', can_edit_income: !!d.can_edit_income, can_edit_expense: !!d.can_edit_expense, active: true, created_at: now() };
    db.assistants.push(o); return pub_a(o);
  };
  R.deleteAssistant = (d) => { db.assistants = db.assistants.filter((a) => a.username !== d.username); return true; };
  R.changeMyPassword = (d, sess) => {
    const a = db.assistants.find((x) => x.username === sess.id);
    if (!a || a.password !== d.old_password) err('รหัสผ่านเดิมไม่ถูกต้อง');
    a.password = d.new_password; return true;
  };
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  R.balances = () => {
    const ov = db.settings.opening_balances || {};
    const inc = {}, exp = {};
    db.income.forEach((r) => { if (r.status !== 'cancelled') { const y = yearOf(r.receipt_no); inc[y] = (inc[y] || 0) + Number(r.amount); } });
    db.expense.forEach((r) => { if (r.status !== 'cancelled') { const y = yearOf(r.receipt_no); exp[y] = (exp[y] || 0) + Number(r.amount); } });
    const ys = [].concat(Object.keys(inc), Object.keys(exp), Object.keys(ov)).map(Number).filter(Boolean); ys.push(new Date().getFullYear() + 543);
    const out = []; let prev = 0;
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const manual = ov[y] !== undefined; const opening = r2(manual ? ov[y] : prev);
      const i = r2(inc[y]), e = r2(exp[y]), closing = r2(opening + i - e);
      out.push({ year: y, opening, opening_manual: manual, auto_opening: r2(prev), income: i, expense: e, closing }); prev = closing;
    }
    return out;
  };
  R.setOpeningBalance = (d) => {
    db.settings.opening_balances = db.settings.opening_balances || {};
    if (d.amount === null || d.amount === '' || d.amount === undefined) delete db.settings.opening_balances[d.year]; else db.settings.opening_balances[d.year] = r2(d.amount);
    return R.balances();
  };
  const EDIT = { updateIncome: 'income', cancelIncome: 'income', updateExpense: 'expense', cancelExpense: 'expense' };
  const STAFF = ['saveIncome', 'updateIncome', 'cancelIncome', 'saveExpense', 'updateExpense', 'cancelExpense', 'addImages', 'deleteImage', 'replaceImage', 'receiptsBatch'];
  R.cancelIncome = (d, s) => cancel('income', d, s);
  R.cancelExpense = (d, s) => cancel('expense', d, s);
  function cancel(t, d, sess) {
    const r = tbl(t).find((x) => x.receipt_no === d.receipt_no); if (!r) err('ไม่พบใบเสร็จ');
    if (d.restore) { r.status = 'active'; r.cancel_reason = ''; } else { r.status = 'cancelled'; r.cancel_reason = (d.reason || '') + ' (' + sess.name + ' ' + now() + ')'; }
    return clone(r);
  }

  window.DemoAPI = {
    async call(action, data, token) {
      await new Promise((r) => setTimeout(r, 120 + Math.random() * 180));
      const fn = R[action]; if (!fn) err('ไม่รู้จักคำสั่ง ' + action);
      let sess = null;
      if (!PUBLIC.includes(action)) {
        sess = db.sessions[token]; if (!sess) err('SESSION_EXPIRED');
        if (sess.type === 'assistant') {
          const a = db.assistants.find((x) => x.username === sess.id);
          if (!a || !a.active) { delete db.sessions[token]; save(); err('SESSION_EXPIRED'); }
          sess.name = a.name; sess.perms = { editIncome: !!a.can_edit_income, editExpense: !!a.can_edit_expense };
        }
        if (sess.type === 'student') { const s = findSt(sess.id); sess.role = s && s.role === 'staff' ? 'staff' : 'viewer'; }
        if (sess.type === 'parent') { const p = db.parents.find((x) => x.parent_id === sess.id); if (p) sess.studentIds = ids(p.student_ids); }
        if (STAFF.includes(action) && sess.role === 'viewer') err('ไม่มีสิทธิ์จัดการรายการนี้');
        const editType = EDIT[action] || (/^(addImages|deleteImage|replaceImage)$/.test(action) ? (data.type === 'expense' ? 'expense' : 'income') : '');
        if (editType && sess.role === 'assistant' && !sess.perms[editType === 'expense' ? 'editExpense' : 'editIncome']) err('ยังไม่ได้รับสิทธิ์แก้ไข' + (editType === 'expense' ? 'รายจ่าย' : 'รายรับ') + ' (ติดต่อแอดมิน)');
        if (/^(listStudents|saveStudent|deleteStudent|importStudents|resetPhone|listParents|deleteParent)$/.test(action) && !(sess.role === 'admin' || sess.role === 'assistant')) err('เฉพาะแอดมินหรือผู้ช่วยแอดมิน');
        if (/^(setOpeningBalance|setRole|saveCategory|deleteCategory|saveSettings|uploadLogo|listAssistants|saveAssistant|deleteAssistant)$/.test(action) && sess.role !== 'admin') err('เฉพาะผู้ดูแลระบบ');
      }
      const out = fn(clone(data || {}), sess, token);
      save();
      return out === undefined ? null : clone(out);
    },
    reset() { localStorage.removeItem(KEY); location.reload(); },
  };
})();
