/**
 * LeadLens connector. Paste this into your sheet (Extensions > Apps Script), then
 * Deploy > New deployment > Web app, execute as "Me", access "Anyone".
 * Only requests carrying KEY are answered. Treat the key like a password.
 *
 * Automatic emails: when they are on in LeadLens, a timer runs sendDue every 5 minutes and sends,
 * from this Google account, the emails LeadLens queued in the "Auto email" column once they are due.
 */
const KEY = '__KEY__';

function doPost(e) {
  let out;
  const lock = LockService.getScriptLock();
  try {
    const q = JSON.parse(e.postData.contents);
    if (q.key !== KEY) throw new Error('WRONG_KEY');
    lock.waitLock(20000);
    out = { ok: true, data: run_(q) };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function run_(q) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  if (q.op === 'photo') return photo_(q);
  const leads = tab_(book, 'LeadLens');
  const settings = tab_(book, 'LeadLens settings');
  if (q.op === 'open') {
    const width = leads.getLastColumn();
    const header = width ? leads.getRange(1, 1, 1, width).getValues()[0].map(String) : [];
    const all = header.concat(q.header.filter((h) => header.indexOf(h) < 0));
    if (all.length > header.length) put_(leads, 1, [all]);
    return { url: book.getUrl(), header: all, profile: String(settings.getRange(1, 1).getValue() || ''), mail: mailReady_(), views: true };
  }
  if (q.op === 'profile') return put_(settings, 1, [[q.value]]);
  const n = leads.getLastRow();
  if (q.op === 'rows') return n < 2 ? [] : leads.getRange(2, 1, n - 1, leads.getLastColumn()).getValues();
  if (q.op === 'append') { put_(leads, n + 1, q.values); return views_(book, leads, q.views); }
  const row = rowOf_(leads, q.id);
  if (!row) throw new Error('LEAD_NOT_FOUND');
  if (q.op === 'write') { edit_(leads, row, q.values); return views_(book, leads, q.views); }
  if (q.op === 'remove') { leads.deleteRow(row); return true; }
  throw new Error('UNKNOWN_OP');
}

function tab_(book, name) { return book.getSheetByName(name) || book.insertSheet(name); }

/** Every text is written with a leading apostrophe, so phone numbers stay text and nothing runs as a formula. */
function put_(sh, row, values, col) {
  const missing = row + values.length - 1 - sh.getMaxRows();
  if (missing > 0) sh.insertRowsAfter(sh.getMaxRows(), missing);
  const wide = values[0].length - sh.getMaxColumns();
  if (wide > 0) sh.insertColumnsAfter(sh.getMaxColumns(), wide);
  sh.getRange(row, col || 1, values.length, values[0].length)
    .setValues(values.map((r) => r.map((v) => (typeof v === 'string' && v ? "'" + v : v))));
  return true;
}

/** Update one row. A null cell is a column the user added: leave it, and any formula in it, alone. */
function edit_(sh, row, values) {
  for (let i = 0; i < values.length; i++) {
    if (values[i] === null) continue;
    let end = i;
    while (end < values.length && values[end] !== null) end++;
    put_(sh, row, [values.slice(i, end)], i + 1);
    i = end;
  }
  return true;
}

/**
 * Give each event its own tab: a formula that shows its leads from the LeadLens tab and updates by itself.
 * The leads are saved already, so a problem here waits for the next save.
 */
function views_(book, leads, views) {
  (views || []).forEach((v) => {
    try {
      if (book.getSheetByName(v.title)) return;
      const width = leads.getLastColumn();
      const col = (n) => leads.getRange(1, n).getA1Notation().replace(/\d/g, '');
      const c = col(leads.getRange(1, 1, 1, width).getValues()[0].indexOf('Event') + 1);
      const sh = book.insertSheet(v.title);
      if (width > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
      sh.getRange(1, 1).setFormula('=FILTER(LeadLens!A:' + col(width) + ';ISNUMBER(FIND("; ' + v.name.replace(/"/g, '""') + ';";"; "&LeadLens!' + c + ':' + c + '&";"))+(ROW(LeadLens!A:A)=1))');
      sh.setFrozenRows(1);
      sh.protect().setWarningOnly(true).setDescription('Filled in from the LeadLens tab. Change leads there or in LeadLens.');
    } catch (err) { /* tried again with the next lead */ }
  });
  return true;
}

function rowOf_(sh, id) {
  const n = sh.getLastRow();
  if (n < 2) return 0;
  const col = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf('Lead ID') + 1;
  const i = sh.getRange(2, col, n - 1, 1).getValues().findIndex((r) => String(r[0]) === id);
  return i < 0 ? 0 : i + 2;
}

function photo_(q) {
  const found = DriveApp.getFoldersByName('LeadLens Photos');
  const folder = found.hasNext() ? found.next() : DriveApp.createFolder('LeadLens Photos');
  const old = folder.getFilesByName(q.name);
  if (old.hasNext()) return old.next().getUrl();
  return folder.createFile(Utilities.newBlob(Utilities.base64Decode(q.b64), q.mime, q.name)).getUrl();
}

/** Run this once from the editor. Google asks to allow access to Sheets, Drive and sending email, and the email timer starts. */
function authorize() {
  SpreadsheetApp.getActiveSpreadsheet().getName();
  DriveApp.getRootFolder().getName();
  MailApp.getRemainingDailyQuota();
  timer_();
}

/* ---------------------------------------------------------------- automatic emails */

function timer_() {
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === 'sendDue')) {
    ScriptApp.newTrigger('sendDue').timeBased().everyMinutes(5).create();
  }
}

