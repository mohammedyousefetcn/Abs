'use strict';
/* v1.6: القاعات، الجدول الأسبوعي، حضور الكوادر، الطلبات، الأعطال، التنبيهات (واتساب) */
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAY_ORDER = [6, 0, 1, 2, 3, 4, 5];
const RKIND = { leave: 'إجازة', compensate: 'تعويض محاضرة', other: 'طلب آخر' };
const RSTAT = { pending: ['قيد الانتظار', 'warn'], approved: ['موافَق عليه', 'ok'], rejected: ['مرفوض', 'bad'] };
const TSTAT = { open: ['مفتوح', 'bad'], progress: ['قيد المعالجة', 'warn'], done: ['تم الحل', 'ok'] };
const FLAGN = { code: 'رمز غير صحيح', nogeo: 'بلا موقع', far: 'خارج النطاق', nodevice: 'جهاز غير معروف', device: 'جهاز مختلف' };
const myTid = () => myTIds()[0] || '';
const myDeptId = () => { const u = me(); if (u.deptId) return u.deptId; const t = get('teachers', myTid()); return t ? t.deptId : ''; };
const dowOf = d => new Date(d + 'T00:00:00').getDay();
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const nowHM = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const roomName = id => (get('rooms', id) || {}).name || '—';
const slotTeachers = sl => [slotTeacher(sl)].concat(sl.teacherIds || []).filter(Boolean);
const slotTeacher = sl => sl.teacherId || (() => { const s = get('subjects', sl.subjectId); return s ? staffOf(s, sl.type)[0] || '' : ''; })();
const slotText = sl => `${subjectName(sl.subjectId)} (${TYPE[sl.type] || ''}${sl.section ? ' · شعبة ' + sl.section : ''}${sl.stage ? ' · م' + sl.stage : ''})`;
const hm = t => String(t || '').slice(0, 5);
const overlap = (a, b) => a.start < b.end && b.start < a.end;
const ckCfg = () => Object.assign({ enabled: false }, get('settings', 'checkin') || {});
const waTo = (phone, msg) => { let p = String(phone || '').replace(/\D/g, ''); if (!p) return ''; if (p.startsWith('964')) { } else if (p.startsWith('0')) p = '964' + p.slice(1); else p = '964' + p; return 'https://wa.me/' + p + '?text=' + encodeURIComponent(msg); };
const waBtn = (phone, msg, label) => { const u = waTo(phone, msg); return u ? `<a class="btn ghost" target="_blank" rel="noopener" href="${esc(u)}">${label || 'واتساب'}</a>` : '<span class="muted">لا رقم هاتف</span>'; };

