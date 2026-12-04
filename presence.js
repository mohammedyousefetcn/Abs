'use strict';
/* ---------- 1.9: هوية الكادر QR، مسح الكادر، سجل التواجد، تفاصيل الأرقام ---------- */
const hasStaffId = () => { const u = me(); return !!u && u.role !== 'admin' && u.role !== 'kiosk'; };
const stfKey = id => 'abs_stfsec_' + id;
let STF = { tick: null, win: null };
async function staffSecretGet() {
  const u = me(); let s = ''; try { s = localStorage.getItem(stfKey(u.id)) || ''; } catch (e) { }
  if (!s && navigator.onLine) { const r = await api('myId'); if (!r.ok) throw new Error(r.error || 'تعذّر جلب الهوية'); s = r.secret; try { localStorage.setItem(stfKey(u.id), s); } catch (e) { } }
  if (!s) throw new Error('يلزم اتصال بالإنترنت مرة واحدة لتفعيل هويتك');
  return s;
}
async function staffIdScreen(el) {
  clearInterval(STF.tick); const u = me(), t = get('teachers', myTid());
  el.innerHTML = `<div class="card" style="max-width:420px;margin:auto;text-align:center"><h2>هويتي الرقمية</h2><div class="row" style="justify-content:center;align-items:center;gap:12px"><div id="stfPh" title="انقر لرفع صورتك الشخصية" style="width:84px;height:112px;border:2px solid var(--p);border-radius:10px;overflow:hidden;cursor:pointer;display:flex;align-items:center;justify-content:center;text-align:center;font-size:.75rem;color:#64748b;background:#f1f5f9">${stfPhotoHtml(u)}</div><div><div style="font-weight:700;font-size:1.15rem">${esc(u.name)}</div><div class="muted">${esc(ROLE[u.role] || '')}${t ? ' · ' + esc(deptName(t.deptId)) : ''}</div></div></div>
   <div id="tQr" style="width:min(70vw,260px);margin:8px auto"></div><div style="background:#e2e8f0;border-radius:99px;height:6px;overflow:hidden"><div id="tBar" style="height:6px;background:#1e3a8a;width:100%"></div></div>
   <p class="muted" style="margin-top:6px">أظهر هذا الرمز لمن يمسحه (رئيس القسم أو المعاون أو شاشة الحضور) لتسجيل حضورك/انصرافك بالوقت والتاريخ. يتجدد تلقائياً. يعمل دون اتصال بعد أول فتح.</p><p class="muted" id="tErr"></p></div>`;
  $('#stfPh').onclick = () => pickFile(async f => { try { const data = await shrinkPhoto(f); await saveRec('photos', { id: 'u_' + u.id, deptId: u.deptId || '', data, by: 'self', deleted: false }); $('#stfPh').innerHTML = stfPhotoHtml(u); toast('تم حفظ صورتك'); } catch (err) { toast(err.message, true); } });
  let sec; try { sec = await staffSecretGet(); } catch (e) { $('#tErr').textContent = e.message; return; }
  STF.win = null;
  const draw = async () => {
    if (!document.getElementById('tQr')) return clearInterval(STF.tick);
    const win = Math.floor(Date.now() / 30000);
    if (STF.win !== win) { STF.win = win; const sig = (await hmacHex(sec, 'id:' + u.id + ':' + win)).slice(0, 10); $('#tQr').innerHTML = await qrSvg('T.' + u.id + '.' + win + '.' + sig); }
    const b = $('#tBar'); if (b) b.style.width = (100 - (Date.now() % 30000) / 300) + '%';
  };
  draw(); STF.tick = setInterval(draw, 1000);
}