/** True when this script may send email and its timer is running. Starts the timer if it can. */
function mailReady_() {
  try {
    MailApp.getRemainingDailyQuota();
    timer_();
    return true;
  } catch (err) {
    return false;
  }
}

/** Run by the timer. Sends up to 10 due emails per run, each once, and only while automatic emails are on in LeadLens. */
function sendDue() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const book = SpreadsheetApp.getActiveSpreadsheet();
    let on = false;
    try { const p = JSON.parse(String(tab_(book, 'LeadLens settings').getRange(1, 1).getValue())); on = !!(p.mail && p.mail.auto && p.mail.auto.on); } catch (err) { /* no settings yet */ }
    if (!on) return;
    const sh = tab_(book, 'LeadLens');
    const n = sh.getLastRow();
    if (n < 2) return;
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const a = header.indexOf('Auto email');
    const d = header.indexOf('Emailed on');
    if (a < 0 || d < 0) return;
    const rows = sh.getRange(2, 1, n - 1, header.length).getValues();
    const sent = PropertiesService.getScriptProperties();
    const now = Date.now();
    let count = 0;
    for (let i = 0; i < rows.length && count < 10; i++) {
      let m;
      try { m = JSON.parse(String(rows[i][a] || 'null')); } catch (err) { continue; }
      if (!m || m.error || !(m.due <= now) || rows[i][d]) continue;
      if (sent.getProperty('sent:' + m.id)) { // sent already: an older copy of the lead was saved over the mark
        put_(sh, i + 2, [['']], a + 1);
        continue;
      }
      if (MailApp.getRemainingDailyQuota() < 1) break; // Google's daily limit: the rest go tomorrow
      try {
        MailApp.sendEmail({ to: m.to, subject: m.subject, body: m.body, name: m.name || undefined });
        sent.setProperty('sent:' + m.id, String(now));
        put_(sh, i + 2, [[Utilities.formatDate(new Date(now), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm')]], d + 1);
        put_(sh, i + 2, [['']], a + 1);
        count++;
      } catch (err) {
        m.error = String((err && err.message) || err);
        put_(sh, i + 2, [[JSON.stringify(m)]], a + 1);
      }
    }
  } finally {
    lock.releaseLock();
  }
}
