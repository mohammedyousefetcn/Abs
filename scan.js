'use strict';
/* v1.7: أدوات QR (توليد ومسح)، شاشة القاعة، مسح هويات الطلبة، إعداد تطبيق الطالب */
const _libs = {};
const loadLib = src => _libs[src] || (_libs[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete _libs[src]; rej(new Error('تعذّر تحميل المكتبة')); }; document.head.appendChild(s); }));
async function qrSvg(text) { await loadLib('vendor/qrcode.js'); const q = qrcode(0, 'M'); q.addData(String(text)); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); }
async function hmacHex(key, msg) {
  const enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
/** نافذة مسح بالكاميرا. onCode(code) تُستدعى لكل رمز جديد؛ أرجع 'stop' لإغلاق النافذة */
async function openScanner({ title, onCode, hint }) {
  showModal(title || 'مسح الرمز', `<video id="qrV" playsinline muted style="width:100%;max-height:50vh;border-radius:10px;background:#000"></video><canvas id="qrC" style="display:none"></canvas>
   <p class="muted" id="qrM">${esc(hint || 'وجّه الكاميرا نحو الرمز')}</p>
   <label class="f">أو أدخل الرمز يدوياً<input id="qrT" dir="ltr" autocomplete="off"></label>
   <div class="row end"><button class="btn ghost" id="qrGo">إرسال الرمز المكتوب</button><button class="btn ghost" data-close>إغلاق</button></div>`, true);
  let stream = null, stop = false, last = '', lastAt = 0, busy = false;
  const alive = () => !stop && document.getElementById('qrV');
  const handle = async code => {
    if (busy || !code || (code === last && Date.now() - lastAt < 4000)) return;
    busy = true; last = code; lastAt = Date.now();
    try { if ((await onCode(code)) === 'stop') { stop = true; closeModal(); } } catch (e) { toast(e.message, true); }
    busy = false;
  };
  $('#qrGo').onclick = () => handle($('#qrT').value.trim());
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('الكاميرا غير متاحة');
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const v = $('#qrV'); v.srcObject = stream; await v.play();
    const det = window.BarcodeDetector ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
    if (!det) await loadLib('vendor/jsqr.js');
    const cv = $('#qrC'), cx = cv.getContext('2d', { willReadFrequently: true });
    const loop = async () => {
      if (!alive()) { stream.getTracks().forEach(t => t.stop()); return; }
      try {
        if (v.readyState >= 2) {
          if (det) { const r = await det.detect(v); if (r.length) await handle(r[0].rawValue); }
          else { const w = v.videoWidth, h = v.videoHeight; if (w) { cv.width = w; cv.height = h; cx.drawImage(v, 0, 0, w, h); const q = jsQR(cx.getImageData(0, 0, w, h).data, w, h); if (q) await handle(q.data); } }
        }
      } catch (e) { }
      setTimeout(loop, 180);
    };
    loop();
  } catch (e) { const m = $('#qrM'); if (m) m.textContent = 'تعذّر تشغيل الكاميرا (' + e.message + '). يمكنك كتابة الرمز يدوياً.'; }
}

