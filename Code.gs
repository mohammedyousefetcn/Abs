/**
 * نظام غيابات الطلبة - كلية البولي تيكنك نجف
 * الواجهة الخلفية على Google Apps Script. البيانات تُخزَّن في Google Sheets داخل Drive.
 * الخطوات: شغّل الدالة setup() مرة واحدة، ثم Deploy > New deployment > Web app.
 */
var TABLES = ['departments', 'teachers', 'subjects', 'students', 'sessions', 'absences', 'users', 'settings', 'audit', 'leaves', 'rooms', 'slots', 'requests', 'tickets', 'checkins', 'universities', 'colleges', 'photos', 'notices', 'exams', 'committees', 'grades'];
var HEADERS = ['id', 'deptId', 'updatedAt', 'serverTs', 'deleted', 'data'];
var TOKEN_DAYS = 30;
var MAX_FAILS = 8;
var VERSION = 1;

/* ---------- التهيئة (مرة واحدة) ---------- */
function setup() {
  var p = PropertiesService.getScriptProperties();
  var ss;
  if (p.getProperty('SS_ID')) {
    ss = SpreadsheetApp.openById(p.getProperty('SS_ID'));
  } else {
    ss = SpreadsheetApp.create('نظام غيابات الطلبة - قاعدة البيانات');
    p.setProperty('SS_ID', ss.getId());
  }
  if (!p.getProperty('SECRET')) p.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  _ss = null; _sheets = {};
  TABLES.forEach(function (t) { sheet_(t); });
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ورقة1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);

  var users = readTable_('users');
  var hasAdmin = users.rows.some(function (r) { return !r.deleted && JSON.parse(r.data).role === 'admin'; });
  if (!hasAdmin) {
    var pw = randomPassword_();
    createAdmin_(pw);
    Logger.log('تم إنشاء مدير النظام. اسم المستخدم: admin  كلمة المرور: ' + pw + '  (غيّرها بعد أول دخول)');
  }
  Logger.log('رابط ملف البيانات: ' + ss.getUrl());
}

/** لاستعادة الدخول إذا نُسيت كلمة مرور المدير */
function resetAdminPassword() {
  var pw = randomPassword_();
  var t = readTable_('users');
  var row = null;
  t.rows.forEach(function (r) { var d = JSON.parse(r.data); if (d.username === 'admin') row = r; });
  if (!row) { createAdmin_(pw); } else {
    var d = JSON.parse(row.data);
    d.salt = Utilities.getUuid(); d.hash = hash_(pw, d.salt);
    d.active = true; d.deleted = false;
    var now = Date.now(); d.updatedAt = now;
    sheet_('users').getRange(row.r, 1, 1, 6).setValues([[d.id, d.deptId || '', now, now, 0, JSON.stringify(d)]]);
  }
  Logger.log('كلمة المرور الجديدة للمدير (admin): ' + pw);
}

function createAdmin_(pw) {
  var now = Date.now();
  var d = { id: 'u_admin', username: 'admin', name: 'مدير النظام', role: 'admin', deptId: '', teacherId: '',
    active: true, deleted: false, updatedAt: now };
  d.salt = Utilities.getUuid(); d.hash = hash_(pw, d.salt);
  appendRows_('users', [[d.id, '', now, now, 0, JSON.stringify(d)]]);
}

function randomPassword_() {
  var chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', s = '';
  for (var i = 0; i < 10; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

/* ---------- نقاط الدخول ---------- */
function doGet() {
  return json_({ ok: true, app: 'student-absence', version: VERSION });
}

function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents);
    switch (b.action) {
      case 'ping': return json_({ ok: true, version: VERSION });
      case 'login': return json_(login_(b));
      case 'sync': return json_(withLock_(function () { return sync_(b); }));
      case 'resetAll': return json_(withLock_(function () { return resetAll_(b); }));
      case 'presence': return json_(presence_(b));
      case 'gate': return json_(gate_(b));
      case 'kiosk': return json_(kiosk_(b));
      case 'attendConfig': return json_(withLock_(function () { return attendConfig_(b); }));
      case 'studentCodes': return json_(withLock_(function () { return studentCodes_(b); }));
      case 'studentLogin': return json_(studentLogin_(b));
      case 'studentActivate': return json_(withLock_(function () { return studentActivate_(b); }));
      case 'studentMe': return json_(studentMe_(b));
      case 'studentObjection': return json_(withLock_(function () { return studentObjection_(b); }));
      case 'noticeRead': return json_(withLock_(function () { return noticeRead_(b); }));
      case 'noticeStats': return json_(noticeStats_(b));
      case 'studentPhoto': return json_(withLock_(function () { return studentPhoto_(b); }));
      case 'studentCheckin': return json_(withLock_(function () { return studentCheckin_(b); }));
      case 'scanStudent': return json_(withLock_(function () { return scanStudent_(b); }));
      case 'attList': return json_(attList_(b));
      case 'checkin': return json_(withLock_(function () { return checkin_(b); }));
      case 'myId': return json_(myId_(b));
      case 'classCode': return json_(classCodeAction_(b));
      case 'presenceLog': return json_(presenceLog_(b));
      case 'scanStaff': return json_(withLock_(function () { return scanStaff_(b); }));
      case 'checkinConfig': return json_(withLock_(function () { return checkinConfig_(b); }));
      case 'forceLogout': return json_(withLock_(function () { return forceLogout_(b); }));
      case 'changePassword': return json_(withLock_(function () { return changePassword_(b); }));
      default: return json_({ ok: false, error: 'طلب غير معروف' });
    }
  } catch (err) {
    if (err && err.authError) return json_({ ok: false, code: 'auth', revoked: !!err.revoked, error: err.message });
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------- المصادقة ---------- */
function hash_(pw, salt) {
  var h = salt + ':' + pw;
  for (var i = 0; i < 50; i++) {
    h = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + ':' + salt, Utilities.Charset.UTF_8));
  }
  return h;
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b < 0 ? b + 256 : b) & 255).toString(16)).slice(-2); }).join('');
}

function sign_(payload) {
  var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  return bytesToHex_(Utilities.computeHmacSha256Signature(payload, secret));
}

function makeToken_(uid) {
  var now = Date.now();
  var payload = uid + '|' + (now + TOKEN_DAYS * 86400000) + '|' + now;
  return Utilities.base64EncodeWebSafe(payload) + '.' + sign_(payload);
}

/** أدوار ترى كل الأقسام (شؤون الطلبة والعميد) */
var WIDE_ROLES_ = { affairs: 1, dean: 1, asst_sci: 1, asst_adm: 1, asst_stu: 1 };
/** أدوار نطاقها كل أقسام الكلية (أو كل الأقسام إن لم تُحدَّد كلية للمستخدم) */
function wide_(u) { return WIDE_ROLES_[u.role] === 1; }
/** أدوار بصلاحيات رئيس القسم (رئيس قسم أو رئيس فرع) */
function headLike_(u) { return u.role === 'head' || u.role === 'branchhead'; }

function authError_(msg, revoked) { var e = new Error(msg); e.authError = true; e.revoked = !!revoked; return e; }

/** وقت إنهاء جلسات المستخدم (الجلسات الأقدم منه مرفوضة). يُحفظ في ورقة revoke المنفصلة كي لا تمحوه تعديلات سجل المستخدم */
function revokedAt_(uid) {
  var t = 0;
  readTable_('revoke').rows.forEach(function (r) { if (r.id === uid && r.updatedAt > t) t = r.updatedAt; });
  return t;
}

function authenticate_(token) {
  if (!token || token.indexOf('.') < 0) throw authError_('يلزم تسجيل الدخول');
  var parts = token.split('.');
  var payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
  if (sign_(payload) !== parts[1]) throw authError_('جلسة غير صالحة');
  var pp = payload.split('|');
  if (Number(pp[1]) < Date.now()) throw authError_('انتهت الجلسة');
  var rec = findUserById_(pp[0]);
  if (!rec || rec.deleted || rec.active === false) throw authError_('الحساب معطّل');
  var iat = Number(pp[2]) || (Number(pp[1]) - TOKEN_DAYS * 86400000);
  if (iat <= revokedAt_(rec.id)) throw authError_('أنهت الإدارة جلستك. سجّل الدخول من جديد', true);
  return rec;
}

function findUserById_(id) {
  var found = null;
  readTable_('users').rows.forEach(function (r) { if (r.id === id) found = JSON.parse(r.data); });
  return found;
}

function publicUser_(u) {
  return { id: u.id, username: u.username, name: u.name, role: u.role, deptId: u.deptId || '', collegeId: u.collegeId || '', teacherId: u.teacherId || '', teacherIds: tIds_(u) };
}

function login_(b) {
  var uname = String(b.username || '').trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  var key = 'fail:' + uname;
  if (Number(cache.get(key) || 0) >= MAX_FAILS) return { ok: false, error: 'محاولات كثيرة، حاول بعد 10 دقائق' };
  var user = null;
  readTable_('users').rows.forEach(function (r) {
    if (r.deleted) return;
    var d = JSON.parse(r.data);
    if (d.username === uname) user = d;
  });
  if (!user || user.active === false || hash_(String(b.password || ''), user.salt) !== user.hash) {
    cache.put(key, String(Number(cache.get(key) || 0) + 1), 600);
    return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' };
  }
  cache.remove(key);
  withLock_(function () { touchPresence_(user.id, true); return 0; });
  return { ok: true, token: makeToken_(user.id), user: publicUser_(user) };
}

function changePassword_(b) {
  var me = authenticate_(b.token);
  if (hash_(String(b.oldPassword || ''), me.salt) !== me.hash) return { ok: false, error: 'كلمة المرور الحالية غير صحيحة' };
  var np = String(b.newPassword || '');
  if (np.length < 6) return { ok: false, error: 'كلمة المرور يجب ألا تقل عن 6 رموز' };
  var t = readTable_('users');
  var now = Date.now();
  t.rows.forEach(function (r) {
    if (r.id !== me.id) return;
    var d = JSON.parse(r.data);
    d.salt = Utilities.getUuid(); d.hash = hash_(np, d.salt); d.updatedAt = now;
    sheet_('users').getRange(r.r, 1, 1, 6).setValues([[d.id, d.deptId || '', now, now, 0, JSON.stringify(d)]]);
  });
  return { ok: true };
}

/* ---------- الجداول ---------- */
var _ss = null, _sheets = {};

function ss_() {
  if (!_ss) {
    var id = PropertiesService.getScriptProperties().getProperty('SS_ID');
    if (!id) throw new Error('شغّل الدالة setup أولاً');
    _ss = SpreadsheetApp.openById(id);
  }
  return _ss;
}

function sheet_(name) {
  if (_sheets[name]) return _sheets[name];
  var s = ss_().getSheetByName(name);
  if (!s) {
    s = ss_().insertSheet(name);
    s.getRange(1, 1, 1, 6).setValues([HEADERS]);
    s.setFrozenRows(1);
    s.getRange('A:B').setNumberFormat('@');
    s.getRange('F:F').setNumberFormat('@');
  }
  _sheets[name] = s;
  return s;
}

function readTable_(name) {
  var s = sheet_(name);
  var last = s.getLastRow();
  var rows = [];
  if (last >= 2) {
    var vals = s.getRange(2, 1, last - 1, 6).getValues();
    for (var i = 0; i < vals.length; i++) {
      var v = vals[i];
      if (v[0] === '' || v[0] === null) continue;
      rows.push({ r: i + 2, id: String(v[0]), deptId: String(v[1]), updatedAt: Number(v[2]), serverTs: Number(v[3]),
        deleted: Number(v[4]) === 1, data: String(v[5]) });
    }
  }
  return { rows: rows };
}

function appendRows_(name, rows) {
  if (!rows.length) return;
  var s = sheet_(name);
  var start = s.getLastRow() + 1;
  s.getRange(start, 1, rows.length, 6).setValues(rows);
}

/* ---------- الصلاحيات ---------- */
var HEAD_PERMS_ = { manageNotices: 1, manageExams: 1, manageGrades: 1, scanStaff: 1, printCards: 1, viewPresence: 1, manageSchedule: 1, approveRequests: 1, manageTickets: 1, viewCheckins: 1, manageStudents: 1, manageTeachers: 1, manageSubjects: 1, recordAttendance: 1, editAttendance: 1, deleteAttendance: 1, viewAudit: 1, manageLeaves: 1, manageBranches: 1 };
var DEFAULT_PERMS = {
  affairs: { manageNotices: 1, viewReports: 1, exportData: 1, printCards: 1, manageStudentApp: 1 },
  dean: { manageNotices: 1, viewReports: 1, exportData: 1, followTeachers: 1, viewPresence: 1, viewCheckins: 1, approveRequests: 1 },
  asst_sci: { manageNotices: 1, manageExams: 1, manageGrades: 1, viewReports: 1, exportData: 1, followTeachers: 1, viewPresence: 1, viewCheckins: 1, manageSchedule: 1, approveRequests: 1, manageSubjects: 1, manageTeachers: 1 },
  asst_adm: { manageNotices: 1, viewReports: 1, followTeachers: 1, viewPresence: 1, viewCheckins: 1, approveRequests: 1, manageTickets: 1, manageCheckin: 1, showGate: 1, scanStaff: 1, manageTeachers: 1 },
  asst_stu: { manageNotices: 1, viewReports: 1, exportData: 1, printCards: 1, manageStudentApp: 1, manageStudents: 1, manageLeaves: 1, approveRequests: 1 },
  head: HEAD_PERMS_,
  branchhead: HEAD_PERMS_,
  rapporteur: { printCards: 1, manageSchedule: 1, manageTickets: 1, manageStudents: 1, manageTeachers: 1, manageSubjects: 1, recordAttendance: 1, editAttendance: 1, deleteAttendance: 1, manageLeaves: 1, manageBranches: 1 },
  teacher: { recordAttendance: 1, editAttendance: 1, manageGrades: 1 }
};

