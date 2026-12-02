// ทดสอบ erp/returns-sheets-backup.gs ด้วยบริการ Google จำลอง
// ถ้าเปิด Emulator อยู่ (node emulators.mjs) จะยิง query จริงไปที่ Firestore Emulator ด้วย
// ใช้:  node sheets-backup-check.mjs
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../../returns-sheets-backup.gs', import.meta.url), 'utf8');
const EMU = 'http://127.0.0.1:8085/v1/projects/demo-tong-wms/databases/(default)/documents';
const REAL = 'https://firestore.googleapis.com/v1/projects/tong-wms/databases/(default)/documents';
const run = String(Date.now());

// UrlFetchApp เป็นแบบ synchronous จึงเรียก Emulator ผ่าน curl
function http(url, method, body) {
  const args = ['-s', '-w', '\n%{http_code}', '-X', method, '-H', 'Authorization: Bearer owner', url.replace(REAL, EMU)];
  if (body) args.push('-H', 'Content-Type: application/json', '--data-binary', '@-');
  const out = execFileSync('curl', args, { input: body, encoding: 'utf8' });
  const cut = out.lastIndexOf('\n');
  return { getResponseCode: () => Number(out.slice(cut + 1)), getContentText: () => out.slice(0, cut) };
}

const S = s => ({ stringValue: s });
function seed(n, orderId, createdAt) {
  const id = `bk${run}_${n}`;
  const item = (sku, name, qty) => ({ mapValue: { fields: { sku: S(sku), name: S(name), qty: { integerValue: String(qty) } } } });
  const fields = {
    date: S('2026-12-01'), time: S('10:00'), orderId: S(orderId), customerName: S('=HYPERLINK("x")'), status: S('ชำรุด/เสียหาย'),
    items: { arrayValue: { values: [item('001', 'หมอน', 2), item('B', 'ที่นอน', 1)] } }, inspector: S('qc'),
    recordedBy: { mapValue: { fields: { name: S('x'), code: S('007'), station: S('s') } } },
    photoCount: { integerValue: '1' }, createdAt: { timestampValue: createdAt },
  };
  assert.equal(http(`${EMU}/returnReceipts/${id}`, 'PATCH', JSON.stringify({ fields })).getResponseCode(), 200);
  const data = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg').toString('base64');
  assert.equal(http(`${EMU}/returnReceipts/${id}/photos/0`, 'PATCH', JSON.stringify({ fields: { data: S(data) } })).getResponseCode(), 200);
  return id;
}

const rows = [], props = {}, files = new Map(), triggers = [];
let failWrites = false;
const range = (r, c, nr, nc) => ({
  setValues(v) {
    if (failWrites && r > 1) throw new Error('simulated write failure');
    assert.equal(v.length, nr); v.forEach((row, i) => { assert.equal(row.length, nc); rows[r - 1 + i] = row; });
    return { setFontWeight() {} };
  },
  getValues: () => rows.slice(r - 1, r - 1 + nr).map(x => x.slice(c - 1, c - 1 + nc)),
});
const sheet = { getLastRow: () => rows.length, getRange: range, setFrozenRows() {} };
const folder = {
  getId: () => 'folder1',
  getFilesByName: name => { let f = files.get(name); return { hasNext: () => !!f, next: () => f }; },
  createFile: blob => { const f = { getUrl: () => 'https://drive.test/' + blob.name, bytes: blob.bytes }; files.set(blob.name, f); return f; },
};
const ctx = vm.createContext({
  console: { log() {} },
  UrlFetchApp: { fetch: (url, o) => http(url, o.method.toUpperCase(), o.payload) },
  ScriptApp: {
    getOAuthToken: () => 'owner',
    getProjectTriggers: () => [...triggers],
    deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1),
    newTrigger: fn => ({ timeBased: () => ({ everyHours: () => ({ create: () => triggers.push({ getHandlerFunction: () => fn }) }) }) }),
  },
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, insertSheet: () => sheet }), flush() {} },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  DriveApp: { createFolder: () => folder, getFolderById: () => folder },
  Utilities: { base64Decode: s => Buffer.from(s, 'base64'), newBlob: (bytes, type, name) => ({ bytes, type, name }) },
});
vm.runInContext(source, ctx);

const t0 = Date.now() - 3600_000;
const ids = [seed(1, '000123', new Date(t0).toISOString()), seed(2, 'B/2', new Date(t0 + 1000).toISOString())];
const mine = () => rows.filter(r => ids.includes(r[0]));

// เขียนชีตล้มเหลว: ต้องไม่เลื่อน cursor และรอบถัดไปต้องได้ครบ โดยไม่สร้างรูปซ้ำ
failWrites = true;
assert.throws(() => ctx.backupReturns(), /simulated/);
assert.equal(props.cursor, undefined);
failWrites = false;
ctx.backupReturns();
assert.equal(mine().length, 4, 'สองรายการ รายการละ 2 สินค้า');
const first = mine().find(r => r[0] === ids[0]);
assert.equal(first[4], "'000123");
assert.equal(first[5], "'=HYPERLINK(\"x\")");
assert.equal(first[8], "'001");
assert.equal(first[10], 2);
assert.match(first[16], /drive\.test/);
assert.equal([...files.keys()].filter(n => n.includes(ids[0])).length, 1);
assert.equal(files.get([...files.keys()].find(n => n.includes(ids[0]))).bytes.toString(), 'fake-jpeg');
console.log('PASS สำรองครบ, กันสูตรแฝง, เลข 0 นำหน้าอยู่ครบ, ฟื้นตัวหลังเขียนล้มเหลว');

const count = rows.length;
ctx.backupReturns();
assert.equal(rows.length, count);
console.log('PASS รันซ้ำไม่เกิดแถวซ้ำ');

ids.push(seed(3, 'NEW', new Date(t0 + 2000).toISOString()));
ctx.backupReturns();
assert.equal(rows.length, count + 2);
console.log('PASS รอบถัดไปเพิ่มเฉพาะรายการใหม่');

// แบ่งหน้า: ลดขนาดหน้าเหลือ 1 แล้วอ่านใหม่ทั้งหมด
const paged = vm.createContext({ ...ctx });
vm.runInContext(source.replace('const PAGE_SIZE = 100;', 'const PAGE_SIZE = 1;'), paged);
rows.length = 0;
for (const k of Object.keys(props)) delete props[k];
paged.backupReturns();
assert.equal(mine().length, 6);
console.log('PASS อ่านหลายหน้าได้ครบ');

ctx.installHourlyBackup();
ctx.installHourlyBackup();
assert.equal(triggers.length, 1);
console.log('PASS ตั้งเวลาซ้ำแล้วมี trigger เดียว');
console.log('ALL PASSED');
