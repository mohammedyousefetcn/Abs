'use strict';
/* ---------- 2.0: التبليغات والإشعارات ---------- */
const NT_TONES = { custom: 'ملف صوتي من جهازي', bell: 'جرس', chime: 'نغمة ناعمة', beep: 'تنبيه قصير', alarm: 'تنبيه قوي', none: 'بلا صوت' };
const ntPrefs = () => { try { return Object.assign({ on: true, system: true, sound: 'chime', vibrate: true, quietFrom: '', quietTo: '' }, JSON.parse(localStorage.getItem('abs_ntpref') || '{}')); } catch (e) { return { on: true, system: true, sound: 'chime', vibrate: true, quietFrom: '', quietTo: '' }; } };
const ntSave = p => { try { localStorage.setItem('abs_ntpref', JSON.stringify(p)); } catch (e) { } };
let _ac = null;
let _au = null;
function playTone(kind) {
  if (!kind || kind === 'none') return;
  if (kind === 'custom') {
    let d = ''; try { d = localStorage.getItem('abs_ntsound') || ''; } catch (e) { }
    if (!d) return playTone('chime');
    try { if (_au) _au.pause(); _au = new Audio(d); _au.volume = 1; const pr = _au.play(); if (pr && pr.catch) pr.catch(() => { }); } catch (e) { }
    return;
  }
  try {
    _ac = _ac || new (window.AudioContext || window.webkitAudioContext)(); const ac = _ac; if (ac.state === 'suspended') ac.resume();
    const seq = { bell: [[880, .0, .5], [1320, .12, .6]], chime: [[660, 0, .25], [880, .2, .25], [1100, .4, .4]], beep: [[1000, 0, .15]], alarm: [[900, 0, .2], [600, .25, .2], [900, .5, .2], [600, .75, .2]] }[kind] || [];
    seq.forEach(([f, t, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = kind === 'bell' ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.setValueAtTime(.0001, ac.currentTime + t); g.gain.exponentialRampToValueAtTime(.25, ac.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + t + d); o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + d + .05); });
  } catch (e) { }
}
const inQuiet = p => { if (!p.quietFrom || !p.quietTo) return false; const n = new Date(), m = n.getHours() * 60 + n.getMinutes(), f = p.quietFrom.split(':'), t = p.quietTo.split(':'), a = +f[0] * 60 + +f[1], b = +t[0] * 60 + +t[1]; return a <= b ? (m >= a && m < b) : (m >= a || m < b); };
function notifyOne(title, body, tag) {
  const p = ntPrefs(); if (!p.on) return;
  const quiet = inQuiet(p);
  if (!quiet) { playTone(p.sound); if (p.vibrate && navigator.vibrate) try { navigator.vibrate([120, 60, 120]); } catch (e) { } }
  if (typeof toast === 'function') toast('🔔 ' + title);
  if (p.system && 'Notification' in window && Notification.permission === 'granted' && !quiet) {
    const opt = { body: String(body || '').slice(0, 140), tag: tag || 'abs', icon: 'icon-192.png', dir: 'rtl', lang: 'ar' };
    try { if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(r => r.showNotification(title, opt)).catch(() => new Notification(title, opt)); else new Notification(title, opt); } catch (e) { }
  }
}
/* حالة القراءة محلياً لكل مستخدم */
const ntKey = k => 'abs_nt_' + k + '_' + ((typeof me === 'function' && me()) ? me().id : 'x');
const ntSet = k => { try { return new Set(JSON.parse(localStorage.getItem(ntKey(k)) || '[]')); } catch (e) { return new Set(); } };
const ntStore = (k, s) => { try { localStorage.setItem(ntKey(k), JSON.stringify([...s].slice(-500))); } catch (e) { } };
const staffNotices = () => live('notices').sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.at - a.at).filter(n => !n.expires || n.expires >= today());
const ntUnread = () => { const r = ntSet('read'); return staffNotices().filter(n => n.createdBy !== me().id && !r.has(n.id)).length; };
function ntBadge() { try { const n = ntUnread(); document.querySelectorAll('[data-nav=notices]').forEach(a => { a.dataset.badge = n; const b = a.querySelector('.ntb'); if (n) { if (b) b.textContent = n; else a.insertAdjacentHTML('beforeend', ' <span class="ntb" style="background:#dc2626;color:#fff;border-radius:99px;padding:0 6px;font-size:.75rem">' + n + '</span>'); } else if (b) b.remove(); }); document.title = (n ? '(' + n + ') ' : '') + (brand().appName || document.title.replace(/^\(\d+\) /, '')); } catch (e) { } }
function ntCheck() {
  if (typeof me !== 'function' || !state.user || !me() || me().role === 'kiosk') return;
  const seen = ntSet('seen'), first = !localStorage.getItem(ntKey('seen'));
  const fresh = staffNotices().filter(n => n.createdBy !== me().id && !seen.has(n.id));
  fresh.forEach(n => seen.add(n.id)); ntStore('seen', seen);
  if (!first) fresh.slice(0, 3).forEach(n => notifyOne(n.title, n.body, 'nt-' + n.id));
  ntBadge();
}
setInterval(ntCheck, 8000);
document.addEventListener('click', () => { try { if (_ac && _ac.state === 'suspended') _ac.resume(); } catch (e) { } }, { once: true });