/** صلاحية دور معيّن (من صفحة الصلاحيات المحفوظة في جدول settings أو الافتراضية) */
function permsAll_(ctx) {
  if (!ctx.permsAll) {
    ctx.permsAll = { perms: {}, collegePerms: {}, userPerms: {} };
    var row = ctx.t('settings').byId['main'];
    if (row) { try { var d = JSON.parse(row.data); ctx.permsAll = { perms: d.perms || {}, collegePerms: d.collegePerms || {}, userPerms: d.userPerms || {} }; } catch (e) { } }
  }
  return ctx.permsAll;
}
function userCollege_(u, ctx) {
  if (u.collegeId) return String(u.collegeId);
  var r = u.deptId ? ctx.t('departments').byId[u.deptId] : null;
  if (r) { try { return String(JSON.parse(r.data).collegeId || ''); } catch (e) { } }
  return '';
}
function hasPerm_(u, action, ctx) {
  if (u.role === 'admin') return true;
  var P = permsAll_(ctx), has = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
  var up = P.userPerms[u.id]; if (has(up, action)) return !!up[action];
  var cp = (P.collegePerms[userCollege_(u, ctx)] || {})[u.role]; if (has(cp, action)) return !!cp[action];
  var rp = P.perms[u.role]; if (has(rp, action)) return !!rp[action];
  return !!(DEFAULT_PERMS[u.role] || {})[action];
}
/** هل يغيّر السجل الجديد شيئاً غير الصلاحيات، أو يعدّل بيت «تحديد الصلاحيات»؟ (لمن يملك managePerms فقط) */
function permsEditError_(u, rec, ex, ctx) {
  var canon = function (o) { if (o === null || typeof o !== 'object') return JSON.stringify(o === undefined ? null : o); if (Array.isArray(o)) return '[' + o.map(canon).join(',') + ']'; return '{' + Object.keys(o).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(o[k]); }).join(',') + '}'; };
  var strip = function (o) { var c = {}; Object.keys(o || {}).forEach(function (k) { if (k !== 'perms' && k !== 'collegePerms' && k !== 'userPerms' && k !== 'updatedAt' && k !== 'serverTs') c[k] = o[k]; }); return canon(c); };
  var old = ex || {};
  if (strip(rec) !== strip(old)) return 'تعديل الإعدادات العامة لمدير النظام فقط';
  if (canon(rec.perms || {}) !== canon(old.perms || {}) || canon(rec.collegePerms || {}) !== canon(old.collegePerms || {})) return 'صلاحيات الأدوار والكليات لمدير النظام فقط. يمكنك منح صلاحيات من صلاحياتك لمستخدمي نطاقك';
  var N = rec.userPerms || {}, O = old.userPerms || {}, ids = {}, sc = scopeOf_(u, ctx);
  Object.keys(N).concat(Object.keys(O)).forEach(function (k) { ids[k] = true; });
  var err = null;
  Object.keys(ids).forEach(function (id) {
    if (err) return;
    var n = N[id] || {}, o = O[id] || {};
    if (canon(n) === canon(o)) return;
    var tr = ctx.t('users').byId[id], t = null;
    if (tr) { try { t = JSON.parse(tr.data); } catch (e) { t = null; } }
    if (!t || tr.deleted) { err = 'مستخدم غير موجود'; return; }
    if (t.role === 'admin' || id === u.id) { err = 'لا يمكنك تعديل صلاحيات هذا المستخدم'; return; }
    var inSc = (t.deptId && sc[t.deptId]) || (!t.deptId && wide_(u) && userCollege_(t, ctx) === userCollege_(u, ctx));
    if (!inSc) { err = 'هذا المستخدم خارج نطاقك'; return; }
    var acts = {}; Object.keys(n).concat(Object.keys(o)).forEach(function (k) { acts[k] = true; });
    Object.keys(acts).forEach(function (k) {
      if (err || n[k] === o[k]) return;
      if (k === 'managePerms') { err = 'منح صلاحية «تحديد الصلاحيات» لمدير النظام فقط'; return; }
      if (n[k] === true && !hasPerm_(u, k, ctx)) err = 'لا يمكنك منح صلاحية لا تملكها: ' + k;
    });
  });
  return err;
}

var ST_AR_ = { absent: 'غائب', excused: 'مجاز', pfirst: 'حضر الساعة الأولى فقط', plast: 'حضر الساعة الأخيرة فقط', present: 'حاضر' };
function audit_(ctx, me, now, e) {
  var t = ctx.t('audit');
  var id = Utilities.getUuid();
  e.id = id; e.at = now; e.userId = me.id; e.userName = me.name; e.role = me.role;
  var dept = e.deptId || me.deptId || '';
  t.newRows.push([id, String(dept), now, now, 0, JSON.stringify(e)]);
}
function subjName_(ctx, id) { var r = ctx.t('subjects').byId[id]; if (!r) return ''; try { return JSON.parse(r.data).name; } catch (e) { return ''; } }
function stuName_(ctx, id) { var r = ctx.t('students').byId[id]; if (!r) return id; try { return JSON.parse(r.data).name; } catch (e) { return id; } }
/** يسجّل أثر العملية بعد نجاحها */
function logOp_(ctx, me, now, table, rec, ex, hadPw) {
  if (table === 'sessions') {
    var base = { deptId: rec.deptId, subjectName: subjName_(ctx, rec.subjectId), type: rec.type, lectureNo: rec.lectureNo, section: rec.section || '', date: rec.date || '' };
    var act = null, detail = '';
    if (!ex || (ex.deleted && !rec.deleted)) act = 'record';
    else if (rec.deleted && !ex.deleted) act = 'delete';
    else if (!rec.deleted && ex.date !== rec.date) { act = 'edit'; detail = 'تغيير التاريخ من ' + (ex.date || '') + ' إلى ' + (rec.date || ''); }
    if (act) { base.action = act; base.detail = detail; base.sessionId = rec.id; audit_(ctx, me, now, base); }
  } else if (table === 'absences') {
    var sess = ctx.t('sessions').byId[rec.sessionId];
    var existed = ex || (sess && !sess.pending && !sess.deleted);
    if (!existed) return;
    var oldSt = ex && !ex.deleted ? ex.status : 'present';
    var newSt = rec.deleted ? 'present' : rec.status;
    if (oldSt === newSt) return;
    ctx.agg = ctx.agg || {};
    var g = ctx.agg[rec.sessionId] = ctx.agg[rec.sessionId] || { deptId: rec.deptId, subjectName: subjName_(ctx, rec.subjectId), type: rec.type, lectureNo: rec.lectureNo, date: rec.date || '', action: 'edit', sessionId: rec.sessionId, lines: [] };
    g.lines.push(stuName_(ctx, rec.studentId) + ': ' + (ST_AR_[oldSt] || oldSt) + ' ← ' + (ST_AR_[newSt] || newSt));
  } else if (table === 'users') {
    audit_(ctx, me, now, { deptId: rec.deptId, action: rec.deleted ? 'user-delete' : (ex ? 'user-edit' : 'user-add'), subjectName: '', detail: (rec.name || '') + ' (' + rec.username + ')' + (hadPw ? ' — تغيير كلمة المرور' : '') });
  } else if (table === 'leaves') {
    audit_(ctx, me, now, { deptId: rec.deptId, action: rec.deleted ? 'leave-delete' : (ex ? 'leave-edit' : 'leave-add'), subjectName: '', detail: (rec.name || '') + ' — من ' + rec.from + ' إلى ' + rec.to + (ctx.applied ? (ctx.applied > 0 ? ' — تحويل ' + ctx.applied + ' غياب إلى مجاز' : ' — إرجاع ' + (-ctx.applied) + ' غياب') : '') });
  } else if (table === 'settings' && rec.id !== 'layout') {
    audit_(ctx, me, now, { deptId: '', action: 'settings', subjectName: '', detail: 'تعديل الإعدادات أو الصلاحيات' });
  }
}
function flushAudit_(ctx, me, now) {
  Object.keys(ctx.agg || {}).forEach(function (sid) {
    var sr = ctx.t('sessions').byId[sid];
    if (sr && sr.deleted) return;
    var g = ctx.agg[sid]; g.detail = g.lines.join('\n'); delete g.lines;
    audit_(ctx, me, now, g);
  });
}

function tIds_(u) {
  var a = (u.teacherIds && u.teacherIds.length) ? u.teacherIds.slice() : [];
  if (u.teacherId && a.indexOf(u.teacherId) < 0) a.push(u.teacherId);
  return a;
}
/** الأقسام التي يصل إليها المستخدم: قسمه + فروعه (للإدارة)، أو أقسام سجلاته (للتدريسي) */
function scopeOf_(u, ctx) {
  if (ctx.scope) return ctx.scope;
  var sc = {};
  if (u.role === 'teacher') {
    tIds_(u).forEach(function (id) { var r = ctx.t('teachers').byId[id]; if (r && !r.deleted) sc[r.deptId] = true; });
    if (u.deptId) sc[u.deptId] = true;
  } else if (wide_(u)) {
    var at = ctx.t('departments');
    Object.keys(at.byId).forEach(function (k) {
      if (at.byId[k].deleted) return;
      if (u.collegeId) { try { if (String(JSON.parse(at.byId[k].data).collegeId || '') !== String(u.collegeId)) return; } catch (e) { return; } }
      sc[k] = true;
    });
  } else if (u.role !== 'admin' && u.deptId) {
    sc[u.deptId] = true;
    var dt = ctx.t('departments');
    Object.keys(dt.byId).forEach(function (k) {
      var r = dt.byId[k]; if (r.deleted) return;
      try { if (JSON.parse(r.data).parentId === u.deptId) sc[r.id] = true; } catch (e) {}
    });
  }
  ctx.scope = sc;
  return sc;
}
function inScope_(rec, sc) { return !!rec && sc[rec.deptId] === true; }

function writeError_(u, table, rec, ex, ctx) {
  if (table === 'audit') return 'سجل التعديلات يُكتب تلقائياً';
  if ((table === 'universities' || table === 'colleges') && u.role !== 'admin') return 'الجامعات والكليات لمدير النظام فقط';
  if (table === 'grades' && rec.id !== rec.subjectId + '_' + rec.studentId) return 'بيانات الدرجة غير صحيحة';
  if (table === 'photos' && String(rec.id).indexOf('u_') === 0) {
    if (u.role === 'admin') return null;
    if (rec.id === 'u_' + u.id) return null;
    if (!hasPerm_(u, 'manageStudents', ctx)) return 'صورة الكادر: صاحبها أو المدير فقط';
    var scp = scopeOf_(u, ctx); return (inScope_(rec, scp) && (!ex || inScope_(ex, scp))) ? null : 'خارج القسم';
  }
  if (table === 'checkins') return 'يُسجَّل الحضور من زر «تسجيل حضور» فقط';
  if (table === 'requests' || table === 'tickets') {
    var mineRec = rec.userId === u.id && (!ex || ex.userId === u.id);
    var pn2 = table === 'requests' ? 'approveRequests' : 'manageTickets';
    if (u.role === 'admin') return null;
    if (hasPerm_(u, pn2, ctx)) { var sc2 = scopeOf_(u, ctx); return (inScope_(rec, sc2) && (!ex || inScope_(ex, sc2))) ? null : 'خارج القسم'; }
    if (!mineRec) return 'ليست لديك صلاحية';
    if (table === 'requests' && ex && ex.status !== 'pending') return 'لا يمكن تعديل طلب تم البتّ فيه';
    if (table === 'requests' && rec.status !== 'pending' && !rec.deleted) return 'القرار لمن لديه صلاحية الموافقة';
    if (table === 'tickets' && ex && rec.status !== ex.status) return 'تغيير الحالة لمن لديه صلاحية الصيانة';
    return null;
  }
  if (u.role === 'admin') {
    if (table === 'users' && rec.id === u.id && (rec.deleted || rec.active === false || rec.role !== 'admin')) return 'لا يمكنك تعطيل حسابك أو تغيير دورك';
    return null;
  }
  if (table === 'notices' || table === 'exams' || table === 'committees' || table === 'grades') return examWriteError_(u, table, rec, ex, ctx);
  var dept = u.deptId;
  if (!dept && !wide_(u)) return 'المستخدم غير مرتبط بقسم';
  var sc = scopeOf_(u, ctx);
  if (table === 'departments') {
    if (wide_(u) || !hasPerm_(u, 'manageBranches', ctx)) return 'غير مسموح';
    if (rec.parentId !== dept || rec.id === dept || (ex && ex.parentId !== dept)) return 'يمكنك إدارة فروع قسمك فقط';
    var ownRow = ctx.t('departments').byId[dept];
    try { if (ownRow && JSON.parse(ownRow.data).parentId) return 'لا يمكن إنشاء فروع لفرع'; } catch (e) {}
    return null;
  }
  if (table === 'settings') {
    if (rec.id === 'layout' && hasPerm_(u, 'editLayout', ctx)) return null;
    if (rec.id === 'main' && hasPerm_(u, 'managePerms', ctx)) return permsEditError_(u, rec, ex, ctx);
    return 'غير مسموح';
  }
  if (table === 'users') {
    // من لديه manageAccounts: ينشئ/يعدّل حسابات التدريسيين (دور teacher) داخل قسمه فقط
    if (!hasPerm_(u, 'manageAccounts', ctx)) return 'إدارة الحسابات وكلمات المرور لمدير النظام فقط';
    if (rec.role !== 'teacher' || (ex && ex.role !== 'teacher')) return 'تستطيع منح حسابات التدريسيين فقط';
    if (rec.id === u.id || (ex && ex.id === u.id)) return 'لا يمكنك تعديل حسابك من هنا';
    if (!rec.deptId || sc[rec.deptId] !== true || (ex && ex.deptId && sc[ex.deptId] !== true)) return 'خارج القسم';
    if (rec.collegeId) return 'غير مسموح';
    return null;
  }
  if (table === 'teachers' || table === 'subjects' || table === 'students' || table === 'leaves' || table === 'rooms' || table === 'slots' || table === 'photos') {
    var pn = { photos: 'manageStudents', students: 'manageStudents', teachers: 'manageTeachers', subjects: 'manageSubjects', leaves: 'manageLeaves', rooms: 'manageSchedule', slots: 'manageSchedule' }[table];
    if (!hasPerm_(u, pn, ctx)) return 'ليست لديك صلاحية على هذا القسم';
    if (!inScope_(rec, sc) || (ex && !inScope_(ex, sc))) return 'خارج القسم';
    return null;
  }
  // sessions / absences
  if (!hasPerm_(u, 'recordAttendance', ctx)) return 'ليست لديك صلاحية تسجيل الغياب';
  if (ex && table === 'sessions' && rec.deleted && !ex.deleted) {
    if (!hasPerm_(u, 'deleteAttendance', ctx)) return 'ليست لديك صلاحية حذف محاضرة مسجّلة';
  } else if (ex && !hasPerm_(u, 'editAttendance', ctx)) return 'ليست لديك صلاحية تعديل محاضرة مسجّلة';
  if (!inScope_(rec, sc) || (ex && !inScope_(ex, sc))) return 'خارج القسم';
  if (u.role === 'teacher') {
    var s = ctx.subject(rec.subjectId);
    var mine = tIds_(u);
    if (!s || !mine.length) return 'ليست مادتك';
    var ids = rec.type === 'lab' ? [s.labId, s.labAltId] : [s.teacherId, s.teacherAltId];
    if (!ids.some(function (x) { return x && mine.indexOf(x) >= 0; })) return 'ليست مادتك';
  }
  return null;
}

