'use strict';
/* v1.5: شاشة «المتصلون» وشاشة «متابعة التدريسيين» (للعميد وللمخوَّلين) */
const PR = { rows: [], now: 0, role: '', st: '', q: '', loading: false, err: '', timer: null, at: 0 };
const ago = (t, now) => {
  if (!t) return '—'; const s = Math.max(0, Math.round(((now || Date.now()) - t) / 1000));
  if (s < 60) return 'قبل لحظات'; const m = Math.round(s / 60); if (m < 60) return 'قبل ' + m + ' دقيقة';
  const h = Math.round(m / 60); if (h < 48) return 'قبل ' + h + ' ساعة'; return 'قبل ' + Math.round(h / 24) + ' يوماً';
};
const pStatus = u => u.online ? ['online', 'متصل الآن', 'ok'] : u.loggedIn ? ['in', 'مسجَّل الدخول (غير متصل)', 'warn'] : u.revokedAt && (!u.lastLogin || u.revokedAt >= u.lastLogin) ? ['out', 'أُنهيت جلسته', 'bad'] : u.lastLogin ? ['exp', 'انتهت جلسته', ''] : ['never', 'لم يسجّل دخوله بعد', ''];
async function presenceLoad(el) {
  if (PR.loading) return; PR.loading = true; PR.err = '';
  try {
    if (!navigator.onLine) throw new Error('يلزم اتصال بالإنترنت');
    const r = await api('presence');
    if (!r.ok) throw new Error(r.error || 'فشل');
    PR.rows = r.users || []; PR.now = r.now || Date.now(); PR.at = Date.now();
  } catch (e) { PR.err = e.message; }
  PR.loading = false;
  if (route === 'presence' && document.body.contains(el)) presenceScreen(el, true);
}
function presenceScreen(el, noLoad) {
  clearInterval(PR.timer);
  const rows = PR.rows.filter(u => (!PR.role || u.role === PR.role) && (!PR.st || pStatus(u)[0] === PR.st) && (!PR.q || (u.name + ' ' + u.username).includes(PR.q)))
    .sort((a, b) => (b.online - a.online) || (b.loggedIn - a.loggedIn) || (b.lastSeen || 0) - (a.lastSeen || 0));
  const n = f => PR.rows.filter(f).length;
  el.innerHTML = `<div class="card"><h2>المتصلون وحالة الدخول</h2><p class="muted">«متصل الآن» = أرسل نشاطاً خلال آخر 3 دقائق. «مسجَّل الدخول» = لديه جلسة سارية على جهاز. يتحدّث تلقائياً كل 30 ثانية${PR.at ? ' · آخر تحديث ' + new Date(PR.at).toLocaleTimeString('ar-IQ') : ''}.</p>
   ${PR.err ? '<p style="color:#dc2626">' + esc(PR.err) + '</p>' : ''}
   <div class="grid kpis"><div class="kpi"><b>${n(u => u.online)}</b><span>متصل الآن</span></div><div class="kpi"><b>${n(u => u.loggedIn)}</b><span>مسجَّل الدخول</span></div><div class="kpi"><b>${PR.rows.length}</b><span>إجمالي الحسابات</span></div></div>
   <div class="filters"><select id="prR"><option value="">كل الأدوار</option>${Object.entries(ROLE).filter(([k]) => PR.rows.some(u => u.role === k)).map(([k, l]) => `<option value="${k}"${k === PR.role ? ' selected' : ''}>${l}</option>`).join('')}</select>
   <select id="prS"><option value="">كل الحالات</option>${[['online', 'متصل الآن'], ['in', 'مسجَّل الدخول'], ['out', 'أُنهيت جلسته'], ['exp', 'انتهت جلسته'], ['never', 'لم يدخل بعد']].map(([k, l]) => `<option value="${k}"${k === PR.st ? ' selected' : ''}>${l}</option>`).join('')}</select>
   <input type="search" id="prQ" placeholder="بحث…" value="${esc(PR.q)}"><button class="btn ghost" id="prRef">${PR.loading ? 'جارٍ التحديث…' : 'تحديث'}</button></div></div>
  <div class="card" style="padding:0"><div class="tblwrap"><table><thead><tr><th>الاسم</th><th>الدور</th><th>القسم</th><th>الحالة</th><th>آخر نشاط</th><th>آخر دخول</th>${can('forceLogout') ? '<th></th>' : ''}</tr></thead><tbody>
   ${rows.map(u => { const s = pStatus(u); return `<tr><td>${esc(u.name)}<br><small class="muted" dir="ltr">${esc(u.username)}</small></td><td>${ROLE[u.role] || ''}</td><td>${esc(u.deptId ? deptName(u.deptId) : '')}</td><td><span class="badge ${s[2]}">${s[1]}</span></td><td>${ago(u.lastSeen, PR.now)}</td><td>${ago(u.lastLogin, PR.now)}</td>${can('forceLogout') ? `<td>${u.id !== me().id && s[0] !== 'out' && s[0] !== 'never' ? `<button class="btn ghost" data-ko="${u.id}">إنهاء الجلسة</button>` : ''}</td>` : ''}</tr>`; }).join('') || `<tr><td colspan="7" class="empty">${PR.loading ? 'جارٍ التحميل…' : 'لا توجد بيانات'}</td></tr>`}</tbody></table></div></div>`;
  $('#prR').onchange = e => { PR.role = e.target.value; presenceScreen(el, true); };
  $('#prS').onchange = e => { PR.st = e.target.value; presenceScreen(el, true); };
  $('#prQ').oninput = e => { PR.q = e.target.value; const p = e.target.selectionStart; presenceScreen(el, true); const x = $('#prQ'); x.focus(); x.setSelectionRange(p, p); };
  $('#prRef').onclick = () => presenceLoad(el);
  el.querySelectorAll('[data-ko]').forEach(b => b.onclick = async () => {
    const u = PR.rows.find(x => x.id === b.dataset.ko); if (!u || !confirm('إنهاء جلسة ' + u.name + '؟')) return;
    try { const r = await api('forceLogout', { userIds: [u.id] }); if (!r.ok) throw new Error(r.error || 'فشل'); toast('أُنهيت الجلسة'); presenceLoad(el); } catch (e) { toast(e.message, true); }
  });
  if (!noLoad) presenceLoad(el);
  PR.timer = setInterval(() => { if (route !== 'presence' || !document.body.contains(el)) return clearInterval(PR.timer); presenceLoad(el); }, 30000);
}