function slotConflicts(sl, ignoreId) {
  const out = [], dow = sl.date ? dowOf(sl.date) : Number(sl.day), tch = slotTeacher(sl);
  live('slots').forEach(o => {
    if (o.id === sl.id || o.id === ignoreId) return;
    const od = o.date ? dowOf(o.date) : Number(o.day);
    if (od !== dow || (sl.date && o.date && sl.date !== o.date) || !overlap(sl, o)) return;
    if (sl.roomId && o.roomId === sl.roomId) out.push('القاعة «' + roomName(sl.roomId) + '» محجوزة: ' + slotText(o) + ' ' + hm(o.start) + '–' + hm(o.end));
    if (tch && slotTeacher(o) === tch) out.push('التدريسي «' + teacherName(tch) + '» لديه: ' + slotText(o) + ' ' + hm(o.start) + '–' + hm(o.end));
    if (o.deptId === sl.deptId && String(o.stage) === String(sl.stage) && (o.section || '') === (sl.section || '')) out.push('طلبة المرحلة/الشعبة لديهم: ' + slotText(o) + ' ' + hm(o.start) + '–' + hm(o.end));
  });
  return [...new Set(out)];
}
/* ---------- القاعات ---------- */
function roomsScreen(el) {
  const rows = live('rooms').filter(r => isAdmin() || myDepts().includes(r.deptId)).sort(byName);
  el.innerHTML = `<div class="card"><h2>القاعات والمختبرات</h2><div class="row"><button class="btn" id="rmAdd">+ إضافة قاعة / مختبر</button></div></div>
  <div class="card" style="padding:0"><div class="tblwrap"><table><thead><tr><th>الاسم</th><th>النوع</th><th>السعة</th><th>القسم</th><th>ملاحظات</th><th></th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.type === 'lab' ? 'مختبر' : 'قاعة'}</td><td>${esc(r.capacity || '')}</td><td>${esc(deptName(r.deptId))}</td><td>${esc(r.notes || '')}</td><td><button class="btn ghost" data-e="${r.id}">تعديل</button> <button class="btn ghost" data-d="${r.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا توجد قاعات</td></tr>'}</tbody></table></div></div>`;
  const form = rec => openForm({
    title: rec ? 'تعديل قاعة' : 'إضافة قاعة', values: rec || {},
    fields: [{ key: 'name', label: 'الاسم أو الرقم', required: true }, { key: 'type', label: 'النوع', type: 'select', blank: false, def: 'hall', options: [['hall', 'قاعة'], ['lab', 'مختبر']] }, { key: 'capacity', label: 'السعة (عدد المقاعد)', type: 'number' }, ...deptField(), { key: 'notes', label: 'ملاحظات (الأجهزة، الموقع…)', type: 'textarea' }],
    onSave: async v => { const o = Object.assign(rec ? Object.assign({}, rec) : { id: uid('r'), deleted: false }, v); if (!o.deptId) o.deptId = me().deptId; if (!o.name) throw new Error('الاسم مطلوب'); await saveRec('rooms', o); toast('تم الحفظ'); roomsScreen(el); }
  });
  $('#rmAdd').onclick = () => form(null);
  el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => form(get('rooms', b.dataset.e)));
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { const r = get('rooms', b.dataset.d); if (live('slots').some(s => s.roomId === r.id) && !confirm('القاعة مستخدمة في الجدول. حذفها؟')) return; if (!confirm('حذف ' + r.name + '؟')) return; try { await saveRec('rooms', Object.assign({}, r, { deleted: true })); roomsScreen(el); } catch (e) { toast(e.message, true); } });
}
/* ---------- الجدول الأسبوعي ---------- */
const TV = { dept: '', stage: '', teacher: '', room: '', q: '' };
function timetableScreen(el) {
  const slots = live('slots').filter(s => (isAdmin() || seesAll() || myDepts().includes(s.deptId)) && (!TV.dept || s.deptId === TV.dept) && (!TV.stage || String(s.stage) === TV.stage) && (!TV.teacher || slotTeacher(s) === TV.teacher) && (!TV.room || s.roomId === TV.room));
  const canEdit = can('manageSchedule');
  const confl = new Set(); slots.forEach(s => { if (slotConflicts(s).length) confl.add(s.id); });
  const tchOpts = live('teachers').filter(t => seesAll() || myDepts().includes(t.deptId)).sort(byName);
  el.innerHTML = `<div class="card"><h2>الجدول الأسبوعي</h2><p class="muted">المحاضرات المتكررة أسبوعياً، ويمكن إضافة محاضرة تعويضية بتاريخ محدد. يُكشف التعارض تلقائياً (قاعة، تدريسي، مرحلة/شعبة).${confl.size ? ' <b style="color:#dc2626">يوجد ' + confl.size + ' محاضرة متعارضة.</b>' : ''}</p>
   <div class="filters">${seesAll() || myDepts().length > 1 ? `<select id="tvD"><option value="">كل الأقسام</option>${live('departments').filter(d => seesAll() || myDepts().includes(d.id)).sort(byName).map(d => `<option value="${d.id}"${d.id === TV.dept ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>` : ''}
   <select id="tvS"><option value="">كل المراحل</option>${[1, 2, 3, 4].map(n => `<option value="${n}"${String(n) === TV.stage ? ' selected' : ''}>المرحلة ${STAGE[n]}</option>`).join('')}</select>
   <select id="tvT"><option value="">كل التدريسيين</option>${tchOpts.map(t => `<option value="${t.id}"${t.id === TV.teacher ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
   <select id="tvR"><option value="">كل القاعات</option>${live('rooms').sort(byName).map(r => `<option value="${r.id}"${r.id === TV.room ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
   ${canEdit ? '<button class="btn" id="tvAdd">+ إضافة محاضرة</button>' : ''}<button class="btn ghost" id="tvP">طباعة</button>${can('exportData') ? '<button class="btn ghost" id="tvX">تصدير CSV</button>' : ''}</div></div>
  ${DAY_ORDER.map(d => { const ds = slots.filter(s => (s.date ? dowOf(s.date) : Number(s.day)) === d).sort((a, b) => a.start.localeCompare(b.start)); return ds.length ? `<div class="card"><h2 style="font-size:1.1rem">${DAYS[d]}</h2><div class="tblwrap"><table><thead><tr><th>الوقت</th><th>المادة</th><th>التدريسي</th><th>القاعة</th><th></th></tr></thead><tbody>${ds.map(s => `<tr${confl.has(s.id) ? ' style="background:#fef2f2"' : ''}><td><span dir="ltr">${hm(s.start)}–${hm(s.end)}</span>${s.date ? '<br><small class="muted">تعويضية ' + esc(s.date) + '</small>' : ''}</td><td>${esc(slotText(s))}</td><td>${esc(slotTeachers(s).map(teacherName).join('، '))}</td><td>${esc(roomName(s.roomId))}</td><td>${confl.has(s.id) ? '<span class="badge bad">تعارض</span> ' : ''}${canEdit ? `<button class="btn ghost" data-e="${s.id}">تعديل</button> <button class="btn ghost" data-d="${s.id}">حذف</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''; }).join('') || '<div class="card empty">لا توجد محاضرات في الجدول</div>'}`;
  const rr = () => timetableScreen(el);
  if ($('#tvD')) $('#tvD').onchange = e => { TV.dept = e.target.value; rr(); };
  $('#tvS').onchange = e => { TV.stage = e.target.value; rr(); }; $('#tvT').onchange = e => { TV.teacher = e.target.value; rr(); }; $('#tvR').onchange = e => { TV.room = e.target.value; rr(); };
  const subs = () => live('subjects').filter(s => isAdmin() || myDepts().includes(s.deptId)).sort(byName);
  const form = rec => openForm({
    title: rec ? 'تعديل محاضرة' : 'إضافة محاضرة', values: rec ? Object.assign({}, rec, { day: String(rec.day) }) : { day: '0', start: '08:30', end: '10:00' },
    fields: [{ key: 'subjectId', label: 'المادة', type: 'select', required: true, blank: false, options: subs().map(s => [s.id, s.name + ' — ' + deptName(s.deptId) + ' — م' + s.stage]) },
      { key: 'type', label: 'النوع', type: 'select', blank: false, options: Object.entries(TYPE) }, { key: 'section', label: 'الشعبة (اتركها فارغة إن لم توجد)' },
      { key: 'day', label: 'اليوم', type: 'select', blank: false, options: DAY_ORDER.map(d => [String(d), DAYS[d]]) }, { key: 'start', label: 'من', type: 'time', required: true }, { key: 'end', label: 'إلى', type: 'time', required: true },
      { key: 'roomId', label: 'القاعة / المختبر', type: 'select', options: live('rooms').sort(byName).map(r => [r.id, r.name]) },
      { key: 'teacherId', label: 'التدريسي (اتركه فارغاً لاعتماد تدريسي المادة)', type: 'select', options: live('teachers').filter(t => isAdmin() || myDepts().includes(t.deptId)).sort(byName).map(t => [t.id, t.name]) },
      { key: 'teacherIds', label: 'كادر إضافي يحضر المحاضرة نفسها (اختياري، مثل المشاركة في العملي)', type: 'checks', options: live('teachers').filter(t => isAdmin() || myDepts().includes(t.deptId)).sort(byName).map(t => [t.id, t.name]) },
      { key: 'date', label: 'تاريخ محدد (لمحاضرة تعويضية لمرة واحدة فقط، وإلا اتركه فارغاً)', type: 'date' }],
    onSave: async v => {
      const sb = get('subjects', v.subjectId); if (!sb) throw new Error('اختر المادة');
      const o = Object.assign(rec ? Object.assign({}, rec) : { id: uid('sl'), deleted: false }, v, { deptId: sb.deptId, stage: sb.stage, day: Number(v.day) });
      if (o.date) o.day = dowOf(o.date);
      if (o.end <= o.start) throw new Error('وقت النهاية يجب أن يكون بعد البداية');
      const c = slotConflicts(o);
      if (c.length && !confirm('يوجد تعارض:\n- ' + c.join('\n- ') + '\n\nحفظ رغم ذلك؟')) return false;
      await saveRec('slots', o); toast('تم الحفظ'); rr();
    }
  });
  if ($('#tvAdd')) $('#tvAdd').onclick = () => form(null);
  el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => form(get('slots', b.dataset.e)));
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { if (!confirm('حذف المحاضرة من الجدول؟')) return; try { await saveRec('slots', Object.assign({}, get('slots', b.dataset.d), { deleted: true })); rr(); } catch (e) { toast(e.message, true); } });
  const flat = slots.slice().sort((a, b) => ((DAY_ORDER.indexOf(a.date ? dowOf(a.date) : +a.day)) - DAY_ORDER.indexOf(b.date ? dowOf(b.date) : +b.day)) || a.start.localeCompare(b.start)).map(s => [DAYS[s.date ? dowOf(s.date) : s.day], hm(s.start) + '–' + hm(s.end), subjectName(s.subjectId), TYPE[s.type] || '', s.section || '', STAGE[s.stage] || '', teacherName(slotTeacher(s)), roomName(s.roomId), s.date || '']);
  const H = ['اليوم', 'الوقت', 'المادة', 'النوع', 'الشعبة', 'المرحلة', 'التدريسي', 'القاعة', 'تاريخ (تعويضية)'];
  $('#tvP').onclick = () => printHtml('الجدول الأسبوعي', `<h2>الجدول الأسبوعي</h2><table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr>${H.map(h => '<th>' + h + '</th>').join('')}</tr>${flat.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('')}</table>`);
  if ($('#tvX')) $('#tvX').onclick = () => downloadCsv('الجدول-' + today() + '.csv', [H].concat(flat));
}
/* ---------- جدولي وحضوري ---------- */
const devId = () => { try { let d = localStorage.getItem('abs_dev'); if (!d) { d = 'd' + Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('abs_dev', d); } return d; } catch (e) { return ''; } };
function leaveOn(tid, d) { return live('requests').some(r => r.kind === 'leave' && r.status === 'approved' && r.teacherId === tid && r.from <= d && d <= r.to); }
function sessionFor(sl, d) { return live('sessions').some(x => x.subjectId === sl.subjectId && (x.type || 'theory') === sl.type && x.date === d && (!sl.section || !x.section || x.section === sl.section)); }
function occurrences(from, to, tids) {
  const out = []; if (from > to) return out;
  for (let d = from, n = 0; d <= to && n < 400; d = addDays(d, 1), n++) {
    const w = dowOf(d);
    live('slots').forEach(sl => { if ((sl.date ? sl.date === d : Number(sl.day) === w) && (!tids || slotTeachers(sl).some(x => tids.includes(x)))) out.push({ sl, d }); });
  }
  return out;
}
function missedList(from, to, tids) {
  const t = today(), n = nowHM();
  return occurrences(from, to > t ? t : to, tids).filter(({ sl, d }) => (d < t || sl.end < n) && !leaveOn(slotTeacher(sl), d) && !sessionFor(sl, d)).sort((a, b) => b.d.localeCompare(a.d));
}
const myCheckins = () => live('checkins').filter(c => c.userId === me().id).sort((a, b) => b.at - a.at);
function mySchedScreen(el) {
  const cfg = ckCfg(), t = today(), tid = [myTid()].filter(Boolean);
  const todays = occurrences(t, t, tid.length ? tid : ['—']).sort((a, b) => a.sl.start.localeCompare(b.sl.start));
  const missed = tid.length ? missedList(addDays(t, -14), t, tid) : [];
  const ck = myCheckins(), last = ck[0], inToday = ck.filter(c => c.date === t);
  el.innerHTML = `${cfg.enabled ? `<div class="card"><h2>تسجيل حضوري</h2>
   <p class="muted">${last ? 'آخر عملية: ' + (last.kind === 'out' ? 'انصراف' : 'حضور') + ' ' + esc(last.date) + ' ' + esc(last.time) + (last.confirmed ? '' : ' — <b style="color:#d97706">غير مؤكد (' + (last.flags || []).map(f => FLAGN[f] || f).join('، ') + ')</b>') : 'لم تسجّل بعد.'}</p>
   ${cfg.requireCode ? '<label class="f">الرمز المعروض على شاشة الكلية<input id="ckCode" maxlength="40" placeholder="000000" dir="ltr" autocomplete="off"></label><button type="button" class="btn ghost" id="ckScan">📷 مسح QR القاعة</button>' : ''}
   <div class="row"><button class="btn" id="ckIn">تسجيل حضور</button><button class="btn ghost" id="ckOut">تسجيل انصراف</button></div>
   <p class="muted">${cfg.requireGeo ? 'سيُطلب إذن الموقع لإثبات وجودك في الكلية. ' : ''}${cfg.block ? 'يُرفض التسجيل عند فشل أي شرط.' : 'عند فشل شرط يُقبل التسجيل لكن بعلامة «غير مؤكد» ترى الإدارة.'}</p>
   ${inToday.length ? '<div class="muted">اليوم: ' + inToday.map(c => (c.kind === 'out' ? 'انصراف ' : 'حضور ') + esc(c.time)).join(' · ') + '</div>' : ''}</div>` : ''}
  <div class="card"><h2>محاضراتي اليوم</h2>${todays.length ? `<div class="tblwrap"><table><thead><tr><th>الوقت</th><th>المادة</th><th>القاعة</th><th>الحالة</th></tr></thead><tbody>${todays.map(({ sl, d }) => { const done = sessionFor(sl, d), late = sl.end < nowHM(); return `<tr><td><span dir="ltr">${hm(sl.start)}–${hm(sl.end)}</span></td><td>${esc(slotText(sl))}</td><td>${esc(roomName(sl.roomId))}</td><td>${done ? '<span class="badge ok">سُجّلت</span>' : late ? '<span class="badge bad">لم تُسجَّل</span>' : '<span class="badge">قادمة</span>'}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">لا محاضرات اليوم</div>'}</div>
  ${missed.length ? `<div class="card"><h2>محاضرات لم تُسجَّل (آخر 14 يوماً)</h2><div class="tblwrap"><table><tbody>${missed.map(({ sl, d }) => `<tr><td>${esc(d)}</td><td>${DAYS[dowOf(d)]}</td><td>${esc(slotText(sl))}</td><td>${hm(sl.start)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  <div class="card"><h2>جدولي الأسبوعي</h2><div class="tblwrap"><table><tbody>${DAY_ORDER.map(dw => live('slots').filter(s => !s.date && Number(s.day) === dw && slotTeachers(s).some(x => tid.includes(x))).sort((a, b) => a.start.localeCompare(b.start)).map(s => `<tr><td>${DAYS[dw]}</td><td><span dir="ltr">${hm(s.start)}–${hm(s.end)}</span></td><td>${esc(slotText(s))}</td><td>${esc(roomName(s.roomId))}</td></tr>`).join('')).join('') || '<tr><td class="empty">لا يوجد جدول مخصص لك بعد</td></tr>'}</tbody></table></div></div>`;
  const doCk = async kind => {
    const btn = kind === 'in' ? $('#ckIn') : $('#ckOut'); btn.disabled = true;
    try {
      if (!navigator.onLine) throw new Error('يلزم اتصال بالإنترنت');
      let pos = {};
      if (cfg.requireGeo) pos = await new Promise(res => { if (!navigator.geolocation) return res({}); navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res({}), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }); });
      const r = await api('checkin', Object.assign({ kind, code: $('#ckCode') ? $('#ckCode').value : '', deviceId: devId() }, pos));
      if (!r.ok) throw new Error(r.error || 'فشل');
      DB.checkins.set(r.rec.id, r.rec); try { await txMulti(['checkins'], 'readwrite', st => st.checkins.put(r.rec)); } catch (e) { }
      toast(r.rec.confirmed ? 'تم التسجيل ✔' : 'سُجّل لكن «غير مؤكد»: ' + r.flags.map(f => FLAGN[f] || f).join('، ')); mySchedScreen(el);
    } catch (e) { toast(e.message, true); btn.disabled = false; }
  };
  if ($('#ckScan')) $('#ckScan').onclick = () => openScanner({ title: 'مسح QR القاعة', hint: 'وجّه الكاميرا نحو الرمز على شاشة القاعة', onCode: code => { const i = $('#ckCode'); if (i) i.value = code; closeModal(); doCk('in'); return 'stop'; } });
  if ($('#ckIn')) { $('#ckIn').onclick = () => doCk('in'); $('#ckOut').onclick = () => doCk('out'); }
}
/* ---------- شاشة الحضور (الرمز المتغيّر) والإعداد ---------- */
let gateTimer = null;
function gateScreen(el) {
  clearTimeout(gateTimer);
  const cfg = ckCfg(), canCfg = can('manageCheckin');
  el.innerHTML = `<div class="card" style="text-align:center"><h2>شاشة الحضور</h2><p class="muted">افتح هذه الصفحة على شاشة أو جهاز في الكلية. يكتب الكادر الرمز المعروض عند تسجيل الحضور، ويتغيّر الرمز تلقائياً.</p>
   <div id="gCode" style="font-size:4.5rem;font-weight:700;letter-spacing:.25em;direction:ltr;color:#1e3a8a">······</div><div class="muted" id="gTtl"></div></div>
  ${canCfg ? `<div class="card"><h2>إعداد حضور الكوادر</h2><form id="ckF">
   <label class="f chk"><input type="checkbox" name="enabled"${cfg.enabled ? ' checked' : ''}> تفعيل تسجيل حضور الكوادر (يمكن إلغاؤه في أي وقت)</label>
   <label class="f chk"><input type="checkbox" name="requireCode"${cfg.requireCode !== false ? ' checked' : ''}> اشتراط الرمز المتغيّر (يثبت أنه أمام الشاشة في الكلية)</label>
   <label class="f chk"><input type="checkbox" name="allowCode"${cfg.allowCode !== false ? ' checked' : ''}> السماح بتسجيل الحضور بالرمز المتغيّر</label>
   <label class="f chk"><input type="checkbox" name="allowRoomQR"${cfg.allowRoomQR !== false ? ' checked' : ''}> السماح بمسح QR القاعة</label>
   <label class="f chk"><input type="checkbox" name="allowIdScan"${cfg.allowIdScan !== false ? ' checked' : ''}> السماح بمسح الهوية الرقمية للكادر من رئيس القسم/المعاون</label>
   <label class="f chk"><input type="checkbox" name="requireGeo"${cfg.requireGeo ? ' checked' : ''}> اشتراط الموقع الجغرافي ضمن نطاق الكلية</label>
   <div class="row"><label class="f grow">خط العرض<input name="lat" type="number" step="any" value="${cfg.lat || ''}" dir="ltr"></label><label class="f grow">خط الطول<input name="lng" type="number" step="any" value="${cfg.lng || ''}" dir="ltr"></label><label class="f grow">النطاق (متر)<input name="radius" type="number" value="${cfg.radius || 300}"></label></div>
   <div class="row"><button type="button" class="btn ghost" id="ckHere">اعتماد موقعي الحالي مركزاً للكلية</button></div>
   <label class="f chk"><input type="checkbox" name="bindDevice"${cfg.bindDevice ? ' checked' : ''}> ربط كل حساب بجهاز واحد (يُنبَّه عند جهاز مختلف)</label>
   <label class="f chk"><input type="checkbox" name="block"${cfg.block ? ' checked' : ''}> رفض التسجيل عند فشل الشروط (بدل قبوله بعلامة «غير مؤكد»)</label>
   <label class="f">مدة صلاحية الرمز (ثانية)<input name="windowSec" type="number" min="30" max="300" value="${cfg.windowSec || 60}"></label>
   <button class="btn" type="submit">حفظ الإعداد</button></form></div>` : ''}`;
  const tick = async () => {
    if (route !== 'gate' || !document.body.contains(el)) return;
    let wait = 5000;
    try { const r = await api('gate'); if (r.ok) { $('#gCode').textContent = r.code; $('#gTtl').textContent = 'يتغيّر بعد ' + r.ttl + ' ثانية' + (r.enabled ? '' : ' — (التسجيل غير مفعّل)'); wait = Math.max(2000, r.ttl * 1000 + 300); } else $('#gTtl').textContent = r.error; } catch (e) { $('#gTtl').textContent = e.message; }
    gateTimer = setTimeout(tick, wait);
  };
  tick();
  if (canCfg) {
    $('#ckHere').onclick = () => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { $('#ckF [name=lat]').value = p.coords.latitude.toFixed(6); $('#ckF [name=lng]').value = p.coords.longitude.toFixed(6); toast('تم أخذ الموقع، اضغط حفظ'); }, () => toast('تعذّر تحديد الموقع، اسمح للمتصفح به', true), { enableHighAccuracy: true, timeout: 15000 }) : toast('المتصفح لا يدعم الموقع', true);
    $('#ckF').onsubmit = async e => {
      e.preventDefault(); const f = e.target, g = n => f.querySelector('[name=' + n + ']');
      const cfg2 = { enabled: g('enabled').checked, requireCode: g('requireCode').checked, requireGeo: g('requireGeo').checked, lat: +g('lat').value, lng: +g('lng').value, radius: +g('radius').value, bindDevice: g('bindDevice').checked, block: g('block').checked, windowSec: +g('windowSec').value, allowCode: g('allowCode').checked, allowRoomQR: g('allowRoomQR').checked, allowIdScan: g('allowIdScan').checked };
      if (cfg2.requireGeo && (!cfg2.lat || !cfg2.lng)) return toast('حدّد موقع الكلية أولاً', true);
      try { const r = await api('checkinConfig', { cfg: cfg2 }); if (!r.ok) throw new Error(r.error || 'فشل'); DB.settings.set('checkin', r.cfg); try { await txMulti(['settings'], 'readwrite', st => st.settings.put(r.cfg)); } catch (x) { } toast(cfg2.enabled ? 'تم الحفظ — حضور الكوادر مفعّل' : 'تم الحفظ — حضور الكوادر غير مفعّل'); renderShell(); render(); } catch (x) { toast(x.message, true); }
    };
  }
}
/* ---------- حضور الكوادر والمحاضرات الفائتة ---------- */
const SA = { from: '', to: '', teacher: '', role: '', tab: 'miss', flag: '' };
const userTids = u => (u.teacherIds || []).concat(u.teacherId ? [u.teacherId] : []);
const userDept = u => u.deptId || ((get('teachers', userTids(u)[0]) || {}).deptId) || '';
function staffAttScreen(el) {
  if (!SA.from) { SA.from = addDays(today(), -14); SA.to = today(); }
  const allPeople = live('users').filter(u => u.role !== 'admin' && u.role !== 'kiosk' && (seesAll() || !userDept(u) || myDepts().includes(userDept(u)))).sort(byName);
  const tch = allPeople.filter(u => !SA.role || u.role === SA.role), pick = SA.teacher ? tch.filter(u => u.id === SA.teacher) : tch, pids = new Set(pick.map(u => u.id));
  const tids = [].concat(...pick.map(userTids));
  const miss = missedList(SA.from, SA.to, tids);
  const ck = live('checkins').filter(c => c.date >= SA.from && c.date <= SA.to && pids.has(c.userId) && (!SA.flag || (SA.flag === 'bad' ? !c.confirmed : c.confirmed))).sort((a, b) => b.at - a.at);
  el.innerHTML = `<div class="card"><h2>حضور الكوادر والمحاضرات الفائتة</h2><p class="muted">«فائتة» = محاضرة في الجدول لم يُسجَّل لها غياب في موعدها ولا إجازة معتمدة. ${ckCfg().enabled ? '' : 'حضور الكوادر غير مفعّل حالياً.'}</p>
   <div class="filters"><label class="f">من<input type="date" id="saF" value="${SA.from}"></label><label class="f">إلى<input type="date" id="saT" value="${SA.to}"></label>
   <select id="saRl"><option value="">كل الأنواع</option>${Object.entries(ROLE).filter(([k]) => allPeople.some(u => u.role === k)).map(([k, l]) => `<option value="${k}"${k === SA.role ? ' selected' : ''}>${l}</option>`).join('')}</select><select id="saP"><option value="">كل الكادر</option>${tch.map(t => `<option value="${t.id}"${t.id === SA.teacher ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
   <select id="saTab"><option value="miss"${SA.tab === 'miss' ? ' selected' : ''}>المحاضرات الفائتة (${miss.length})</option><option value="ck"${SA.tab === 'ck' ? ' selected' : ''}>سجل الحضور والانصراف (${ck.length})</option><option value="sum"${SA.tab === 'sum' ? ' selected' : ''}>ملخّص لكل تدريسي (تقرير شهري)</option></select>
   ${SA.tab === 'ck' ? `<select id="saFl"><option value="">الكل</option><option value="bad"${SA.flag === 'bad' ? ' selected' : ''}>غير مؤكد فقط</option><option value="ok"${SA.flag === 'ok' ? ' selected' : ''}>مؤكد فقط</option></select>` : ''}
   ${can('exportData') ? '<button class="btn ghost" id="saX">تصدير CSV</button>' : ''}<button class="btn ghost" id="saP2">طباعة</button></div></div><div class="card" style="padding:0"><div class="tblwrap" id="saBody"></div></div>`;
  let H = [], rows = [];
  if (SA.tab === 'miss') { H = ['التاريخ', 'اليوم', 'التدريسي', 'المادة', 'الوقت', 'القاعة']; rows = miss.map(({ sl, d }) => [d, DAYS[dowOf(d)], teacherName(slotTeacher(sl)), slotText(sl), hm(sl.start) + '–' + hm(sl.end), roomName(sl.roomId)]); }
  else if (SA.tab === 'ck') { H = ['التاريخ', 'الوقت', 'الاسم', 'النوع', 'الطريقة', 'العملية', 'الحالة', 'المسافة (م)', 'ملاحظات']; rows = ck.map(c => [c.date, c.time, c.name, ROLE[(get('users', c.userId) || {}).role] || '', (METH[c.method] || c.method || '') + (c.by ? ' · ' + c.by : ''), c.kind === 'out' ? 'انصراف' : 'حضور', c.confirmed ? 'مؤكد' : 'غير مؤكد', c.dist == null ? '' : c.dist, (c.flags || []).map(f => FLAGN[f] || f).join('، ') + (c.newDevice ? ' (جهاز جديد مسجَّل)' : '')]); }
  else {
    H = ['الاسم', 'النوع', 'القسم', 'محاضرات الجدول', 'المسجَّلة', 'الفائتة', 'أيام الحضور (مؤكد)', 'أيام الحضور (غير مؤكد)', 'نسبة الالتزام %'];
    rows = pick.map(u => {
      const ts = userTids(u), occ = occurrences(SA.from, SA.to > today() ? today() : SA.to, ts.length ? ts : ['—']).filter(o => o.d < today() || o.sl.end < nowHM()).filter(o => !ts.some(x => leaveOn(x, o.d))), ms = occ.filter(o => !sessionFor(o.sl, o.d));
      const cs = ck.filter(c => c.userId === u.id && c.kind !== 'out'), okd = new Set(cs.filter(c => c.confirmed).map(c => c.date)).size, bad = new Set(cs.filter(c => !c.confirmed).map(c => c.date)).size;
      return [u.name, ROLE[u.role] || '', deptName(userDept(u)), ts.length ? occ.length : '—', ts.length ? occ.length - ms.length : '—', ts.length ? ms.length : '—', okd, bad, occ.length ? Math.round((occ.length - ms.length) / occ.length * 100) : ''];
    }).filter(r => r[3] > 0 || r[6] || r[7] || !SA.role);
  }
  $('#saBody').innerHTML = `<table><thead><tr>${H.map(h => '<th>' + h + '</th>').join('')}</tr></thead><tbody>${rows.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') || `<tr><td colspan="${H.length}" class="empty">لا توجد بيانات</td></tr>`}</tbody></table>`;
  const rr = () => staffAttScreen(el);
  $('#saF').onchange = e => { SA.from = e.target.value || SA.from; rr(); }; $('#saT').onchange = e => { SA.to = e.target.value || SA.to; rr(); };
  $('#saRl').onchange = e => { SA.role = e.target.value; SA.teacher = ''; rr(); }; $('#saP').onchange = e => { SA.teacher = e.target.value; rr(); }; $('#saTab').onchange = e => { SA.tab = e.target.value; rr(); };
  if ($('#saFl')) $('#saFl').onchange = e => { SA.flag = e.target.value; rr(); };
  if ($('#saX')) $('#saX').onclick = () => downloadCsv('حضور-الكوادر-' + SA.tab + '-' + today() + '.csv', [H].concat(rows));
  $('#saP2').onclick = () => printHtml('تقرير الكوادر', `<h2>تقرير الكوادر — ${esc(SA.from)} إلى ${esc(SA.to)}</h2><table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr>${H.map(h => '<th>' + h + '</th>').join('')}</tr>${rows.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('')}</table>`);
}
/* ---------- الطلبات (إجازة / تعويض) ---------- */
function requestsScreen(el) {
  const appr = can('approveRequests'), all = live('requests').filter(r => appr ? (isAdmin() || seesAll() || myDepts().includes(r.deptId) || r.userId === me().id) : r.userId === me().id).sort((a, b) => b.createdAt - a.createdAt);
  const used = {}; live('requests').filter(r => r.kind === 'leave' && r.status === 'approved' && r.from.slice(0, 4) === today().slice(0, 4)).forEach(r => { used[r.userId] = (used[r.userId] || 0) + (Math.round((new Date(r.to) - new Date(r.from)) / 864e5) + 1); });
  const mine = used[me().id] || 0;
  el.innerHTML = `<div class="card"><h2>الطلبات</h2><p class="muted">إجازة أو تعويض محاضرة، تصل رئيس القسم/العميد للموافقة. عند الموافقة على إجازة لا تُحتسب محاضراتها فائتة.${me().role !== 'affairs' ? ' أيام إجازتك المعتمدة هذا العام: <b>' + mine + '</b>.' : ''}</p>
   ${isAdmin() ? '' : '<button class="btn" id="rqAdd">+ طلب جديد</button>'}</div>
  <div class="card" style="padding:0"><div class="tblwrap"><table><thead><tr><th>مقدّم الطلب</th><th>النوع</th><th>التفاصيل</th><th>الحالة</th><th></th></tr></thead><tbody>
  ${all.map(r => `<tr><td>${esc(r.userName || '')}<br><small class="muted">${esc(deptName(r.deptId))}</small></td><td>${RKIND[r.kind] || ''}</td><td>${r.kind === 'leave' ? esc(r.from) + ' ← ' + esc(r.to) : r.kind === 'compensate' ? esc(subjectName(r.subjectId)) + ' — ' + esc(r.date || '') + ' ' + hm(r.start) + '–' + hm(r.end) + ' ' + esc(roomName(r.roomId)) : ''}<br>${esc(r.reason || '')}${r.decisionNote ? '<br><small class="muted">ملاحظة القرار: ' + esc(r.decisionNote) + '</small>' : ''}</td><td><span class="badge ${RSTAT[r.status][1]}">${RSTAT[r.status][0]}</span></td>
  <td>${appr && r.status === 'pending' && r.userId !== me().id ? `<button class="btn" data-a="${r.id}">موافقة</button> <button class="btn ghost" data-r="${r.id}">رفض</button> ` : ''}${r.status === 'pending' && r.userId === me().id ? `<button class="btn ghost" data-c="${r.id}">إلغاء الطلب</button>` : ''}${r.userPhone ? waBtn(r.userPhone, 'بخصوص طلبك (' + (RKIND[r.kind] || '') + '): ' + RSTAT[r.status][0], 'واتساب') : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">لا توجد طلبات</td></tr>'}</tbody></table></div></div>`;
  if ($('#rqAdd')) $('#rqAdd').onclick = () => openForm({
    title: 'طلب جديد', values: { kind: 'leave', from: today(), to: today(), date: today() },
    fields: [{ key: 'kind', label: 'نوع الطلب', type: 'select', blank: false, options: Object.entries(RKIND) }, { key: 'from', label: 'إجازة: من تاريخ', type: 'date' }, { key: 'to', label: 'إجازة: إلى تاريخ', type: 'date' },
      { key: 'subjectId', label: 'تعويض: المادة', type: 'select', options: live('subjects').filter(s => isAdmin() || isMineStaff(staffOf(s, 'theory').concat(staffOf(s, 'lab'))) || myDepts().includes(s.deptId)).sort(byName).map(s => [s.id, s.name + ' — م' + s.stage]) },
      { key: 'date', label: 'تعويض: التاريخ', type: 'date' }, { key: 'start', label: 'تعويض: من', type: 'time' }, { key: 'end', label: 'تعويض: إلى', type: 'time' }, { key: 'roomId', label: 'تعويض: القاعة', type: 'select', options: live('rooms').sort(byName).map(r => [r.id, r.name]) },
      { key: 'reason', label: 'السبب / التفاصيل', type: 'textarea', required: true }],
    onSave: async v => {
      if (v.kind === 'leave' && (!v.from || !v.to || v.to < v.from)) throw new Error('تاريخ الإجازة غير صحيح');
      if (v.kind === 'compensate' && (!v.subjectId || !v.date || !v.start || !v.end || v.end <= v.start)) throw new Error('أكمل بيانات التعويض (المادة والتاريخ والوقت)');
      const t = get('teachers', myTid());
      const o = { id: uid('rq'), deleted: false, status: 'pending', userId: me().id, userName: me().name, userPhone: t ? t.phone || '' : '', teacherId: myTid(), deptId: myDeptId(), createdAt: Date.now() };
      Object.assign(o, v); if (!o.deptId) throw new Error('حسابك غير مرتبط بقسم');
      if (v.kind === 'compensate') { const sb = get('subjects', v.subjectId); if (sb) o.deptId = sb.deptId; const c = slotConflicts({ id: 'x', date: v.date, start: v.start, end: v.end, roomId: v.roomId, subjectId: v.subjectId, type: 'theory', deptId: o.deptId, stage: sb && sb.stage, section: '', teacherId: myTid() }); if (c.length && !confirm('تنبيه تعارض:\n- ' + c.join('\n- ') + '\nإرسال الطلب؟')) return false; }
      await saveRec('requests', o); toast('أُرسل الطلب'); requestsScreen(el);
    }
  });
  const decide = async (id, st) => {
    const r = get('requests', id), note = st === 'rejected' ? (prompt('سبب الرفض (اختياري):') || '') : '';
    try {
      await saveRec('requests', Object.assign({}, r, { status: st, decidedBy: me().name, decidedAt: Date.now(), decisionNote: note }));
      if (st === 'approved' && r.kind === 'compensate' && can('manageSchedule')) { const sb = get('subjects', r.subjectId); if (sb) await saveRec('slots', { id: uid('sl'), deleted: false, deptId: sb.deptId, subjectId: sb.id, type: 'theory', stage: sb.stage, section: '', date: r.date, day: dowOf(r.date), start: r.start, end: r.end, roomId: r.roomId || '', teacherId: r.teacherId || '', note: 'تعويضية' }); }
      toast('تم'); requestsScreen(el);
    } catch (e) { toast(e.message, true); }
  };
  el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => decide(b.dataset.a, 'approved'));
  el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => decide(b.dataset.r, 'rejected'));
  el.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { if (confirm('إلغاء الطلب؟')) { try { await saveRec('requests', Object.assign({}, get('requests', b.dataset.c), { deleted: true })); requestsScreen(el); } catch (e) { toast(e.message, true); } } });
}
/* ---------- الأعطال والصيانة ---------- */
function ticketsScreen(el) {
  const mg = can('manageTickets'), rows = live('tickets').filter(r => mg ? (isAdmin() || seesAll() || myDepts().includes(r.deptId) || r.userId === me().id) : r.userId === me().id).sort((a, b) => b.createdAt - a.createdAt);
  el.innerHTML = `<div class="card"><h2>الأعطال والصيانة</h2><p class="muted">أبلِغ عن عطل في قاعة أو مختبر أو جهاز، ويتابع المسؤول حالته حتى الإصلاح.</p>${isAdmin() ? '' : '<button class="btn" id="tkAdd">+ بلاغ جديد</button>'}</div>
  <div class="card" style="padding:0"><div class="tblwrap"><table><thead><tr><th>التاريخ</th><th>المبلِّغ</th><th>المكان</th><th>العطل</th><th>الحالة</th><th></th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${new Date(r.createdAt).toLocaleDateString('ar-IQ')}</td><td>${esc(r.userName || '')}</td><td>${esc(roomName(r.roomId))}</td><td><b>${esc(r.title)}</b>${r.priority === 'high' ? ' <span class="badge bad">عاجل</span>' : ''}<br>${esc(r.detail || '')}</td><td><span class="badge ${TSTAT[r.status][1]}">${TSTAT[r.status][0]}</span></td>
  <td>${mg ? `<select data-s="${r.id}">${Object.entries(TSTAT).map(([k, v]) => `<option value="${k}"${k === r.status ? ' selected' : ''}>${v[0]}</option>`).join('')}</select>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا توجد بلاغات</td></tr>'}</tbody></table></div></div>`;
  if ($('#tkAdd')) $('#tkAdd').onclick = () => openForm({
    title: 'بلاغ عطل', values: { priority: 'normal' },
    fields: [{ key: 'roomId', label: 'القاعة / المختبر', type: 'select', options: live('rooms').sort(byName).map(r => [r.id, r.name]) }, { key: 'title', label: 'ما العطل؟', required: true }, { key: 'detail', label: 'تفاصيل', type: 'textarea' }, { key: 'priority', label: 'الأولوية', type: 'select', blank: false, options: [['normal', 'عادي'], ['high', 'عاجل']] }],
    onSave: async v => { if (!myDeptId()) throw new Error('حسابك غير مرتبط بقسم'); await saveRec('tickets', Object.assign({ id: uid('tk'), deleted: false, status: 'open', userId: me().id, userName: me().name, deptId: (get('rooms', v.roomId) || {}).deptId || myDeptId(), createdAt: Date.now() }, v)); toast('أُرسل البلاغ'); ticketsScreen(el); }
  });
  el.querySelectorAll('[data-s]').forEach(s => s.onchange = async () => { try { await saveRec('tickets', Object.assign({}, get('tickets', s.dataset.s), { status: s.value })); ticketsScreen(el); } catch (e) { toast(e.message, true); } });
}
/* ---------- التنبيهات (روابط واتساب جاهزة) ---------- */
function alertsScreen(el) {
  const t = today(), mgr = can('viewCheckins') || can('followTeachers') || can('approveRequests');
  const items = [];
  if (mgr) {
    const byT = {}; missedList(addDays(t, -7), t, live('teachers').filter(x => seesAll() || myDepts().includes(x.deptId)).map(x => x.id)).forEach(({ sl, d }) => { const k = slotTeacher(sl); (byT[k] = byT[k] || []).push({ sl, d }); });
    Object.keys(byT).forEach(k => { const tc = get('teachers', k), list = byT[k]; items.push({ h: 'محاضرات فائتة: ' + teacherName(k) + ' (' + list.length + ')', d: list.slice(0, 6).map(x => x.d + ' ' + subjectName(x.sl.subjectId)).join(' · '), wa: tc && waBtn(tc.phone, 'السلام عليكم د. ' + teacherName(k) + '، لوحظ عدم تسجيل ' + list.length + ' محاضرة خلال الأسبوع الماضي (' + list.slice(0, 4).map(x => x.d + ' ' + subjectName(x.sl.subjectId)).join('، ') + '). يرجى تسجيلها في النظام أو التواصل مع القسم. شكراً.') }); });
    const pend = live('requests').filter(r => r.status === 'pending' && r.userId !== me().id && (isAdmin() || seesAll() || myDepts().includes(r.deptId))).length; if (pend && can('approveRequests')) items.push({ h: pend + ' طلب بانتظار موافقتك', d: 'افتح صفحة «الطلبات».' });
    const tk = live('tickets').filter(r => r.status !== 'done' && (isAdmin() || seesAll() || myDepts().includes(r.deptId))).length; if (tk) items.push({ h: tk + ' بلاغ صيانة غير محلول', d: 'افتح صفحة «الأعطال والصيانة».' });
    const unc = live('checkins').filter(c => c.date >= addDays(t, -7) && !c.confirmed); if (unc.length) { const names = [...new Set(unc.map(c => c.name))]; items.push({ h: unc.length + ' عملية حضور غير مؤكدة هذا الأسبوع', d: names.join('، ') }); }
  } else if (myTid()) {
    const ms = missedList(addDays(t, -14), t, [myTid()]); if (ms.length) items.push({ h: 'لديك ' + ms.length + ' محاضرة لم تُسجَّل', d: ms.slice(0, 6).map(x => x.d + ' ' + subjectName(x.sl.subjectId)).join(' · ') });
    const nx = occurrences(t, t, [myTid()]).filter(o => o.sl.start > nowHM() && !leaveOn(myTid(), t)); nx.forEach(o => items.push({ h: 'قادمة اليوم: ' + subjectName(o.sl.subjectId), d: hm(o.sl.start) + ' — ' + roomName(o.sl.roomId) }));
  }
  const rq = live('requests').filter(r => r.userId === me().id && r.status !== 'pending').slice(0, 3); rq.forEach(r => items.push({ h: 'طلبك (' + RKIND[r.kind] + '): ' + RSTAT[r.status][0], d: r.decisionNote || '' }));
  el.innerHTML = `<div class="card"><h2>التنبيهات</h2><p class="muted">تظهر هنا داخل التطبيق. أزرار «واتساب» تفتح رسالة جاهزة لصاحب الشأن وترسلها أنت بضغطة (الإرسال التلقائي الكامل يتطلب حساب واتساب للأعمال من Meta).</p></div>
  ${items.map(i => `<div class="card"><div class="row"><div class="grow"><b>${esc(i.h)}</b><div class="muted">${esc(i.d || '')}</div></div>${i.wa || ''}</div></div>`).join('') || '<div class="card empty">لا توجد تنبيهات ✔</div>'}`;
}
