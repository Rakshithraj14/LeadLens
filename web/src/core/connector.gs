/**
 * LeadLens connector. Paste this into your sheet (Extensions > Apps Script), then
 * Deploy > New deployment > Web app, execute as "Me", access "Anyone".
 * Only requests carrying KEY are answered. Treat the key like a password.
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
    return { url: book.getUrl(), header: all, profile: String(settings.getRange(1, 1).getValue() || '') };
  }
  if (q.op === 'profile') return put_(settings, 1, [[q.value]]);
  const n = leads.getLastRow();
  if (q.op === 'rows') return n < 2 ? [] : leads.getRange(2, 1, n - 1, leads.getLastColumn()).getValues();
  if (q.op === 'append') return put_(leads, n + 1, q.values);
  const row = rowOf_(leads, q.id);
  if (!row) throw new Error('LEAD_NOT_FOUND');
  if (q.op === 'write') return edit_(leads, row, q.values);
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

/** Run this once from the editor if Google asks you to allow access to Sheets and Drive. */
function authorize() { SpreadsheetApp.getActiveSpreadsheet().getName(); DriveApp.getRootFolder().getName(); }
