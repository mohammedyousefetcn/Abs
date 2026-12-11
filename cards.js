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

const CARD_DEF = { color: '', text: '#0f172a', style: 'band', showLogo: true, showUniv: true, showCollege: true, showDept: true, showStage: true, showSection: true, showNo: true, showPhoto: true, showBarcode: true, codeSource: 'card', year: '', title: 'هوية طالب', backTitle: 'تعليمات', backText: 'هذه البطاقة شخصية ولا يجوز استعمالها من قبل الغير.\nعند فقدانها يُرجى مراجعة شعبة شؤون الطلبة.', footer: '', radius: 3, font: '', parts: {}, bilingual: true, showExpiry: true, expiry: '', titleEn: 'Student ID', backTextEn: 'This card is personal and may not be used by others. If lost, please contact the Student Affairs office.' };
/** تصميم الهوية: العام، أو الخاص بكلية إن وُجد (settings id = card_<collegeId>) */
const cardDesign = cid => { const o = cid && get('settings', 'card_' + cid); return Object.assign({}, CARD_DEF, get('settings', 'card') || {}, o && !o.deleted ? o : {}); };
const cardDesignFor = st => cardDesign(stCollege(st));
/* الرمز المطبوع (الباركود) = الرقم الجامعي دائماً. أما رقم RFID فيُقرأ من البطاقة نفسها ويبقى في حقل رقم البطاقة */
const printCode = (st, d) => String(st.studentNo || st.cardNo || '').trim();

