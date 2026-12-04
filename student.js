'use strict';
/* v1.7: بوابة الطالب: هوية رقمية بـ QR متغيّر، تسجيل حضور بمسح QR القاعة، متابعة الغيابات */
const SM = { on: false, tab: 'id', data: null, timer: null, tick: null };
const sLoad = () => { try { return JSON.parse(localStorage.getItem('abs_stu') || 'null'); } catch (e) { return null; } };
const sSave = v => { try { v ? localStorage.setItem('abs_stu', JSON.stringify(v)) : localStorage.removeItem('abs_stu'); } catch (e) { } };
const sCache = v => { try { if (v === undefined) return JSON.parse(localStorage.getItem('abs_stu_cache') || 'null'); localStorage.setItem('abs_stu_cache', JSON.stringify(v)); } catch (e) { return null; } };
async function sapi(action, payload) {
  if (!state.apiUrl) throw new Error('لم يُضبط رابط الخدمة');
  const ses = sLoad(), ac = new AbortController(), to = setTimeout(() => ac.abort(), 30000);
  try {
    const r = await fetch(state.apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ac.signal, body: JSON.stringify(Object.assign({ action, token: ses && ses.token }, payload || {})) });
    if (!r.ok) throw new Error('خطأ في الاتصال (' + r.status + ')');
    return await r.json();
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'انتهت مهلة الاتصال' : e.message === 'Failed to fetch' ? 'تعذّر الاتصال بالخادم' : e.message); } finally { clearTimeout(to); }
}
function studentBoot() {
  SM.on = true; clearInterval(SM.tick); clearInterval(SM.timer);
  if (sLoad()) studentHome(); else studentLogin();
}
function studentShell(inner) {
  applyBrand();
  $('#app').innerHTML = `<div class="login"><div class="card" style="text-align:center">${logoImg().replace('class="logo"', 'class="logo" style="margin:0 auto 8px;width:70px;height:70px"')}<h2 style="margin-bottom:2px">${esc(brand().university || '')}</h2><div class="muted" style="margin-bottom:6px">${esc(brand().college || '')}</div><div style="text-align:right">${inner}</div></div></div>`;
}
function studentLogin(msg, mode) {
  const act = mode === 'act';
  studentShell(`<div class="lseg"><a href="#" id="sStaff">👨‍🏫 الكادر (تدريسي / موظف)</a><a href="#" class="on">🎓 الطلبة</a></div><h3 style="text-align:center;margin:0 0 6px">${act ? 'تفعيل حساب الطالب' : 'دخول الطلبة'}</h3>${msg ? `<p style="color:var(--bad)">${esc(msg)}</p>` : ''}
   <form id="sf"><label class="f">الرقم الجامعي<input name="no" inputmode="numeric" autocomplete="username" required dir="ltr"></label>
   ${act ? '<label class="f">رمز التفعيل (من الإدارة)<input name="code" inputmode="numeric" required dir="ltr"></label><label class="f">كلمة مرور جديدة (6 رموز فأكثر)<input name="p" type="password" minlength="6" autocomplete="new-password" required></label>' : '<label class="f">كلمة المرور<input name="p" type="password" autocomplete="current-password" required></label>'}
   ${state.apiUrl || CFG.API_URL ? '' : '<label class="f">رابط الخدمة<input name="url" dir="ltr" placeholder="https://script.google.com/macros/s/.../exec"></label>'}
   <button class="btn" style="width:100%">${act ? 'تفعيل ودخول' : 'دخول'}</button></form>
   <p style="text-align:center;margin:10px 0 0"><a href="#" id="sSw">${act ? 'لدي حساب مفعّل' : 'تفعيل الحساب لأول مرة'}</a></p><p class="muted" id="sMsg"></p>`);
  $('#sSw').onclick = e => { e.preventDefault(); studentLogin('', act ? '' : 'act'); };
  $('#sStaff').onclick = e => { e.preventDefault(); SM.on = false; location.hash = ''; if (state.user && !state.locked) render(); else renderLogin(); };
  $('#sf').onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    if (f.url && f.url.value.trim()) { state.apiUrl = f.url.value.trim(); await metaSet('apiUrl', state.apiUrl); }
    $('#sMsg').textContent = 'جارٍ المعالجة…';
    try {
      const r = await (act ? sapi('studentActivate', { studentNo: f.no.value, code: f.code.value, password: f.p.value }) : sapi('studentLogin', { studentNo: f.no.value, password: f.p.value }));
      if (!r.ok) throw new Error(r.error || 'فشل');
      sSave({ token: r.token, secret: r.secret, student: r.student }); sCache(null); studentHome();
    } catch (err) { $('#sMsg').textContent = err.message; }
  };
}
const stuClass = l => l === 'ban' ? '#dc2626' : l === 'warn' ? '#d97706' : '#16a34a';
async function studentHome() {
  const ses = sLoad(); if (!ses) return studentLogin();
  SM.data = sCache() || null;
  paintStudent();
  try {
    if (navigator.onLine) {
      const r = await sapi('studentMe');
      if (r.code === 'auth' || (!r.ok && /الجلسة|تسجيل الدخول|الحساب غير متاح|أنهت/.test(r.error || ''))) { sSave(null); sCache(null); return studentLogin(r.error); }
      if (r.ok) { stuNotifyDiff(SM.data, r); SM.data = r; sCache(r); if (r.brand && r.brand.university) { try { await saveBrandHint(r.brand); } catch (e) { } } }
    }
  } catch (e) { }
  paintStudent();
  if (!SM.poll) SM.poll = setInterval(async () => {
    if (!sLoad() || !navigator.onLine) return;
    try { const r = await sapi('studentMe'); if (r.ok) { stuNotifyDiff(SM.data, r); const had = SM.data; SM.data = r; sCache(r); if (['notices', 'grades'].includes(SM.tab) || (had && had.notices && had.notices.length !== r.notices.length)) paintStudent(); } } catch (e) { }
  }, 30000);
}
async function saveBrandHint(b) { try { const o = JSON.parse(localStorage.getItem('abs-brand') || '{}'); localStorage.setItem('abs-brand', JSON.stringify(Object.assign(o, b))); } catch (e) { } }
const stuPos = () => new Promise(res => { const d = SM.data; if (!(d && d.attend && d.attend.geo) || !navigator.geolocation) return res({}); navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res({}), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }); });
function paintStudent() {
  const ses = sLoad(); if (!ses) return;
  const d = SM.data, st = (d && d.student) || ses.student, unr = ((d && d.notices) || []).filter(n => !n.read).length, tabs = [['id', 'هويتي'], ['att', 'حضوري'], ['abs', 'غياباتي'], ['log', 'سجلي'], ['notices', 'تبليغات' + (unr ? ' (' + unr + ')' : '')], ['grades', 'درجاتي']];
  studentShell(`<div class="row" style="margin-bottom:8px">${tabs.map(([k, l]) => `<button class="btn ${SM.tab === k ? '' : 'ghost'} grow" data-t="${k}">${l}</button>`).join('')}</div><div id="sBody"></div>
   <p style="text-align:center;margin:12px 0 0"><button class="btn ghost sm" id="sRef">تحديث</button> <button class="btn ghost sm" id="sOut">خروج</button></p>${footer()}`);
  document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { SM.tab = b.dataset.t; paintStudent(); });
  $('#sRef').onclick = () => studentHome();
  $('#sOut').onclick = () => { if (confirm('تسجيل الخروج؟ ستحتاج لكلمة المرور للدخول مجدداً.')) { sSave(null); sCache(null); clearInterval(SM.tick); studentLogin(); } };
  const body = $('#sBody');
  if (SM.tab === 'id') {
    const bd = (d && d.brand) || {}, lg = bd.logo || 'logo.png';
    body.innerHTML = `<div style="border:2px solid #1e3a8a;border-radius:14px;padding:14px;text-align:center;background:#fff">
      <div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:6px;border-bottom:1px solid #e2e8f0;padding-bottom:6px"><img src="${esc(lg)}" alt="" style="width:46px;height:46px;object-fit:contain" onerror="this.remove()"><div style="text-align:right;line-height:1.3"><b>${esc(bd.university || '')}</b><div class="muted">${esc(bd.college || '')}</div></div></div>
      <div style="font-weight:700;font-size:1.2rem">${esc(st.name)}</div><div class="muted">${esc((d && d.dept) || '')} · المرحلة ${esc(STAGE[st.stage] || st.stage)}${st.section ? ' · شعبة ' + esc(st.section) : ''}</div>
      <div dir="ltr" style="font-size:1.1rem;margin:4px 0">${esc(st.studentNo)}</div>
      ${d && d.photo ? `<img src="${esc(d.photo)}" alt="" style="width:96px;height:128px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;margin:4px auto;display:block">` : ''}${d && d.photoSelf && !d.photoLocked ? '<button class="btn ghost sm" id="sPh">📷 ' + (d.photo ? 'تغيير صورتي' : 'رفع صورتي') + '</button>' : (d && d.photoLocked ? '<div class="muted">الصورة معتمدة من الإدارة</div>' : '')}
      <div id="sQr" style="width:min(70vw,260px);margin:6px auto"></div><div style="background:#e2e8f0;border-radius:99px;height:6px;overflow:hidden"><div id="sBar" style="height:6px;background:#1e3a8a;width:100%"></div></div>
      <div class="muted" style="margin-top:4px">أظهر هذا الرمز للتدريسي ليمسحه. يتجدد تلقائياً.</div></div>
     ${d && d.today && d.today.length ? `<h3 style="margin:12px 0 4px">محاضرات اليوم</h3>${d.today.map(t => `<div class="card" style="padding:8px 12px;margin:4px 0"><b>${esc(t.name)}</b> <span class="badge">${TYPE[t.type] || ''}</span><div class="muted"><span dir="ltr">${esc(t.start)}–${esc(t.end)}</span> · ${esc(t.room || '')}</div></div>`).join('')}` : ''}`;
    if ($('#sPh')) $('#sPh').onclick = () => pickFile(async f => { try { const data = await shrinkPhoto(f), r = await sapi('studentPhoto', { data }); if (!r.ok) throw new Error(r.error || 'فشل'); toast('تم رفع صورتك'); studentHome(); } catch (e) { toast(e.message, true); } });
    const draw = async () => {
      if (!document.getElementById('sQr')) return clearInterval(SM.tick);
      const win = Math.floor(Date.now() / 30000), sig = (await hmacHex(ses.secret, 'id:' + st.id + ':' + win)).slice(0, 10);
      if (SM.lastWin !== win) { SM.lastWin = win; $('#sQr').innerHTML = await qrSvg('S.' + st.id + '.' + win + '.' + sig); }
      const bar = $('#sBar'); if (bar) bar.style.width = (100 - (Date.now() % 30000) / 300) + '%';
    };
    SM.lastWin = null; clearInterval(SM.tick); draw(); SM.tick = setInterval(draw, 1000);
  } else if (SM.tab === 'att') {
    clearInterval(SM.tick);
    const on = d && d.attend ? d.attend.tabletQR : true;
    body.innerHTML = `<div class="card" style="text-align:center"><p>${on ? 'امسح الرمز المعروض على شاشة القاعة لتسجيل حضورك في المحاضرة الحالية.' : 'تسجيل الحضور بمسح QR القاعة غير مفعّل حالياً. أظهر هويتك للتدريسي.'}</p>${on ? '<button class="btn" id="sScan" style="width:100%;font-size:1.1rem">📷 مسح QR القاعة</button>' : ''}${d && d.attend && d.attend.code ? '<div class="row" style="margin-top:10px"><input id="sCode" class="grow" dir="ltr" inputmode="numeric" maxlength="6" placeholder="رمز المحاضرة (6 أرقام)" autocomplete="off"><button class="btn" id="sCodeGo">تسجيل</button></div>' : ''}<p class="muted" id="sRes"></p></div>
     ${d && d.today && d.today.length ? `<h3 style="margin:10px 0 4px">محاضرات اليوم</h3>${d.today.map(t => `<div class="card" style="padding:8px 12px;margin:4px 0"><b>${esc(t.name)}</b> <span class="muted" dir="ltr">${esc(t.start)}–${esc(t.end)}</span> · ${esc(t.room || '')}</div>`).join('')}` : ''}`;
    if ($('#sCodeGo')) $('#sCodeGo').onclick = async () => {
      const v = $('#sCode').value.trim(); if (!/^\d{6}$/.test(v)) return toast('أدخل 6 أرقام', true);
      try { const r = await sapi('studentCheckin', Object.assign({ code: v, deviceId: devId() }, await stuPos())); if (!r.ok) return toast(r.error, true); $('#sRes').innerHTML = `<b style="color:#16a34a">✔ ${r.repeated ? 'سُجّل حضورك سابقاً' : 'تم تسجيل حضورك'}: ${esc(r.subject)}</b>`; $('#sCode').value = ''; } catch (e) { toast(e.message, true); }
    };
    if ($('#sScan')) $('#sScan').onclick = () => openScanner({ title: 'مسح QR القاعة', hint: 'وجّه الكاميرا نحو الرمز على شاشة القاعة', onCode: async code => {
      const r = await sapi('studentCheckin', Object.assign({ payload: code, deviceId: devId() }, await stuPos()));
      if (!r.ok) { toast(r.error, true); if (/غير مسجَّل|الجلسة/.test(r.error || '')) return; return; }
      const m = $('#sRes'); closeModal(); if (m) m.innerHTML = `<b style="color:#16a34a">✔ ${r.repeated ? 'سُجّل حضورك سابقاً' : 'تم تسجيل حضورك'}: ${esc(r.subject)}</b>`; return 'stop';
    } });
  } else if (SM.tab === 'notices') {
    clearInterval(SM.tick); body.innerHTML = stuNoticesHtml(d);
    const ids = ((d && d.notices) || []).filter(n => !n.read).map(n => n.id);
    if (ids.length && navigator.onLine) sapi('noticeRead', { student: true, ids }).then(r => { if (r.ok && d) { d.notices.forEach(n => { n.read = true; }); sCache(d); } }).catch(() => { });
  } else if (SM.tab === 'grades') {
    clearInterval(SM.tick);
    const ex = (d && d.exams) || [], gr = (d && d.grades) || [];
    body.innerHTML = (ex.length ? '<h3 style="margin:6px 0">جدولي الامتحاني</h3>' + ex.map(x => `<div class="card" style="padding:8px 12px;margin:4px 0"><b>${esc(x.name)}</b><div class="muted">${esc(x.date)} · <span dir="ltr">${esc(x.start)}–${esc(x.end)}</span> · ${esc(x.hall)} · مقعد رقم <b>${esc(x.seat)}</b></div></div>`).join('') : '')
      + '<h3 style="margin:10px 0 4px">درجاتي</h3>' + (gr.length ? gr.map(g => `<div class="card" style="padding:8px 12px;margin:4px 0"><div class="row"><b class="grow">${esc(g.subject)}</b><b style="color:${g.pass && g.total < g.pass ? '#dc2626' : '#16a34a'}">${+g.total.toFixed(2)}</b></div>
        <div class="muted">${g.comps.map(c => esc(c.name) + ': ' + (c.val == null || c.val === '' ? '—' : esc(c.val)) + '/' + esc(c.max)).join(' · ')}</div>${g.note ? '<div>ملاحظة: ' + esc(g.note) + '</div>' : ''}
        ${g.objection ? '<div class="muted">اعتراضك: ' + esc(g.objection) + '</div>' : (g.locked ? '' : `<button class="btn ghost sm" data-ob="${esc(g.subjectId)}">تقديم اعتراض / طلب مراجعة</button>`)}</div>`).join('') : '<div class="card empty">لم تُنشر درجات بعد</div>');
    body.querySelectorAll('[data-ob]').forEach(b => b.onclick = async () => { const t = prompt('اكتب سبب الاعتراض (حتى 500 حرف):'); if (!t) return; const r = await sapi('studentObjection', { subjectId: b.dataset.ob, text: t }); if (!r.ok) return toast(r.error, true); toast('وصل اعتراضك للإدارة'); studentHome(); });
  } else if (SM.tab === 'log') {
    clearInterval(SM.tick);
    const L = (d && d.log) || [];
    body.innerHTML = L.length ? `<div class="card" style="padding:0"><div class="tblwrap"><table><thead><tr><th>التاريخ</th><th>الوقت</th><th>المادة</th><th>الطريقة</th></tr></thead><tbody>${L.map(e => `<tr><td>${esc(e.date)}</td><td dir="ltr">${esc(e.time || '')}</td><td>${esc(e.subject || '')}</td><td>${esc(({ roomqr: 'QR القاعة', code: 'رمز المحاضرة', idscan: 'مسح الهوية', lecturer: 'مسح التدريسي' })[e.method] || e.method || '')}${(e.flags || []).length ? ' ⚠' : ''}</td></tr>`).join('')}</tbody></table></div></div>` : '<div class="card empty">لا توجد سجلات حضور بعد</div>';
  } else {
    clearInterval(SM.tick);
    const rows = (d && d.stats) || [];
    body.innerHTML = rows.length ? rows.map(x => `<div class="card" style="padding:8px 12px;margin:4px 0"><div class="row"><b class="grow">${esc(x.name)} <span class="badge">${TYPE[x.type] || ''}</span></b><b style="color:${stuClass(x.level)}">${x.pct}%</b></div>
       <div style="background:#e2e8f0;border-radius:99px;height:7px;margin:4px 0"><div style="width:${Math.min(100, x.pct / Math.max(1, d.banPct) * 100).toFixed(0)}%;height:7px;border-radius:99px;background:${stuClass(x.level)}"></div></div>
       <div class="muted">غياب ${x.absent} من ${x.recorded} محاضرة مسجَّلة ${x.level === 'ban' ? '— <b style="color:#dc2626">وصلتَ حدّ الحرمان</b>' : x.level === 'warn' ? '— <b style="color:#d97706">إنذار</b>' : ''}</div></div>`).join('') + `<p class="muted">الإنذار عند ${d.warnPct}% والحرمان عند ${d.banPct}%.</p>` : '<div class="card empty">لا توجد غيابات مسجَّلة بعد ✔</div>';
  }
}