/* ---------- شاشة القاعة (QR متغيّر) ---------- */
let kioskTimer = null;
function kioskScreen(el) {
  clearTimeout(kioskTimer);
  const rooms = live('rooms').filter(r => isAdmin() || myDepts().includes(r.deptId)).sort(byName);
  let rid = ''; try { rid = localStorage.getItem('abs_kroom') || ''; } catch (e) { }
  if (!rooms.find(r => r.id === rid)) rid = rooms[0] ? rooms[0].id : '';
  el.innerHTML = `<div class="card" style="text-align:center"><div class="filters" style="justify-content:center"><select id="kRoom">${rooms.map(r => `<option value="${r.id}"${r.id === rid ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select><button class="btn ghost" id="kFull">ملء الشاشة</button></div>
   <div id="kSlot" style="font-size:1.4rem;margin:6px 0">—</div><div id="kQr" style="width:min(78vw,60vh);margin:0 auto"></div><div class="muted" id="kTtl"></div>
   <p class="muted">يمسح الطلبة والتدريسيون هذا الرمز من تطبيقهم. يتغيّر تلقائياً ولا يصلح خارج القاعة.</p></div>`;
  if (!rid) { $('#kSlot').textContent = 'لا توجد قاعات. أضِف قاعة من «القاعات والمختبرات».'; return; }
  $('#kRoom').onchange = e => { try { localStorage.setItem('abs_kroom', e.target.value); } catch (x) { } kioskScreen(el); };
  $('#kFull').onclick = () => { const d = document.documentElement; (d.requestFullscreen || d.webkitRequestFullscreen || (() => { })).call(d); };
  const tick = async () => {
    if (route !== 'kiosk' || !document.body.contains(el)) return;
    let wait = 4000;
    try {
      const r = await api('kiosk', { roomId: rid });
      if (r.ok) { $('#kQr').innerHTML = await qrSvg(r.payload); $('#kSlot').textContent = r.slot ? `${r.slot.subject} — ${TYPE[r.slot.type] || ''}${r.slot.section ? ' — شعبة ' + r.slot.section : ''} (${r.slot.start}–${r.slot.end})` : 'لا توجد محاضرة الآن في ' + r.room; $('#kTtl').textContent = 'يتغيّر بعد ' + r.ttl + ' ث'; wait = Math.max(1500, Math.min(r.ttl * 1000 - 500, (r.windowSec * 1000) / 2)); }
      else $('#kTtl').textContent = r.error;
    } catch (e) { $('#kTtl').textContent = e.message; }
    kioskTimer = setTimeout(tick, wait);
  };
  tick();
}

/* ---------- مسح التدريسي لهويات الطلبة (داخل تسجيل الغياب) ---------- */
const attCfg = () => Object.assign({ tabletQR: true, lecturerScan: true }, get('settings', 'attend') || {});
function mobilePanel(s) {
  const a = attCfg(), on = s.attendMethods && s.attendMethods.length ? s.attendMethods : ['tabletQR', 'lecturerScan', 'code'].filter(k => a[k]);
  if (!on.length) return '';
  return `<div class="card" style="padding:8px 12px"><div class="row">${on.includes('code') ? '<button class="btn ghost sm" id="mCode">🔢 رمز المحاضرة</button>' : ''}${on.includes('lecturerScan') ? '<button class="btn ghost sm" id="mScan">📲 مسح هويات الطلبة</button>' : ''}<button class="btn ghost sm" id="mLoad">⬇ جلب حضور الموبايل (${on.includes('tabletQR') ? 'QR القاعة' : ''}${on.length > 1 ? ' + ' : ''}${on.includes('lecturerScan') ? 'مسح الهوية' : ''})</button></div></div>`;
}
function mobileBind(s, list, rerender) {
  if ($('#mScan')) $('#mScan').onclick = () => openScanner({ title: 'مسح هوية طالب', hint: 'اطلب من الطالب فتح هويته الرقمية ووجّه الكاميرا نحو الرمز', onCode: async code => { const r = await api('scanStudent', { subjectId: s.id, type: att.type, section: att.section, payload: code }); if (!r.ok) { toast(r.error, true); return; } toast('✔ ' + r.name + (r.repeated ? ' (مسجَّل سابقاً)' : '')); showScanPhoto(r); } });
  if ($('#mCode')) $('#mCode').onclick = () => {
    showModal('رمز المحاضرة', '<div style="text-align:center"><div id="mcV" style="font-size:3.6rem;font-weight:700;letter-spacing:.2em;direction:ltr;color:#1e3a8a">······</div><div class="muted" id="mcT"></div><p class="muted">اعرض الرمز على السبورة ليدخله الطلبة في تطبيقهم (تبويب «حضوري»). يتغيّر كل دقيقة.</p><button class="btn ghost" data-close>إغلاق</button></div>');
    const tick = async () => { if (!$('#mcV')) return; let w = 5000; try { const r = await api('classCode', { subjectId: s.id, type: att.type, section: att.section }); if (r.ok) { $('#mcV').textContent = r.code; $('#mcT').textContent = 'يتغيّر بعد ' + r.ttl + ' ثانية'; w = Math.min(15000, r.ttl * 1000 + 300); } else $('#mcT').textContent = r.error; } catch (e) { $('#mcT').textContent = e.message; } setTimeout(tick, w); };
    tick();
  };
  if ($('#mLoad')) $('#mLoad').onclick = async () => {
    try {
      if (!navigator.onLine) throw new Error('يلزم اتصال بالإنترنت');
      const r = await api('attList', { subjectId: s.id, type: att.type, section: att.section, date: att.date }); if (!r.ok) throw new Error(r.error || 'فشل');
      const ids = new Set(r.list.map(x => x.studentId)), n = list.filter(x => ids.has(x.id)).length;
      if (!confirm('حضر بالموبايل ' + n + ' طالب من ' + list.length + '.\nسيُعيَّن الباقون «غائب» (أو «مجاز» إن كانت لهم إجازة). متابعة؟')) return;
      att.states = {}; list.forEach(x => { if (!ids.has(x.id)) att.states[x.id] = leaveFor(x, att.date) ? 'excused' : 'absent'; });
      rerender();
    } catch (e) { toast(e.message, true); }
  };
}

/* ---------- إعداد تطبيق الطالب ورموز التفعيل ---------- */
const SAPP = { dept: '', stage: '', list: null };
function studentAppScreen(el) {
  const a = Object.assign({ tabletQR: true, lecturerScan: true, code: false, geo: false, bind: false, windowSec: 20 }, get('settings', 'attend') || {}), sm = (get('settings', 'student') || {}).mode || 'selfset', psf = (get('settings', 'student') || {}).photoSelf !== false;
  el.innerHTML = `<div class="card"><h2>تطبيق الطالب والهوية الرقمية</h2><p class="muted">يدخل الطلبة من الرابط نفسه (زر «دخول الطلبة» في صفحة الدخول). حدّد هنا طرق الحضور المسموحة وطريقة تفعيل الحسابات.</p>
   <form id="saF"><h3 style="margin:8px 0">طرق الحضور بالموبايل</h3>
   <label class="f chk"><input type="checkbox" name="tabletQR"${a.tabletQR !== false ? ' checked' : ''}> الطالب يمسح QR المتغيّر على شاشة القاعة</label>
   <label class="f chk"><input type="checkbox" name="lecturerScan"${a.lecturerScan !== false ? ' checked' : ''}> التدريسي يمسح هوية الطالب الرقمية</label>
   <label class="f chk"><input type="checkbox" name="code"${a.code ? ' checked' : ''}> الطالب يدخل رمز المحاضرة (6 أرقام) يعرضه التدريسي</label>
   <label class="f chk"><input type="checkbox" name="geo"${a.geo ? ' checked' : ''}> اشتراط موقع الطالب ضمن نطاق الكلية (يُعلَّم «بلا موقع/خارج النطاق»)</label>
   <label class="f chk"><input type="checkbox" name="bind"${a.bind ? ' checked' : ''}> ربط حساب الطالب بجهاز واحد (لمسح QR القاعة)</label>
   <label class="f">مدة صلاحية QR القاعة (ثانية)<input name="windowSec" type="number" min="10" max="120" value="${a.windowSec || 20}"></label>
   <p class="muted">يمكن تخصيص الطرق لكل مادة من نموذج المادة.</p>
   <h3 style="margin:8px 0">تفعيل حسابات الطلبة</h3>
   <label class="f">الطريقة<select name="mode"><option value="selfset"${sm === 'selfset' ? ' selected' : ''}>رمز تفعيل يُسلَّم للطالب، وهو ينشئ كلمة مروره (الافتراضي)</option><option value="pin"${sm === 'pin' ? ' selected' : ''}>رمز PIN تحدده الإدارة ويكون كلمة المرور مباشرة</option><option value="card"${sm === 'card' ? ' selected' : ''}>مسح باركود البطاقة المطبوعة لتعبئة الرقم ثم رمز التفعيل</option></select></label>
   <label class="chk"><input type="checkbox" name="photoSelf"${psf ? ' checked' : ''}> يسمح للطالب برفع صورته بنفسه من تطبيقه (ما لم تُعتمد صورته)</label>
   <button class="btn" type="submit">حفظ الإعداد</button></form></div>
  <div class="card"><h2>رموز التفعيل</h2><div class="filters"><select id="sapD"><option value="">كل الأقسام</option>${live('departments').filter(d => isAdmin() || seesAll() || myDepts().includes(d.id)).sort(byName).map(d => `<option value="${d.id}"${d.id === SAPP.dept ? ' selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
   <select id="sapS"><option value="">كل المراحل</option>${[1, 2, 3, 4].map(n => `<option value="${n}"${String(n) === SAPP.stage ? ' selected' : ''}>المرحلة ${STAGE[n]}</option>`).join('')}</select>
   <button class="btn" id="sapGen">توليد الرموز (للطلبة بلا رمز)</button><button class="btn ghost" id="sapRe">إعادة توليد لغير المفعّلين</button></div>
   <div id="sapOut"></div></div>`;
  $('#sapD').onchange = e => { SAPP.dept = e.target.value; }; $('#sapS').onchange = e => { SAPP.stage = e.target.value; };
  $('#saF').onsubmit = async e => {
    e.preventDefault(); const f = e.target, g = n => f.querySelector('[name=' + n + ']');
    try { const r = await api('attendConfig', { attend: { tabletQR: g('tabletQR').checked, lecturerScan: g('lecturerScan').checked, code: g('code').checked, geo: g('geo').checked, bind: g('bind').checked, windowSec: +g('windowSec').value }, student: { mode: g('mode').value, photoSelf: g('photoSelf').checked } }); if (!r.ok) throw new Error(r.error || 'فشل'); for (const k of Object.keys(r.cfg)) { DB.settings.set(r.cfg[k].id, r.cfg[k]); try { await txMulti(['settings'], 'readwrite', st => st.settings.put(r.cfg[k])); } catch (x) { } } toast('تم حفظ الإعداد'); } catch (x) { toast(x.message, true); }
  };
  const gen = async regen => {
    const ids = live('students').filter(x => (!SAPP.dept || x.deptId === SAPP.dept) && (!SAPP.stage || String(x.stage) === SAPP.stage) && (isAdmin() || seesAll() || myDepts().includes(x.deptId))).map(x => x.id);
    if (!ids.length) return toast('لا يوجد طلبة بهذه المواصفات', true);
    if (regen && !confirm('سيُنشأ رمز جديد لكل طالب ما فعّل حسابه بعد (والرمز القديم يبطل). متابعة؟')) return;
    try {
      if (!navigator.onLine) throw new Error('يلزم اتصال بالإنترنت');
      const out = []; for (let i = 0; i < ids.length; i += 300) { const r = await api('studentCodes', { ids: ids.slice(i, i + 300), regenerate: !!regen }); if (!r.ok) throw new Error(r.error || 'فشل'); out.push(...r.list); }
      SAPP.list = out; showCodes(el); toast('تم توليد الرموز ورفعها'); if (typeof refreshAll === 'function') refreshAll();
    } catch (e) { toast(e.message, true); }
  };
  $('#sapGen').onclick = () => gen(false); $('#sapRe').onclick = () => gen(true);
  if (SAPP.list) showCodes(el);
}
function showCodes(el) {
  const L = SAPP.list || [], url = location.origin + location.pathname.replace(/[^/]*$/, '') + '#student';
  $('#sapOut').innerHTML = `<p class="muted">${L.length} طالب · رموز ظاهرة: ${L.filter(x => x.code).length} · مفعّلون: ${L.filter(x => x.activated).length}</p><div class="row"><button class="btn ghost" id="sapCsv">تصدير CSV</button><button class="btn ghost" id="sapPrint">طباعة قسائم الرموز</button></div>
   <div class="tblwrap"><table><thead><tr><th>الرقم الجامعي</th><th>الاسم</th><th>الرمز</th><th>الحالة</th></tr></thead><tbody>${L.slice(0, 300).map(x => `<tr><td>${esc(x.studentNo)}</td><td>${esc(x.name)}</td><td dir="ltr">${esc(x.code || '—')}</td><td>${x.activated ? 'مفعّل' : 'بانتظار التفعيل'}</td></tr>`).join('')}</tbody></table></div>${L.length > 300 ? '<p class="muted">يظهر أول 300 فقط، والتصدير والطباعة يشملان الكل.</p>' : ''}`;
  $('#sapCsv').onclick = () => downloadCsv('رموز-تفعيل-الطلبة-' + today() + '.csv', [['الرقم الجامعي', 'الاسم', 'الرمز', 'الحالة']].concat(L.map(x => [x.studentNo, x.name, x.code, x.activated ? 'مفعّل' : 'بانتظار'])));
  $('#sapPrint').onclick = () => printHtml('قسائم تفعيل', `<style>.sl{display:inline-block;width:48%;border:1px dashed #64748b;padding:8px;margin:1%;box-sizing:border-box;font-size:12px}</style><h3>قسائم تفعيل تطبيق الطالب</h3>${L.filter(x => x.code).map(x => `<div class="sl"><b>${esc(x.name)}</b><br>الرقم الجامعي: ${esc(x.studentNo)}<br>رمز التفعيل: <b dir="ltr">${esc(x.code)}</b><br>الرابط: <span dir="ltr">${esc(url)}</span></div>`).join('')}`);
}

/** يعرض صورة الطالب بعد مسح هويته ليتأكد التدريسي أن حامل الهاتف هو صاحبه */
function showScanPhoto(r) {
  document.querySelectorAll('.scanph').forEach(x => x.remove());
  const d = document.createElement('div'); d.className = 'scanph';
  d.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99999;background:#fff;border:2px solid #16a34a;border-radius:10px;padding:6px;text-align:center;box-shadow:0 4px 16px #0004;font-size:.85rem';
  d.innerHTML = (r.photo ? `<img src="${esc(r.photo)}" alt="" style="width:90px;height:120px;object-fit:cover;border-radius:6px;display:block">` : '<div style="width:90px;height:60px;line-height:60px;color:#94a3b8">بلا صورة</div>') + `<b>${esc(r.name)}</b>`;
  document.body.appendChild(d); setTimeout(() => d.remove(), 4000);
}