function isMine_(s, u) {
  var mine = tIds_(u);
  return [s.teacherId, s.teacherAltId, s.labId, s.labAltId].some(function (x) { return x && mine.indexOf(x) >= 0; });
}

function canRead_(u, table, rec, ctx) {
  if (u.role === 'kiosk') return table === 'settings' || table === 'departments' || table === 'universities' || table === 'colleges' || (table === 'rooms' && ctx.scope[rec.deptId] === true);
  if (table === 'audit') return u.role === 'admin' || (ctx.auditOK === true && ctx.scope[rec.deptId] === true && !(rec.role === 'admin' && (rec.action === 'settings' || String(rec.action).indexOf('user-') === 0)));
  if (u.role === 'admin') return true;
  if (table === 'notices') return noticeForStaff_(u, rec, ctx);
  if (table === 'exams' || table === 'committees' || table === 'grades') return examRead_(u, table, rec, ctx);
  if (table === 'settings' || table === 'universities' || table === 'colleges') return true;
  if (table === 'departments') return deptVisible_(ctx, rec);
  if (table === 'users') return rec.role !== 'admin' && (headLike_(u) ? ctx.scope[rec.deptId] === true : (rec.id === u.id || (rec.role === 'teacher' && ctx.scope[rec.deptId] === true && hasPerm_(u, 'manageAccounts', ctx))));
  if (u.role !== 'teacher') return ctx.scope[rec.deptId] === true;
  switch (table) {
    case 'leaves':
      return ctx.mySubjects.some(function (s) {
        return s.deptId === rec.deptId && (rec.scope === 'dept' || (String(s.stage) === String(rec.stage) && (!s.section || !rec.section || s.section === rec.section)));
      });
    case 'rooms': return ctx.scope[rec.deptId] === true;
    case 'slots': return tIds_(u).indexOf(rec.teacherId) >= 0 || ctx.mySubjectIds[rec.subjectId] === true;
    case 'requests':
    case 'tickets':
    case 'checkins': return rec.userId === u.id;
    case 'teachers': return tIds_(u).indexOf(rec.id) >= 0;
    case 'subjects': return isMine_(rec, u);
    case 'sessions':
    case 'absences': return ctx.mySubjectIds[rec.subjectId] === true;
    case 'photos':
      if (String(rec.id).indexOf('u_') === 0) return rec.id === 'u_' + u.id;
      var pst = ctx.t('students').byId[rec.id]; if (!pst) return false; try { pst = JSON.parse(pst.data); } catch (e) { return false; }
      return ctx.mySubjects.some(function (s) { return s.deptId === pst.deptId && String(s.stage) === String(pst.stage) && (!s.section || s.section === pst.section); });
    case 'students':
      return ctx.mySubjects.some(function (s) {
        return s.deptId === rec.deptId && String(s.stage) === String(rec.stage) && (!s.section || s.section === rec.section);
      });
  }
  return false;
}

/* ---------- المزامنة ---------- */
function sync_(b) {
  var me = authenticate_(b.token);
  var now = Date.now();
  touchPresence_(me.id, false);
  if (b.epoch && String(b.epoch) !== epoch_()) return { ok: true, reset: true, epoch: epoch_(), serverTime: now, changes: {}, rejected: [], revoked: [], user: publicUser_(me) };
  var since = Number(b.since) || 0;
  var ops = b.ops || [];
  var tables = {};
  var ctx = {
    t: function (name) {
      if (!tables[name]) {
        var t = readTable_(name);
        t.byId = {}; t.newRows = []; t.changedRows = [];
        t.rows.forEach(function (r) { t.byId[r.id] = r; });
        tables[name] = t;
      }
      return tables[name];
    },
    subject: function (id) {
      var r = ctx.t('subjects').byId[id];
      return r && !r.deleted ? JSON.parse(r.data) : null;
    }
  };
  var rejected = [];
  var conflicts = {};

  // ترتيب العمليات حسب الاعتماد: الأقسام ثم التدريسيون ثم الطلبة ثم المواد ... (ترتيب ثابت)
  var ORDER = ['departments', 'teachers', 'students', 'subjects', 'users', 'leaves', 'rooms', 'slots', 'requests', 'tickets', 'sessions', 'absences', 'settings'];
  ops = ops.map(function (op, i) { return { op: op, i: i, k: ORDER.indexOf(op && op.table) }; })
    .sort(function (x, y) { return (x.k - y.k) || (x.i - y.i); })
    .map(function (x) { return x.op; });
  ops.forEach(function (op) {
    var res = processOp_(me, op, now, ctx);
    if (res && res.reject) rejected.push({ table: op.table, id: op.rec && op.rec.id, reason: res.reject });
    else if (res && res.conflict) { (conflicts[op.table] = conflicts[op.table] || []).push(res.conflict); }
  });

  flushAudit_(ctx, me, now);
  // كتابة التغييرات
  Object.keys(tables).forEach(function (name) {
    var t = tables[name];
    if (t.changedRows.length) {
      var minR = Infinity, maxR = 0;
      t.changedRows.forEach(function (c) { if (c.r < minR) minR = c.r; if (c.r > maxR) maxR = c.r; });
      if (t.changedRows.length <= 5) {
        t.changedRows.forEach(function (c) { sheet_(name).getRange(c.r, 1, 1, 6).setValues([c.vals]); });
      } else {
        var rng = sheet_(name).getRange(minR, 1, maxR - minR + 1, 6);
        var cur = rng.getValues();
        t.changedRows.forEach(function (c) { cur[c.r - minR] = c.vals; });
        rng.setValues(cur);
      }
    }
    appendRows_(name, t.newRows);
  });

  // السحب
  var mySubjects = [], mySubjectIds = {};
  if (me.role === 'teacher') {
    var sbt = ctx.t('subjects');
    Object.keys(sbt.byId).forEach(function (k) {
      var d = JSON.parse(sbt.byId[k].data);
      if (isMine_(d, me)) { mySubjectIds[d.id] = true; if (!sbt.byId[k].deleted) mySubjects.push(d); }
    });
  }
  var rctx = { t: ctx.t, mySubjects: mySubjects, mySubjectIds: mySubjectIds, auditOK: me.role !== 'teacher' && hasPerm_(me, 'viewAudit', ctx), scope: scopeOf_(me, ctx) };
  var changes = {};
  TABLES.forEach(function (name) {
    var t = ctx.t(name);
    var out = [];
    t.rows.forEach(function (r) {
      if (r.serverTs > since) {
        var rec = JSON.parse(r.data);
        rec.deleted = r.deleted;
        if (canRead_(me, name, rec, rctx)) out.push(stripFor_(me, name, rec));
      }
    });
    // الصفوف المضافة في هذه الدورة
    t.newRows.forEach(function (v) {
      var rec = JSON.parse(v[5]);
      rec.deleted = Number(v[4]) === 1;
      if (canRead_(me, name, rec, rctx)) out.push(stripFor_(me, name, rec));
    });
    // تحديثات الصفوف الحالية في هذه الدورة
    t.changedRows.forEach(function (c) {
      if (c.vals[3] > since) {
        var rec = JSON.parse(c.vals[5]);
        rec.deleted = Number(c.vals[4]) === 1;
        if (canRead_(me, name, rec, rctx)) out.push(stripFor_(me, name, rec));
      }
    });
    if (conflicts[name]) conflicts[name].forEach(function (rec) {
      if (canRead_(me, name, rec, rctx)) out.push(stripFor_(me, name, rec));
    });
    if (out.length) changes[name] = dedupe_(out);
  });

  // مواد لم تعد مخصّصة للتدريسي: يحذفها الجهاز محلياً
  var revoked = [];
  if (me.role === 'teacher') {
    var sb = ctx.t('subjects');
    Object.keys(sb.byId).forEach(function (k) {
      var r = sb.byId[k];
      var ts = r.pending ? now : r.serverTs;
      sb.changedRows.forEach(function (c) { if (c.r === r.r) ts = c.vals[3]; });
      if (ts > since && !mySubjectIds[r.id]) revoked.push(r.id);
    });
  }
  return { ok: true, epoch: epoch_(), serverTime: now, changes: changes, rejected: rejected, revoked: revoked, user: publicUser_(me) };
}

function dedupe_(arr) {
  var m = {}, out = [];
  arr.forEach(function (r) { m[r.id] = r; });
  Object.keys(m).forEach(function (k) { out.push(m[k]); });
  return out;
}

function stripFor_(me, table, rec) {
  rec = stripSecrets_(table, rec);
  if (table === 'leaves' && me.role === 'teacher') { rec = JSON.parse(JSON.stringify(rec)); delete rec.reason; }
  return rec;
}
function stripSecrets_(table, rec) {
  if (table === 'users') { delete rec.salt; delete rec.hash; delete rec.password; }
  return rec;
}

