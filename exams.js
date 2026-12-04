'use strict';
/* ---------- 2.1: الدرجات، اللجان الامتحانية، الببل شيت (OMR) ---------- */
const formHead = (title, sub) => `<div class="hd"><img src="${esc(brand().logo || new URL('logo.png', location.href).href)}" onerror="this.remove()"><div><h1>${esc(brand().university || '')}${brand().college ? ' — ' + esc(brand().college) : ''}</h1><p>${esc(title)}${sub ? ' · ' + esc(sub) : ''}</p></div></div>`;
const scopedSubjects = () => (me().role === 'teacher' ? mySubjects() : live('subjects').filter(s => isAdmin() || seesAll() || myDepts().includes(s.deptId))).slice().sort(byName);
const subjStudents = s => live('students').filter(x => x.deptId === s.deptId && String(x.stage) === String(s.stage) && (!s.section || !x.section || x.section === s.section)).sort(byName);
const DEF_COMPS = [{ k: 'c1', name: 'أعمال السنة', max: 40 }, { k: 'c2', name: 'الامتحان النهائي', max: 60 }];
const schemeOf = sid => get('exams', 'sch_' + sid) || { id: 'sch_' + sid, kind: 'scheme', subjectId: sid, comps: DEF_COMPS, pass: 50 };
const gradeOf = (sid, stid) => get('grades', sid + '_' + stid);
const GR = { sub: '' };

/* ================= الدرجات ================= */
function gradesScreen(el) {
  const subs = scopedSubjects(); if (!GR.sub || !subs.some(s => s.id === GR.sub)) GR.sub = subs[0] ? subs[0].id : '';
  const s = get('subjects', GR.sub);
  if (!s) { el.innerHTML = '<div class="card empty">لا توجد مواد ضمن صلاحيتك</div>'; return; }
  const sch = schemeOf(s.id), stu = subjStudents(s), isT = me().role === 'teacher', canScheme = can('manageExams') || isT || isAdmin();
  const recs = stu.map(x => gradeOf(s.id, x.id)), anyLocked = recs.some(r => r && r.locked), anyPub = recs.some(r => r && r.published);
  const tot = r => (sch.comps || []).reduce((a, c) => a + (isFinite(parseFloat(((r || {}).vals || {})[c.k])) ? parseFloat(r.vals[c.k]) : 0), 0);
  const dis = isT && anyLocked ? ' disabled' : '';
  el.innerHTML = `<div class="card"><h2>الدرجات</h2><div class="filters"><select id="grS">${subs.map(x => `<option value="${x.id}"${x.id === s.id ? ' selected' : ''}>${esc(x.name)} — ${esc(deptName(x.deptId))} — م${esc(x.stage)}</option>`).join('')}</select>
   ${canScheme ? '<button class="btn ghost" id="grSch">⚙ مكوّنات الدرجة</button>' : ''}<button class="btn" id="grSave">حفظ</button>
   <button class="btn ghost" id="grPub">${anyPub ? 'إلغاء النشر للطلبة' : 'نشر للطلبة'}</button>
   ${isT ? '' : `<button class="btn ghost" id="grLock">${anyLocked ? '🔓 فتح القفل' : '🔒 قفل الدرجات'}</button>`}
   <button class="btn ghost" id="grX">CSV</button><button class="btn ghost" id="grP">طباعة</button></div>
   <p class="muted">${(sch.comps || []).map(c => esc(c.name) + ' (' + c.max + ')').join(' + ')} · درجة النجاح ${esc(sch.pass || 0)} ${anyLocked ? '· <b style="color:#d97706">الدرجات مقفلة</b>' : ''} ${anyPub ? '· <b style="color:#16a34a">منشورة للطلبة</b>' : ''}</p></div>
  <div class="card" style="padding:0"><div class="tblwrap"><table id="grT"><thead><tr><th>#</th><th>الرقم</th><th>الاسم</th>${(sch.comps || []).map(c => `<th>${esc(c.name)}<br><small>/${c.max}</small></th>`).join('')}<th>المجموع</th><th>ملاحظات</th><th>اعتراض</th></tr></thead><tbody>
   ${stu.map((x, i) => { const r = gradeOf(s.id, x.id) || {}; return `<tr data-s="${x.id}"><td>${i + 1}</td><td>${esc(x.studentNo || '')}</td><td>${esc(x.name)}</td>${(sch.comps || []).map(c => `<td><input type="number" step="any" min="0" max="${c.max}" data-c="${c.k}" value="${esc((r.vals || {})[c.k] == null ? '' : r.vals[c.k])}" style="width:70px"${dis}></td>`).join('')}<td class="tt"><b>${+tot(r).toFixed(2)}</b></td><td><input data-n value="${esc(r.note || '')}" style="width:140px"${dis}></td><td>${r.objection ? '<span style="color:#dc2626">' + esc(r.objection) + '</span>' : ''}</td></tr>`; }).join('') || '<tr><td colspan="9" class="empty">لا يوجد طلبة لهذه المادة</td></tr>'}</tbody></table></div></div>`;
  $('#grS').onchange = e => { GR.sub = e.target.value; gradesScreen(el); };
  el.querySelectorAll('#grT input[data-c]').forEach(i => i.oninput = () => { const tr = i.closest('tr'); let t = 0; tr.querySelectorAll('input[data-c]').forEach(j => { const v = parseFloat(j.value); if (isFinite(v)) t += v; }); tr.querySelector('.tt').innerHTML = '<b>' + +t.toFixed(2) + '</b>'; });
  const collect = (patch) => [...el.querySelectorAll('#grT tbody tr[data-s]')].map(tr => {
    const sid = tr.dataset.s, old = gradeOf(s.id, sid) || {}, vals = {};
    tr.querySelectorAll('input[data-c]').forEach(j => { if (j.value !== '') vals[j.dataset.c] = Number(j.value); });
    return Object.assign({ deleted: false }, old, { id: s.id + '_' + sid, subjectId: s.id, studentId: sid, deptId: s.deptId, vals, note: tr.querySelector('[data-n]').value.trim() }, patch || {});
  });
  const saveAll = async patch => {
    try {
      const rows = collect(patch).filter(r => Object.keys(r.vals).length || r.note || r.published || r.locked || gradeOf(s.id, r.studentId));
      for (const sch0 of [sch]) { if (!get('exams', sch0.id)) await saveRec('exams', Object.assign({}, sch0, { deptId: s.deptId, deleted: false })); }
      await saveRecs('grades', rows); toast('تم الحفظ'); gradesScreen(el);
    } catch (e) { toast(e.message, true); }
  };
  $('#grSave').onclick = () => saveAll();
  $('#grPub').onclick = () => saveAll({ published: !anyPub });
  if ($('#grLock')) $('#grLock').onclick = () => { if (!anyLocked && !confirm('بعد القفل لا يستطيع التدريسي التعديل. متابعة؟')) return; saveAll({ locked: !anyLocked }); };
  if ($('#grSch')) $('#grSch').onclick = () => openForm({
    title: 'مكوّنات الدرجة للمادة', values: { comps: (sch.comps || []).map(c => c.name + ',' + c.max).join('\n'), pass: sch.pass || 50 },
    fields: [{ key: 'comps', label: 'كل سطر: اسم المكوّن,الدرجة العظمى (مثال: الامتحان الشهري,20)', type: 'textarea' }, { key: 'pass', label: 'درجة النجاح', type: 'number' }],
    onSave: async v => {
      const old = sch.comps || [], comps = String(v.comps).split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => { const p = l.split(/[,،]/); const nm = p[0].trim(), mx = Number(p[1]); if (!nm || !isFinite(mx) || mx <= 0) throw new Error('سطر غير صحيح: ' + l); const prev = old.find(o => o.name === nm); return { k: prev ? prev.k : 'c' + Date.now().toString(36) + i, name: nm, max: mx }; });
      if (!comps.length) throw new Error('أضف مكوّناً واحداً على الأقل');
      await saveRec('exams', Object.assign({}, sch, { comps, pass: Number(v.pass) || 0, deptId: s.deptId, deleted: false })); gradesScreen(el);
    }
  });
  const rowsOut = () => stu.map((x, i) => { const r = gradeOf(s.id, x.id) || {}; return [i + 1, x.studentNo || '', x.name].concat((sch.comps || []).map(c => (r.vals || {})[c.k] == null ? '' : r.vals[c.k]), [+tot(r).toFixed(2), r.note || '']); });
  const H = ['#', 'الرقم', 'الاسم'].concat((sch.comps || []).map(c => c.name + ' /' + c.max), ['المجموع', 'ملاحظات']);
  $('#grX').onclick = () => downloadCsv('درجات-' + s.name + '.csv', [H].concat(rowsOut()));
  $('#grP').onclick = () => printHtml('كشف درجات', `${formHead('كشف درجات مادة ' + s.name, deptName(s.deptId) + ' — المرحلة ' + s.stage)}<table><tr>${H.map(h => '<th>' + esc(h) + '</th>').join('')}</tr>${rowsOut().map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('')}</table><div class="ft">توقيع التدريسي: ............ رئيس القسم: ............ التاريخ: ${today()}</div>`);
}