/* ---------- مسح هويات الكوادر ---------- */
const SCANLOG = [];
function scanStaffScreen(el) {
  const cfg = ckCfg();
  el.innerHTML = `<div class="card"><h2>مسح هويات الكوادر</h2><p class="muted">${cfg.enabled ? (cfg.allowIdScan === false ? 'مسح الهويات غير مفعّل في الإعداد.' : 'امسح هوية التدريسي أو الموظف فيُسجَّل حضور أو انصراف بالتناوب مع الوقت والتاريخ.') : 'حضور الكوادر غير مفعّل حالياً.'}</p>
   <div class="row"><button class="btn" id="tsScan">📷 مسح هوية</button></div>
   <div class="row" style="margin-top:8px"><input id="tsMan" class="grow" dir="ltr" placeholder="أو الصق/اكتب محتوى الرمز T.…" autocomplete="off"><button class="btn ghost" id="tsGo">تسجيل</button></div></div>
   <div class="card" style="padding:0"><div class="tblwrap"><table><thead><tr><th>الوقت</th><th>الاسم</th><th>العملية</th></tr></thead><tbody id="tsBody"></tbody></table></div></div>`;
  const paint = () => { $('#tsBody').innerHTML = SCANLOG.map(x => `<tr><td dir="ltr">${esc(x.time)}</td><td>${esc(x.name)}</td><td>${x.kind === 'out' ? 'انصراف' : 'حضور'}${x.repeated ? ' (سابق)' : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">لم تُمسح هويات بعد</td></tr>'; };
  const send = async code => {
    const r = await api('scanStaff', { payload: String(code).trim() });
    if (!r.ok) { toast(r.error, true); return false; }
    SCANLOG.unshift({ time: r.time, name: r.name, kind: r.kind, repeated: r.repeated }); toast('✔ ' + r.name + ' — ' + (r.kind === 'out' ? 'انصراف ' : 'حضور ') + r.time); paint(); return true;
  };
  $('#tsScan').onclick = () => openScanner({ title: 'مسح هوية كادر', hint: 'وجّه الكاميرا نحو رمز الهوية في هاتف الشخص', onCode: async code => { await send(code); } });
  $('#tsGo').onclick = async () => { const v = $('#tsMan').value; if (v && await send(v)) $('#tsMan').value = ''; };
  paint();
}

/* ---------- سجل التواجد (طالب أو كادر) ---------- */
const PL = { kind: 'student', id: '', q: '', from: '', to: '', res: null };
const METH = { roomqr: 'QR القاعة', code: 'رمز المحاضرة', button: 'زر', idscan: 'مسح الهوية', lecturer: 'مسح التدريسي', tablet: 'QR القاعة' };
async function presenceLogScreen(el) {
  if (!PL.from) { PL.from = addDays(today(), -30); PL.to = today(); }
  const staffOnly = !can('viewCheckins') && !isAdmin() && me().role === 'teacher';
  if (staffOnly) { PL.kind = 'staff'; PL.id = me().id; }
  const students = live('students').filter(s => isAdmin() || seesAll() || myDepts().includes(s.deptId));
  const users = live('users').filter(u => u.role !== 'admin' && u.role !== 'kiosk');
  const q = PL.q.trim(), cand = PL.kind === 'student' ? students.filter(s => q && qm(s.name + ' ' + (s.studentNo || ''), q)).slice(0, 30) : users.filter(u => qm(u.name, q)).sort(byName).slice(0, 60);
  el.innerHTML = `<div class="card"><h2>سجل التواجد</h2><div class="filters">
   ${staffOnly ? '' : `<select id="plK"><option value="student"${PL.kind === 'student' ? ' selected' : ''}>طالب</option><option value="staff"${PL.kind === 'staff' ? ' selected' : ''}>كادر</option></select>
   <input id="plQ" placeholder="${PL.kind === 'student' ? 'ابحث بالاسم أو الرقم الجامعي' : 'ابحث بالاسم'}" value="${esc(PL.q)}"><select id="plP"><option value="">— اختر —</option>${cand.map(c => `<option value="${c.id}"${c.id === PL.id ? ' selected' : ''}>${esc(c.name)}${c.studentNo ? ' (' + esc(c.studentNo) + ')' : ''}</option>`).join('')}</select>`}
   <label class="f">من<input type="date" id="plF" value="${PL.from}"></label><label class="f">إلى<input type="date" id="plT" value="${PL.to}"></label><button class="btn" id="plGo">عرض</button><button class="btn ghost" id="plX">تصدير CSV</button></div></div><div class="card" style="padding:0"><div class="tblwrap" id="plBody"><p class="muted" style="padding:12px">اختر شخصاً ثم اضغط عرض.</p></div></div>`;
  const rr = () => presenceLogScreen(el);
  if ($('#plK')) { $('#plK').onchange = e => { PL.kind = e.target.value; PL.id = ''; PL.q = ''; PL.res = null; rr(); }; $('#plQ').onchange = e => { PL.q = e.target.value; rr(); }; $('#plP').onchange = e => { PL.id = e.target.value; }; }
  $('#plF').onchange = e => { PL.from = e.target.value; }; $('#plT').onchange = e => { PL.to = e.target.value; };
  const show = () => {
    const r = PL.res; if (!r) return; const kindOf = e => e.src === 'checkin' ? (e.kind === 'out' ? 'انصراف' : 'حضور') : e.src === 'scan' ? 'حضور محاضرة' : (STATUS[e.status] || e.status);
    $('#plBody').innerHTML = `<h3 style="padding:8px 12px;margin:0">${esc(r.name)} — ${r.entries.length} سجل</h3><table><thead><tr><th>التاريخ</th><th>الوقت</th><th>النوع</th><th>المادة</th><th>الطريقة</th><th>ملاحظات</th></tr></thead><tbody>${r.entries.map(e => `<tr><td>${esc(e.date)}</td><td dir="ltr">${esc(e.time || '')}</td><td>${esc(kindOf(e))}</td><td>${esc(e.subject || '')}${e.type ? ' <span class="badge">' + (TYPE[e.type] || '') + '</span>' : ''}</td><td>${esc(METH[e.method] || e.method || '')}${e.by ? ' · بواسطة ' + esc(e.by) : ''}</td><td>${esc((e.flags || []).map(f => FLAGN[f] || f).join('، '))}${e.confirmed === false ? ' غير مؤكد' : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">لا توجد سجلات في هذه الفترة</td></tr>'}</tbody></table>`;
  };
  $('#plGo').onclick = async () => {
    if (!PL.id) return toast('اختر الشخص أولاً', true);
    try { if (!navigator.onLine) throw new Error('يلزم اتصال بالإنترنت'); const r = await api('presenceLog', { kind: PL.kind, id: PL.id, from: PL.from, to: PL.to }); if (!r.ok) throw new Error(r.error || 'فشل'); PL.res = r; show(); } catch (e) { toast(e.message, true); }
  };
  $('#plX').onclick = () => { if (!PL.res) return toast('اعرض السجل أولاً', true); downloadCsv('سجل-تواجد-' + PL.res.name + '.csv', [['التاريخ', 'الوقت', 'النوع', 'المادة', 'الطريقة']].concat(PL.res.entries.map(e => [e.date, e.time || '', e.src === 'checkin' ? (e.kind === 'out' ? 'انصراف' : 'حضور') : e.src === 'scan' ? 'حضور محاضرة' : (STATUS[e.status] || e.status), e.subject || '', METH[e.method] || e.method || '']))); };
  show();
}
function openPresenceLog(kind, id) { PL.kind = kind; PL.id = id; PL.q = ''; PL.res = null; go('plog'); }

/* ---------- أي رقم (KPI) ينقل إلى تفاصيله: يعرض الجدول الرئيس للشاشة في نافذة ---------- */
document.addEventListener('click', e => {
  const k = e.target.closest('.kpi'); if (!k || k.classList.contains('click') || k.closest('#modalRoot')) return;
  const tb = document.querySelector('#view .tblwrap table, main .tblwrap table, .tblwrap table'); if (!tb) return;
  showModal((k.querySelector('span') || {}).textContent || 'التفاصيل', `<div class="tblwrap">${tb.outerHTML}</div><div class="row"><button class="btn ghost" data-close>إغلاق</button></div>`, true);
});

const staffPhotoOf = u => ((get('photos', 'u_' + u.id) || {}).data) || '';
const stfPhotoHtml = u => staffPhotoOf(u) ? `<img src="${esc(staffPhotoOf(u))}" alt="" style="width:100%;height:100%;object-fit:cover">` : '📷<br>انقر لرفع<br>صورتك';
