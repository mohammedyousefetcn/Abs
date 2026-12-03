'use strict';
/* ====== الهويات: تصميم وطباعة وتصدير (cards.js) ====== */
/* باركود Code128-B (يدعم الأرقام والحروف الإنجليزية والرموز) */
const C128 = ['11011001100','11001101100','11001100110','10010011000','10010001100','10001001100','10011001000','10011000100','10001100100','11001001000','11001000100','11000100100','10110011100','10011011100','10011001110','10111001100','10011101100','10011100110','11001110010','11001011100','11001001110','11011100100','11001110100','11101101110','11101001100','11100101100','11100100110','11101100100','11100110100','11100110010','11011011000','11011000110','11000110110','10100011000','10001011000','10001000110','10110001000','10001101000','10001100010','11010001000','11000101000','11000100010','10110111000','10110001110','10001101110','10111011000','10111000110','10001110110','11101110110','11010001110','11000101110','11011101000','11011100010','11011101110','11101011000','11101000110','11100010110','11101101000','11101100010','11100011010','11101111010','11001000010','11110001010','10100110000','10100001100','10010110000','10010000110','10000101100','10000100110','10110010000','10110000100','10011010000','10011000010','10000110100','10000110010','11000010010','11001010000','11110111010','11000010100','10001111010','10100111100','10010111100','10010011110','10111100100','10011110100','10011110010','11110100100','11110010100','11110010010','11011011110','11011110110','11110110110','10101111000','10100011110','10001011110','10111101000','10111100010','11110101000','11110100010','10111011110','10111101110','11101011110','11110101110','11010000100','11010010000','11010011100'];
function code128Svg(text, h) {
  text = String(text || '').replace(/[^\x20-\x7E]/g, '');
  if (!text) return '';
  const vals = [104]; let sum = 104;
  for (let i = 0; i < text.length; i++) { const v = text.charCodeAt(i) - 32; vals.push(v); sum += v * (i + 1); }
  vals.push(sum % 103);
  const bits = vals.map(v => C128[v]).join('') + '11000111010' + '11';
  let x = 0, rects = '';
  while (x < bits.length) {
    if (bits[x] === '1') { let w = 1; while (bits[x + w] === '1') w++; rects += `<rect x="${x}" y="0" width="${w}" height="${h || 40}"/>`; x += w; } else x++;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bits.length} ${h || 40}" preserveAspectRatio="none" shape-rendering="crispEdges" fill="#000">${rects}</svg>`;
}

const CARD_DEF = { color: '', text: '#0f172a', style: 'band', showLogo: true, showUniv: true, showCollege: true, showDept: true, showStage: true, showSection: true, showNo: true, showPhoto: true, showBarcode: true, codeSource: 'card', year: '', title: 'هوية طالب', backTitle: 'تعليمات', backText: 'هذه البطاقة شخصية ولا يجوز استعمالها من قبل الغير.\nعند فقدانها يُرجى مراجعة شعبة شؤون الطلبة.', footer: '', radius: 3 };
const cardDesign = () => Object.assign({}, CARD_DEF, get('settings', 'card') || {});
const printCode = (st, d) => String(d.codeSource === 'student' ? (st.studentNo || st.cardNo || '') : (st.cardNo || st.studentNo || '')).trim();