function processOp_(me, op, now, ctx) {
  var table = op && op.table, rec = op && op.rec;
  if (TABLES.indexOf(table) < 0) return { reject: 'جدول غير معروف' };
  if (!rec || typeof rec.id !== 'string' || !rec.id || rec.id.length > 200) return { reject: 'سجل غير صالح' };
  if (typeof rec.updatedAt !== 'number') return { reject: 'سجل غير صالح' };
  rec.deleted = rec.deleted === true;
  if (table === 'photos') { var pe = photoError_(ctx, rec); if (pe) return { reject: pe }; }
  var t = ctx.t(table);
  var exRow = t.byId[rec.id];
  var exRec = exRow ? JSON.parse(exRow.data) : null;

  if (table === 'sessions' || table === 'absences') {
    rec.type = rec.type === 'lab' ? 'lab' : 'theory';
    var subj = ctx.subject(rec.subjectId);
    if (!subj) return { reject: 'المادة غير موجودة' };
    rec.deptId = subj.deptId;
  }
  if (table === 'absences' && rec.status === 'absent' && !rec.deleted && rec.date && rec.studentId) {
    var lvc = findLeave_(ctx, rec.studentId, rec.date);
    if (lvc) { rec.prevStatus = 'absent'; rec.status = 'excused'; rec.byLeave = lvc.id; }
  }
  if (me.role !== 'admin' && table !== 'departments' && table !== 'settings') {
    if (!rec.deptId) rec.deptId = me.deptId;
  }
  if (table === 'slots' && !rec.deleted) {
    if (!/^\d{2}:\d{2}$/.test(String(rec.start)) || !/^\d{2}:\d{2}$/.test(String(rec.end)) || rec.end <= rec.start) return { reject: 'وقت المحاضرة غير صالح' };
    if (!rec.date && !(Number(rec.day) >= 0 && Number(rec.day) <= 6)) return { reject: 'اليوم غير صالح' };
  }
  if ((table === 'requests' || table === 'tickets') && me.role !== 'admin' && !rec.userId) rec.userId = me.id;
  if (table === 'leaves') {
    var ok = /^\d{4}-\d\d-\d\d$/;
    if (!ok.test(String(rec.from)) || !ok.test(String(rec.to)) || rec.to < rec.from) return { reject: 'تاريخ الإجازة غير صالح' };
    if (rec.scope !== 'student' || !rec.studentId) return { reject: 'الإجازة لطالب محدد فقط' };
  }
  if (table === 'settings' && rec.perms) delete rec.perms.admin;
  if (table === 'settings' && rec.collegePerms) Object.keys(rec.collegePerms).forEach(function (c) { if (rec.collegePerms[c]) delete rec.collegePerms[c].admin; });
  if (table === 'subjects' && !rec.deleted) {
    var bad = false;
    ['teacherId', 'teacherAltId', 'labId', 'labAltId'].forEach(function (k) {
      if (!rec[k]) return;
      var tr = ctx.t('teachers').byId[rec[k]];
      if (!tr || tr.deptId !== String(rec.deptId)) bad = true;
    });
    if (bad) return { reject: 'التدريسي المختار ليس من قسم المادة' };
  }
  var err = writeError_(me, table, rec, exRec, ctx);
  if (!err && table === 'departments' && !rec.deleted) err = dupDeptError_(ctx, rec);
  if (err) return { reject: err };

  if (exRow && exRow.updatedAt > rec.updatedAt) {
    return { conflict: stripSecrets_(table, Object.assign(exRec, { deleted: exRow.deleted })) };
  }

  var pw0 = table === 'users' ? rec.password : '';
  if (table === 'users') {
    var pw = rec.password;
    delete rec.password;
    rec.username = String(rec.username || '').trim().toLowerCase();
    if (!/^\S{3,40}$/.test(rec.username)) return { reject: 'اسم المستخدم غير صالح' };
    if (['admin', 'head', 'branchhead', 'rapporteur', 'affairs', 'dean', 'asst_sci', 'asst_adm', 'asst_stu', 'kiosk', 'teacher'].indexOf(rec.role) < 0) return { reject: 'دور غير صالح' };
    var dup = false;
    Object.keys(t.byId).forEach(function (k) {
      var r = t.byId[k];
      if (r.id !== rec.id && !r.deleted && JSON.parse(r.data).username === rec.username) dup = true;
    });
    if (dup && !rec.deleted) return { reject: 'اسم المستخدم مستخدم مسبقاً' };
    if (pw) {
      if (String(pw).length < 6) return { reject: 'كلمة المرور يجب ألا تقل عن 6 رموز' };
      rec.salt = Utilities.getUuid(); rec.hash = hash_(String(pw), rec.salt);
    } else if (exRec) {
      rec.salt = exRec.salt; rec.hash = exRec.hash;
    } else {
      return { reject: 'كلمة المرور مطلوبة' };
    }
  }

  var hadPw = table === 'users' && !!pw0;
  var data = JSON.stringify(rec);
  if (data.length > (table === 'settings' ? 45000 : 20000)) return { reject: 'حجم السجل كبير' };
  putRec_(ctx, table, rec, now);
  if (table === 'leaves') { ctx.leaveList = null; ctx.applied = applyLeave_(ctx, rec, now); }
  if (table === 'departments') ctx.scope = null;
  logOp_(ctx, me, now, table, rec, exRec, hadPw);
  return null;
}

/** يكتب سجلاً (جديداً أو محدّثاً) في جدوله ضمن دورة المزامنة */
function putRec_(ctx, table, rec, now) {
  var t = ctx.t(table);
  var exRow = t.byId[rec.id];
  var data = JSON.stringify(rec);
  var vals = [rec.id, String(rec.deptId || ''), rec.updatedAt, now, rec.deleted ? 1 : 0, data];
  if (exRow && exRow.pending) {
    var nr = t.newRows.filter(function (v) { return v[0] === rec.id; })[0];
    for (var i = 0; i < 6; i++) nr[i] = vals[i];
    exRow.data = data; exRow.updatedAt = rec.updatedAt; exRow.deleted = rec.deleted;
  } else if (exRow) {
    exRow.data = data; exRow.updatedAt = rec.updatedAt; exRow.deleted = rec.deleted;
    var already = t.changedRows.filter(function (c) { return c.r === exRow.r; })[0];
    if (already) already.vals = vals; else t.changedRows.push({ r: exRow.r, vals: vals });
  } else {
    t.newRows.push(vals);
    t.byId[rec.id] = { r: -1, id: rec.id, deptId: vals[1], updatedAt: rec.updatedAt, serverTs: now, deleted: rec.deleted, data: data, pending: true };
  }
}

/** الإجازات الفعّالة (لطالب) لتحويل غياباته */
function leaveList_(ctx) {
  if (ctx.leaveList) return ctx.leaveList;
  var t = ctx.t('leaves'), out = [];
  Object.keys(t.byId).forEach(function (k) {
    var r = t.byId[k]; if (r.deleted) return;
    try { var d = JSON.parse(r.data); if (d.studentId && d.from && d.to) out.push({ id: d.id, studentId: d.studentId, from: d.from, to: d.to }); } catch (e) {}
  });
  ctx.leaveList = out;
  return out;
}
function findLeave_(ctx, studentId, date) {
  var l = leaveList_(ctx);
  for (var i = 0; i < l.length; i++) if (l[i].studentId === studentId && l[i].from <= date && date <= l[i].to) return l[i];
  return null;
}
/** عند إضافة/تعديل/حذف إجازة: يحوّل غيابات الطالب ضمن الفترة إلى «مجاز» (حتى لو سُجّلت قبلها) ويُرجع ما خرج من الفترة */
function applyLeave_(ctx, lv, now) {
  if (!lv.studentId) return 0;
  var t = ctx.t('absences'), n = 0;
  Object.keys(t.byId).forEach(function (k) {
    var row = t.byId[k]; if (row.deleted) return;
    var a; try { a = JSON.parse(row.data); } catch (e) { return; }
    a.deleted = false;
    var changed = false;
    if (a.byLeave === lv.id) {
      if (lv.deleted || a.studentId !== lv.studentId || a.date < lv.from || a.date > lv.to) {
        a.status = a.prevStatus || 'absent'; delete a.byLeave; delete a.prevStatus; changed = true; n--;
      }
    } else if (!lv.deleted && a.studentId === lv.studentId && a.date >= lv.from && a.date <= lv.to && a.status === 'absent') {
      a.prevStatus = 'absent'; a.status = 'excused'; a.byLeave = lv.id; changed = true; n++;
    }
    if (changed) { a.updatedAt = Math.max(Number(a.updatedAt) || 0, now); putRec_(ctx, 'absences', a, now); }
  });
  return n;
}

/** تطبيع الاسم للمقارنة: إزالة التشكيل والمسافات الزائدة وتوحيد الألف والياء والتاء المربوطة */
function normName_(s) {
  return String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();
}
/** منع تكرار اسم القسم/الفرع داخل نفس القسم الأم (أو بين الأقسام الرئيسية) */
function dupDeptError_(ctx, rec) {
  var n = normName_(rec.name), par = String(rec.parentId || ''), t = ctx.t('departments'), dup = false;
  Object.keys(t.byId).forEach(function (k) {
    var r = t.byId[k]; if (r.deleted || r.id === rec.id) return;
    try { var d = JSON.parse(r.data); if (String(d.parentId || '') === par && String(d.collegeId || '') === String(rec.collegeId || '') && normName_(d.name) === n) dup = true; } catch (e) {}
  });
  return dup ? 'يوجد قسم/فرع بنفس الاسم' : null;
}
/** الأقسام الظاهرة للمستخدم: أقسامه وفروعها والقسم الأم لكل منها (أسماء فقط، دون بيانات القسم) */
function deptVisible_(ctx, rec) {
  if (ctx.scope[rec.id] === true) return true;
  if (!ctx.deptVis) {
    var vis = {}, t = ctx.t('departments');
    Object.keys(t.byId).forEach(function (k) {
      var r = t.byId[k]; if (r.deleted) return;
      var d; try { d = JSON.parse(r.data); } catch (e) { return; }
      if (ctx.scope[r.id] === true && d.parentId) vis[d.parentId] = true;
      if (d.parentId && ctx.scope[d.parentId] === true) vis[r.id] = true;
    });
    ctx.deptVis = vis;
  }
  return ctx.deptVis[rec.id] === true;
}

/** رقم «دورة» البيانات: يتغير عند التصفير فتعرف الأجهزة الأخرى أن عليها مسح بياناتها المحلية */
function epoch_() { return PropertiesService.getScriptProperties().getProperty('EPOCH') || '0'; }

/** تصفير البرنامج: يحذف كل البيانات (أقسام، كادر، طلبة، مواد، محاضرات، غيابات، إجازات، سجل، بقية الحسابات)
 *  ويُبقي حسابات مدير النظام وهوية التطبيق (الاسم والشعار والثيم). يتطلب كلمة مرور المدير مجدداً. */
function resetAll_(b) {
  var me = authenticate_(b.token);
  if (me.role !== 'admin') return { ok: false, error: 'لمدير النظام فقط' };
  if (hash_(String(b.password || ''), me.salt) !== me.hash) return { ok: false, error: 'كلمة المرور غير صحيحة' };
  var admins = [], brand = [];
  readTable_('users').rows.forEach(function (r) {
    if (r.deleted) return;
    try { if (JSON.parse(r.data).role === 'admin') admins.push([r.id, r.deptId, r.updatedAt, r.serverTs, 0, r.data]); } catch (e) {}
  });
  readTable_('settings').rows.forEach(function (r) { if (r.id === 'brand' && !r.deleted) brand.push([r.id, r.deptId, r.updatedAt, r.serverTs, 0, r.data]); });
  TABLES.forEach(function (n) { var sh = sheet_(n), last = sh.getLastRow(); if (last >= 2) sh.getRange(2, 1, last - 1, 6).clearContent(); });
  var now = Date.now();
  appendRows_('users', admins); appendRows_('settings', brand);
  var id = Utilities.getUuid();
  appendRows_('audit', [[id, '', now, now, 0, JSON.stringify({ id: id, at: now, userId: me.id, userName: me.name, role: 'admin', deptId: '', action: 'reset', subjectName: '', detail: 'تصفير البرنامج كاملاً' })]]);
  PropertiesService.getScriptProperties().setProperty('EPOCH', String(now));
  return { ok: true, epoch: String(now) };
}


/** إنهاء جلسات مستخدمين: b.userIds = [..] أو b.all = true (الجميع عدا المنفِّذ). للمدير أو من لديه صلاحية forceLogout ضمن نطاقه */
function forceLogout_(b) {
  var me = authenticate_(b.token);
  var tables = {};
  var ctx = { t: function (name) {
    if (!tables[name]) { var t = readTable_(name); t.byId = {}; t.rows.forEach(function (r) { t.byId[r.id] = r; }); tables[name] = t; }
    return tables[name];
  } };
  if (me.role !== 'admin' && !hasPerm_(me, 'forceLogout', ctx)) return { ok: false, error: 'ليست لديك صلاحية إنهاء الجلسات' };
  var sc = me.role === 'admin' ? null : scopeOf_(me, ctx);
  var want = {}; (b.userIds || []).forEach(function (x) { want[String(x)] = true; });
  var ids = [];
  ctx.t('users').rows.forEach(function (r) {
    if (r.deleted || r.id === me.id) return;
    if (!b.all && !want[r.id]) return;
    var d; try { d = JSON.parse(r.data); } catch (e) { return; }
    if (me.role !== 'admin' && (d.role === 'admin' || sc[r.deptId] !== true)) return;
    ids.push(r.id);
  });
  var now = Date.now();
  if (ids.length) {
    var rv = sheet_('revoke'), last = rv.getLastRow(), have = {};
    if (last >= 2) rv.getRange(2, 1, last - 1, 1).getValues().forEach(function (v, i) { have[String(v[0])] = i + 2; });
    var add = [];
    ids.forEach(function (id) {
      if (have[id]) rv.getRange(have[id], 3, 1, 2).setValues([[now, now]]);
      else add.push([id, '', now, now, 0, '']);
    });
    if (add.length) rv.getRange(rv.getLastRow() + 1, 1, add.length, 6).setValues(add);
  }
  var aid = Utilities.getUuid();
  appendRows_('audit', [[aid, me.deptId || '', now, now, 0, JSON.stringify({ id: aid, at: now, userId: me.id, userName: me.name, role: me.role, deptId: me.deptId || '', action: 'logout-force', subjectName: '', detail: 'إنهاء جلسات ' + ids.length + ' مستخدم' })]]);
  return { ok: true, count: ids.length };
}