const AUD = { sub: '' };
function noticesScreen(el) {
  const p = ntPrefs(), canSend = can('manageNotices'), list = staffNotices(), rd = ntSet('read');
  const depts = live('departments').filter(d => isAdmin() || seesAll() || myDepts().includes(d.id)).sort(byName);
  el.innerHTML = `${canSend ? '<div class="row" style="margin-bottom:8px"><button class="btn" id="ntNew">➕ تبليغ جديد</button></div>' : ''}
   <div class="card"><h2>التبليغات</h2>${list.map(n => `<div class="card" style="padding:10px 12px;margin:6px 0;${n.pinned ? 'border-right:4px solid #d97706' : ''}${n.createdBy !== me().id && !rd.has(n.id) ? ';background:#eff6ff' : ''}">
     <div class="row"><b class="grow">${n.pinned ? '📌 ' : ''}${esc(n.title)}</b><span class="muted">${esc(new Date(n.at).toLocaleString('ar-IQ'))}</span></div>
     <div style="white-space:pre-wrap;margin:4px 0">${esc(n.body)}</div>
     <div class="muted">من: ${esc(n.createdByName || '')} · إلى: ${n.toStaff !== false ? 'الكادر' : ''}${n.toStaff !== false && n.toStudents ? ' + ' : ''}${n.toStudents ? 'الطلبة' : ''}${(n.deptIds || []).length ? ' · ' + (n.deptIds || []).map(deptName).join('، ') : ' · كل الأقسام'}</div>
     ${n.createdBy === me().id || isAdmin() ? `<div class="row"><button class="btn ghost sm" data-st="${n.id}">📊 من قرأه</button><button class="btn ghost sm" data-ed="${n.id}">تعديل</button><button class="btn ghost sm" data-dl="${n.id}">حذف</button></div>` : ''}</div>`).join('') || '<div class="empty">لا توجد تبليغات</div>'}</div>
   <div class="card"><h2>إعدادات الإشعارات (على هذا الجهاز)</h2><form id="ntF">
    <label class="f chk"><input type="checkbox" name="on"${p.on ? ' checked' : ''}> تفعيل الإشعارات داخل التطبيق</label>
    <label class="f chk"><input type="checkbox" name="system"${p.system ? ' checked' : ''}> إشعارات النظام (خارج التطبيق) ما دام التطبيق مفتوحاً</label>
    <label class="f chk"><input type="checkbox" name="vibrate"${p.vibrate ? ' checked' : ''}> اهتزاز</label>
    <div class="row"><label class="f grow">الصوت<select name="sound">${Object.entries(NT_TONES).map(([k, v]) => `<option value="${k}"${p.sound === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label><button type="button" class="btn ghost" id="ntTest">تجربة</button></div>
    <div class="row"><label class="f grow">نغمة مخصّصة من ملف (mp3 / wav / ogg، حتى 1.5 ميغابايت)<input type="file" id="ntFile" accept="audio/*"></label><button type="button" class="btn ghost" id="ntFileDel">حذف النغمة المخصّصة</button></div>
    <p class="muted" id="ntFileSt">${(() => { try { return localStorage.getItem('abs_ntsound') ? 'تم اختيار ملف صوتي ✔ (اختر «ملف صوتي من جهازي» من قائمة الصوت ثم احفظ)' : 'لا يوجد ملف مخصّص بعد'; } catch (e) { return ''; } })()}</p>
    <div class="row"><label class="f grow">ساعات الهدوء من<input type="time" name="quietFrom" value="${esc(p.quietFrom)}"></label><label class="f grow">إلى<input type="time" name="quietTo" value="${esc(p.quietTo)}"></label></div>
    <p class="muted" id="ntPerm">${'Notification' in window ? (Notification.permission === 'granted' ? 'إذن إشعارات النظام: ممنوح ✔' : Notification.permission === 'denied' ? 'إذن الإشعارات محظور من المتصفح. فعّله من إعدادات الموقع.' : 'اضغط حفظ لطلب إذن الإشعارات.') : 'المتصفح لا يدعم إشعارات النظام.'}</p>
    <p class="muted">التطبيق يتحقق من الجديد كل 30 ثانية ويبقى يعمل في الخلفية ما لم تغلقه تماماً. الإشعار بعد الإغلاق الكامل يتطلب خدمة دفع (Web Push) وهي متاحة عند التشغيل على الخادم المستقل فقط.</p>
    <button class="btn" type="submit">حفظ</button></form></div>`;
  const r2 = ntSet('read'); const ids = list.filter(n => n.createdBy !== me().id && !r2.has(n.id)).map(n => n.id);
  if (ids.length) { ids.forEach(i => r2.add(i)); ntStore('read', r2); if (navigator.onLine) api('noticeRead', { ids }).catch(() => { }); setTimeout(ntBadge, 50); }
  $('#ntFile').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 1.5 * 1024 * 1024) { e.target.value = ''; return toast('الملف كبير. اختر ملفاً أقصر من 1.5 ميغابايت', true); }
    const r = new FileReader();
    r.onload = () => { try { localStorage.setItem('abs_ntsound', r.result); $('#ntF [name=sound]').value = 'custom'; $('#ntFileSt').textContent = 'تم اختيار: ' + f.name + ' ✔ (اضغط حفظ)'; playTone('custom'); } catch (x) { toast('تعذّر حفظ الملف على هذا الجهاز (المساحة ممتلئة)', true); } };
    r.readAsDataURL(f);
  };
  $('#ntFileDel').onclick = () => { try { localStorage.removeItem('abs_ntsound'); } catch (x) { } if ($('#ntF [name=sound]').value === 'custom') $('#ntF [name=sound]').value = 'chime'; $('#ntFileSt').textContent = 'حُذفت النغمة المخصّصة'; };
  $('#ntTest').onclick = () => playTone($('#ntF [name=sound]').value);
  $('#ntF').onsubmit = async e => {
    e.preventDefault(); const f = e.target, g = n => f.querySelector('[name=' + n + ']');
    ntSave({ on: g('on').checked, system: g('system').checked, vibrate: g('vibrate').checked, sound: g('sound').value, quietFrom: g('quietFrom').value, quietTo: g('quietTo').value });
    if (g('system').checked && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (x) { } }
    toast('تم الحفظ'); noticesScreen(el);
  };
  const form = rec => openForm({
    title: rec ? 'تعديل تبليغ' : 'تبليغ جديد', values: rec || { toStaff: true, toStudents: false },
    fields: [{ key: 'title', label: 'العنوان', required: true }, { key: 'body', label: 'النص', type: 'textarea', required: true },
      { key: 'toStaff', label: 'إلى الكادر', type: 'checkbox' }, { key: 'toStudents', label: 'إلى الطلبة', type: 'checkbox' },
      { key: 'deptIds', label: 'الأقسام (اتركها فارغة = كل الأقسام ضمن صلاحيتك للمدير)', type: 'checks', options: depts.map(d => [d.id, d.name]) },
      { key: 'stages', label: 'المراحل للطلبة (فارغ = الكل)', type: 'checks', options: [1, 2, 3, 4].map(n => [String(n), 'المرحلة ' + STAGE[n]]) },
      { key: 'roles', label: 'أدوار الكادر (فارغ = الكل)', type: 'checks', options: Object.entries(ROLE).filter(([k]) => k !== 'admin' && k !== 'kiosk') },
      { key: 'pinned', label: 'تثبيت في أعلى القائمة', type: 'checkbox' }, { key: 'expires', label: 'ينتهي في تاريخ (اختياري)', type: 'date' }],
    onSave: async v => {
      if (!v.toStaff && !v.toStudents) throw new Error('اختر الكادر أو الطلبة');
      if (!isAdmin() && !(v.deptIds || []).length) throw new Error('حدّد قسماً واحداً على الأقل');
      const o = Object.assign(rec ? Object.assign({}, rec) : { id: uid('nt'), deleted: false, at: Date.now(), createdBy: me().id, createdByName: me().name }, v, { stages: (v.stages || []).map(String) });
      await saveRec('notices', o); toast('تم النشر'); noticesScreen(el);
    }
  });
  if ($('#ntNew')) $('#ntNew').onclick = () => form(null);
  el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => form(get('notices', b.dataset.ed)));
  el.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => { if (!confirm('حذف التبليغ؟')) return; await saveRec('notices', Object.assign({}, get('notices', b.dataset.dl), { deleted: true })); noticesScreen(el); });
  el.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
    try { const r = await api('noticeStats', { id: b.dataset.st }); if (!r.ok) throw new Error(r.error || 'فشل'); showModal('من قرأ التبليغ', `<p>قرأه ${r.reads.length} (طلبة مستهدفون: ${r.audience.students} · كادر مستهدف: ${r.audience.staff})</p><div class="tblwrap"><table><thead><tr><th>الاسم</th><th>النوع</th><th>وقت القراءة</th></tr></thead><tbody>${r.reads.map(x => `<tr><td>${esc(x.name)}</td><td>${x.kind === 'student' ? 'طالب' : 'كادر'}</td><td dir="ltr">${esc(x.time)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">لم يقرأه أحد بعد</td></tr>'}</tbody></table></div><div class="row"><button class="btn ghost" data-close>إغلاق</button></div>`, true); } catch (e) { toast(e.message, true); }
  });
  ntBadge();
}
/* تبويب التبليغات في بوابة الطالب + إشعارات الطالب */
function stuNoticesHtml(d) {
  const L = (d && d.notices) || [];
  return L.map(n => `<div class="card" style="padding:10px 12px;margin:6px 0;${n.pinned ? 'border-right:4px solid #d97706;' : ''}${n.read ? '' : 'background:#eff6ff'}"><div class="row"><b class="grow">${n.pinned ? '📌 ' : ''}${esc(n.title)}</b><span class="muted">${esc(new Date(n.at).toLocaleDateString('ar-IQ'))}</span></div><div style="white-space:pre-wrap">${esc(n.body)}</div><div class="muted">${esc(n.by)}</div></div>`).join('') || '<div class="card empty">لا توجد تبليغات</div>';
}
function stuNotifyDiff(oldD, newD) {
  const seen = new Set(((oldD && oldD.notices) || []).map(n => n.id));
  ((newD && newD.notices) || []).filter(n => !seen.has(n.id) && !n.read).slice(0, 3).forEach(n => notifyOne(n.title, n.body, 'nt-' + n.id));
}