/* ================= اللجان الامتحانية ================= */
function committeesScreen(el) {
  const canM = can('manageExams'), all = live('committees').filter(c => canM || (c.members || []).some(m => m.userId === me().id)).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  el.innerHTML = `${canM ? '<div class="row" style="margin-bottom:8px"><button class="btn" id="cmNew">➕ لجنة امتحانية</button></div>' : ''}${all.map(c => { const nseat = (c.seats || []).length, cap = (c.halls || []).reduce((a, h) => a + (+h.capacity || 0), 0); return `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${esc(c.name)}</h3><span class="muted">${esc(c.date || '')} <span dir="ltr">${esc(c.start || '')}–${esc(c.end || '')}</span></span></div>
   <div class="muted">${esc(deptName(c.deptId))} · القاعات: ${(c.halls || []).map(h => esc(h.name) + ' (' + h.capacity + ')').join('، ') || '—'} · المقاعد الموزّعة: ${nseat}/${cap} · ${c.published ? '<b style="color:#16a34a">منشورة للطلبة</b>' : 'غير منشورة'}</div>
   <div>الأعضاء: ${(c.members || []).map(m => esc(m.name) + ' <span class="badge">' + esc(m.role) + '</span>').join(' ') || '—'}</div>
   ${canM ? `<div class="row"><button class="btn ghost sm" data-e="${c.id}">تعديل</button><button class="btn ghost sm" data-sd="${c.id}">توزيع المقاعد</button><button class="btn ghost sm" data-pr="${c.id}">طباعة القوائم</button><button class="btn ghost sm" data-pb="${c.id}">${c.published ? 'إلغاء النشر' : 'نشر المقاعد للطلبة'}</button><button class="btn ghost sm" data-dl="${c.id}">حذف</button></div>` : `<div class="row"><button class="btn ghost sm" data-pr="${c.id}">طباعة القوائم</button></div>`}</div>`; }).join('') || '<div class="card empty">لا توجد لجان</div>'}`;
  const depts = live('departments').filter(d => isAdmin() || seesAll() || myDepts().includes(d.id)).sort(byName);
  const users = live('users').filter(u => u.role !== 'admin' && u.role !== 'kiosk').sort(byName);
  const form = rec => openForm({
    title: rec ? 'تعديل لجنة' : 'لجنة امتحانية', values: rec ? Object.assign({}, rec, { halls: (rec.halls || []).map(h => h.name + ',' + h.capacity).join('\n'), headUser: ((rec.members || []).find(m => m.role === 'رئيس' && m.userId) || {}).userId || '', memberUsers: (rec.members || []).filter(m => m.userId && m.role !== 'رئيس').map(m => m.userId), extra: (rec.members || []).filter(m => !m.userId).map(m => m.name + ',' + m.role).join('\n') }) : { halls: 'قاعة 1,30', start: '09:00', end: '11:00' },
    fields: [{ key: 'name', label: 'اسم اللجنة (مثال: لجنة الامتحان النهائي — شبكات م1)', required: true }, { key: 'deptId', label: 'القسم', type: 'select', blank: false, options: depts.map(d => [d.id, d.name]) },
      { key: 'date', label: 'التاريخ', type: 'date' }, { key: 'start', label: 'من', type: 'time' }, { key: 'end', label: 'إلى', type: 'time' },
      { key: 'halls', label: 'القاعات: كل سطر «اسم القاعة,السعة»', type: 'textarea' },
      { key: 'headUser', label: 'رئيس اللجنة (من المستخدمين)', type: 'select', options: users.map(u => [u.id, u.name + ' — ' + (ROLE[u.role] || '')]) },
      { key: 'memberUsers', label: 'الأعضاء (من المستخدمين)', type: 'checks', options: users.map(u => [u.id, u.name + ' — ' + (ROLE[u.role] || '')]) },
      { key: 'extra', label: 'أفراد آخرون: كل سطر «الاسم,الصفة» (مثال: أحمد علي,مراقب)', type: 'textarea' }],
    onSave: async v => {
      const halls = String(v.halls).split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => { const p = l.split(/[,،]/); const cp = Number(p[1]); if (!p[0].trim() || !isFinite(cp) || cp <= 0) throw new Error('قاعة غير صحيحة: ' + l); return { id: 'h' + i, name: p[0].trim(), capacity: cp }; });
      if (!halls.length) throw new Error('أضف قاعة واحدة على الأقل'); if (!v.deptId) throw new Error('اختر القسم');
      const uname = id => (users.find(u => u.id === id) || {}).name || '';
      const members = [];
      if (v.headUser) members.push({ userId: v.headUser, name: uname(v.headUser), role: 'رئيس' });
      (v.memberUsers || []).filter(i => i !== v.headUser).forEach(i => members.push({ userId: i, name: uname(i), role: 'عضو' }));
      String(v.extra).split('\n').map(l => l.trim()).filter(Boolean).forEach(l => { const p = l.split(/[,،]/); members.push({ name: p[0].trim(), role: (p[1] || 'عضو').trim() }); });
      const o = Object.assign(rec ? Object.assign({}, rec) : { id: uid('cm'), deleted: false, seats: [], published: false }, { name: v.name, deptId: v.deptId, date: v.date, start: v.start, end: v.end, halls, members });
      await saveRec('committees', o); toast('تم الحفظ'); committeesScreen(el);
    }
  });
  if ($('#cmNew')) $('#cmNew').onclick = () => form(null);
  el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => form(get('committees', b.dataset.e)));
  el.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => { if (!confirm('حذف اللجنة؟')) return; await saveRec('committees', Object.assign({}, get('committees', b.dataset.dl), { deleted: true })); committeesScreen(el); });
  el.querySelectorAll('[data-pb]').forEach(b => b.onclick = async () => { const c = get('committees', b.dataset.pb); await saveRec('committees', Object.assign({}, c, { published: !c.published })); committeesScreen(el); });
  el.querySelectorAll('[data-sd]').forEach(b => b.onclick = () => seatForm(get('committees', b.dataset.sd), () => committeesScreen(el)));
  el.querySelectorAll('[data-pr]').forEach(b => b.onclick = () => printCommittee(get('committees', b.dataset.pr)));
}
function seatForm(c, done) {
  openForm({
    title: 'توزيع المقاعد — ' + c.name, values: { mode: 'no' },
    fields: [{ key: 'stages', label: 'المراحل المشمولة (فارغ = كل المراحل)', type: 'checks', options: [1, 2, 3, 4].map(n => [String(n), 'المرحلة ' + STAGE[n]]) },
      { key: 'mode', label: 'ترتيب التوزيع', type: 'select', blank: false, options: [['no', 'حسب الرقم الجامعي'], ['name', 'حسب الاسم'], ['mix', 'خلط المراحل بالتناوب (للحد من الغش)'], ['rand', 'عشوائي']] }],
    onSave: async v => {
      let st = live('students').filter(x => x.deptId === c.deptId && x.studentNo && (!(v.stages || []).length || v.stages.includes(String(x.stage))));
      if (!st.length) throw new Error('لا يوجد طلبة بهذه المواصفات (يلزم رقم جامعي)');
      const byNo = (a, b) => String(a.studentNo).localeCompare(String(b.studentNo), 'en', { numeric: true });
      if (v.mode === 'name') st.sort(byName); else if (v.mode === 'rand') { for (let i = st.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [st[i], st[j]] = [st[j], st[i]]; } }
      else if (v.mode === 'mix') { const g = {}; st.sort(byNo).forEach(x => (g[x.stage] = g[x.stage] || []).push(x)); const ks = Object.keys(g), out = []; let more = true; while (more) { more = false; ks.forEach(k => { if (g[k].length) { out.push(g[k].shift()); more = true; } }); } st = out; }
      else st.sort(byNo);
      const cap = (c.halls || []).reduce((a, h) => a + (+h.capacity || 0), 0); if (st.length > cap) throw new Error('السعة ' + cap + ' لا تكفي ' + st.length + ' طالب. زِد القاعات أو السعة');
      const seats = []; let hi = 0, n = 0;
      st.forEach(x => { while (n >= c.halls[hi].capacity) { hi++; n = 0; } n++; seats.push([String(x.studentNo), hi, n]); });
      await saveRec('committees', Object.assign({}, c, { seats })); toast('وُزّع ' + st.length + ' طالب على ' + (hi + 1) + ' قاعة'); done();
    }
  });
}
function printCommittee(c) {
  const stuByNo = {}; live('students').forEach(s => { if (s.studentNo) stuByNo[String(s.studentNo)] = s; });
  const mem = `<table><tr><th>الاسم</th><th>الصفة</th><th>التوقيع</th></tr>${(c.members || []).map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.role)}</td><td></td></tr>`).join('')}</table>`;
  const pages = (c.halls || []).map((h, i) => { const rows = (c.seats || []).filter(x => x[1] === i).sort((a, b) => a[2] - b[2]); return `<div style="page-break-after:always">${formHead('كشف حضور الامتحان — ' + c.name, h.name + ' · ' + (c.date || '') + ' · ' + (c.start || '') + '–' + (c.end || ''))}<table><tr><th>المقعد</th><th>الرقم الجامعي</th><th>الاسم</th><th>المرحلة</th><th>التوقيع</th></tr>${rows.map(r => { const s = stuByNo[r[0]] || {}; return `<tr><td>${r[2]}</td><td>${esc(r[0])}</td><td>${esc(s.name || '')}</td><td>${esc(s.stage || '')}</td><td></td></tr>`; }).join('') || '<tr><td colspan="5">لا طلبة</td></tr>'}</table><h2>أعضاء اللجنة</h2>${mem}<div class="ft">عدد الحاضرين: ........ الغائبين: ........ ملاحظات: ........................................</div></div>`; });
  const all = `<div>${formHead('قائمة الطلبة وأرقام مقاعدهم — ' + c.name, (c.date || ''))}<table><tr><th>الرقم الجامعي</th><th>الاسم</th><th>القاعة</th><th>المقعد</th></tr>${(c.seats || []).map(r => { const s = stuByNo[r[0]] || {}; return `<tr><td>${esc(r[0])}</td><td>${esc(s.name || '')}</td><td>${esc((c.halls[r[1]] || {}).name || '')}</td><td>${r[2]}</td></tr>`; }).join('')}</table></div>`;
  printHtml('لجنة ' + c.name, pages.join('') + all);
}

/* ================= الببل شيت (OMR) ================= */
const OMR_ROWS = 24, OMR_MAXQ = 96, LET = 'ABCDE';
const OMR_MK = [[11, 11], [199, 11], [11, 286], [199, 286]];
function omrLayout(ex) {
  const D = Math.max(4, Math.min(12, +ex.idDigits || 8)), Q = Math.max(1, Math.min(OMR_MAXQ, +ex.qn || 40)), K = Math.max(2, Math.min(5, +ex.choices || 4));
  const idB = [], qB = [], x0 = 22, sx = 7.2, y0 = 78, sy = 5.2;
  for (let c = 0; c < D; c++) for (let r = 0; r < 10; r++) idB.push({ c, r, x: x0 + c * sx, y: y0 + r * sy });
  const cols = Math.ceil(Q / OMR_ROWS), cw = Math.min(46, 176 / cols), ya = 140, sa = 5.5;
  for (let q = 0; q < Q; q++) { const col = Math.floor(q / OMR_ROWS), row = q % OMR_ROWS; for (let k = 0; k < K; k++) qB.push({ q, k, x: 17 + col * cw + 11 + k * 6.4, y: ya + row * sa }); }
  return { D, Q, K, idB, qB, cols, cw, x0, sx, y0, sy, ya, sa };
}
function omrSheetHtml(ex, stu) {
  const L = omrLayout(ex), idv = stu ? String(stu.studentNo || '').replace(/\D/g, '').padStart(L.D, '0').slice(-L.D) : '';
  const a = (x, y, w, h, st, inner) => `<div style="position:absolute;left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm;${st || ''}">${inner || ''}</div>`;
  const bub = (x, y, fill) => a(x - 2.2, y - 2.2, 4.4, 4.4, 'border:0.3mm solid #000;border-radius:50%;' + (fill ? 'background:#000;' : ''));
  let h = OMR_MK.map(m => a(m[0] - 3.5, m[1] - 3.5, 7, 7, 'background:#000;')).join('');
  h += a(32, 5, 146, 24, 'text-align:center;', `<img src="${esc(brand().logo || new URL('logo.png', location.href).href)}" style="height:14mm" onerror="this.remove()"><div style="font-size:13px;font-weight:700;line-height:1.2">${esc(brand().university || '')}</div><div style="font-size:11px">${esc(brand().college || '')}</div>`);
  h += a(32, 30, 146, 20, 'text-align:center;', `<div style="font-size:14px;font-weight:700">${esc(ex.title || 'ورقة إجابة')}</div><div style="font-size:10px">${esc(ex.subjectName || '')} ${ex.date ? '· ' + esc(ex.date) : ''}</div>`);
  h += a(115, 56, 80, 70, 'font-size:10px;line-height:1.9;', `${stu ? `<div style="font-size:12px"><b>${esc(stu.name)}</b></div><div>الرقم: ${esc(stu.studentNo || '')} · م${esc(stu.stage || '')}</div>` : 'الاسم: ......................................<br>الشعبة: ...............  القاعة: ...............'}<div style="margin-top:2mm;border:0.2mm solid #000;padding:1.5mm;line-height:1.5">${esc(ex.instructions || 'ظلّل الدائرة كاملةً بقلم أسود أو أزرق داكن. لا تشطب ولا تُلوّث الورقة. اختر إجابة واحدة لكل سؤال.')}</div>`);
  h += a(20, 52, 90, 6, 'font-size:10px;font-weight:700;', 'الرقم الجامعي (ظلّل رقمك):');
  for (let c = 0; c < L.D; c++) {
    h += a(L.x0 + c * L.sx - 2.9, 59, 5.8, 6.5, 'border:0.3mm solid #000;font-size:11px;text-align:center;line-height:6.5mm;', stu ? idv[c] : '');
  }
  for (let r = 0; r < 10; r++) h += a(L.x0 - 9, L.y0 + r * L.sy - 2, 5, 4, 'font-size:9px;text-align:center;line-height:4mm;', String(r));
  const idSel = {}; if (stu) idv.split('').forEach((d, c) => { idSel[c + '_' + d] = 1; });
  L.idB.forEach(b => { h += bub(b.x, b.y, idSel[b.c + '_' + b.r]); });
  for (let col = 0; col < L.cols; col++) for (let k = 0; k < L.K; k++) h += a(17 + col * L.cw + 11 + k * 6.4 - 2.2, L.ya - 8, 4.4, 4, 'font-size:9px;text-align:center;font-weight:700;line-height:4mm;', LET[k]);
  for (let q = 0; q < L.Q; q++) h += a(17 + Math.floor(q / OMR_ROWS) * L.cw, L.ya + (q % OMR_ROWS) * L.sa - 2, 9, 4, 'font-size:9px;text-align:left;line-height:4mm;', String(q + 1));
  L.qB.forEach(b => { h += bub(b.x, b.y, false); });
  h += a(35, 272, 140, 8, 'font-size:8px;text-align:center;color:#444;', 'لا تكتب أو ترسم في المربعات السوداء الأربعة ولا في الأطراف');
  return `<div class="pg" style="position:relative;width:210mm;height:297mm;page-break-after:always;overflow:hidden;direction:ltr">${h}</div>`;
}
const OMR_CSS = '@page{size:A4;margin:0}body{margin:0}';
const omrExams = () => live('exams').filter(e => e.kind === 'exam').sort((a, b) => (b.date || '').localeCompare(a.date || ''));
const OM = { sel: '', results: [] };

function omrScreen(el) {
  const list = omrExams().filter(e => isAdmin() || seesAll() || myDepts().includes(e.deptId));
  if (!OM.sel || !list.some(e => e.id === OM.sel)) OM.sel = list[0] ? list[0].id : '';
  const ex = get('exams', OM.sel), subs = scopedSubjects();
  el.innerHTML = `<div class="card"><h2>الببل شيت (ورقة الإجابة الآلية)</h2><div class="filters"><select id="omS">${list.map(e => `<option value="${e.id}"${e.id === OM.sel ? ' selected' : ''}>${esc(e.title)} ${e.date ? '· ' + esc(e.date) : ''}</option>`).join('') || '<option value="">— لا توجد امتحانات —</option>'}</select>
   <button class="btn" id="omNew">➕ امتحان جديد</button>${ex ? '<button class="btn ghost" id="omEd">تعديل التصميم</button><button class="btn ghost" id="omKey">مفتاح الإجابة</button><button class="btn ghost" id="omDel">حذف</button>' : ''}</div>
   <p class="muted">صمّم الورقة (عدد الأسئلة والخيارات وخانات الرقم الجامعي)، اطبعها فارغة أو مطبوعاً عليها اسم كل طالب ورقمه مظلَّلاً، ثم صحّحها بتصويرها بالكاميرا أو برفع صور السكانر. ${ex ? 'المحدد: ' + ex.qn + ' سؤال × ' + ex.choices + ' خيارات · ' + ex.idDigits + ' خانات رقم.' : ''}</p></div>
  ${ex ? `<div class="card"><h3>الطباعة</h3><div class="row"><label class="f">عدد النسخ الفارغة<input type="number" id="omN" value="30" min="1" max="500" style="width:90px"></label><button class="btn" id="omPB">طباعة نسخ فارغة</button>
    <select id="omSt"><option value="">مرحلة (للطباعة باسم الطالب)</option>${[1, 2, 3, 4].map(n => `<option value="${n}">المرحلة ${STAGE[n]}</option>`).join('')}</select><button class="btn ghost" id="omPS">طباعة لكل طالب (رقمه مظلَّل مسبقاً)</button></div></div>
   <div class="card"><h3>التصحيح</h3><div class="row"><label class="btn ghost" style="cursor:pointer">📁 رفع صور/سكانر<input type="file" id="omF" accept="image/*" multiple hidden></label><label class="btn ghost" style="cursor:pointer">📷 تصوير بالكاميرا<input type="file" id="omC" accept="image/*" capture="environment" hidden></label><button class="btn" id="omW">🖨 ربط مجلد السكانر (تصحيح تلقائي)</button><span class="muted" id="omWs"></span>${ex.key && ex.key.length ? '' : '<span class="muted">حدّد مفتاح الإجابة أولاً</span>'}</div>
    <p class="muted">السكانر المربوط بالحاسبة: اضبط برنامج السكانر ليحفظ الصور (JPG أو PNG) في مجلد، ثم اضغط «ربط مجلد السكانر» واختر ذلك المجلد؛ كل ورقة تُمسح تُصحَّح تلقائياً فور ظهورها (يلزم Chrome أو Edge على الحاسبة). ضع الورقة كاملة داخل الصورة مع ظهور المربعات السوداء الأربعة في الزوايا. الصور فقط (JPG/PNG)؛ حوّل PDF إلى صور من السكانر.</p><div id="omR"></div></div>` : ''}`;
  $('#omS').onchange = e => { OM.sel = e.target.value; OM.results = []; omrScreen(el); };
  const subName = id => (get('subjects', id) || {}).name || '';
  const form = rec => openForm({
    title: rec ? 'تعديل تصميم الورقة' : 'امتحان / ورقة إجابة جديدة', values: rec || { qn: 40, choices: 4, idDigits: 8, mark: 1, penalty: 0 },
    fields: [{ key: 'title', label: 'عنوان الامتحان', required: true }, { key: 'subjectId', label: 'المادة', type: 'select', options: subs.map(s => [s.id, s.name + ' — ' + deptName(s.deptId) + ' — م' + s.stage]) },
      { key: 'date', label: 'التاريخ', type: 'date' }, { key: 'qn', label: 'عدد الأسئلة (حتى ' + OMR_MAXQ + ')', type: 'number', required: true }, { key: 'choices', label: 'عدد الخيارات (2 إلى 5: A-E)', type: 'number', required: true },
      { key: 'idDigits', label: 'عدد خانات الرقم الجامعي (4 إلى 12)', type: 'number', required: true }, { key: 'mark', label: 'درجة كل سؤال', type: 'number' }, { key: 'penalty', label: 'خصم الإجابة الخاطئة (0 = بلا خصم)', type: 'number' },
      { key: 'instructions', label: 'تعليمات تظهر على الورقة (اختياري)', type: 'textarea' }],
    onSave: async v => {
      if (v.qn < 1 || v.qn > OMR_MAXQ) throw new Error('الأسئلة من 1 إلى ' + OMR_MAXQ); if (v.choices < 2 || v.choices > 5) throw new Error('الخيارات من 2 إلى 5'); if (v.idDigits < 4 || v.idDigits > 12) throw new Error('خانات الرقم من 4 إلى 12');
      const sb = get('subjects', v.subjectId), dept = sb ? sb.deptId : (rec ? rec.deptId : (myDepts()[0] || ''));
      if (!dept) throw new Error('اختر المادة لتحديد القسم');
      const o = Object.assign(rec ? Object.assign({}, rec) : { id: uid('ex'), deleted: false, kind: 'exam', key: [] }, v, { deptId: dept, subjectName: sb ? sb.name : '', qn: +v.qn, choices: +v.choices, idDigits: +v.idDigits, mark: Number(v.mark) || 1, penalty: Number(v.penalty) || 0 });
      o.key = (o.key || []).slice(0, o.qn); await saveRec('exams', o); OM.sel = o.id; omrScreen(el);
    }
  });
  $('#omNew').onclick = () => form(null); if ($('#omEd')) $('#omEd').onclick = () => form(ex);
  if ($('#omDel')) $('#omDel').onclick = async () => { if (confirm('حذف هذا الامتحان؟')) { await saveRec('exams', Object.assign({}, ex, { deleted: true })); OM.sel = ''; omrScreen(el); } };
  if (!ex) return;
  $('#omKey').onclick = () => {
    const key = (ex.key || []).slice(); const K = +ex.choices;
    showModal('مفتاح الإجابة', `<p class="muted">اضغط على الحرف الصحيح لكل سؤال (يمكن تحديد أكثر من حرف إذا قُبلت أكثر من إجابة).</p><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px;max-height:55vh;overflow:auto">${Array.from({ length: ex.qn }, (_, q) => `<div style="display:flex;gap:3px;align-items:center"><b style="width:24px">${q + 1}</b>${Array.from({ length: K }, (_, k) => `<button class="btn sm ${String(key[q] || '').includes(LET[k]) ? '' : 'ghost'}" data-q="${q}" data-k="${LET[k]}" style="padding:2px 7px">${LET[k]}</button>`).join('')}</div>`).join('')}</div><div class="row end"><button class="btn ghost" id="kScan">قراءة المفتاح من ورقة مظلَّلة</button><button class="btn ghost" data-close>إلغاء</button><button class="btn" id="kSave">حفظ</button></div><input type="file" id="kF" accept="image/*" hidden>`, true);
    document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const q = +b.dataset.q, k = b.dataset.k; let s = String(key[q] || ''); s = s.includes(k) ? s.replace(k, '') : (s + k).split('').sort().join(''); key[q] = s; b.classList.toggle('ghost', !s.includes(k)); });
    $('#kScan').onclick = () => $('#kF').click();
    $('#kF').onchange = async e => { try { const r = await omrReadFile(e.target.files[0], ex); r.answers.forEach((a, q) => { if (a && a !== '*') key[q] = a; }); document.querySelectorAll('[data-q]').forEach(b => b.classList.toggle('ghost', !String(key[+b.dataset.q] || '').includes(b.dataset.k))); toast('قُرئ المفتاح'); } catch (x) { toast(x.message, true); } };
    $('#kSave').onclick = async () => { await saveRec('exams', Object.assign({}, ex, { key })); closeModal(); omrScreen(el); };
  };
  $('#omPB').onclick = () => { const n = Math.max(1, Math.min(500, +$('#omN').value || 1)); printHtml(ex.title, Array.from({ length: n }, () => omrSheetHtml(ex, null)).join(''), OMR_CSS); };
  $('#omPS').onclick = () => {
    const stg = $('#omSt').value, sb = get('subjects', ex.subjectId);
    const st = live('students').filter(x => x.studentNo && (!sb || x.deptId === sb.deptId) && (!stg || String(x.stage) === stg) && (isAdmin() || seesAll() || myDepts().includes(x.deptId))).sort(byName);
    if (!st.length) return toast('لا يوجد طلبة (يلزم رقم جامعي)', true); if (st.length > 400 && !confirm('سيُطبع ' + st.length + ' ورقة. متابعة؟')) return;
    printHtml(ex.title, st.map(x => omrSheetHtml(ex, x)).join(''), OMR_CSS);
  };
  const run = async files => {
    if (!(ex.key || []).some(Boolean)) return toast('حدّد مفتاح الإجابة أولاً', true);
    OM.results = OM.results || []; const box = $('#omR'); box.innerHTML = '<p class="muted">جارٍ التصحيح…</p>';
    for (const f of files) { try { const r = await omrReadFile(f, ex); OM.results.push(Object.assign(omrScore(ex, r), { file: f.name, id: r.id, note: '' })); } catch (e) { OM.results.push({ file: f.name, error: e.message, id: '', note: '' }); } }
    showResults(); 
  };
  if ($('#omW')) $('#omW').onclick = async () => {
    if (OM.watching) { OM.watching = false; $('#omW').textContent = '🖨 ربط مجلد السكانر (تصحيح تلقائي)'; $('#omWs').textContent = 'أُوقف الربط'; return; }
    if (!window.showDirectoryPicker) return toast('المتصفح لا يدعم ربط المجلد. استعمل Chrome أو Edge على الحاسبة، أو ارفع الصور يدوياً', true);
    if (!(ex.key || []).some(Boolean)) return toast('حدّد مفتاح الإجابة أولاً', true);
    let dir; try { dir = await window.showDirectoryPicker({ mode: 'read' }); } catch (e) { return; }
    const seen = new Set(), isImg = n => /\.(jpe?g|png|bmp|webp)$/i.test(n), key = f => f.name + '|' + f.lastModified + '|' + f.size;
    const all = confirm('تصحيح الصور الموجودة حالياً في المجلد أيضاً؟\nموافق = نعم، إلغاء = الصور الجديدة فقط');
    if (!all) for await (const [n, h] of dir.entries()) if (h.kind === 'file' && isImg(n)) seen.add(key(await h.getFile()));
    OM.watching = true; $('#omW').textContent = '⏹ إيقاف الربط'; let n = 0;
    while (OM.watching && document.body.contains($('#omW'))) {
      try {
        const fresh = []; for await (const [nm, h] of dir.entries()) { if (h.kind !== 'file') continue; if (!isImg(nm)) { if (/\.tiff?$/i.test(nm) && !seen.has('t' + nm)) { seen.add('t' + nm); toast('ملف TIFF لا يُقرأ: اضبط السكانر على JPG أو PNG', true); } continue; } const f = await h.getFile(); if (!seen.has(key(f)) && Date.now() - f.lastModified > 1200) { seen.add(key(f)); fresh.push(f); } }
        fresh.sort((a, b) => a.lastModified - b.lastModified);
        if (fresh.length) { await run(fresh); n += fresh.length; }
        const s = $('#omWs'); if (s) s.textContent = 'الربط يعمل — صُحّحت ' + n + ' ورقة';
      } catch (e) { const s = $('#omWs'); if (s) s.textContent = 'خطأ في قراءة المجلد: ' + e.message; }
      await new Promise(r => setTimeout(r, 2000));
    }
    OM.watching = false;
  };
  $('#omF').onchange = e => run([...e.target.files]); $('#omC').onchange = e => run([...e.target.files]);
  const stuOfId = id => { const t = String(id || '').replace(/^0+/, ''); return t ? live('students').find(s => String(s.studentNo || '').replace(/\D/g, '').replace(/^0+/, '') === t) : null; };
  const showResults = () => {
    const R = OM.results, box = $('#omR'); if (!R.length) { box.innerHTML = ''; return; }
    const sch = ex.subjectId ? schemeOf(ex.subjectId) : null;
    box.innerHTML = `<div class="tblwrap"><table><thead><tr><th>#</th><th>الملف</th><th>الرقم المقروء</th><th>الطالب</th><th>الدرجة</th><th>صح</th><th>خطأ</th><th>فارغ</th><th>مزدوج</th><th>ملاحظات</th></tr></thead><tbody>${R.map((r, i) => { const s = stuOfId(r.id); return r.error ? `<tr><td>${i + 1}</td><td>${esc(r.file)}</td><td colspan="8" style="color:#dc2626">${esc(r.error)}</td></tr>` : `<tr><td>${i + 1}</td><td>${esc(r.file)}</td><td><input data-i="${i}" value="${esc(r.id)}" dir="ltr" style="width:110px"></td><td>${s ? esc(s.name) : '<span style="color:#dc2626">غير معروف</span>'}</td><td><b>${+r.score.toFixed(2)}</b> / ${r.total}</td><td>${r.right}</td><td>${r.wrong}</td><td>${r.blank}</td><td>${r.multi}</td><td><input data-nt="${i}" value="${esc(r.note || '')}" style="width:120px"></td></tr>`; }).join('')}</tbody></table></div>
     <div class="row"><button class="btn ghost" id="orX">CSV</button><button class="btn ghost" id="orP">طباعة</button>${sch ? `<select id="orC">${(sch.comps || []).map(c => `<option value="${c.k}">${esc(c.name)} (${c.max})</option>`).join('')}</select><button class="btn" id="orG">حفظ في كشف الدرجات</button>` : '<span class="muted">اربط الامتحان بمادة لحفظ الدرجات في الكشف</span>'}<button class="btn ghost" id="orC0">مسح النتائج</button></div>`;
    box.querySelectorAll('[data-i]').forEach(i => i.onchange = () => { R[+i.dataset.i].id = i.value.trim(); showResults(); });
    box.querySelectorAll('[data-nt]').forEach(i => i.onchange = () => { R[+i.dataset.nt].note = i.value; });
    const rows = () => R.filter(r => !r.error).map(r => { const s = stuOfId(r.id); return [r.id, s ? s.name : '', r.score, r.total, r.right, r.wrong, r.blank, r.multi, r.note || '']; });
    const H = ['الرقم', 'الطالب', 'الدرجة', 'من', 'صح', 'خطأ', 'فارغ', 'مزدوج', 'ملاحظات'];
    $('#orX').onclick = () => downloadCsv('نتائج-' + ex.title + '.csv', [H].concat(rows()));
    $('#orP').onclick = () => printHtml('نتائج', `${formHead('نتائج ' + ex.title, ex.subjectName)}<table><tr>${H.map(h => '<th>' + h + '</th>').join('')}</tr>${rows().map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('')}</table>`);
    $('#orC0').onclick = () => { OM.results = []; showResults(); };
    if ($('#orG')) $('#orG').onclick = async () => {
      try {
        const k = $('#orC').value, comp = sch.comps.find(c => c.k === k), sb = get('subjects', ex.subjectId); let n = 0, miss = 0; const out = [];
        for (const r of R) { if (r.error) continue; const s = stuOfId(r.id); if (!s) { miss++; continue; } const old = gradeOf(sb.id, s.id) || {}; const v = Math.round(r.score / (r.total || 1) * comp.max * 100) / 100; out.push(Object.assign({ deleted: false }, old, { id: sb.id + '_' + s.id, subjectId: sb.id, studentId: s.id, deptId: sb.deptId, vals: Object.assign({}, old.vals || {}, { [k]: Math.max(0, v) }), note: r.note || old.note || '' })); n++; }
        if (!get('exams', sch.id)) await saveRec('exams', Object.assign({}, sch, { deptId: sb.deptId, deleted: false }));
        await saveRecs('grades', out); toast('حُفظت ' + n + ' درجة' + (miss ? ' · ' + miss + ' بلا طالب مطابق' : ''));
      } catch (e) { toast(e.message, true); }
    };
  };
  showResults();
}
function omrScore(ex, r) {
  const key = ex.key || [], mk = Number(ex.mark) || 1, pen = Number(ex.penalty) || 0; let right = 0, wrong = 0, blank = 0, multi = 0, score = 0, total = 0;
  for (let q = 0; q < ex.qn; q++) { const kq = String(key[q] || ''); if (!kq) continue; total += mk; const a = r.answers[q]; if (a === '*') { multi++; continue; } if (!a) { blank++; continue; } if (kq.includes(a)) { right++; score += mk; } else { wrong++; score -= pen; } }
  return { right, wrong, blank, multi, score: Math.max(0, score), total };
}

/* ---- قراءة الصورة ---- */
async function omrReadFile(file, ex) {
  if (!file) throw new Error('لا يوجد ملف');
  const bmp = await createImageBitmap(file); let w = bmp.width, h = bmp.height; const cv = document.createElement('canvas');
  if (w > h) { cv.width = h; cv.height = w; const c = cv.getContext('2d'); c.translate(h, 0); c.rotate(Math.PI / 2); c.drawImage(bmp, 0, 0); [w, h] = [h, w]; } else { cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0); }
  const sc = Math.min(1, 1700 / w), c2 = document.createElement('canvas'); c2.width = Math.round(w * sc); c2.height = Math.round(h * sc); c2.getContext('2d').drawImage(cv, 0, 0, c2.width, c2.height);
  return omrReadCanvas(c2, ex);
}
function omrReadCanvas(cv, ex) {
  let r = null, err = '';
  try { r = omrReadOnce(cv, ex); } catch (e) { err = e.message; }
  if (!r || r.id.includes('?')) {
    const c3 = document.createElement('canvas'); c3.width = cv.width; c3.height = cv.height; const g = c3.getContext('2d'); g.translate(cv.width, cv.height); g.rotate(Math.PI); g.drawImage(cv, 0, 0);
    try { const r2 = omrReadOnce(c3, ex); if (!r || r2.id.split('?').length < r.id.split('?').length) r = r2; } catch (e) { err = err || e.message; }
  }
  if (!r) throw new Error(err || 'تعذّرت قراءة الورقة');
  return r;
}
function omrHomography(src, dst) {
  const A = [], B = [];
  for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v); }
  const n = 8; for (let i = 0; i < n; i++) A[i].push(B[i]);
  for (let i = 0; i < n; i++) { let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r; [A[i], A[m]] = [A[m], A[i]]; if (Math.abs(A[i][i]) < 1e-9) throw new Error('علامات الزوايا غير صالحة'); for (let r = 0; r < n; r++) { if (r === i) continue; const f = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; } }
  return A.map((row, i) => row[n] / row[i]);
}
function omrReadOnce(cv, ex) {
  const W = cv.width, H = cv.height, ctx = cv.getContext('2d'), data = ctx.getImageData(0, 0, W, H).data, gray = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) gray[j] = (data[i] * 299 + data[i + 1] * 587 + data[i + 2] * 114) / 1000;
  const hist = new Uint32Array(256); for (let i = 0; i < gray.length; i += 7) hist[gray[i]]++;
  let tot = 0; hist.forEach(v => tot += v); let acc = 0, med = 255; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= tot / 2) { med = i; break; } }
  const thr = Math.min(0.66 * med, 150);
  // علامات الزوايا: مركز البكسلات الداكنة في صندوق كل زاوية
  const bw = Math.round(W * 28 / 210), bh = Math.round(H * 24 / 297), boxes = [[0, 0], [W - bw, 0], [0, H - bh], [W - bw, H - bh]], pts = [];
  for (const [bx, by] of boxes) { let n = 0, sx = 0, sy = 0; for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) if (gray[y * W + x] < thr * 0.8) { n++; sx += x; sy += y; } if (n < W * H * 0.00004) throw new Error('لم تظهر علامات الزوايا السوداء (تأكد أن الورقة كاملة داخل الصورة)'); pts.push([sx / n, sy / n]); }
  const hm = omrHomography(OMR_MK, pts), map = (x, y) => { const d = hm[6] * x + hm[7] * y + 1; return [(hm[0] * x + hm[1] * y + hm[2]) / d, (hm[3] * x + hm[4] * y + hm[5]) / d]; };
  const sPx = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) / (OMR_MK[1][0] - OMR_MK[0][0]), rad = 1.55 * sPx;
  const ratio = (mx, my) => { const [cx, cy] = map(mx, my); let n = 0, d = 0; const r2 = rad * rad; for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r2) continue; n++; if (gray[y * W + x] < thr) d++; } return n ? d / n : 0; };
  const L = omrLayout(ex), T = 0.45;
  let id = ''; for (let c = 0; c < L.D; c++) { const rs = []; for (let r = 0; r < 10; r++) rs.push(ratio(L.x0 + c * L.sx, L.y0 + r * L.sy)); const mx = Math.max(...rs), idx = rs.indexOf(mx), cnt = rs.filter(v => v > T).length; id += (mx > T && cnt === 1) ? String(idx) : '?'; }
  const answers = []; for (let q = 0; q < L.Q; q++) { const bs = L.qB.filter(b => b.q === q), rs = bs.map(b => ratio(b.x, b.y)), on = rs.map((v, k) => v > T ? LET[k] : '').filter(Boolean); answers.push(on.length === 0 ? '' : on.length === 1 ? on[0] : '*'); }
  return { id, answers };
}
