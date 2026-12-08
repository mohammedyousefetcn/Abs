'use strict';
/* ====== الصلاحيات حسب الكلية والمستخدم + قالب Excel + استيراد/تصدير + صفحة الكلية (perms.js) ====== */

/* ---------- كتابة ملف xlsx بدون مكتبات (ZIP بلا ضغط) ---------- */
const _crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = _crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  const u16 = n => [n & 255, (n >> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  files.forEach(f => {
    const nm = enc.encode(f.name), d = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(d);
    const lh = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 33, 0, ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(nm.length), 0, 0]);
    parts.push(lh, nm, d);
    cen.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 33, 0, ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(nm.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), nm);
    off += lh.length + nm.length + d.length;
  });
  const cl = cen.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cl), ...u32(off), 0, 0]);
  return new Blob([...parts, ...cen, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
const _colL = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const _x = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
/** sheets: [{name, rows:[[..]], widths:[..], listCols:{from,to,rows,list:'نعم,لا'}}] — الصف الأول ترويسة */
function buildXlsx(sheets) {
  const sheetXml = sh => {
    const rows = sh.rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => v === '' || v == null ? '' : `<c r="${_colL(ci)}${ri + 1}" t="inlineStr"${ri === 0 && !sh.plain ? ' s="1"' : ''}><is><t xml:space="preserve">${_x(v)}</t></is></c>`).join('')}</row>`).join('');
    const w = (sh.widths || []).map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('');
    const dv = sh.valid ? `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="قيمة غير صحيحة" error="اختر نعم أو لا" sqref="${sh.valid.sqref}"><formula1>"${sh.valid.list}"</formula1></dataValidation></dataValidations>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"${sh.first ? ' tabSelected="1"' : ''}>${sh.plain ? '' : '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>${w ? `<cols>${w}</cols>` : ''}<sheetData>${rows}</sheetData>${dv}</worksheet>`;
  };
  sheets.forEach((s, i) => { s.first = i === 0; });
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView rightToLeft="1"/></bookViews><sheets>${sheets.map((s, i) => `<sheet name="${_x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf></cellXfs></styleSheet>' }
  ].concat(sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })));
  return zipStore(files);
}
function saveBlob(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

/* ---------- منطق الصلاحيات ---------- */
const PERM_HEAD = ['الاسم', 'اسم المستخدم', 'الكلية', 'الدور'];
const YES = v => /^\s*(نعم|yes|y|true|1|✔|✓|x|صح|مفعل|مفعّل)\s*$/i.test(String(v));
const NO = v => /^\s*(لا|no|n|false|0|✖|✗|خطأ|غير مفعل)\s*$/i.test(String(v));
const pBool = v => YES(v) ? true : NO(v) ? false : null;
const permLabel = a => (ACTIONS.find(x => x[0] === a) || [a, a])[1];
function permData() { const s = get('settings', 'main') || {}; const c = o => JSON.parse(JSON.stringify(o || {})); return { perms: c(s.perms), collegePerms: c(s.collegePerms), userPerms: c(s.userPerms) }; }
function permClean(P) {
  Object.keys(P.collegePerms).forEach(c => { Object.keys(P.collegePerms[c]).forEach(r => { if (!Object.keys(P.collegePerms[c][r]).length) delete P.collegePerms[c][r]; }); if (!Object.keys(P.collegePerms[c]).length) delete P.collegePerms[c]; });
  Object.keys(P.userPerms).forEach(u => { if (!Object.keys(P.userPerms[u]).length) delete P.userPerms[u]; });
  return P;
}
async function permSave(P) { permClean(P); await saveRec('settings', Object.assign({ id: 'main', deleted: false }, get('settings', 'main'), { perms: P.perms, collegePerms: P.collegePerms, userPerms: P.userPerms })); }
const roleOf = r => (typeof ROLE !== 'undefined' && ROLE[r]) || r;
const staffUsers = () => live('users').filter(u => u.role && u.role !== 'admin' && u.role !== 'kiosk' && u.role !== 'student');

/* ---------- شاشة تحديد الصلاحيات ---------- */
let PS = { scope: '' };
function permsScreen(el) {
  const admin = isAdmin(), P = permData(), sc = PS.scope;
  if (sc && !get('colleges', sc)) PS.scope = '';
  const colleges = live('colleges').sort(byName);
  const gEff = (role, a) => { const p = P.perms[role]; return p && Object.prototype.hasOwnProperty.call(p, a) ? !!p[a] : !!(DEFAULT_PERMS[role] || {})[a]; };
  const cVal = (role, a) => { const p = ((P.collegePerms[PS.scope] || {})[role]) || {}; return Object.prototype.hasOwnProperty.call(p, a) ? !!p[a] : null; };
  const cell = (r, a) => {
    const lock = !admin && a === 'managePerms';
    if (!PS.scope) return `<td><input type="checkbox" data-r="${r}" data-a="${a}"${gEff(r, a) ? ' checked' : ''}${lock ? ' disabled' : ''}></td>`;
    const v = cVal(r, a), g = gEff(r, a);
    return `<td><button type="button" class="pc ${v === null ? 'inh' : v ? 'on' : 'off'}" data-r="${r}" data-a="${a}" data-v="${v === null ? '' : v ? '1' : '0'}" data-g="${g ? 1 : 0}"${lock ? ' disabled' : ''}>${v === null ? (g ? '✔' : '✖') : v ? '✔' : '✖'}</button></td>`;
  };
  const exc = Object.keys(P.userPerms).map(id => ({ id, u: get('users', id) })).filter(x => x.u && !x.u.deleted);
  if (!admin) return grantScreen(el, P);
  el.innerHTML = `<style>.pc{min-width:34px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer;padding:2px 6px}.pc.inh{color:#94a3b8;background:#f8fafc}.pc.on{background:#dcfce7;color:#166534;border-color:#16a34a}.pc.off{background:#fee2e2;color:#991b1b;border-color:#dc2626}</style>
   <div class="card"><h2>تحديد الصلاحيات</h2>
   <p class="muted">الصلاحيات تُحدَّد على ثلاثة مستويات، والأعلى يغلب الأدنى: <b>استثناء المستخدم</b> ← <b>صلاحيات الدور في كلية معيّنة</b> ← <b>صلاحيات الدور العامة</b>. مدير النظام يملك كل شيء دائماً.${admin ? '' : ' (يمكنك تعديل الصلاحيات، أما منح صلاحية «تحديد الصلاحيات» فلمدير النظام فقط).'}</p>
   <div class="row"><label class="f">النطاق<select id="pScope"><option value="">عام (كل الكليات)</option>${colleges.map(c => `<option value="${c.id}"${PS.scope === c.id ? ' selected' : ''}>كلية: ${esc(c.name)}</option>`).join('')}</select></label>
   ${admin ? `<button class="btn ghost" id="pTpl">⬇ قالب الصلاحيات (Excel)</button><button class="btn ghost" id="pImp">📥 استيراد الصلاحيات</button><button class="btn ghost" id="pExp">📤 تصدير الصلاحيات</button><input type="file" id="pFile" accept=".xlsx,.csv,.txt" hidden>` : ''}</div>
   ${PS.scope ? '<p class="muted">اضغط الخلية للتبديل: <span class="pc inh">✔</span> رمادي = يتبع الإعداد العام، <span class="pc on">✔</span> = مفعّلة لهذه الكلية، <span class="pc off">✖</span> = معطّلة لهذه الكلية.</p>' : ''}
   <div class="tblwrap"><table class="ptable"><thead><tr><th>الصلاحية</th>${PERM_ROLES.map(r => `<th>${roleOf(r)}</th>`).join('')}</tr></thead><tbody>
   ${ACTIONS.map(([a, l]) => `<tr><td>${l}</td>${PERM_ROLES.map(r => cell(r, a)).join('')}</tr>`).join('')}</tbody></table></div>
   <div class="row end"><button class="btn ghost" id="pDef">${PS.scope ? 'إزالة تخصيص هذه الكلية' : 'استرجاع الافتراضي'}</button><button class="btn" id="pSave">حفظ الصلاحيات</button></div></div>
   <div class="card"><h2>استثناءات المستخدمين</h2><p class="muted">صلاحيات خاصة بشخص معيّن تختلف عن دوره (تأتي غالباً من استيراد الشيت).</p>
   <div class="row"><label class="f grow">مستخدم<select id="pUser"><option value="">— اختر مستخدماً —</option>${staffUsers().sort(byName).map(u => `<option value="${u.id}">${esc(u.name)} (${roleOf(u.role)})</option>`).join('')}</select></label><button class="btn" id="pUserGo">تعديل صلاحياته</button></div>
   ${exc.length ? `<div class="tblwrap"><table><thead><tr><th>المستخدم</th><th>الدور</th><th>عدد الاستثناءات</th><th></th></tr></thead><tbody>${exc.map(x => `<tr><td>${esc(x.u.name)}</td><td>${roleOf(x.u.role)}</td><td>${Object.keys(P.userPerms[x.id]).length}</td><td><button class="btn ghost sm" data-ue="${x.id}">عرض/تعديل</button> <button class="btn ghost sm" data-ud="${x.id}">إزالة</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">لا توجد استثناءات.</p>'}</div>`;
  $('#pScope').onchange = e => { PS.scope = e.target.value; permsScreen(el); };
  el.querySelectorAll('.pc').forEach(b => b.onclick = () => { const v = b.dataset.v; const n = v === '' ? '1' : v === '1' ? '0' : ''; b.dataset.v = n; b.className = 'pc ' + (n === '' ? 'inh' : n === '1' ? 'on' : 'off'); b.textContent = n === '' ? (b.dataset.g === '1' ? '✔' : '✖') : n === '1' ? '✔' : '✖'; });
  $('#pSave').onclick = async () => {
    const Q = permData();
    if (!PS.scope) { PERM_ROLES.forEach(r => { Q.perms[r] = Q.perms[r] || {}; }); el.querySelectorAll('input[data-r]').forEach(i => { if (!i.disabled) Q.perms[i.dataset.r][i.dataset.a] = i.checked; }); }
    else {
      const cp = Q.collegePerms[PS.scope] = {};
      el.querySelectorAll('button.pc').forEach(b => { if (b.disabled && !(Q.collegePerms[PS.scope] || {})) return; if (b.dataset.v === '') return; (cp[b.dataset.r] = cp[b.dataset.r] || {})[b.dataset.a] = b.dataset.v === '1'; });
      if (!admin) { const old = (P.collegePerms[PS.scope] || {}); PERM_ROLES.forEach(r => { const o = (old[r] || {}).managePerms; if (o === undefined) { if (cp[r]) delete cp[r].managePerms; } else (cp[r] = cp[r] || {}).managePerms = o; }); }
    }
    try { await permSave(Q); toast('تم حفظ الصلاحيات'); permsScreen(el); } catch (e) { toast(e.message, true); }
  };
  $('#pDef').onclick = async () => {
    if (!confirm(PS.scope ? 'إزالة كل تخصيصات هذه الكلية والعودة للإعداد العام؟' : 'استرجاع الصلاحيات الافتراضية؟')) return;
    const Q = permData(); if (PS.scope) delete Q.collegePerms[PS.scope]; else { if (admin) Q.perms = {}; else toast('الاسترجاع العام لمدير النظام فقط', true); }
    if (!PS.scope && !admin) return;
    await permSave(Q); toast('تم'); permsScreen(el);
  };
  $('#pUserGo').onclick = () => { const id = $('#pUser').value; if (id) userPermModal(id, () => permsScreen(el)); };
  el.querySelectorAll('[data-ue]').forEach(b => b.onclick = () => userPermModal(b.dataset.ue, () => permsScreen(el)));
  el.querySelectorAll('[data-ud]').forEach(b => b.onclick = async () => { if (!confirm('إزالة كل استثناءات هذا المستخدم؟')) return; const Q = permData(); delete Q.userPerms[b.dataset.ud]; await permSave(Q); permsScreen(el); });
  if (admin) {
    $('#pTpl').onclick = permTemplate; $('#pExp').onclick = permExport;
    $('#pImp').onclick = () => $('#pFile').click();
    $('#pFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) permImport(f, () => permsScreen(el)); };
  }
}
/** لغير المدير (مثل رئيس القسم): منح صلاحيات من صلاحياته لكادر قسمه فقط */
function grantScreen(el, P) {
  const users = staffUsers().filter(u => u.id !== me().id).sort(byName);
  const exc = users.filter(u => P.userPerms[u.id] && Object.keys(P.userPerms[u.id]).length);
  el.innerHTML = `<div class="card"><h2>منح الصلاحيات لكادر قسمي</h2>
   <p class="muted">تستطيع منح أي صلاحية تملكها أنت لأفراد كادر قسمك فقط، وسحب ما منحته. لا يمكنك منح ما لا تملك ولا منح صلاحية «تحديد الصلاحيات».</p>
   ${users.length ? `<div class="tblwrap"><table><thead><tr><th>الاسم</th><th>الدور</th><th>صلاحيات خاصة</th><th></th></tr></thead><tbody>${users.map(u => `<tr><td>${esc(u.name)}</td><td>${roleOf(u.role)}</td><td>${Object.keys(P.userPerms[u.id] || {}).length || '—'}</td><td><button class="btn ghost sm" data-ue="${u.id}">منح / تعديل</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">لا يوجد كادر في نطاقك.</p>'}</div>`;
  el.querySelectorAll('[data-ue]').forEach(b => b.onclick = () => userPermModal(b.dataset.ue, () => grantScreen(el, permData())));
}
/** نافذة تعديل صلاحيات مستخدم واحد: اختيار «يتبع الدور / نعم / لا» لكل صلاحية */
function userPermModal(uid, done) {
  const u = get('users', uid); if (!u) return;
  const P = permData(), admin = isAdmin(), ov = P.userPerms[uid] || {};
  const base = a => permBase(u, a);
  showModal('صلاحيات: ' + u.name + ' (' + roleOf(u.role) + ')', `<p class="muted">«يتبع الدور» = الصلاحية المحسوبة من الدور والكلية. اختر «نعم» أو «لا» لتخصيصها لهذا الشخص.</p>
   <div class="tblwrap" style="max-height:55vh;overflow:auto"><table><thead><tr><th>الصلاحية</th><th>حسب الدور</th><th>له</th></tr></thead><tbody>${ACTIONS.filter(([a]) => admin || (can(a) && a !== 'managePerms')).map(([a, l]) => `<tr><td>${l}</td><td>${base(a) ? '✔' : '✖'}</td><td><select data-ua="${a}"${!admin && a === 'managePerms' ? ' disabled' : ''}><option value="">يتبع الدور</option><option value="1"${ov[a] === true ? ' selected' : ''}>نعم</option><option value="0"${ov[a] === false ? ' selected' : ''}>لا</option></select></td></tr>`).join('')}</tbody></table></div>
   <div class="row end"><button class="btn ghost" data-close>إلغاء</button><button class="btn" id="upSave">حفظ</button></div>`, true);
  $('#upSave').onclick = async () => {
    const Q = permData(), o = {}; const old = Q.userPerms[uid] || {};
    Object.keys(old).forEach(a => { if (!document.querySelector('#modalRoot [data-ua="' + a + '"]')) o[a] = old[a]; });
    document.querySelectorAll('#modalRoot [data-ua]').forEach(s => { const a = s.dataset.ua; if (s.disabled) { if (a in old) o[a] = old[a]; return; } if (s.value !== '') o[a] = s.value === '1'; });
    Q.userPerms[uid] = o;
    try { await permSave(Q); closeModal(); toast('تم الحفظ'); done && done(); } catch (e) { toast(e.message, true); }
  };
}

/* ---------- قالب + تصدير + استيراد ---------- */
function permTemplate() {
  const head = PERM_HEAD.concat(ACTIONS.map(a => a[1])), n = 60;
  const blank = []; for (let i = 0; i < n; i++) blank.push([]);
  const last = _colL(head.length - 1);
  const help = [['تعليمات تعبئة شيت الصلاحيات'], [''],
    ['1) اكتب في ورقة «الصلاحيات» اسم الشخص كما هو مسجَّل في التطبيق (أو اسم المستخدم) في العمود الأول أو الثاني.'],
    ['2) الكلية والدور: اختياريان وللتوضيح فقط.'],
    ['3) لكل صلاحية اختر من القائمة: نعم = مسموحة، لا = غير مسموحة، وإذا تركت الخلية فارغة فلا يتغيّر شيء.'],
    ['4) أعِد الملف إلى مدير النظام ليرفعه بزر «استيراد الصلاحيات».'], [''], ['الصلاحيات المتاحة:']].concat(ACTIONS.map(a => ['• ' + a[1]]));
  saveBlob('قالب-الصلاحيات.xlsx', buildXlsx([
    { name: 'الصلاحيات', rows: [head].concat(blank), widths: [26, 18, 20, 16].concat(ACTIONS.map(() => 16)), valid: { sqref: `E2:${last}${n + 1}`, list: 'نعم,لا' } },
    { name: 'تعليمات', rows: help, widths: [110], plain: true }]));
}
function permExport() {
  const head = PERM_HEAD.concat(ACTIONS.map(a => a[1]));
  const users = staffUsers().sort(byName);
  const rows = users.map(u => [u.name, u.username || '', collegeName(userCollege(u)) || '', roleOf(u.role)].concat(ACTIONS.map(([a]) => permOf(u, a) ? 'نعم' : 'لا')));
  const last = _colL(head.length - 1);
  saveBlob('الصلاحيات-' + today() + '.xlsx', buildXlsx([
    { name: 'الصلاحيات', rows: [head].concat(rows), widths: [26, 18, 20, 16].concat(ACTIONS.map(() => 16)), valid: { sqref: `E2:${last}${rows.length + 40}`, list: 'نعم,لا' } }]));
  toast('تم تصدير ' + rows.length + ' مستخدم');
}
async function permImport(file, done) {
  let text; try { text = await readFileText(file); } catch (e) { return toast(e.message, true); }
  const rows = parseCsv(text); if (rows.length < 2) return toast('الملف فارغ', true);
  const norm = s => qNorm(String(s || '')).replace(/\s+/g, ' ').trim();
  const hd = rows[0].map(norm);
  const colOf = lbl => hd.indexOf(norm(lbl));
  const cName = colOf('الاسم'), cUser = colOf('اسم المستخدم'), cCol = colOf('الكلية');
  if (cName < 0 && cUser < 0) return toast('لم أجد عمود «الاسم» في الملف. استخدم قالب الصلاحيات.', true);
  const acols = ACTIONS.map(([a, l]) => [a, colOf(l)]).filter(x => x[1] >= 0);
  if (!acols.length) return toast('لم أجد أعمدة الصلاحيات في الملف. استخدم قالب الصلاحيات.', true);
  const Q = permData(), users = live('users'), notFound = [], skipped = [], changes = [];
  let rowsDone = 0;
  rows.slice(1).forEach(r => {
    const nm = cName >= 0 ? String(r[cName] || '').trim() : '', un = cUser >= 0 ? String(r[cUser] || '').trim().toLowerCase() : '';
    if (!nm && !un) return;
    let cand = un ? users.filter(u => String(u.username || '').toLowerCase() === un) : [];
    if (!cand.length && nm) cand = users.filter(u => norm(u.name) === norm(nm));
    if (cand.length > 1 && cCol >= 0 && r[cCol]) { const f = cand.filter(u => norm(collegeName(userCollege(u))) === norm(r[cCol])); if (f.length) cand = f; }
    if (!cand.length) return notFound.push(nm || un);
    if (cand.length > 1) return skipped.push(nm + ' (أكثر من مستخدم بنفس الاسم — اكتب اسم المستخدم)');
    const u = cand[0]; if (u.role === 'admin') return skipped.push(u.name + ' (مدير النظام)');
    const o = Q.userPerms[u.id] = Q.userPerms[u.id] || {}; let n = 0;
    // الأساس بعد تطبيق التعديلات العامة الحالية (دون استثناء المستخدم)
    acols.forEach(([a, ci]) => {
      const v = pBool(r[ci]); if (v === null) return;
      const base = (() => { const cp = ((Q.collegePerms[userCollege(u)] || {})[u.role]) || {}, rp = Q.perms[u.role] || {}; if (Object.prototype.hasOwnProperty.call(cp, a)) return !!cp[a]; if (Object.prototype.hasOwnProperty.call(rp, a)) return !!rp[a]; return !!(DEFAULT_PERMS[u.role] || {})[a]; })();
      const had = Object.prototype.hasOwnProperty.call(o, a) ? o[a] : undefined;
      if (v === base) { if (had !== undefined) { delete o[a]; n++; } } else if (had !== v) { o[a] = v; n++; }
    });
    rowsDone++; if (n) changes.push([u.name, n]);
  });
  showModal('استيراد الصلاحيات', `<p>قُرئ <b>${rowsDone}</b> شخصاً، والتغييرات في <b>${changes.length}</b> منهم.</p>
   ${changes.length ? `<div class="tblwrap" style="max-height:30vh;overflow:auto"><table><thead><tr><th>المستخدم</th><th>عدد التغييرات</th></tr></thead><tbody>${changes.map(c => `<tr><td>${esc(c[0])}</td><td>${c[1]}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">لا توجد تغييرات.</p>'}
   ${notFound.length ? `<p class="muted"><b>غير موجودين في التطبيق (لم يُطبَّق لهم شيء):</b> ${notFound.map(esc).join('، ')}</p>` : ''}
   ${skipped.length ? `<p class="muted"><b>تم تخطيهم:</b> ${skipped.map(esc).join('، ')}</p>` : ''}
   <div class="row end"><button class="btn ghost" data-close>إلغاء</button><button class="btn" id="piOk"${changes.length ? '' : ' disabled'}>تطبيق التغييرات</button></div>`, true);
  $('#piOk').onclick = async () => { try { await permSave(Q); closeModal(); toast('تم تطبيق صلاحيات ' + changes.length + ' مستخدم'); done && done(); } catch (e) { toast(e.message, true); } };
}

/* ---------- الواجهة الرئيسية للمدير: مجموعة الكليات ---------- */
function enterCollege(id) { setCollegeScope(id); CH.id = id; const a = $('#app'); if (a) a.innerHTML = ''; route = 'home'; location.hash = 'home'; render(); }
function exitCollege() { setCollegeScope(''); const a = $('#app'); if (a) a.innerHTML = ''; route = 'home'; location.hash = 'home'; render(); }
function collegeBanner() {
  if (!COLLEGE_SCOPE) return '';
  const c = get('colleges', COLLEGE_SCOPE); if (!c) return '';
  return `<div class="card" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${c.logo ? `<img src="${esc(c.logo)}" alt="" style="height:34px">` : ''}<b class="grow" style="font-size:1.1rem">🏛 أنت تدير: ${esc(c.name)}</b><button class="btn ghost" id="exitCol">⇦ كل الكليات</button></div>`;
}
function hubScreen(el) {
  const cs = live('colleges').sort(byName);
  el.innerHTML = `<div class="card"><div class="row"><h2 class="grow">🏛 الكليات</h2><button class="btn" id="hbAdd">➕ إضافة كلية</button></div>
   <p class="muted">اختر كلية لتديرها منفردة: طلبتها وأقسامها وكادرها وموادها وتقاريرها وهوياتها وصلاحياتها.</p></div>
   ${cs.length ? `<div class="grid kpis">${cs.map(c => `<div class="kpi click" data-college="${c.id}">${c.logo ? `<img src="${esc(c.logo)}" alt="" style="height:38px;margin-bottom:4px">` : '<div style="font-size:1.8rem">🏛</div>'}<b style="font-size:1.05rem">${esc(c.name)}</b><span>${live('departments').filter(d => d.collegeId === c.id && !d.parentId).length} قسم · ${live('students').filter(s => stCollege(s) === c.id).length} طالب · ${live('users').filter(u => u.role !== 'admin' && userCollege(u) === c.id).length} من الكادر</span></div>`).join('')}</div>` : '<div class="card empty">لا توجد كليات بعد. اضغط «إضافة كلية».</div>'}
   ${state.pending ? `<p class="muted">يوجد ${state.pending} تعديل بانتظار الرفع إلى الخادم عند توفر الإنترنت.</p>` : ''}`;
  el.onclick = e => { const c = e.target.closest('[data-college]'); if (c) enterCollege(c.dataset.college); };
  $('#hbAdd').onclick = () => {
    const us = live('universities').sort(byName);
    showModal('إضافة كلية', `<label class="f">اسم الكلية<input id="hcName" autofocus></label>${us.length ? `<label class="f">الجامعة<select id="hcUni">${us.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></label>` : '<p class="muted">لا توجد جامعة مسجّلة (يمكن إضافتها من «الجامعات»).</p>'}
     <div class="row end"><button class="btn ghost" data-close>إلغاء</button><button class="btn" id="hcOk">إضافة</button></div>`);
    $('#hcOk').onclick = async () => {
      const name = $('#hcName').value.trim(); if (!name) return toast('اكتب اسم الكلية', true);
      if (live('colleges').some(c => normName(c.name) === normName(name))) return toast('هذه الكلية موجودة', true);
      const r = { id: uid('c'), name, universityId: $('#hcUni') ? $('#hcUni').value : '', deleted: false };
      try { await saveRec('colleges', r); closeModal(); toast('تمت إضافة الكلية'); enterCollege(r.id); } catch (err) { toast(err.message, true); }
    };
  };
}
let CH = { id: '' };
function collegeScreen(el) {
  const cs = live('colleges').sort(byName), c = get('colleges', COLLEGE_SCOPE || CH.id) || cs[0];
  if (!c) { el.innerHTML = '<div class="card empty">لا توجد كليات. أضِف كلية أولاً.</div>'; return; }
  CH.id = c.id;
  const own = (get('settings', 'card_' + c.id) || {}).deleted === false;
  const P = permData(), nCP = Object.keys(P.collegePerms[c.id] || {}).reduce((a, r) => a + Object.keys(P.collegePerms[c.id][r]).length, 0);
  const users = staffUsers().filter(u => userCollege(u) === c.id);
  el.innerHTML = `<div class="card"><div class="row"><h2 class="grow">🏛 ${esc(c.name)}</h2><label class="f"${COLLEGE_SCOPE ? ' hidden' : ''}>الكلية<select id="chSel">${cs.map(x => `<option value="${x.id}"${x.id === c.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label></div>
   <p class="muted">${esc((get('universities', c.universityId) || {}).name || '')} — ${live('departments').filter(d => d.collegeId === c.id).length} قسم، ${live('students').filter(s => stCollege(s) === c.id).length} طالب، ${users.length} من الكادر.</p></div>
   <div class="grid kpis">
    <div class="card"><h3>🪪 تصميم الهوية</h3><p class="muted">${own ? 'لهذه الكلية تصميم خاص بها.' : 'تستعمل التصميم العام حالياً.'}</p><img id="chLogo" src="${esc(c.logo || brand().logo || 'logo.png')}" alt="" style="height:48px"><div class="row"><button class="btn" id="chDesign">فتح مصمّم هوية هذه الكلية</button><label class="btn ghost" style="cursor:pointer">شعار الكلية<input type="file" id="chFile" accept="image/*" hidden></label>${c.logo ? '<button class="btn ghost sm" id="chNoLogo">إزالة الشعار</button>' : ''}</div></div>
    <div class="card"><h3>🔐 الصلاحيات</h3><p class="muted">${nCP ? 'تخصيصات خاصة بهذه الكلية: ' + nCP : 'تتبع الصلاحيات العامة حالياً.'} — يمكن أن تختلف صلاحيات كل كلية بموافقة مسؤوليها.</p><div class="row">${can('managePerms') ? '<button class="btn" id="chPerms">تحديد صلاحيات هذه الكلية</button>' : '<span class="muted">لا تملك صلاحية تحديد الصلاحيات</span>'}</div></div>
   </div>
   <div class="card"><h3>كادر الكلية (${users.length})</h3>${users.length ? `<div class="tblwrap"><table><thead><tr><th>الاسم</th><th>الدور</th><th>استثناءات</th></tr></thead><tbody>${users.sort(byName).map(u => `<tr><td>${esc(u.name)}</td><td>${roleOf(u.role)}</td><td>${Object.keys(P.userPerms[u.id] || {}).length || '—'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">لا يوجد كادر مرتبط بهذه الكلية.</p>'}</div>`;
  $('#chSel').onchange = e => { CH.id = e.target.value; collegeScreen(el); };
  $('#chDesign').onclick = () => { if (typeof cv !== 'undefined') { cv.college = c.id; cv.dept = ''; cv.off = new Set(); } go('idcards'); };
  if ($('#chPerms')) $('#chPerms').onclick = () => { PS.scope = c.id; go('permissions'); };
  $('#chFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const logo = await shrinkLogo(f); await saveRec('colleges', Object.assign({}, c, { logo })); toast('تم حفظ شعار الكلية'); collegeScreen(el); } catch (err) { toast(err.message, true); } };
  if ($('#chNoLogo')) $('#chNoLogo').onclick = async () => { await saveRec('colleges', Object.assign({}, c, { logo: '' })); collegeScreen(el); };
}