function cardFace(st, d, side) {
  const b = brand(), col = d.color || b.color, tx = d.text;
  const logo = d.showLogo ? `<img class="kcl" src="${esc(b.logo || 'logo.png')}" alt="">` : '';
  const R = `border-radius:${Number(d.radius) || 0}mm`;
  if (side === 'back') {
    return `<div class="kcd kback" style="${R};border-color:${col};color:${tx}"><div class="bk-t" style="background:${col}">${esc(d.backTitle)}</div>
     <div class="bk-b">${esc(d.backText).replace(/\n/g, '<br>')}</div>
     ${d.showBarcode && printCode(st, d) ? `<div class="kbc"><div class="kbcs">${code128Svg(printCode(st, d))}</div><div class="kbct">${esc(printCode(st, d))}</div></div>` : ''}
     <div class="bk-f">${esc(d.footer || (b.university + ' — ' + b.college))}</div></div>`;
  }
  const dept = d.showDept ? deptName(st.deptId) : '';
  const info = [d.showStage ? 'المرحلة: ' + (STAGE[st.stage] || '') : '', d.showSection && st.section ? 'الشعبة: ' + esc(st.section) : '', d.showNo && st.studentNo ? 'الرقم الجامعي: ' + esc(st.studentNo) : '', dept ? 'القسم: ' + esc(dept) : ''].filter(Boolean);
  const head = `<div class="khd2" style="${d.style === 'plain' ? 'color:' + col + ';border-bottom:0.4mm solid ' + col : 'background:' + col + ';color:#fff'}">${logo}<div class="kht">${d.showUniv ? `<b>${esc(b.university)}</b>` : ''}${d.showCollege ? `<span>${esc(b.college)}</span>` : ''}</div></div>`;
  const photo = d.showPhoto ? `<div class="kph" style="border-color:${col}">${photoOf(st) ? `<img src="${esc(photoOf(st))}" alt="">` : '<span>صورة</span>'}</div>` : '';
  const bc = d.showBarcode && printCode(st, d) ? `<div class="kbc"><div class="kbcs">${code128Svg(printCode(st, d))}</div><div class="kbct">${esc(printCode(st, d))}</div></div>` : '';
  return `<div class="kcd" style="${R};border-color:${col};color:${tx}">${head}
   <div class="kbd">${photo}<div class="kinf"><div class="ktt" style="color:${col}">${esc(d.title)}</div><div class="knm">${esc(st.name)}</div>${info.map(x => `<div>${x}</div>`).join('')}${d.year ? `<div class="kyr">${esc(d.year)}</div>` : ''}</div></div>${bc}</div>`;
}
const CARD_CSS = `*{box-sizing:border-box}body{margin:0;font-family:Tahoma,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ksheet{display:grid;grid-template-columns:repeat(2,85.6mm);gap:2mm;justify-content:center;direction:ltr;page-break-after:always;break-after:page}
.ksheet:last-child{page-break-after:auto;break-after:auto}
.kcd{direction:rtl;width:85.6mm;height:54mm;border:0.3mm solid;overflow:hidden;position:relative;background:#fff;display:flex;flex-direction:column}
.khd2{display:flex;align-items:center;gap:2mm;padding:1.5mm 2.5mm;height:12mm}.kcl{height:9mm;width:9mm;object-fit:contain;background:#fff;border-radius:50%;padding:.3mm}
.kht{display:flex;flex-direction:column;line-height:1.25}.kht b{font-size:9pt}.kht span{font-size:7.5pt}
.kbd{display:flex;gap:2.5mm;padding:2mm 2.5mm 0;flex:1;min-height:0}.kph{width:18mm;height:23mm;border:0.3mm dashed;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:7pt;flex:none;overflow:hidden}.kph img{width:100%;height:100%;object-fit:cover}
.kinf{font-size:7.5pt;line-height:1.5;min-width:0}.ktt{font-weight:700;font-size:8.5pt}.knm{font-weight:700;font-size:10pt;margin:.5mm 0}.kyr{color:#64748b;font-size:7pt}
.kbc{padding:0 4mm 1.5mm;text-align:center}.kbcs{height:8mm;direction:ltr}.kbcs svg{width:100%;height:100%;display:block}.kbct{font-size:7pt;letter-spacing:.5mm;direction:ltr}
.kback .bk-t{color:#fff;text-align:center;font-weight:700;font-size:9pt;padding:1.5mm}.kback .bk-b{padding:3mm;font-size:8pt;line-height:1.7;flex:1}.kback .bk-f{font-size:6.5pt;color:#64748b;text-align:center;padding:1mm 2mm}
.noprint{display:block}@media print{.noprint{display:none}}`;
function cardsBody(list, d, sides) {
  const per = 10, pages = [];
  for (let i = 0; i < list.length; i += per) {
    const chunk = list.slice(i, i + per);
    pages.push(`<div class="ksheet">${chunk.map(s => cardFace(s, d, 'front')).join('')}</div>`);
    if (sides === 'both') {
      const rows = []; for (let k = 0; k < chunk.length; k += 2) rows.push(chunk.slice(k, k + 2).reverse());
      pages.push(`<div class="ksheet">${[].concat(...rows).map(s => cardFace(s, d, 'back')).join('')}</div>`);
    }
  }
  return `<style>@page{size:A4;margin:8mm}${CARD_CSS}</style>${pages.join('')}`;
}