/** آخر ظهور/دخول لكل مستخدم في ورقة presence (id، updatedAt=آخر اتصال، serverTs=آخر تسجيل دخول). الكتابة محدودة بمرة كل 60 ثانية */
function touchPresence_(uid, login) {
  try {
    var now = Date.now(), cache = CacheService.getScriptCache(), ck = 'pr:' + uid;
    if (!login && now - Number(cache.get(ck) || 0) < 60000) return;
    cache.put(ck, String(now), 600);
    var sh = sheet_('presence'), last = sh.getLastRow(), row = 0, ll = now;
    if (last >= 2) {
      var v = sh.getRange(2, 1, last - 1, 6).getValues();
      for (var i = 0; i < v.length; i++) if (String(v[i][0]) === String(uid)) { row = i + 2; ll = login ? now : (Number(v[i][3]) || now); break; }
    }
    var vals = [[uid, '', now, ll, 0, '']];
    if (row) sh.getRange(row, 1, 1, 6).setValues(vals); else sh.getRange(last + 1, 1, 1, 6).setValues(vals);
  } catch (e) { Logger.log('presence: ' + e); }
}

/** قائمة المتصلين/المسجّلين: للمدير أو من لديه صلاحية viewPresence ضمن نطاقه */
function presence_(b) {
  var me = authenticate_(b.token);
  var tables = {};
  var ctx = { t: function (name) {
    if (!tables[name]) { var t = readTable_(name); t.byId = {}; t.rows.forEach(function (r) { t.byId[r.id] = r; }); tables[name] = t; }
    return tables[name];
  } };
  if (me.role !== 'admin' && !hasPerm_(me, 'viewPresence', ctx)) return { ok: false, error: 'ليست لديك صلاحية عرض المتصلين' };
  var sc = me.role === 'admin' ? null : scopeOf_(me, ctx);
  var now = Date.now(), pres = {}, rev = {};
  ctx.t('presence').rows.forEach(function (r) { pres[r.id] = r; });
  ctx.t('revoke').rows.forEach(function (r) { if (!rev[r.id] || r.updatedAt > rev[r.id]) rev[r.id] = r.updatedAt; });
  var out = [];
  ctx.t('users').rows.forEach(function (r) {
    if (r.deleted) return;
    var d; try { d = JSON.parse(r.data); } catch (e) { return; }
    if (me.role !== 'admin' && (d.role === 'admin' || (sc[r.deptId] !== true && r.id !== me.id))) return;
    var p = pres[r.id], seen = p ? Number(p.updatedAt) || 0 : 0, login = p ? Number(p.serverTs) || 0 : 0, rv = rev[r.id] || 0;
    out.push({ id: r.id, name: d.name, username: d.username, role: d.role, deptId: r.deptId || '', teacherId: d.teacherId || '', active: d.active !== false,
      lastSeen: seen, lastLogin: login, revokedAt: rv,
      online: !!seen && now - seen < 180000 && seen > rv,
      loggedIn: !!login && now - login < TOKEN_DAYS * 86400000 && login > rv });
  });
  return { ok: true, now: now, users: out };
}


/* ---------- حضور الكوادر (قابل للتفعيل والإلغاء) ---------- */
function newCtx_() {
  var tables = {};
  var ctx = { tables: tables, t: function (name) {
    if (!tables[name]) { var t = readTable_(name); t.byId = {}; t.newRows = []; t.changedRows = []; t.rows.forEach(function (r) { t.byId[r.id] = r; }); tables[name] = t; }
    return tables[name];
  } };
  return ctx;
}
function commit_(ctx) {
  Object.keys(ctx.tables).forEach(function (name) {
    var t = ctx.tables[name];
    t.changedRows.forEach(function (c) { sheet_(name).getRange(c.r, 1, 1, 6).setValues([c.vals]); });
    appendRows_(name, t.newRows);
  });
}
function checkinCfg_(ctx) {
  var r = ctx.t('settings').byId['checkin'], c = {};
  if (r && !r.deleted) { try { c = JSON.parse(r.data); } catch (e) { c = {}; } }
  return { enabled: c.enabled === true, requireCode: c.requireCode !== false, requireGeo: c.requireGeo === true, lat: Number(c.lat) || 0, lng: Number(c.lng) || 0,
    radius: Number(c.radius) || 300, bindDevice: c.bindDevice === true, block: c.block === true, windowSec: Number(c.windowSec) || 60,
    allowCode: c.allowCode !== false, allowRoomQR: c.allowRoomQR !== false, allowIdScan: c.allowIdScan !== false };
}
function gateCode_(win) {
  var secret = PropertiesService.getScriptProperties().getProperty('SECRET') || '';
  var sig = Utilities.computeHmacSha256Signature('gate:' + win, secret);
  var n = 0; for (var i = 0; i < 4; i++) n = n * 256 + ((sig[i] + 256) % 256);
  return ('000000' + (n % 1000000)).slice(-6);
}
function canGate_(me, ctx) { return me.role === 'admin' || me.role === 'kiosk' || hasPerm_(me, 'manageCheckin', ctx) || hasPerm_(me, 'showGate', ctx); }
/** الرمز المتغيّر الذي يُعرض على شاشة الكلية */
function gate_(b) {
  var me = authenticate_(b.token), ctx = newCtx_();
  if (!canGate_(me, ctx)) return { ok: false, error: 'ليست لديك صلاحية عرض شاشة الحضور' };
  var cfg = checkinCfg_(ctx), now = Date.now(), w = cfg.windowSec * 1000, win = Math.floor(now / w);
  return { ok: true, code: gateCode_(win), ttl: Math.max(1, Math.round(((win + 1) * w - now) / 1000)), windowSec: cfg.windowSec, enabled: cfg.enabled };
}
function checkinConfig_(b) {
  var me = authenticate_(b.token), ctx = newCtx_();
  if (me.role !== 'admin' && !hasPerm_(me, 'manageCheckin', ctx)) return { ok: false, error: 'ليست لديك صلاحية إعداد حضور الكوادر' };
  var c = b.cfg || {}, now = Date.now();
  var rec = { id: 'checkin', deleted: false, updatedAt: now, enabled: c.enabled === true, requireCode: c.requireCode !== false, requireGeo: c.requireGeo === true,
    lat: Number(c.lat) || 0, lng: Number(c.lng) || 0, radius: Math.max(30, Math.min(5000, Number(c.radius) || 300)), bindDevice: c.bindDevice === true, block: c.block === true,
    windowSec: Math.max(30, Math.min(300, Number(c.windowSec) || 60)), allowCode: c.allowCode !== false, allowRoomQR: c.allowRoomQR !== false, allowIdScan: c.allowIdScan !== false };
  putRec_(ctx, 'settings', rec, now);
  commit_(ctx);
  return { ok: true, cfg: rec };
}
function distM_(a, b, c, d) {
  var R = 6371000, r = Math.PI / 180, dLa = (c - a) * r, dLo = (d - b) * r;
  var x = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
  return 2 * R * Math.asin(Math.sqrt(x));
}
/** تسجيل حضور/انصراف: يتحقق من الرمز المتغيّر والموقع والجهاز بحسب الإعداد، ويسجّل علامات «غير مؤكد» أو يرفض */
function checkin_(b) {
  var me = authenticate_(b.token), ctx = newCtx_(), cfg = checkinCfg_(ctx), now = Date.now();
  if (!cfg.enabled) return { ok: false, error: 'تسجيل حضور الكوادر غير مفعّل' };
  if (me.role === 'admin') return { ok: false, error: 'حساب المدير لا يسجّل حضوراً' };
  var kind = b.kind === 'out' ? 'out' : 'in', flags = [];
  if (cfg.requireCode) {
    var w = cfg.windowSec * 1000, win = Math.floor(now / w), got = String(b.code || '').replace(/\D/g, ''), okc = false;
    if (cfg.allowCode) for (var k = -1; k <= 0; k++) if (got && gateCode_(win + k) === got) okc = true;
    if (!okc && cfg.allowRoomQR && /^A\./.test(String(b.code || ''))) okc = !!verifyRoom_(String(b.code), now, ctx);
    if (!okc) flags.push('code');
  }
  var lat = Number(b.lat), lng = Number(b.lng), dist = null;
  if (cfg.requireGeo) {
    if (!isFinite(lat) || !isFinite(lng) || (!lat && !lng)) flags.push('nogeo');
    else { dist = Math.round(distM_(cfg.lat, cfg.lng, lat, lng)); if (dist > cfg.radius) flags.push('far'); }
  }
  var dev = String(b.deviceId || '').slice(0, 64), newDev = false;
  if (cfg.bindDevice) {
    if (!dev) flags.push('nodevice');
    else {
      var dr = ctx.t('devices').byId[me.id];
      if (!dr) { putRec_(ctx, 'devices', { id: me.id, deviceId: dev, updatedAt: now, deleted: false }, now); newDev = true; }
      else { var dd = {}; try { dd = JSON.parse(dr.data); } catch (e) {} if (dd.deviceId !== dev) flags.push('device'); }
    }
  }
  if (flags.length && cfg.block) { commit_(ctx); return { ok: false, error: 'لم يُقبل التسجيل: ' + flags.map(function (f) { return { code: 'الرمز غير صحيح أو منتهٍ', nogeo: 'تعذّر تحديد الموقع', far: 'أنت خارج نطاق الكلية', nodevice: 'الجهاز غير معروف', device: 'جهاز غير الجهاز المسجَّل لك' }[f]; }).join('، '), flags: flags }; }
  var rec = mkCheckin_(ctx, me, kind, flags, { lat: lat, lng: lng, dist: dist, newDevice: newDev, method: /^A\./.test(String(b.code || '')) ? 'roomqr' : (cfg.requireCode ? 'code' : 'button') }, now);
  commit_(ctx);
  return { ok: true, rec: rec, flags: flags };
}
/** ينشئ سجل حضور/انصراف كادر (يُستعمل من الزر ومن مسح الهوية) */
function mkCheckin_(ctx, user, kind, flags, x, now) {
  var tid = tIds_(user), dept = user.deptId || '';
  if (!dept && tid.length) { var tr = ctx.t('teachers').byId[tid[0]]; if (tr) dept = tr.deptId; }
  var date = Utilities.formatDate(new Date(now), 'Asia/Baghdad', 'yyyy-MM-dd'), time = Utilities.formatDate(new Date(now), 'Asia/Baghdad', 'HH:mm');
  var rec = { id: user.id + '|' + now + '|' + kind, userId: user.id, teacherId: tid[0] || '', name: user.name, deptId: dept, kind: kind, at: now, date: date, time: time,
    lat: isFinite(x.lat) ? x.lat : null, lng: isFinite(x.lng) ? x.lng : null, dist: x.dist == null ? null : x.dist, flags: flags, confirmed: flags.length === 0, newDevice: !!x.newDevice,
    method: x.method || 'button', by: x.by || '', updatedAt: now, deleted: false };
  putRec_(ctx, 'checkins', rec, now);
  return rec;
}
/* ---------- هوية الكادر QR (v1.9) ---------- */
function staffSecret_(id) { return sign_('stf:' + id); }
/** مفتاح الهوية الرقمية للكادر (يُحفظ على جهازه لتوليد رمز متغيّر يعمل دون إنترنت) */
function myId_(b) {
  var me = authenticate_(b.token);
  if (me.role === 'admin' || me.role === 'kiosk') return { ok: false, error: 'هذا الحساب لا يملك هوية كادر' };
  return { ok: true, id: me.id, name: me.name, role: me.role, deptId: me.deptId || '', secret: staffSecret_(me.id) };
}
function canScanStaff_(me, ctx) { return me.role === 'admin' || me.role === 'kiosk' || hasPerm_(me, 'scanStaff', ctx); }
/** مسح هوية كادر من قِبل صاحب صلاحية: يسجّل حضوراً أو انصرافاً تلقائياً (بالتناوب) */
function scanStaff_(b) {
  var me = authenticate_(b.token), ctx = newCtx_(), cfg = checkinCfg_(ctx), now = Date.now();
  if (!canScanStaff_(me, ctx)) return { ok: false, error: 'ليست لديك صلاحية مسح هويات الكوادر' };
  if (!cfg.enabled) return { ok: false, error: 'تسجيل حضور الكوادر غير مفعّل' };
  if (!cfg.allowIdScan) return { ok: false, error: 'مسح هويات الكوادر غير مفعّل' };
  var p = String(b.payload || '').split('.');
  if (p.length < 4 || p[0] !== 'T') return { ok: false, error: 'ليس رمز هوية كادر' };
  var sig = p.pop(), win = Number(p.pop()); p.shift(); var uid = p.join('.');
  var cur = Math.floor(now / 30000);
  if (!isFinite(win) || Math.abs(cur - win) > 2) return { ok: false, error: 'الرمز منتهٍ. اطلب من الشخص تحديث شاشة هويته' };
  var ur = ctx.t('users').byId[uid]; var u = null; if (ur && !ur.deleted) { try { u = JSON.parse(ur.data); } catch (e) { u = null; } }
  if (!u || u.active === false) return { ok: false, error: 'حساب غير موجود أو معطّل' };
  if (hmacHex_(staffSecret_(uid), 'id:' + uid + ':' + win).slice(0, 10) !== sig) return { ok: false, error: 'رمز غير صحيح' };
  if (me.role !== 'admin' && me.role !== 'kiosk') {
    var sc = scopeOf_(me, ctx), tid = tIds_(u), d = u.deptId;
    if (!d && tid.length) { var tr = ctx.t('teachers').byId[tid[0]]; if (tr) d = tr.deptId; }
    if (!d || sc[d] !== true) return { ok: false, error: 'هذا الشخص خارج نطاقك' };
  }
  var date = Utilities.formatDate(new Date(now), 'Asia/Baghdad', 'yyyy-MM-dd'), last = null;
  ctx.t('checkins').rows.forEach(function (r) { if (r.deleted || r.deptId === undefined) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (d.userId === uid && d.date === date && (!last || d.at > last.at)) last = d; });
  var kind = b.kind === 'in' || b.kind === 'out' ? b.kind : (last && last.kind === 'in' ? 'out' : 'in');
  if (last && last.kind === kind && now - last.at < 60000) return { ok: true, repeated: true, name: u.name, kind: kind, time: last.time };
  var rec = mkCheckin_(ctx, u, kind, [], { method: 'idscan', by: me.name }, now);
  commit_(ctx);
  return { ok: true, name: u.name, kind: kind, time: rec.time, repeated: false };
}
function hmacHex_(key, msg) { return bytesToHex_(Utilities.computeHmacSha256Signature(msg, key)); }