const CARD_FONTS = [['', 'الافتراضي (Tahoma)'], ['Tahoma', 'Tahoma'], ['Arial', 'Arial'], ['Segoe UI', 'Segoe UI'], ['Traditional Arabic', 'Traditional Arabic'], ['Simplified Arabic', 'Simplified Arabic'], ['Times New Roman', 'Times New Roman'], ['Verdana', 'Verdana'], ['Georgia', 'Georgia'], ['Calibri', 'Calibri'], ['Courier New', 'Courier New'], ['serif', 'خط مزخرف (serif)'], ['monospace', 'ثابت العرض']];
const CARD_PARTS = { card: 'البطاقة كاملة', head: 'الترويسة', univ: 'اسم الجامعة', college: 'اسم الكلية', title: 'عنوان البطاقة', name: 'اسم الطالب', info: 'بيانات الطالب', photo: 'إطار الصورة', bar: 'الباركود', backT: 'عنوان الظهر', backB: 'نص الظهر', backF: 'تذييل الظهر' };
/** نمط جزء من الهوية حسب تخصيص المدير (اللون/الخلفية/الخط/الحجم/السماكة/المحاذاة) */
function ps(d, part, base) {
  const p = (d.parts || {})[part] || {}, o = [];
  if (p.color) o.push('color:' + p.color);
  if (p.bg) o.push('background:' + p.bg);
  if (p.font) o.push('font-family:' + p.font + ',Tahoma,sans-serif');
  if (Number(p.size)) o.push('font-size:' + Number(p.size) + 'pt');
  if (p.bold === 'n') o.push('font-weight:400'); else if (p.bold === 'y') o.push('font-weight:700');
  if (p.align) o.push('text-align:' + p.align);
  if (p.hide) o.push('display:none');
  return (base || '') + o.join(';');
}
/** الأسماء الإنجليزية للجامعة/الكلية/القسم + تاريخ النفاذ */
function cardEn(st) {
  const cl = get('colleges', stCollege(st)) || {}, b = brand(), dp = get('departments', st.deptId) || {};
  return { univ: (get('universities', cl.universityId) || {}).nameEn || b.universityEn || '', college: cl.nameEn || b.collegeEn || '', dept: dp.nameEn || '' };
}
const cardExpiry = (st, d) => (st && st.cardExpiry) || d.expiry || '';
function cardFace(st, d, side) {
  if (d._auto) d = Object.assign({}, cardDesignFor(st));
  const cl = get('colleges', stCollege(st)) || {};
  const b = Object.assign({}, brand(), cl.name && d.showCollege ? { college: cl.name } : {}, cl.logo ? { logo: cl.logo } : {}), col = d.color || b.color, tx = d.text;
  const logo = d.showLogo ? `<img class="kcl" src="${esc(b.logo || 'logo.png')}" alt="">` : '';
  const R = `border-radius:${Number(d.radius) || 0}mm`;
  const cardS = ps(d, 'card', `${R};border-color:${col};color:${tx};` + (d.font ? `font-family:${d.font},Tahoma,sans-serif;` : ''));
  const en = cardEn(st), bi = !!d.bilingual, ex = d.showExpiry ? cardExpiry(st, d) : '';
  if (side === 'back') {
    return `<div class="kcd kback" data-part="card" style="${cardS}"><div class="bk-t" data-part="backT" style="${ps(d, 'backT', 'background:' + col + ';')}">${esc(d.backTitle)}${d.bilingual ? ' · Instructions' : ''}</div>
     <div class="bk-b" data-part="backB" style="${ps(d, 'backB')}">${esc(d.backText).replace(/\n/g, '<br>')}${d.bilingual && d.backTextEn ? `<div class="ken">${esc(d.backTextEn)}</div>` : ''}</div>
     ${d.showBarcode ? (printCode(st, d) ? `<div class="kbc" data-part="bar" style="${ps(d, 'bar')}"><div class="kbcs">${code128Svg(printCode(st, d))}</div><div class="kbct">${esc(printCode(st, d))}</div></div>` : `<div class="kbc" data-part="bar" style="${ps(d, 'bar')}"><div class="kbct" style="border:0.3mm dashed #94a3b8;padding:1mm 2mm;color:#64748b">لا يوجد رقم جامعي للطالب — أضِفه ليظهر الباركود</div></div>`) : ''}
     <div class="bk-f" data-part="backF" style="${ps(d, 'backF')}">${esc(d.footer || (b.university + ' — ' + b.college))}${!d.footer && d.bilingual && (en.univ || en.college) ? `<div class="ken" style="direction:ltr">${esc([en.univ, en.college].filter(Boolean).join(' — '))}</div>` : ''}</div></div>`;
  }
  const dept = d.showDept ? deptName(st.deptId) : '';
  const KR = (ar, enT) => bi ? `<div class="kr"><span dir="rtl">${ar}</span><span dir="ltr">${enT}</span></div>` : `<div class="kr"><span dir="rtl">${ar}</span></div>`;
  const stg = d.showStage ? (STAGE[st.stage] || '') : '', sec = d.showSection ? (st.section ? esc(st.section) : '—') : '';
  const info = [
    (d.showStage || d.showSection) ? KR([d.showStage ? 'المرحلة: ' + stg : '', d.showSection ? 'الشعبة: ' + sec : ''].filter(Boolean).join(' · '), [d.showStage ? 'Stage: ' + (STAGE_EN[st.stage] || '') : '', d.showSection ? 'Sec: ' + sec : ''].filter(Boolean).join(' · ')) : '',
    d.showNo ? KR('الرقم الجامعي: ' + (st.studentNo ? esc(st.studentNo) : '—'), 'ID: ' + (st.studentNo ? esc(st.studentNo) : '—')) : '',
    dept ? KR('القسم: ' + esc(dept), en.dept ? esc(en.dept) : 'Dept') : '',
    d.showExpiry ? KR('<b>تاريخ النفاذ: <bdi dir="ltr">' + (ex ? esc(ex) : '—') + '</bdi></b>', '<b>Valid: ' + (ex ? esc(ex) : '—') + '</b>') : ''
  ].filter(Boolean);
  const hb = d.style === 'plain' ? 'color:' + col + ';border-bottom:0.4mm solid ' + col + ';' : 'background:linear-gradient(135deg,' + col + ',' + shade(col, .72) + ');color:#fff;';
  const head = `<div class="khd2" data-part="head" style="${ps(d, 'head', hb)}">${logo}<div class="kht">${d.showUniv ? `<b data-part="univ" style="${ps(d, 'univ')}">${esc(b.university)}</b>` : ''}${d.showCollege ? `<span data-part="college" style="${ps(d, 'college')}">${esc(b.college)}</span>` : ''}${bi && (en.univ || en.college) ? `<span class="ken2" style="direction:ltr">${esc(en.college || en.univ)}</span>` : ''}</div></div>`;
  const photo = d.showPhoto ? `<div class="kph" data-part="photo" title="انقر لرفع صورة الطالب" style="${ps(d, 'photo', 'border-color:' + col + ';cursor:pointer;')}">${photoOf(st) ? `<img src="${esc(photoOf(st))}" alt="">` : '<span>📷<br>انقر لرفع صورة</span>'}</div>` : '';
  const bc = d.showBarcode ? (printCode(st, d) ? `<div class="kbc" data-part="bar" style="${ps(d, 'bar')}"><div class="kbcs">${code128Svg(printCode(st, d))}</div><div class="kbct">${esc(printCode(st, d))}</div></div>` : `<div class="kbc" data-part="bar" style="${ps(d, 'bar')}"><div class="kbct" style="border:0.3mm dashed #94a3b8;padding:1mm 2mm;color:#64748b">لا يوجد رقم جامعي للطالب — أضِفه ليظهر الباركود</div></div>`) : '';
  return `<div class="kcd" data-part="card" data-sid="${esc(st.id || '')}" style="${cardS}">${head}
   <div class="kbd">${photo}<div class="kinf"><div class="ktt" data-part="title" style="${ps(d, 'title', 'color:' + col + ';')}">${esc(d.title)}${bi && d.titleEn ? ' · ' + esc(d.titleEn) : ''}</div><div class="knm" data-part="name" style="${ps(d, 'name')}">${esc(st.name)}</div>${bi && st.nameEn ? `<div class="kne">${esc(st.nameEn)}</div>` : ''}<div data-part="info" style="${ps(d, 'info')}">${info.map(x => `<div>${x}</div>`).join('')}</div>${d.year ? `<div class="kyr">${esc(d.year)}</div>` : ''}</div></div>${bc}</div>`;
}
const CARD_CSS = `*{box-sizing:border-box}body{margin:0;font-family:Tahoma,'Segoe UI',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ksheet{display:grid;grid-template-columns:repeat(2,85.6mm);gap:2mm;justify-content:center;direction:ltr;page-break-after:always;break-after:page}
.ksheet:last-child{page-break-after:auto;break-after:auto}
.kcd{direction:rtl;width:85.6mm;height:54mm;border:0.3mm solid;overflow:hidden;position:relative;background:#fff;display:flex;flex-direction:column}
.khd2{display:flex;align-items:center;gap:2mm;padding:1mm 2.5mm;height:12.5mm}.kcl{height:9mm;width:9mm;object-fit:contain;background:#fff;border-radius:50%;padding:.3mm}
.kht{min-width:0;flex:1;overflow:hidden;display:flex;flex-direction:column;line-height:1.25}.kht b{font-size:9pt}.kht span{font-size:7.5pt}.kht .ken2{font-size:5.8pt}
.ken{direction:ltr;text-align:left;font-size:6.5pt;color:#475569;margin-top:1.5mm;line-height:1.4}.ken2{display:block;width:100%;text-align:right;min-width:0;font-size:5.6pt;direction:ltr;opacity:.9;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.kne{direction:ltr;text-align:right;font-size:7.5pt;font-weight:700;color:#334155;line-height:1.2;margin-bottom:.5mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kr{display:flex;justify-content:space-between;gap:1.5mm}.kr>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.kr>span:only-child{flex:1}
.kbd{display:flex;gap:2.5mm;padding:1.5mm 2.5mm 0;flex:1;min-height:0;overflow:hidden}.kph{width:18mm;height:23mm;border:0.4mm solid;border-radius:1.5mm;text-align:center;line-height:1.3;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:7pt;flex:none;overflow:hidden}.kph img{width:100%;height:100%;object-fit:cover}
.kinf{font-size:6.6pt;line-height:1.32;min-width:0;flex:1;overflow:hidden}.ktt{font-weight:700;font-size:8pt}.knm{font-weight:800;font-size:10.5pt;margin:.3mm 0 .6mm;line-height:1.25}.kyr{color:#64748b;font-size:7pt}
.kbc{padding:0 4mm 1.2mm;text-align:center;flex:none}.kbcs{height:7mm;direction:ltr}.kbcs svg{width:100%;height:100%;display:block}.kbct{font-size:6.5pt;line-height:1.2;letter-spacing:.5mm;direction:ltr}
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

/** طابعات البطاقات (Evolis/Zebra/HID/Fargo…): كل وجه صفحة مستقلة بقياس CR80 */
function cardsBodyCR80(list, d, sides) {
  const pages = [];
  list.forEach(st => { pages.push(cardFace(st, d, 'front')); if (sides === 'both') pages.push(cardFace(st, d, 'back')); });
  return `<style>@page{size:85.6mm 54mm;margin:0}${CARD_CSS}.pgc{width:85.6mm;height:54mm;page-break-after:always;break-after:page;overflow:hidden}.pgc .kcd{border-radius:0}</style>${pages.map(p => `<div class="pgc">${p}</div>`).join('')}`;
}
/** كتابة الرقم الجامعي على بطاقة NFC (Web NFC: Chrome على أندرويد) ثم قراءة سيريال الشريحة وربطه برقم البطاقة */
async function nfcEncode(st, d) {
  if (!('NDEFReader' in window)) return toast('كتابة NFC تتطلب Chrome على هاتف أندرويد يدعم NFC', true);
  const code = printCode(st, d); if (!code) return toast('لا يوجد رقم جامعي لهذا الطالب', true);
  try {
    toast('قرّب بطاقة NFC فارغة من ظهر الهاتف…');
    const w = new NDEFReader(); await w.write({ records: [{ recordType: 'text', data: code }] });
    toast('تمت الكتابة. قرّب البطاقة مرة أخرى لربط رقم شريحتها…');
    const r = new NDEFReader(); await r.scan();
    await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('انتهت المهلة')), 20000); r.onreading = ev => { clearTimeout(to); const sn = String(ev.serialNumber || '').replace(/:/g, '').toUpperCase(); (async () => { if (sn) await saveRecs('students', [Object.assign({}, st, { cardNo: sn })]); toast('تم ربط البطاقة بـ ' + st.name); res(); })(); }; });
  } catch (e) { toast('تعذّرت الكتابة: ' + (e && e.message || e), true); }
}
let cv = { college: '', dept: '', stage: '', section: '', q: '', off: new Set(), sides: 'both', limit: 100 };
function cardStudents() {
  const u = me();
  return live('students').filter(s => (isAdmin() || myDepts().includes(s.deptId)) && (!cv.college || stCollege(s) === cv.college) && (!cv.dept || s.deptId === cv.dept) && (!cv.stage || String(s.stage) === cv.stage) && (!cv.section || s.section === cv.section) && qm(s.name + ' ' + (s.studentNo || '') + ' ' + (s.cardNo || ''), cv.q)).sort((a, b) => (a.stage - b.stage) || byName(a, b));
}
function idcardsScreen(el) {
  const d = cardDesign(cv.college), admin = isAdmin();
  const list = cardStudents(), chosen = list.filter(s => !cv.off.has(s.id));
  const sample = chosen[0] || list[0] || { name: 'اسم الطالب الثلاثي', stage: 2, section: 'A', studentNo: '20260001', cardNo: '1234567890', deptId: '' };
  const sections = [...new Set(live('students').map(s => s.section).filter(Boolean))].sort();
  const dis = admin ? '' : ' disabled';
  const chk = (k, l) => `<label class="inl"><input type="checkbox" data-d="${k}"${d[k] ? ' checked' : ''}${dis}> ${l}</label>`;
  const inp = (k, l, t) => `<label class="f">${l}<input data-d="${k}" type="${t || 'text'}" value="${esc(d[k])}"${dis}></label>`;
  el.innerHTML = `<style>${CARD_CSS.replace(/\.ksheet\{[^}]*\}/, '')}.cprev{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;margin:10px 0}.cprev .cd{box-shadow:0 1px 6px #0003}.inl{display:inline-flex;gap:4px;align-items:center;margin:2px 8px 2px 0}</style>
  <div class="card"><h2>🪪 تصميم الهوية</h2>${admin && live('colleges').length ? `<div class="row"><label class="f">تصميم خاص بكلية<select id="cvCol"><option value="">التصميم العام (يُستعمل لكل كلية ليس لها تصميم خاص)</option>${live('colleges').sort(byName).map(c => `<option value="${c.id}"${c.id === cv.college ? ' selected' : ''}>${esc(c.name)}${get('settings', 'card_' + c.id) ? ' ✔' : ''}</option>`).join('')}</select></label></div>` : ''}${admin ? '' : '<p class="muted">يضبط مدير النظام التصميم الموحّد. يمكنك الطباعة به من الأسفل.</p>'}
   <p class="muted" id="cpHint">💡 انقر على أي جزء في المعاينة (الترويسة، الاسم، الباركود، النص…) لتغيير لونه وخطه وحجمه. وانقر على مربع الصورة لرفع صورة الطالب.</p><div class="cprev" id="cpv">${cardFace(sample, d, 'front')}${cardFace(sample, d, 'back')}</div>
   <div class="row">${inp('title', 'عنوان البطاقة')}${inp('year', 'العام الدراسي (مثال 2026-2027)')}${inp('footer', 'نص أسفل الظهر (اتركه فارغاً لاسم الجامعة والكلية)')}</div>
   <div class="row"><label class="f">الخط العام للبطاقة<select data-d="font"${dis}>${CARD_FONTS.map(f => `<option value="${esc(f[0])}"${(d.font || '') === f[0] ? ' selected' : ''}>${f[1]}</option>`).join('')}</select></label></div>
   <div class="row"><label class="f">لون البطاقة (فارغ = لون الثيم)<input data-d="color" type="color" value="${d.color || brand().color}"${dis}></label><label class="f">شكل الترويسة<select data-d="style"${dis}><option value="band"${d.style === 'band' ? ' selected' : ''}>شريط ملوّن</option><option value="plain"${d.style === 'plain' ? ' selected' : ''}>بسيط</option></select></label><label class="f">استدارة الزوايا (مم)<input data-d="radius" type="number" min="0" max="8" step="0.5" value="${esc(d.radius)}"${dis}></label>
    <p class="muted grow">الرمز المطبوع (الباركود) = <b>الرقم الجامعي</b> دائماً. أما رمز RFID فيُقرأ من البطاقة نفسها (حقل «رقم البطاقة») عند المسح.</p></div>
   <div>${chk('showLogo', 'الشعار')}${chk('showUniv', 'الجامعة')}${chk('showCollege', 'الكلية')}${chk('showDept', 'القسم')}${chk('showStage', 'المرحلة')}${chk('showSection', 'الشعبة')}${chk('showNo', 'الرقم الجامعي')}${chk('showPhoto', 'مكان الصورة')}${chk('showBarcode', 'الباركود')}${chk('bilingual', 'عربي + إنجليزي')}${chk('showExpiry', 'تاريخ النفاذ')}</div>
   <div class="row">${inp('expiry', 'تاريخ نفاذ الهويات (لكل الطلبة؛ يغلبه تاريخ الطالب إن وُجد)', 'date')}${inp('titleEn', 'عنوان البطاقة بالإنجليزية')}</div>
   <div class="row"><label class="f grow">نص الظهر بالإنجليزية<textarea data-d="backTextEn" rows="2"${dis}>${esc(d.backTextEn)}</textarea></label></div>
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
    <button class="btn ghost" id="cvCr80"${chosen.length ? '' : ' disabled'} title="لطابعات البطاقات: كل وجه صفحة 85.6×54 مم">🪪 طباعة على طابعة بطاقات</button><button class="btn ghost" id="cvEnc"${chosen.length ? '' : ' disabled'} title="ملف لبرنامج ترميز شريحة RFID الخاص بالطابعة">📤 ملف ترميز RFID</button><button class="btn ghost" id="cvNfc"${chosen.length ? '' : ' disabled'}>📲 كتابة على بطاقة NFC</button>
    <button class="btn" id="cvPrint"${chosen.length ? '' : ' disabled'}>🖨 طباعة / PDF</button><button class="btn ghost" id="cvHtml"${chosen.length ? '' : ' disabled'}>تنزيل ملف قابل للطباعة (HTML)</button>${can('exportData') ? '<button class="btn ghost" id="cvCsv">تصدير القائمة CSV</button>' : ''}</div>
   <div class="tblwrap"><table><thead><tr><th></th><th>الاسم</th><th>المرحلة</th><th>الشعبة</th><th>الرقم الجامعي</th><th>رقم البطاقة</th><th>الرمز المطبوع</th></tr></thead><tbody>
   ${list.slice(0, cv.limit).map(s => `<tr><td><input type="checkbox" data-s="${s.id}"${cv.off.has(s.id) ? '' : ' checked'}></td><td>${esc(s.name)}</td><td>${STAGE[s.stage] || ''}</td><td>${esc(s.section || '')}</td><td>${esc(s.studentNo || '')}</td><td>${esc(s.cardNo || '')}</td><td dir="ltr">${esc(printCode(s, d)) || '<span class="muted">— لا رمز</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">لا يوجد طلبة</td></tr>'}</tbody></table></div>
   ${list.length > cv.limit ? '<div class="row end" style="padding:10px"><button class="btn ghost" id="cvMore">عرض المزيد</button></div>' : ''}</div>`;
  const rerender = () => idcardsScreen(el);
  const readD = () => { const o = {}; el.querySelectorAll('[data-d]').forEach(i => { o[i.dataset.d] = i.type === 'checkbox' ? i.checked : i.value; }); return o; };
  let parts = JSON.parse(JSON.stringify(d.parts || {}));
  const nowD = () => Object.assign({}, CARD_DEF, readD(), { parts });
  const refresh = () => { const nd = nowD(); $('#cpv').innerHTML = cardFace(sample, nd, 'front') + cardFace(sample, nd, 'back'); el._d = nd; };
  el.querySelectorAll('[data-d]').forEach(i => { i.oninput = i.onchange = refresh; });
  $('#cpv').onclick = e => {
    const t = e.target.closest('[data-part]'); if (!t) return;
    const pt = t.dataset.part;
    if (pt === 'photo') {
      const sid = t.closest('[data-sid]') ? t.closest('[data-sid]').dataset.sid : '';
      const st = sid && get('students', sid);
      if (!st) return toast('اختر طالباً حقيقياً من القائمة أسفل الصفحة أولاً (المعاينة تعرض أول طالب محدّد)', true);
      if (!can('manageStudents')) return toast('لا تملك صلاحية رفع صور الطلبة', true);
      return pickFile(async f => { try { await setPhoto(st, f, true); toast('تم رفع صورة ' + st.name); refresh(); } catch (err) { toast(err.message, true); } });
    }
    if (!admin) return toast('تعديل التصميم لمدير النظام فقط', true);
    partEditor(pt, parts, refresh);
  };
  el.querySelector('#cpHint') && (el.querySelector('#cpHint').onclick = null);
  const curD = () => Object.assign({}, d, el._d || {}, { parts });
  if (admin) {
    $('#cdSave').onclick = async () => { const sid = cv.college ? 'card_' + cv.college : 'card'; await saveRec('settings', Object.assign({ id: sid, deleted: false }, get('settings', sid), curD(), { id: sid, deleted: false })); toast('تم حفظ تصميم الهوية'); };
    $('#cdDef').onclick = async () => { if (!confirm('استرجاع التصميم الافتراضي؟')) return; const sid = cv.college ? 'card_' + cv.college : 'card'; await saveRec('settings', Object.assign({}, CARD_DEF, { id: sid, deleted: !!cv.college })); toast('تم'); rerender(); };
  }
  if ($('#cvCol')) $('#cvCol').onchange = e => { cv.college = e.target.value; cv.dept = ''; cv.off = new Set(); rerender(); };
  if ($('#cvD')) $('#cvD').onchange = e => { cv.dept = e.target.value; cv.off = new Set(); rerender(); };
  $('#cvS').onchange = e => { cv.stage = e.target.value; cv.off = new Set(); rerender(); };
  $('#cvC').onchange = e => { cv.section = e.target.value; cv.off = new Set(); rerender(); };
  $('#cvSd').onchange = e => { cv.sides = e.target.value; };
  $('#cvQ').oninput = e => { cv.q = e.target.value; const p = e.target.selectionStart; rerender(); const n = $('#cvQ'); n.focus(); n.setSelectionRange(p, p); };
  $('#cvAll').onclick = () => { cv.off = new Set(); rerender(); };
  $('#cvNone').onclick = () => { cv.off = new Set(list.map(s => s.id)); rerender(); };
  if ($('#cvMore')) $('#cvMore').onclick = () => { cv.limit += 200; rerender(); };
  el.querySelectorAll('[data-s]').forEach(c => c.onchange = () => { c.checked ? cv.off.delete(c.dataset.s) : cv.off.add(c.dataset.s); rerender(); });
  const printD = () => cv.college ? curD() : Object.assign({}, curD(), { _auto: true });
  const noCode = chosen.filter(s => !printCode(s, curD())).length;
  const warn = () => !noCode || confirm(noCode + ' طالب بلا رقم بطاقة ولا رقم جامعي (سيُطبع بلا باركود). متابعة؟');
  $('#cvCr80').onclick = () => { if (warn()) printHtml('هويات الطلبة (طابعة بطاقات)', cardsBodyCR80(chosen, printD(), cv.sides), '@page{size:85.6mm 54mm;margin:0}'); };
  $('#cvEnc').onclick = () => downloadCsv('ترميز-RFID-' + today() + '.csv', [['الرقم الجامعي (يُكتب على الشريحة)', 'الاسم', 'رقم الشريحة الحالي', 'المرحلة', 'الشعبة']].concat(chosen.map(s => [printCode(s, curD()), s.name, s.cardNo || '', STAGE[s.stage] || '', s.section || ''])));
  $('#cvNfc').onclick = () => showModal('كتابة على بطاقة NFC', `<p class="muted">اختر الطالب ثم قرّب بطاقة NFC من ظهر الهاتف (Chrome على أندرويد). يُكتب الرقم الجامعي ثم تُربط الشريحة بالطالب.</p><div class="tblwrap"><table><tbody>${chosen.slice(0, 200).map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.studentNo || '')}</td><td>${s.cardNo ? '📇' : ''}</td><td><button class="btn sm" data-enc="${s.id}">كتابة</button></td></tr>`).join('')}</tbody></table></div><div class="row end"><button class="btn ghost" data-close>إغلاق</button></div>`, true), document.querySelectorAll('#modalRoot [data-enc]').forEach(b => b.onclick = () => nfcEncode(get('students', b.dataset.enc), curD()));
  $('#cvPrint').onclick = () => { if (warn()) printHtml('هويات الطلبة', cardsBody(chosen, printD(), cv.sides)); };
  $('#cvHtml').onclick = () => {
    if (!warn()) return;
    const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>هويات الطلبة</title></head><body><div class="noprint" style="padding:8px;text-align:center"><button onclick="print()" style="font-size:16px;padding:6px 18px">طباعة / حفظ PDF</button></div>${cardsBody(chosen, printD(), cv.sides)}</body></html>`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' })); a.download = 'هويات-الطلبة-' + today() + '.html'; document.body.appendChild(a); a.click(); a.remove();
  };
  if ($('#cvCsv')) $('#cvCsv').onclick = () => downloadCsv('هويات-' + today() + '.csv', [['الاسم', 'Name (EN)', 'المرحلة', 'الشعبة', 'الرقم الجامعي', 'رقم البطاقة', 'الرمز المطبوع', 'القسم', 'تاريخ النفاذ']].concat(chosen.map(s => [s.name, s.nameEn || '', STAGE[s.stage] || '', s.section || '', s.studentNo || '', s.cardNo || '', printCode(s, curD()), deptName(s.deptId), cardExpiry(s, curD())])));
}