/* ---------- متابعة الكادر (كل الأنواع) ---------- */
const FU = { dept: '', q: '', idle: '', sort: 'name', type: '' };
const fuTypeOf = p => p.u ? (p.u.role === 'teacher' ? (KIND[((p.ts[0] || {}).kind) || 'teacher'] || 'تدريسي') : (ROLE[p.u.role] || '')) : (KIND[(p.ts[0] || {}).kind || 'teacher'] || 'تدريسي');
function followData() {
  const subs = live('subjects'), sess = live('sessions'), t0 = today(), cks = live('checkins');
  const dayDiff = d => Math.round((new Date(t0) - new Date(d)) / 864e5);
  const pres = {}; PR.rows.forEach(u => { pres[u.id] = u; if (u.teacherId) pres['t:' + u.teacherId] = u; });
  const inScope = d => seesAll() || !d || myDepts().includes(d);
  const people = [], used = new Set();
  live('users').filter(u => u.role !== 'admin' && u.role !== 'kiosk').forEach(u => {
    const ids = (u.teacherIds || []).concat(u.teacherId ? [u.teacherId] : []).filter((x, i, a) => a.indexOf(x) === i), ts = ids.map(i => get('teachers', i)).filter(Boolean);
    ids.forEach(i => used.add(i)); const d = u.deptId || (ts[0] || {}).deptId || '';
    if (inScope(d)) people.push({ u, ts, deptId: d, key: u.id, name: u.name });
  });
  live('teachers').filter(t => !used.has(t.id) && inScope(t.deptId)).forEach(t => people.push({ u: null, ts: [t], deptId: t.deptId, key: t.id, name: t.name }));
  let list = people.filter(p => (!FU.dept || p.deptId === FU.dept) && (!FU.q || p.name.includes(FU.q)) && (!FU.type || fuTypeOf(p) === FU.type)).map(p => {
    const mine = [];
    subs.forEach(s => ['theory', 'lab'].forEach(ty => { const st0 = staffOf(s, ty)[0]; if (p.ts.some(t => t.id === st0) && planOf(s, ty) > 0) mine.push({ s, ty, plan: planOf(s, ty) }); }));
    let rec = 0, plan = 0, ab = 0, st = 0, last = '';
    mine.forEach(m => {
      const ss = sess.filter(x => x.subjectId === m.s.id && (x.type || 'theory') === m.ty);
      m.rec = new Set(ss.map(x => (x.section || '') + '|' + x.lectureNo)).size; m.sec = Math.max(1, new Set(ss.map(x => x.section || '')).size);
      m.tot = m.plan * m.sec; m.ab = ss.reduce((n, x) => n + (x.absentCount || 0), 0); m.st = ss.reduce((n, x) => n + (x.studentCount || 0), 0);
      m.last = ss.reduce((d, x) => x.date > d ? x.date : d, '');
      rec += m.rec; plan += m.tot; ab += m.ab; st += m.st; if (m.last > last) last = m.last;
    });
    const my = p.u ? cks.filter(c => c.userId === p.u.id && c.kind !== 'out') : [], lastCk = my.reduce((d, c) => c.date > d ? c.date : d, ''), ckDays = new Set(my.filter(c => c.date >= addDays(t0, -30)).map(c => c.date)).size;
    const act = last || lastCk;
    return { p, t: { id: p.key, name: p.name, deptId: p.deptId }, type: fuTypeOf(p), mine, rec, plan, prog: plan ? rec / plan * 100 : 0, rate: st ? ab / st * 100 : 0, last, lastCk, ckDays, idle: act ? dayDiff(act) : null, u: p.u ? pres[p.u.id] : (p.ts[0] ? pres['t:' + p.ts[0].id] : null) };
  });
  const f = FU.idle ? list.filter(r => r.idle == null || r.idle >= +FU.idle) : list;
  const srt = { name: (a, b) => byName(a.t, b.t), prog: (a, b) => a.prog - b.prog, idle: (a, b) => (b.idle == null ? 1e9 : b.idle) - (a.idle == null ? 1e9 : a.idle), rate: (a, b) => b.rate - a.rate }[FU.sort];
  return f.sort(srt);
}
function followScreen(el, noLoad) {
  const rows = followData(), withLec = rows.filter(r => r.mine.length);
  const avg = withLec.length ? withLec.reduce((n, r) => n + r.prog, 0) / withLec.length : 0;
  const stale = rows.filter(r => r.idle == null || r.idle >= 7).length;
  const types = [...new Set([...live('users').filter(u => u.role !== 'admin' && u.role !== 'kiosk').map(u => fuTypeOf({ u, ts: ((u.teacherIds || []).concat(u.teacherId ? [u.teacherId] : [])).map(i => get('teachers', i)).filter(Boolean) })), ...live('teachers').map(t => KIND[t.kind || 'teacher'])])].filter(Boolean);
  el.innerHTML = `<div class="card"><h2>متابعة الكادر</h2><p class="muted">كل أنواع الكادر (تدريسي، مسؤول مختبر، فني، رئيس قسم، موظفون…). لمن لديه محاضرات: المسجَّل مقابل المخطط ونسبة الغياب؛ ولمن يسجّل حضوره: آخر حضور وأيام الحضور في آخر 30 يوماً؛ مع حالة الاتصال.</p>
   <div class="grid kpis"><div class="kpi"><b>${rows.length}</b><span>من الكادر</span></div><div class="kpi"><b>${avg.toFixed(0)}%</b><span>متوسط إنجاز المحاضرات</span></div><div class="kpi"><b>${stale}</b><span>بلا نشاط منذ 7 أيام أو أكثر</span></div><div class="kpi"><b>${rows.filter(r => r.u && r.u.online).length}</b><span>متصلون الآن</span></div></div>
   <div class="filters"><select id="fuT"><option value="">كل أنواع الكادر</option>${types.map(k => `<option value="${esc(k)}"${k === FU.type ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select>
   ${seesAll() ? `<select id="fuD"><option value="">كل الأقسام</option>${live('departments').sort(byName).map(d => `<option value="${d.id}"${d.id === FU.dept ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>` : ''}
   <input type="search" id="fuQ" placeholder="بحث بالاسم…" value="${esc(FU.q)}">
   <select id="fuI">${[['', 'الجميع'], ['3', 'بلا نشاط منذ 3 أيام+'], ['7', 'بلا نشاط منذ 7 أيام+'], ['14', 'بلا نشاط منذ 14 يوماً+']].map(([k, l]) => `<option value="${k}"${k === FU.idle ? ' selected' : ''}>${l}</option>`).join('')}</select>
   <select id="fuS">${[['name', 'ترتيب: الاسم'], ['prog', 'الأقل إنجازاً'], ['idle', 'الأطول انقطاعاً'], ['rate', 'الأعلى غياباً']].map(([k, l]) => `<option value="${k}"${k === FU.sort ? ' selected' : ''}>${l}</option>`).join('')}</select>
   ${can('exportData') ? '<button class="btn ghost" id="fuX">تصدير CSV</button>' : ''}<button class="btn ghost" id="fuP">طباعة</button></div></div>
  <div class="card" style="padding:0"><div class="tblwrap"><table><thead><tr><th>الاسم</th><th>النوع</th><th>القسم</th><th>المواد</th><th>المسجَّل / المخطط</th><th>الإنجاز</th><th>آخر تسجيل محاضرة</th><th>نسبة الغياب</th><th>آخر حضور / أيام (30)</th><th>الاتصال</th></tr></thead><tbody>
   ${rows.map(r => { const s = r.u ? pStatus(r.u) : null, has = r.mine.length; return `<tr class="click" data-t="${esc(r.t.id)}"><td>${esc(r.t.name)}</td><td>${esc(r.type)}</td><td>${esc(deptName(r.t.deptId))}</td><td>${has || '—'}</td><td>${has ? r.rec + ' / ' + r.plan : '—'}</td><td>${has ? `<div style="background:#e2e8f0;border-radius:99px;height:8px;min-width:70px"><div style="width:${Math.min(100, r.prog).toFixed(0)}%;height:8px;border-radius:99px;background:${r.prog >= 70 ? '#16a34a' : r.prog >= 40 ? '#d97706' : '#dc2626'}"></div></div><small>${r.prog.toFixed(0)}%</small>` : '—'}</td><td>${r.last || '—'}</td><td>${has ? r.rate.toFixed(1) + '%' : '—'}</td><td>${r.lastCk ? esc(r.lastCk) + ' · ' + r.ckDays : '—'}</td><td>${s ? `<span class="badge ${s[2]}">${s[1]}</span>` : '—'}</td></tr>`; }).join('') || '<tr><td colspan="10" class="empty">لا توجد بيانات</td></tr>'}</tbody></table></div></div>`;
  const rr = () => followScreen(el, true);
  $('#fuT').onchange = e => { FU.type = e.target.value; rr(); };
  if ($('#fuD')) $('#fuD').onchange = e => { FU.dept = e.target.value; rr(); };
  $('#fuQ').oninput = e => { FU.q = e.target.value; const p = e.target.selectionStart; rr(); const x = $('#fuQ'); x.focus(); x.setSelectionRange(p, p); };
  $('#fuI').onchange = e => { FU.idle = e.target.value; rr(); };
  $('#fuS').onchange = e => { FU.sort = e.target.value; rr(); };
  el.querySelectorAll('tr[data-t]').forEach(tr => tr.onclick = () => {
    const r = rows.find(x => x.t.id === tr.dataset.t); if (!r) return;
    if (!r.mine.length) { if (r.p.u && typeof openPresenceLog === 'function') openPresenceLog('staff', r.p.u.id); return; }
    listModal(r.t.name, ['المادة', 'النوع', 'المرحلة', 'المسجَّل', 'المخطط', 'آخر تسجيل', 'غياب %'], r.mine.map(m => [esc(m.s.name), TYPE[m.ty], STAGE[m.s.stage] || '', m.rec, m.tot, m.last || '—', (m.st ? m.ab / m.st * 100 : 0).toFixed(1) + '%']));
  });
  const head = ['الاسم', 'النوع', 'القسم', 'عدد المواد', 'المسجَّل', 'المخطط', 'الإنجاز %', 'آخر تسجيل محاضرة', 'آخر حضور', 'أيام الحضور (30)', 'أيام منذ آخر نشاط', 'نسبة الغياب %'];
  const tbl = rows.map(r => [r.t.name, r.type, deptName(r.t.deptId), r.mine.length, r.rec, r.plan, r.mine.length ? r.prog.toFixed(0) : '', r.last || '', r.lastCk || '', r.ckDays, r.idle == null ? '' : r.idle, r.mine.length ? r.rate.toFixed(1) : '']);
  if ($('#fuX')) $('#fuX').onclick = () => downloadCsv('متابعة-الكادر-' + today() + '.csv', [head].concat(tbl));
  $('#fuP').onclick = () => printHtml('متابعة الكادر', `${typeof formHead === 'function' ? formHead('متابعة الكادر', today() + (FU.type ? ' — ' + FU.type : '')) : '<h2>متابعة الكادر</h2>'}<table><tr>${head.map(h => '<th>' + h + '</th>').join('')}</tr>${tbl.map(r => '<tr>' + r.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('')}</table>`);
  if (!noLoad && can('viewPresence') && navigator.onLine && !PR.rows.length) api('presence').then(r => { if (r.ok) { PR.rows = r.users || []; PR.now = r.now; PR.at = Date.now(); if (route === 'followup') followScreen(el, true); } }).catch(() => { });
}