/* ================= تطبيق الطالب والهوية الرقمية و QR القاعة (v1.7) ================= */
function nowBaghdad_(now) {
  var date = Utilities.formatDate(new Date(now), 'Asia/Baghdad', 'yyyy-MM-dd');
  return { date: date, hm: Utilities.formatDate(new Date(now), 'Asia/Baghdad', 'HH:mm'), dow: new Date(date + 'T00:00:00Z').getUTCDay() };
}
function setRow_(ctx, name, id) { var r = ctx.t(name).byId[id]; if (!r || r.deleted) return null; try { return JSON.parse(r.data); } catch (e) { return null; } }
function attendCfg_(ctx) {
  var c = setRow_(ctx, 'settings', 'attend') || {};
  return { tabletQR: c.tabletQR !== false, lecturerScan: c.lecturerScan !== false, code: c.code === true, geo: c.geo === true, bind: c.bind === true, windowSec: Math.max(10, Math.min(120, Number(c.windowSec) || 20)) };
}
function studentCfg_(ctx) { var c = setRow_(ctx, 'settings', 'student') || {}; return { mode: ['selfset', 'pin', 'card'].indexOf(c.mode) >= 0 ? c.mode : 'selfset', photoSelf: c.photoSelf !== false }; }
var PHOTO_MAX_ = 45000;
/** صورة الطالب: سجل بمعرّف الطالب نفسه، صورة مصغّرة JPEG/PNG/WebP بحجم محدود (خلية الجدول 50 ألف حرف) */
function photoError_(ctx, rec) {
  if (rec.deleted) return null;
  if (typeof rec.data !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(rec.data)) return 'صيغة الصورة غير صالحة';
  if (rec.data.length > PHOTO_MAX_) return 'الصورة كبيرة، صغّرها';
  if (String(rec.id).indexOf('u_') === 0) {
    var us = setRow_(ctx, 'users', rec.id.slice(2));
    if (!us) return 'المستخدم غير موجود';
    rec.deptId = us.deptId || ''; rec.staff = true;
    return null;
  }
  var st = setRow_(ctx, 'students', rec.id);
  if (!st) return 'الطالب غير موجود';
  rec.deptId = st.deptId;
  return null;
}
/** الطالب يرفع صورته بنفسه (إن سمحت الإدارة ولم تُعتمد صورته) */
function studentPhoto_(b) {
  var ctx = newCtx_(), me = authStudent_(b.token, ctx), st = me.st, now = Date.now();
  if (!studentCfg_(ctx).photoSelf) return { ok: false, error: 'رفع الطالب لصورته غير مفعّل. راجع شؤون الطلبة' };
  var ex = setRow_(ctx, 'photos', st.id);
  if (ex && ex.locked) return { ok: false, error: 'صورتك معتمدة ولا يمكن تغييرها. راجع شؤون الطلبة' };
  var rec = { id: st.id, deptId: st.deptId, data: String(b.data || ''), locked: false, by: 'student', updatedAt: now, deleted: false };
  var e = photoError_(ctx, rec); if (e) return { ok: false, error: e };
  putRec_(ctx, 'photos', rec, now);
  commit_(ctx);
  return { ok: true, photo: rec.data };
}
function methodOn_(att, subj, key) {
  if (subj && subj.attendMethods && subj.attendMethods.length) return subj.attendMethods.indexOf(key) >= 0;
  return att[key] === true;
}
function stuSecret_(id) { return sign_('stu:' + id); }
function roomPayload_(roomId, win) { return 'A.' + roomId + '.' + win + '.' + sign_('room:' + roomId + ':' + win).slice(0, 10); }
function verifyRoom_(payload, now, ctx) {
  var p = String(payload).split('.');
  if (p.length < 4 || p[0] !== 'A') return null;
  var sig = p.pop(), win = Number(p.pop()); p.shift(); var roomId = p.join('.');
  var w = attendCfg_(ctx).windowSec * 1000, cur = Math.floor(now / w);
  if (!isFinite(win) || Math.abs(cur - win) > 2) return null;
  if (sign_('room:' + roomId + ':' + win).slice(0, 10) !== sig) return null;
  return roomId;
}
function authStudent_(token, ctx) {
  if (!token || token.indexOf('.') < 0) throw authError_('يلزم تسجيل الدخول');
  var parts = token.split('.'), payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
  if (sign_(payload) !== parts[1]) throw authError_('جلسة غير صالحة');
  var pp = payload.split('|');
  if (Number(pp[1]) < Date.now() || String(pp[0]).indexOf('S:') !== 0) throw authError_('انتهت الجلسة');
  var id = pp[0].slice(2), st = setRow_(ctx, 'students', id), au = setRow_(ctx, 'stuauth', id);
  if (!st || !au || au.disabled) throw authError_('الحساب غير متاح');
  if (au.revokedAt && (Number(pp[2]) || 0) < au.revokedAt) throw authError_('أنهت الإدارة جلستك. سجّل الدخول من جديد', true);
  return { id: id, st: st, au: au };
}
function findStudentByNo_(ctx, no) {
  var found = null; no = String(no || '').trim();
  Object.keys(ctx.t('students').byId).forEach(function (k) { var r = ctx.t('students').byId[k]; if (r.deleted) return; try { var d = JSON.parse(r.data); if (String(d.studentNo || '').trim() === no && no) found = d; } catch (e) {} });
  return found;
}
function pubStudent_(st) { return { id: st.id, name: st.name, studentNo: st.studentNo || '', deptId: st.deptId, stage: st.stage, section: st.section || '', photo: st.photo || '' }; }
function randCode_() { return ('000000' + Math.floor(Math.random() * 1000000)).slice(-6); }
function putAuth_(ctx, id, data, now) { data.id = id; data.updatedAt = now; data.deleted = false; putRec_(ctx, 'stuauth', data, now); }

function attendConfig_(b) {
  var me = authenticate_(b.token), ctx = newCtx_();
  if (me.role !== 'admin' && !hasPerm_(me, 'manageStudentApp', ctx)) return { ok: false, error: 'ليست لديك صلاحية إعداد تطبيق الطالب' };
  var now = Date.now(), out = {};
  if (b.attend) {
    var a = b.attend;
    out.attend = { id: 'attend', deleted: false, updatedAt: now, tabletQR: a.tabletQR !== false, lecturerScan: a.lecturerScan !== false, code: a.code === true, geo: a.geo === true, bind: a.bind === true, windowSec: Math.max(10, Math.min(120, Number(a.windowSec) || 20)) };
    putRec_(ctx, 'settings', out.attend, now);
  }
  if (b.student) {
    out.student = { id: 'student', deleted: false, updatedAt: now, mode: ['selfset', 'pin', 'card'].indexOf(b.student.mode) >= 0 ? b.student.mode : 'selfset', photoSelf: b.student.photoSelf !== false };
    putRec_(ctx, 'settings', out.student, now);
  }
  commit_(ctx);
  return { ok: true, cfg: out };
}
/** توليد رموز تفعيل (أو PIN) للطلبة، تُطبع مع الهوية أو تُصدَّر CSV */
function studentCodes_(b) {
  var me = authenticate_(b.token), ctx = newCtx_();
  if (me.role !== 'admin' && !hasPerm_(me, 'manageStudentApp', ctx)) return { ok: false, error: 'ليست لديك صلاحية' };
  var sc = me.role === 'admin' ? null : scopeOf_(me, ctx), mode = studentCfg_(ctx).mode, now = Date.now(), ids = b.ids && b.ids.length ? b.ids : null, out = [];
  Object.keys(ctx.t('students').byId).forEach(function (id) {
    var r = ctx.t('students').byId[id]; if (r.deleted) return;
    if (ids && ids.indexOf(id) < 0) return;
    if (sc && sc[r.deptId] !== true) return;
    var st; try { st = JSON.parse(r.data); } catch (e) { return; }
    var au = setRow_(ctx, 'stuauth', id), code = '';
    if (!au || b.regenerate) {
      code = randCode_(); au = { act: code, activated: false };
      if (mode === 'pin') { au.salt = Utilities.getUuid(); au.hash = hash_(code, au.salt); au.activated = true; }
      putAuth_(ctx, id, au, now);
    } else if (!au.activated) code = au.act;
    out.push({ id: id, studentNo: st.studentNo || '', name: st.name, code: code, activated: !!au.activated });
  });
  commit_(ctx);
  return { ok: true, mode: mode, list: out };
}
function studentLogin_(b) {
  var ctx = newCtx_(), no = String(b.studentNo || '').trim(), cache = CacheService.getScriptCache(), key = 'sfail:' + no;
  if (Number(cache.get(key) || 0) >= MAX_FAILS) return { ok: false, error: 'محاولات كثيرة، حاول بعد 10 دقائق' };
  var st = findStudentByNo_(ctx, no), au = st && setRow_(ctx, 'stuauth', st.id);
  if (!st || !au || au.disabled || !au.activated || !au.salt || hash_(String(b.password || ''), au.salt) !== au.hash) {
    cache.put(key, String(Number(cache.get(key) || 0) + 1), 600);
    return { ok: false, error: !au || au.activated ? 'الرقم الجامعي أو كلمة المرور غير صحيحة' : 'الحساب غير مفعّل بعد. استخدم «تفعيل الحساب» برمز التفعيل' };
  }
  cache.remove(key);
  return { ok: true, token: makeToken_('S:' + st.id), student: pubStudent_(st), secret: stuSecret_(st.id), mode: studentCfg_(ctx).mode };
}
function studentActivate_(b) {
  var ctx = newCtx_(), no = String(b.studentNo || '').trim(), cache = CacheService.getScriptCache(), key = 'sact:' + no;
  if (Number(cache.get(key) || 0) >= MAX_FAILS) return { ok: false, error: 'محاولات كثيرة، حاول بعد 10 دقائق' };
  var st = findStudentByNo_(ctx, no), au = st && setRow_(ctx, 'stuauth', st.id), pw = String(b.password || '');
  if (!st || !au || au.disabled || au.act !== String(b.code || '').trim()) { cache.put(key, String(Number(cache.get(key) || 0) + 1), 600); return { ok: false, error: 'الرقم الجامعي أو رمز التفعيل غير صحيح' }; }
  if (pw.length < 6) return { ok: false, error: 'كلمة المرور 6 رموز فأكثر' };
  var now = Date.now();
  au.salt = Utilities.getUuid(); au.hash = hash_(pw, au.salt); au.activated = true; au.revokedAt = now;
  putAuth_(ctx, st.id, au, now); commit_(ctx); cache.remove(key);
  return { ok: true, token: makeToken_('S:' + st.id), student: pubStudent_(st), secret: stuSecret_(st.id), mode: studentCfg_(ctx).mode };
}
function slotMatchesStudent_(sl, st) {
  return String(sl.deptId) === String(st.deptId) && String(sl.stage) === String(st.stage) && (!sl.section || !st.section || sl.section === st.section);
}
function activeSlotInRoom_(ctx, roomId, now) {
  var nb = nowBaghdad_(now), hit = null;
  Object.keys(ctx.t('slots').byId).forEach(function (k) {
    var r = ctx.t('slots').byId[k]; if (r.deleted) return; var sl; try { sl = JSON.parse(r.data); } catch (e) { return; }
    if (sl.roomId !== roomId) return;
    if (sl.date ? sl.date !== nb.date : Number(sl.day) !== nb.dow) return;
    var s0 = sl.start, e0 = sl.end, early = (function (h) { var m = Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) - 20; m = Math.max(0, m); return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); })(s0);
    if (nb.hm >= early && nb.hm <= e0) hit = sl;
  });
  return hit;
}