let cv = { dept: '', stage: '', section: '', q: '', off: new Set(), sides: 'both', limit: 100 };
function cardStudents() {
  const u = me();
  return live('students').filter(s => (isAdmin() || myDepts().includes(s.deptId)) && (!cv.dept || s.deptId === cv.dept) && (!cv.stage || String(s.stage) === cv.stage) && (!cv.section || s.section === cv.section) && (!cv.q || (s.name + ' ' + (s.studentNo || '') + ' ' + (s.cardNo || '')).includes(cv.q))).sort((a, b) => (a.stage - b.stage) || byName(a, b));
}
function idcardsScreen(el) {
  const d = cardDesign(), admin = isAdmin();
  const list = cardStudents(), chosen = list.filter(s => !cv.off.has(s.id));
  const sample = chosen[0] || list[0] || { name: 'اسم الطالب الثلاثي', stage: 2, section: 'A', studentNo: '20260001', cardNo: '1234567890', deptId: '' };
  const sections = [...new Set(live('students').map(s => s.section).filter(Boolean))].sort();
  const dis = admin ? '' : ' disabled';
  const chk = (k, l) => `<label class="inl"><input type="checkbox" data-d="${k}"${d[k] ? ' checked' : ''}${dis}> ${l}</label>`;
  const inp = (k, l, t) => `<label class="f">${l}<input data-d="${k}" type="${t || 'text'}" value="${esc(d[k])}"${dis}></label>`;
  el.innerHTML = `<style>${CARD_CSS.replace(/\.ksheet\{[^}]*\}/, '')}.cprev{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;margin:10px 0}.cprev .cd{box-shadow:0 1px 6px #0003}.inl{display:inline-flex;gap:4px;align-items:center;margin:2px 8px 2px 0}</style>
  <div class="card"><h2>🪪 تصميم الهوية</h2>${admin ? '' : '<p class="muted">يضبط مدير النظام التصميم الموحّد. يمكنك الطباعة به من الأسفل.</p>'}
   <div class="cprev" id="cpv">${cardFace(sample, d, 'front')}${cardFace(sample, d, 'back')}</div>
   <div class="row">${inp('title', 'عنوان البطاقة')}${inp('year', 'العام الدراسي (مثال 2026-2027)')}${inp('footer', 'نص أسفل الظهر (اتركه فارغاً لاسم الجامعة والكلية)')}</div>
   <div class="row"><label class="f">لون البطاقة (فارغ = لون الثيم)<input data-d="color" type="color" value="${d.color || brand().color}"${dis}></label><label class="f">شكل الترويسة<select data-d="style"${dis}><option value="band"${d.style === 'band' ? ' selected' : ''}>شريط ملوّن</option><option value="plain"${d.style === 'plain' ? ' selected' : ''}>بسيط</option></select></label><label class="f">استدارة الزوايا (مم)<input data-d="radius" type="number" min="0" max="8" step="0.5" value="${esc(d.radius)}"${dis}></label>
    <label class="f">الرمز المطبوع (الباركود)<select data-d="codeSource"${dis}><option value="card"${d.codeSource === 'card' ? ' selected' : ''}>رقم البطاقة (وإن لم يوجد فالرقم الجامعي)</option><option value="student"${d.codeSource === 'student' ? ' selected' : ''}>الرقم الجامعي</option></select></label></div>
   <div>${chk('showLogo', 'الشعار')}${chk('showUniv', 'الجامعة')}${chk('showCollege', 'الكلية')}${chk('showDept', 'القسم')}${chk('showStage', 'المرحلة')}${chk('showSection', 'الشعبة')}${chk('showNo', 'الرقم الجامعي')}${chk('showPhoto', 'مكان الصورة')}${chk('showBarcode', 'الباركود')}</div>
   <div class="row">${inp('backTitle', 'عنوان الظهر')}<label class="f grow">نص الظهر<textarea data-d="backText" rows="3"${dis}>${esc(d.backText)}</textarea></label></div>
   ${admin ? '<div class="row end"><button class="btn ghost" id="cdDef">استرجاع الافتراضي</button><button class="btn" id="cdSave">حفظ التصميم للجميع</button></div>' : ''}</div>
  <div class="card"><h2>طباعة وتصدير</h2>
   <div class="filters">${multiDept() ? `<select id="cvD"><option value="">كل الأقسام</option>${deptOpts().map(o => `<option value="${o[0]}"${o[0] === cv.dept ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>` : ''}
    <select id="cvS"><option value="">كل المراحل</option>${Object.entries(STAGE).map(([k, l]) => `<option value="${k}"${k === cv.stage ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <select id="cvC"><option value="">كل الشعب</option>${sections.map(x => `<option${x === cv.section ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>
    <input type="search" id="cvQ" placeholder="بحث…" value="${esc(cv.q)}">
    <select id="cvSd"><option value="both"${cv.sides === 'both' ? ' selected' : ''}>وجهان (صفحة أمامية وأخرى خلفية)</option><option value="front"${cv.sides === 'front' ? ' selected' : ''}>الوجه الأمامي فقط</option></select></div>
   <p class="muted">المحدّد للطباعة: <b>${chosen.length}</b> من ${list.length} — الطباعة على A4 (10 بطاقات للصفحة بمقاس 85.6×54 مم). عند الطباعة على الوجهين اختر «قلب على الحافة الطويلة». من نافذة الطباعة اختر «حفظ بصيغة PDF» لتصدير ملف.</p>
   <div class="row"><button class="btn ghost sm" id="cvAll">تحديد الكل</button><button class="btn ghost sm" id="cvNone">إلغاء التحديد</button><span class="grow"></span>
    <button class="btn" id="cvPrint"${chosen.length ? '' : ' disabled'}>🖨 طباعة / PDF</button><button class="btn ghost" id="cvHtml"${chosen.length ? '' : ' disabled'}>تنزيل ملف قابل للطباعة (HTML)</button>${can('exportData') ? '<button class="btn ghost" id="cvCsv">تصدير القائمة CSV</button>' : ''}</div>
   <div class="tblwrap"><table><thead><tr><th></th><th>الاسم</th><th>المرحلة</th><th>الشعبة</th><th>الرقم الجامعي</th><th>رقم البطاقة</th><th>الرمز المطبوع</th></tr></thead><tbody>
   ${list.slice(0, cv.limit).map(s => `<tr><td><input type="checkbox" data-s="${s.id}"${cv.off.has(s.id) ? '' : ' checked'}></td><td>${esc(s.name)}</td><td>${STAGE[s.stage] || ''}</td><td>${esc(s.section || '')}</td><td>${esc(s.studentNo || '')}</td><td>${esc(s.cardNo || '')}</td><td dir="ltr">${esc(printCode(s, d)) || '<span class="muted">— لا رمز</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">لا يوجد طلبة</td></tr>'}</tbody></table></div>
   ${list.length > cv.limit ? '<div class="row end" style="padding:10px"><button class="btn ghost" id="cvMore">عرض المزيد</button></div>' : ''}</div>`;
  const rerender = () => idcardsScreen(el);
  const readD = () => { const o = {}; el.querySelectorAll('[data-d]').forEach(i => { o[i.dataset.d] = i.type === 'checkbox' ? i.checked : i.value; }); return o; };
  el.querySelectorAll('[data-d]').forEach(i => { i.oninput = i.onchange = () => { const nd = Object.assign({}, CARD_DEF, readD()); $('#cpv').innerHTML = cardFace(sample, nd, 'front') + cardFace(sample, nd, 'back'); el._d = nd; }; });
  const curD = () => Object.assign({}, d, el._d || {});
  if (admin) {
    $('#cdSave').onclick = async () => { await saveRec('settings', Object.assign({ id: 'card', deleted: false }, get('settings', 'card'), curD())); toast('تم حفظ تصميم الهوية'); };
    $('#cdDef').onclick = async () => { if (!confirm('استرجاع التصميم الافتراضي؟')) return; await saveRec('settings', Object.assign({ id: 'card', deleted: false }, CARD_DEF)); toast('تم'); rerender(); };
  }
  if ($('#cvD')) $('#cvD').onchange = e => { cv.dept = e.target.value; cv.off = new Set(); rerender(); };
  $('#cvS').onchange = e => { cv.stage = e.target.value; cv.off = new Set(); rerender(); };
  $('#cvC').onchange = e => { cv.section = e.target.value; cv.off = new Set(); rerender(); };
  $('#cvSd').onchange = e => { cv.sides = e.target.value; };
  $('#cvQ').oninput = e => { cv.q = e.target.value; const p = e.target.selectionStart; rerender(); const n = $('#cvQ'); n.focus(); n.setSelectionRange(p, p); };
  $('#cvAll').onclick = () => { cv.off = new Set(); rerender(); };
  $('#cvNone').onclick = () => { cv.off = new Set(list.map(s => s.id)); rerender(); };
  if ($('#cvMore')) $('#cvMore').onclick = () => { cv.limit += 200; rerender(); };
  el.querySelectorAll('[data-s]').forEach(c => c.onchange = () => { c.checked ? cv.off.delete(c.dataset.s) : cv.off.add(c.dataset.s); rerender(); });
  const noCode = chosen.filter(s => !printCode(s, curD())).length;
  const warn = () => !noCode || confirm(noCode + ' طالب بلا رقم بطاقة ولا رقم جامعي (سيُطبع بلا باركود). متابعة؟');
  $('#cvPrint').onclick = () => { if (warn()) printHtml('هويات الطلبة', cardsBody(chosen, curD(), cv.sides)); };
  $('#cvHtml').onclick = () => {
    if (!warn()) return;
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>هويات الطلبة</title></head><body><div class="noprint" style="padding:8px;text-align:center"><button onclick="print()" style="font-size:16px;padding:6px 18px">طباعة / حفظ PDF</button></div>${cardsBody(chosen, curD(), cv.sides)}</body></html>`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); a.download = 'هويات-الطلبة-' + today() + '.html'; document.body.appendChild(a); a.click(); a.remove();
  };
  if ($('#cvCsv')) $('#cvCsv').onclick = () => downloadCsv('هويات-' + today() + '.csv', [['الاسم', 'المرحلة', 'الشعبة', 'الرقم الجامعي', 'رقم البطاقة', 'الرمز المطبوع', 'القسم']].concat(chosen.map(s => [s.name, STAGE[s.stage] || '', s.section || '', s.studentNo || '', s.cardNo || '', printCode(s, curD()), deptName(s.deptId)])));
}