/** نافذة تخصيص جزء من الهوية */
function partEditor(part, parts, onChange) {
  const p = parts[part] = parts[part] || {};
  const col = (k, l) => `<label class="f">${l}<span class="row" style="gap:6px"><input type="color" data-pk="${k}" value="${/^#[0-9a-f]{6}$/i.test(p[k] || '') ? p[k] : (k === 'bg' ? '#ffffff' : '#000000')}"><label class="inl"><input type="checkbox" data-pu="${k}"${p[k] ? ' checked' : ''}> مفعّل</label></span></label>`;
  showModal('تخصيص: ' + (CARD_PARTS[part] || part), `<div id="peF">
   <div class="row">${col('color', 'لون النص')}${col('bg', 'لون الخلفية')}</div>
   <div class="row"><label class="f">الخط<select data-pk="font">${CARD_FONTS.map(f => `<option value="${esc(f[0])}"${(p.font || '') === f[0] ? ' selected' : ''}>${f[1]}</option>`).join('')}</select></label>
    <label class="f">الحجم (pt، 0 = تلقائي)<input type="number" data-pk="size" min="0" max="40" step="0.5" value="${Number(p.size) || 0}"></label></div>
   <div class="row"><label class="f">السماكة<select data-pk="bold"><option value="">تلقائي</option><option value="y"${p.bold === 'y' ? ' selected' : ''}>غامق</option><option value="n"${p.bold === 'n' ? ' selected' : ''}>عادي</option></select></label>
    <label class="f">المحاذاة<select data-pk="align"><option value="">تلقائي</option><option value="right"${p.align === 'right' ? ' selected' : ''}>يمين</option><option value="center"${p.align === 'center' ? ' selected' : ''}>وسط</option><option value="left"${p.align === 'left' ? ' selected' : ''}>يسار</option></select></label></div>
   <label class="inl"><input type="checkbox" data-pk="hide"${p.hide ? ' checked' : ''}> إخفاء هذا الجزء</label>
   <div class="row end"><button type="button" class="btn ghost" id="peReset">إعادة الجزء للأصل</button><button type="button" class="btn" id="peOk">تم</button></div></div>`);
  const read = () => {
    document.querySelectorAll('#peF [data-pk]').forEach(i => {
      const k = i.dataset.pk;
      if (k === 'color' || k === 'bg') { const u = document.querySelector(`#peF [data-pu="${k}"]`); p[k] = u.checked ? i.value : ''; }
      else if (k === 'hide') p.hide = i.checked;
      else if (k === 'size') p.size = Number(i.value) || 0;
      else p[k] = i.value;
    });
    onChange();
  };
  document.querySelectorAll('#peF input,#peF select').forEach(i => { i.oninput = i.onchange = () => { if (i.dataset.pk && (i.dataset.pk === 'color' || i.dataset.pk === 'bg')) document.querySelector(`#peF [data-pu="${i.dataset.pk}"]`).checked = true; read(); }; });
  $('#peReset').onclick = () => { delete parts[part]; onChange(); closeModal(); };
  $('#peOk').onclick = () => { read(); closeModal(); };
}