/* ---------- 2.0 التبليغات + 2.1 الدرجات واللجان ---------- */
function noticeForStaff_(u, rec, ctx) {
  if (rec.createdBy === u.id) return true;
  if (rec.toStaff === false) return false;
  var sc = scopeOf_(u, ctx), ids = rec.deptIds || [];
  if (ids.length && !ids.some(function (d) { return sc[d] === true; })) return false;
  if ((rec.roles || []).length && rec.roles.indexOf(u.role) < 0) return false;
  return true;
}
function examRead_(u, table, rec, ctx) {
  var sc = scopeOf_(u, ctx);
  if (u.role !== 'teacher') return sc[rec.deptId] === true;
  if (table === 'committees') return (rec.members || []).some(function (m) { return m.userId === u.id; }) || (sc[rec.deptId] === true && hasPerm_(u, 'manageExams', ctx));
  return ctx.mySubjectIds[rec.subjectId] === true;
}
function examWriteError_(u, table, rec, ex, ctx) {
  var sc = scopeOf_(u, ctx);
  if (table === 'notices') {
    if (!hasPerm_(u, 'manageNotices', ctx)) return 'ليست لديك صلاحية التبليغات';
    var ids = rec.deptIds || [];
    if (!ids.length) return 'حدّد قسماً واحداً على الأقل';
    for (var i = 0; i < ids.length; i++) if (sc[ids[i]] !== true) return 'أحد الأقسام خارج نطاقك';
    if (ex && ex.createdBy !== u.id) return 'التعديل لصاحب التبليغ فقط';
    rec.createdBy = ex ? ex.createdBy : u.id; rec.createdByName = ex ? ex.createdByName : u.name; rec.deptId = ids[0];
    return null;
  }
  if (table === 'grades') {
    var s = ctx.subject(rec.subjectId);
    if (!s || !rec.studentId || rec.id !== rec.subjectId + '_' + rec.studentId) return 'بيانات الدرجة غير صحيحة';
    if (sc[s.deptId] !== true) return 'خارج القسم';
    if (!hasPerm_(u, 'manageGrades', ctx)) return 'ليست لديك صلاحية الدرجات';
    if (u.role === 'teacher') {
      if (!isMine_(s, u)) return 'ليست مادتك';
      if (ex && ex.locked) return 'الدرجات مقفلة';
      if (!!rec.locked !== !!(ex && ex.locked)) return 'القفل لغير التدريسي';
    }
    rec.deptId = s.deptId; return null;
  }
  if (table === 'exams' && rec.kind === 'scheme') {
    var ss = ctx.subject(rec.subjectId);
    if (!ss || rec.id !== 'sch_' + rec.subjectId || sc[ss.deptId] !== true) return 'خطة الدرجات غير صحيحة';
    if (hasPerm_(u, 'manageExams', ctx) || (u.role === 'teacher' && hasPerm_(u, 'manageGrades', ctx) && isMine_(ss, u))) { rec.deptId = ss.deptId; return null; }
    return 'ليست لديك صلاحية';
  }
  if (!hasPerm_(u, 'manageExams', ctx)) return 'ليست لديك صلاحية الامتحانات واللجان';
  if (!rec.deptId || sc[rec.deptId] !== true || (ex && sc[ex.deptId] !== true)) return 'خارج القسم';
  return null;
}
function noticeAudStudent_(n, st) {
  if (n.toStudents !== true) return false;
  if (n.expires && n.expires < nowBaghdad_(Date.now()).date) return false;
  var ids = n.deptIds || []; if (ids.length && ids.indexOf(st.deptId) < 0) return false;
  var sg = n.stages || []; if (sg.length && sg.map(String).indexOf(String(st.stage)) < 0) return false;
  return true;
}
/** تعليم تبليغات مقروءة (للكادر أو للطالب) لحساب الإحصاء */
function noticeRead_(b) {
  var ctx = newCtx_(), now = Date.now(), who;
  if (b.student) { var m = authStudent_(b.token, ctx); who = { id: m.st.id, name: m.st.name, kind: 'student' }; }
  else { var u = authenticate_(b.token); who = { id: u.id, name: u.name, kind: 'staff' }; }
  var have = {}; readTable_('noticeReads').rows.forEach(function (r) { have[r.id] = 1; });
  var rows = [];
  (b.ids || []).slice(0, 100).forEach(function (nid) { var k = String(nid) + '|' + who.id; if (have[k]) return; rows.push([k, '', now, now, 0, JSON.stringify({ noticeId: String(nid), readerId: who.id, name: who.name, kind: who.kind, at: now })]); });
  appendRows_('noticeReads', rows);
  return { ok: true, added: rows.length };
}
function noticeStats_(b) {
  var me = authenticate_(b.token), ctx = newCtx_(), n = setRow_(ctx, 'notices', b.id);
  if (!n) return { ok: false, error: 'التبليغ غير موجود' };
  if (me.role !== 'admin' && n.createdBy !== me.id) return { ok: false, error: 'لصاحب التبليغ فقط' };
  var reads = [];
  readTable_('noticeReads').rows.forEach(function (r) { if (r.id.indexOf(b.id + '|') !== 0) return; try { var d = JSON.parse(r.data); reads.push({ name: d.name, kind: d.kind, at: d.at, time: Utilities.formatDate(new Date(d.at), 'Asia/Baghdad', 'yyyy-MM-dd HH:mm') }); } catch (e) {} });
  var stu = 0, stf = 0;
  if (n.toStudents) Object.keys(ctx.t('students').byId).forEach(function (k) { var r = ctx.t('students').byId[k]; if (r.deleted) return; var s; try { s = JSON.parse(r.data); } catch (e) { return; } if (noticeAudStudent_(n, s)) stu++; });
  if (n.toStaff !== false) Object.keys(ctx.t('users').byId).forEach(function (k) { var r = ctx.t('users').byId[k]; if (r.deleted) return; var u; try { u = JSON.parse(r.data); } catch (e) { return; } if (u.role === 'admin' || u.role === 'kiosk' || u.active === false) return; if (noticeForStaff_(u, n, { scope: scopeOf_(u, { t: ctx.t }), t: ctx.t })) stf++; });
  return { ok: true, reads: reads, audience: { students: stu, staff: stf } };
}
function studentExtras_(ctx, st, subs) {
  var notices = [], grades = [], exams = [], read = {};
  readTable_('noticeReads').rows.forEach(function (r) { if (r.id.slice(-(st.id.length + 1)) === '|' + st.id) read[r.id.split('|')[0]] = 1; });
  Object.keys(ctx.t('notices').byId).forEach(function (k) { var r = ctx.t('notices').byId[k]; if (r.deleted) return; var n; try { n = JSON.parse(r.data); } catch (e) { return; } if (!noticeAudStudent_(n, st)) return; notices.push({ id: n.id, title: n.title, body: n.body, at: n.at, by: n.createdByName || '', pinned: !!n.pinned, read: !!read[n.id] }); });
  notices.sort(function (a, c) { return (c.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || c.at - a.at; });
  Object.keys(ctx.t('grades').byId).forEach(function (k) { var r = ctx.t('grades').byId[k]; if (r.deleted) return; var g; try { g = JSON.parse(r.data); } catch (e) { return; } if (g.studentId !== st.id || !g.published) return; var sch = setRow_(ctx, 'exams', 'sch_' + g.subjectId) || { comps: [] }; var tot = 0; (sch.comps || []).forEach(function (cp) { var v = Number((g.vals || {})[cp.k]); if (isFinite(v)) tot += v; }); grades.push({ subjectId: g.subjectId, subject: subs[g.subjectId] ? subs[g.subjectId].name : '', comps: (sch.comps || []).map(function (cp) { return { name: cp.name, max: cp.max, val: (g.vals || {})[cp.k] }; }), total: tot, pass: sch.pass || 0, note: g.note || '', objection: g.objection || '', locked: !!g.locked }); });
  Object.keys(ctx.t('committees').byId).forEach(function (k) { var r = ctx.t('committees').byId[k]; if (r.deleted) return; var c; try { c = JSON.parse(r.data); } catch (e) { return; } if (!c.published) return; var hit = (c.seats || []).filter(function (x) { return String(x[0]) === String(st.studentNo); })[0]; if (!hit) return; var hl = (c.halls || [])[hit[1]] || {}; exams.push({ name: c.name, date: c.date, start: c.start, end: c.end, hall: hl.name || '', seat: hit[2] }); });
  return { notices: notices, grades: grades, exams: exams };
}
function studentObjection_(b) {
  var ctx = newCtx_(), me = authStudent_(b.token, ctx), st = me.st, now = Date.now();
  var g = setRow_(ctx, 'grades', String(b.subjectId) + '_' + st.id);
  if (!g || !g.published) return { ok: false, error: 'لا توجد درجة منشورة' };
  if (g.locked) return { ok: false, error: 'الدرجات مقفلة نهائياً' };
  g.objection = String(b.text || '').slice(0, 500); g.objectionAt = now; g.updatedAt = now;
  putRec_(ctx, 'grades', g, now); commit_(ctx); return { ok: true };
}
function studentMe_(b) {
  var ctx = newCtx_(), me = authStudent_(b.token, ctx), st = me.st, now = Date.now(), nb = nowBaghdad_(now), att = attendCfg_(ctx);
  var main = setRow_(ctx, 'settings', 'main') || {}, warn = Number(main.warnPct) || 10, ban = Number(main.banPct) || 20, pw = main.partialWeight == null ? 0.5 : Number(main.partialWeight);
  var subs = {}, today = [], sessions = {}, rows = [];
  Object.keys(ctx.t('subjects').byId).forEach(function (k) { var r = ctx.t('subjects').byId[k]; if (r.deleted) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (String(d.deptId) === String(st.deptId) && String(d.stage) === String(st.stage) && (!d.section || !st.section || d.section === st.section)) subs[d.id] = d; });
  ctx.t('sessions').rows.forEach(function (r) { if (r.deleted || r.deptId !== String(st.deptId)) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (!subs[d.subjectId] || (d.section && st.section && d.section !== st.section)) return; var key = d.subjectId + '|' + (d.type || 'theory'); sessions[key] = (sessions[key] || 0) + 1; });
  var ab = {};
  ctx.t('absences').rows.forEach(function (r) { if (r.deleted || r.deptId !== String(st.deptId)) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (d.studentId !== st.id) return; var key = d.subjectId + '|' + (d.type || 'theory'); var w = d.status === 'absent' ? 1 : (d.status === 'pfirst' || d.status === 'plast') ? pw : 0; ab[key] = (ab[key] || 0) + w; });
  Object.keys(subs).forEach(function (sid) { ['theory', 'lab'].forEach(function (ty) { var key = sid + '|' + ty, n = sessions[key] || 0; if (!n && !ab[key]) return; var pct = n ? Math.round((ab[key] || 0) / n * 1000) / 10 : 0; rows.push({ subjectId: sid, name: subs[sid].name, type: ty, recorded: n, absent: ab[key] || 0, pct: pct, level: pct >= ban ? 'ban' : pct >= warn ? 'warn' : 'ok' }); }); });
  Object.keys(ctx.t('slots').byId).forEach(function (k) {
    var r = ctx.t('slots').byId[k]; if (r.deleted) return; var sl; try { sl = JSON.parse(r.data); } catch (e) { return; }
    if (!slotMatchesStudent_(sl, st) || (sl.date ? sl.date !== nb.date : Number(sl.day) !== nb.dow)) return;
    var rm = setRow_(ctx, 'rooms', sl.roomId);
    today.push({ subjectId: sl.subjectId, name: subs[sl.subjectId] ? subs[sl.subjectId].name : '', type: sl.type, start: sl.start, end: sl.end, room: rm ? rm.name : '' });
  });
  today.sort(function (a, c) { return a.start < c.start ? -1 : 1; });
  var mine = ctx.t('scans');
  var dp = setRow_(ctx, 'departments', st.deptId) || {}, br = setRow_(ctx, 'settings', 'brand') || {};
  var phr = setRow_(ctx, 'photos', st.id), slog = [];
  ctx.t('scans').rows.forEach(function (r) { if (r.deleted) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (d.studentId === st.id) { var sj = subs[d.subjectId]; slog.push({ at: d.at, date: d.date, time: Utilities.formatDate(new Date(d.at), 'Asia/Baghdad', 'HH:mm'), method: d.method, subject: sj ? sj.name : '', type: d.type, flags: d.flags || [] }); } });
  slog.sort(function (x, y) { return y.at - x.at; });
  var ex2 = studentExtras_(ctx, st, subs);
  return { ok: true, notices: ex2.notices, grades: ex2.grades, exams: ex2.exams, log: slog.slice(0, 40), photo: phr ? phr.data : (st.photo || ''), photoLocked: !!(phr && phr.locked), photoSelf: studentCfg_(ctx).photoSelf, student: pubStudent_(st), dept: dp.name || '', brand: { university: br.university || '', college: br.college || '', logo: br.logo || '', aboutText: String(br.aboutText || '').slice(0, 600), author: String(br.author || '').slice(0, 120), authorEmail: String(br.authorEmail || '').slice(0, 120), authorPhone: String(br.authorPhone || '').slice(0, 30), people: (Array.isArray(br.people) ? br.people : []).slice(0, 12).map(function (p) { return { name: String(p.name || '').slice(0, 80), role: String(p.role || '').slice(0, 60), email: String(p.email || '').slice(0, 100), phone: String(p.phone || '').slice(0, 30) }; }) }, now: now, today: today, stats: rows, warnPct: warn, banPct: ban, attend: { tabletQR: att.tabletQR, code: att.code, geo: att.geo }, windowSec: att.windowSec };
}
function scanKey_(date, subjectId, type, section, sid) { return [date, subjectId, type, section || '', sid].join('|'); }
function addScan_(slot, st, method, extra, now) {
  var nb = nowBaghdad_(now), key = scanKey_(nb.date, slot.subjectId, slot.type, slot.section || '', st.id), cache = CacheService.getScriptCache();
  if (cache.get('sc:' + key)) return false;
  cache.put('sc:' + key, '1', 21600);
  var rec = { id: key, studentId: st.id, subjectId: slot.subjectId, type: slot.type, section: slot.section || st.section || '', date: nb.date, at: now, method: method, flags: (extra && extra.flags) || [], room: (extra && extra.room) || '', updatedAt: now, deleted: false };
  appendRows_('scans', [[key, String(slot.deptId || ''), now, now, 0, JSON.stringify(rec)]]);
  return true;
}
function studentCheckin_(b) {
  var ctx = newCtx_(), me = authStudent_(b.token, ctx), st = me.st, now = Date.now(), att = attendCfg_(ctx);
  var roomId = null, slot, subj, method = 'tablet';
  if (b.code && !b.payload) {
    // طريقة الرمز: يكتب الطالب الرمز الظاهر على شاشة التدريسي
    slot = activeSlotForStudent_(ctx, st, now);
    if (!slot) return { ok: false, error: 'لا توجد محاضرة لك الآن' };
    subj = setRow_(ctx, 'subjects', slot.subjectId);
    if (!methodOn_(att, subj, 'code')) return { ok: false, error: 'تسجيل الحضور بالرمز غير مفعّل لهذه المادة' };
    if (!classCodeOk_(slot, String(b.code).replace(/\D/g, ''), now)) return { ok: false, error: 'الرمز غير صحيح أو منتهٍ. اكتب الرمز الظاهر الآن على شاشة التدريسي' };
    method = 'code';
  } else {
    roomId = verifyRoom_(b.payload, now, ctx);
    if (!roomId) return { ok: false, error: 'الرمز غير صحيح أو منتهٍ. امسح الرمز الظاهر الآن على شاشة القاعة' };
    slot = activeSlotInRoom_(ctx, roomId, now);
    if (!slot) return { ok: false, error: 'لا توجد محاضرة الآن في هذه القاعة' };
    subj = setRow_(ctx, 'subjects', slot.subjectId);
    if (!methodOn_(att, subj, 'tabletQR')) return { ok: false, error: 'هذه الطريقة غير مفعّلة لهذه المادة' };
    if (!slotMatchesStudent_(slot, st)) return { ok: false, error: 'هذه المحاضرة ليست لمرحلتك أو شعبتك' };
  }
  var flags = [], dev = String(b.deviceId || '').slice(0, 64);
  if (methodOn_(att, subj, 'geo')) {
    var ck = checkinCfg_(ctx), la = Number(b.lat), ln = Number(b.lng);
    if (!isFinite(la) || !isFinite(ln) || (!la && !ln)) flags.push('nogeo');
    else if (ck.lat || ck.lng) { if (distM_(ck.lat, ck.lng, la, ln) > ck.radius) flags.push('far'); }
  }
  if (methodOn_(att, subj, 'bind')) {
    if (!dev) flags.push('nodevice');
    else if (!me.au.device) { me.au.device = dev; putAuth_(ctx, st.id, me.au, now); commit_(ctx); }
    else if (me.au.device !== dev) { return { ok: false, error: 'هذا ليس الجهاز المسجَّل لحسابك. راجع شؤون الطلبة' }; }
  }
  var added = addScan_(slot, st, method, { flags: flags, room: roomId }, now);
  return { ok: true, repeated: !added, subject: subj ? subj.name : '', type: slot.type, start: slot.start, end: slot.end };
}
/** المحاضرة الجارية للطالب (من 20 دقيقة قبل البداية حتى النهاية) */
function activeSlotForStudent_(ctx, st, now) {
  var nb = nowBaghdad_(now), hit = null, cur = Number(nb.hm.slice(0, 2)) * 60 + Number(nb.hm.slice(3, 5));
  Object.keys(ctx.t('slots').byId).forEach(function (k) {
    var r = ctx.t('slots').byId[k]; if (r.deleted || hit) return; var sl; try { sl = JSON.parse(r.data); } catch (e) { return; }
    if (!slotMatchesStudent_(sl, st) || (sl.date ? sl.date !== nb.date : Number(sl.day) !== nb.dow)) return;
    var a = Number(String(sl.start).slice(0, 2)) * 60 + Number(String(sl.start).slice(3, 5)), z = Number(String(sl.end).slice(0, 2)) * 60 + Number(String(sl.end).slice(3, 5));
    if (cur >= a - 20 && cur <= z) hit = sl;
  });
  return hit;
}
/** رمز الحضور الذي يعرضه التدريسي لمحاضرته (6 أرقام، يتغير كل دقيقة) */
function classCode_(slot, win) {
  var sg = Utilities.computeHmacSha256Signature('cls:' + slot.subjectId + ':' + slot.type + ':' + (slot.section || '') + ':' + win, PropertiesService.getScriptProperties().getProperty('SECRET') || '');
  var n = 0; for (var i = 0; i < 4; i++) n = n * 256 + ((sg[i] + 256) % 256);
  return ('000000' + (n % 1000000)).slice(-6);
}
function classCodeOk_(slot, got, now) {
  var win = Math.floor(now / 60000);
  for (var k = -1; k <= 0; k++) if (got && classCode_(slot, win + k) === got) return true;
  return false;
}
/** التدريسي يطلب رمز الحضور لمادته (ليكتبه الطلبة) */
function classCodeAction_(b) {
  var me = authenticate_(b.token), ctx = newCtx_(), now = Date.now(), att = attendCfg_(ctx);
  var subj = setRow_(ctx, 'subjects', b.subjectId);
  if (!canTeach_(me, ctx, subj)) return { ok: false, error: 'ليست مادتك' };
  if (!methodOn_(att, subj, 'code')) return { ok: false, error: 'طريقة الرمز غير مفعّلة لهذه المادة' };
  var slot = { subjectId: b.subjectId, type: b.type === 'lab' ? 'lab' : 'theory', section: String(b.section || '') };
  var win = Math.floor(now / 60000);
  return { ok: true, code: classCode_(slot, win), ttl: Math.max(1, Math.round(((win + 1) * 60000 - now) / 1000)) };
}
function canTeach_(me, ctx, subj) {
  if (me.role === 'admin') return true;
  if (!subj) return false;
  if (me.role === 'teacher') return isMine_(subj, me);
  return hasPerm_(me, 'recordAttendance', ctx) && scopeOf_(me, ctx)[subj.deptId] === true;
}
function scanStudent_(b) {
  var me = authenticate_(b.token), ctx = newCtx_(), att = attendCfg_(ctx), now = Date.now();
  var subj = setRow_(ctx, 'subjects', b.subjectId);
  if (!canTeach_(me, ctx, subj)) return { ok: false, error: 'ليست مادتك' };
  if (!methodOn_(att, subj, 'lecturerScan')) return { ok: false, error: 'مسح الهوية غير مفعّل لهذه المادة' };
  var p = String(b.payload || '').split('.');
  if (p.length < 4 || p[0] !== 'S') return { ok: false, error: 'ليس رمز هوية طالب' };
  var sig = p.pop(), win = Number(p.pop()); p.shift(); var sid = p.join('.');
  var cur = Math.floor(now / 30000);
  if (!isFinite(win) || Math.abs(cur - win) > 2) return { ok: false, error: 'رمز الهوية منتهٍ. اطلب من الطالب تحديث الشاشة' };
  var good = bytesToHex_(Utilities.computeHmacSha256Signature('id:' + sid + ':' + win, stuSecret_(sid))).slice(0, 10);
  if (good !== sig) return { ok: false, error: 'رمز غير صحيح' };
  var st = setRow_(ctx, 'students', sid);
  if (!st) return { ok: false, error: 'الطالب غير موجود' };
  var type = b.type === 'lab' ? 'lab' : 'theory', fake = { deptId: subj.deptId, stage: subj.stage, section: b.section || '', subjectId: subj.id, type: type };
  if (String(st.deptId) !== String(subj.deptId) || String(st.stage) !== String(subj.stage) || (b.section && st.section && b.section !== st.section) || (subj.section && st.section && subj.section !== st.section)) return { ok: false, error: 'الطالب «' + st.name + '» ليس من هذه المادة/الشعبة' };
  var added = addScan_({ subjectId: subj.id, type: type, section: b.section || st.section || '', deptId: subj.deptId }, st, 'lecturer', { room: '' }, now);
  var ph = setRow_(ctx, 'photos', st.id);
  return { ok: true, name: st.name, repeated: !added, photo: ph ? ph.data : (st.photo || '') };
}
function attList_(b) {
  var me = authenticate_(b.token), ctx = newCtx_(), subj = setRow_(ctx, 'subjects', b.subjectId);
  if (!canTeach_(me, ctx, subj)) return { ok: false, error: 'ليست مادتك' };
  var type = b.type === 'lab' ? 'lab' : 'theory', date = String(b.date || nowBaghdad_(Date.now()).date), out = [];
  readTable_('scans').rows.forEach(function (r) {
    if (r.deleted) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; }
    if (d.date === date && d.subjectId === subj.id && d.type === type && (!b.section || !d.section || d.section === b.section)) out.push({ studentId: d.studentId, method: d.method, at: d.at });
  });
  return { ok: true, date: date, list: out };
}
function kiosk_(b) {
  var me = authenticate_(b.token), ctx = newCtx_();
  if (!canGate_(me, ctx)) return { ok: false, error: 'ليست لديك صلاحية شاشة القاعة' };
  var room = setRow_(ctx, 'rooms', b.roomId); if (!room) return { ok: false, error: 'اختر قاعة' };
  if (me.role === 'kiosk' && String(room.deptId) !== String(me.deptId)) return { ok: false, error: 'القاعة ليست في قسم هذا الحساب' };
  var now = Date.now(), w = attendCfg_(ctx).windowSec * 1000, win = Math.floor(now / w), slot = activeSlotInRoom_(ctx, room.id, now), subj = slot && setRow_(ctx, 'subjects', slot.subjectId);
  return { ok: true, payload: roomPayload_(room.id, win), ttl: Math.max(1, Math.round(((win + 1) * w - now) / 1000)), windowSec: w / 1000, room: room.name, slot: slot ? { subject: subj ? subj.name : '', type: slot.type, start: slot.start, end: slot.end, section: slot.section || '' } : null };
}


/* ---------- سجل التواجد (v1.9) ---------- */
/** سجل تواجد طالب أو كادر بالتاريخ والوقت. b = {kind:'student'|'staff', id, from, to} */
function presenceLog_(b) {
  var me = authenticate_(b.token), ctx = newCtx_(), sc = me.role === 'admin' ? null : scopeOf_(me, ctx);
  var from = String(b.from || '0000-00-00'), to = String(b.to || '9999-99-99'), out = [];
  var inR = function (d) { return d >= from && d <= to; };
  if (b.kind === 'student') {
    var st = setRow_(ctx, 'students', b.id); if (!st) return { ok: false, error: 'الطالب غير موجود' };
    if (me.role === 'teacher') {
      var ok = false; Object.keys(ctx.t('subjects').byId).forEach(function (k) { var r = ctx.t('subjects').byId[k]; if (r.deleted) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (isMine_(d, me) && String(d.deptId) === String(st.deptId) && String(d.stage) === String(st.stage) && (!d.section || !st.section || d.section === st.section)) ok = true; });
      if (!ok) return { ok: false, error: 'ليس طالبك' };
    } else if (sc && sc[st.deptId] !== true) return { ok: false, error: 'خارج نطاقك' };
    ctx.t('scans').rows.forEach(function (r) { if (r.deleted) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (d.studentId !== st.id || !inR(d.date)) return; var sj = setRow_(ctx, 'subjects', d.subjectId); out.push({ src: 'scan', at: d.at, date: d.date, time: Utilities.formatDate(new Date(d.at), 'Asia/Baghdad', 'HH:mm'), method: d.method, subject: sj ? sj.name : '', type: d.type, flags: d.flags || [] }); });
    ctx.t('absences').rows.forEach(function (r) { if (r.deleted) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (d.studentId !== st.id || !inR(d.date || '')) return; var sj = setRow_(ctx, 'subjects', d.subjectId); out.push({ src: 'absence', at: d.updatedAt || 0, date: d.date, time: d.updatedAt ? Utilities.formatDate(new Date(d.updatedAt), 'Asia/Baghdad', 'HH:mm') : '', status: d.status, subject: sj ? sj.name : '', type: d.type }); });
    out.sort(function (a, c) { return a.date === c.date ? a.at - c.at : (a.date < c.date ? -1 : 1); });
    return { ok: true, name: st.name, entries: out };
  }
  var ur = ctx.t('users').byId[b.id]; var u = null; if (ur && !ur.deleted) { try { u = JSON.parse(ur.data); } catch (e) { u = null; } }
  if (!u) return { ok: false, error: 'الحساب غير موجود' };
  if (u.id !== me.id) {
    if (!(me.role === 'admin' || hasPerm_(me, 'viewCheckins', ctx))) return { ok: false, error: 'ليست لديك صلاحية' };
    var d0 = u.deptId, tid = tIds_(u); if (!d0 && tid.length) { var tr = ctx.t('teachers').byId[tid[0]]; if (tr) d0 = tr.deptId; }
    if (sc && !(d0 && sc[d0] === true) && !(wide_(me) && !u.deptId)) return { ok: false, error: 'خارج نطاقك' };
  }
  ctx.t('checkins').rows.forEach(function (r) { if (r.deleted) return; var d; try { d = JSON.parse(r.data); } catch (e) { return; } if (d.userId !== u.id || !inR(d.date)) return; out.push({ src: 'checkin', at: d.at, date: d.date, time: d.time, kind: d.kind, method: d.method || '', by: d.by || '', flags: d.flags || [], confirmed: d.confirmed !== false }); });
  out.sort(function (a, c) { return a.at - c.at; });
  return { ok: true, name: u.name, entries: out };
}
