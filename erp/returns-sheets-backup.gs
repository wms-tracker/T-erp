/**
 * สำรองข้อมูลระบบรับสินค้ารีเทิร์น: Firestore (tong-wms) -> Google Sheets + รูปลง Google Drive
 * วางใน Apps Script ของ Google Sheet (ส่วนขยาย -> Apps Script)
 *
 * ใช้สิทธิ์ของบัญชี Google ที่รันสคริปต์ (ต้องมีสิทธิ์ในโปรเจกต์ tong-wms)
 * ไม่ต้องใช้ Service Account key และไม่ต้อง Deploy เป็น Web App
 * สคริปต์นี้ "อ่าน" Firestore อย่างเดียว และ "เพิ่มแถว" อย่างเดียว:
 * รายการที่ถูกลบในระบบรีเทิร์นจะยังอยู่ในชีต
 *
 * ไฟล์ appsscript.json ที่ต้องใช้ (ตั้งค่าโปรเจกต์ -> แสดงไฟล์ Manifest) — เพิ่มคีย์ oauthScopes:
 *   "oauthScopes": [
 *     "https://www.googleapis.com/auth/datastore",
 *     "https://www.googleapis.com/auth/script.external_request",
 *     "https://www.googleapis.com/auth/spreadsheets.currentonly",
 *     "https://www.googleapis.com/auth/script.scriptapp",
 *     "https://www.googleapis.com/auth/drive"
 *   ]
 * (สิทธิ์ drive ใช้สำรองรูป ถ้าตั้ง BACKUP_PHOTOS = false ให้ลบบรรทัดนั้นได้)
 */
const PROJECT_ID = 'tong-wms';
const SHEET_NAME = 'Returns Backup';
const BACKUP_PHOTOS = true;
const PHOTO_FOLDER_NAME = 'Returns Backup Photos';
const PAGE_SIZE = 100;
const OVERLAP_MS = 10 * 60 * 1000;      // ย้อนอ่านซ้ำ 10 นาที กันรายการตกหล่น (กันซ้ำด้วยรหัสเอกสาร)
const TIME_BUDGET_MS = 4.5 * 60 * 1000; // Apps Script จำกัดเวลารันต่อครั้ง — ที่เหลือทำต่อรอบหน้า

// คอลัมน์ 1–17 เหมือนเดิม (ชีตที่สร้างไว้แล้วไม่เสียหลัก) คอลัมน์ใหม่ต่อท้าย:
// เลขออเดอร์ส่งออก / ประเภทรายการ (รับกลับ|ไม่ได้คืน) / สถานะก่อนเข้าคลัง / หมายเหตุ
// แถวเก่าที่สำรองไว้ก่อนมีคอลัมน์ใหม่จะว่างในคอลัมน์ 18–21 (ถือเป็น "รับกลับ" ทั้งหมด)
const HEADERS = ['รหัสเอกสาร', 'บันทึกเมื่อ', 'วันที่', 'เวลา', 'เลขออเดอร์รับกลับ', 'ชื่อลูกค้า', 'สถานะสินค้า', 'ลำดับรายการ',
  'รหัสสินค้า (SKU)', 'ชื่อสินค้า', 'จำนวน', 'ผู้ตรวจสอบ', 'ผู้ลงข้อมูล', 'รหัสพนักงาน', 'จุดปฏิบัติงาน', 'จำนวนรูป', 'ลิงก์รูป',
  'เลขออเดอร์ส่งออก', 'ประเภทรายการ', 'สถานะก่อนเข้าคลัง', 'หมายเหตุ'];

const BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents';
// ไม่ดึง thumbs (รูปย่อ) เพื่อให้เร็ว
const FIELDS = ['date', 'time', 'orderId', 'outboundOrderId', 'customerName', 'status', 'items', 'notReturned', 'inspector', 'note', 'recordedBy', 'photoCount', 'createdAt'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('สำรองรีเทิร์น')
    .addItem('สำรองตอนนี้', 'backupReturns')
    .addItem('เปิดสำรองอัตโนมัติทุกชั่วโมง', 'installHourlyBackup')
    .addToUi();
}

function installHourlyBackup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'backupReturns'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backupReturns').timeBased().everyHours(1).create();
}

function backupReturns() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // มีรอบอื่นกำลังทำอยู่
  try {
    const started = Date.now();
    const sheet = getSheet_();
    const done = existingIds_(sheet);
    const props = PropertiesService.getScriptProperties();
    const cursor = props.getProperty('cursor');
    const since = cursor ? new Date(new Date(cursor).getTime() - OVERLAP_MS).toISOString() : '1970-01-01T00:00:00Z';
    let after = null;
    let added = 0;

    while (true) {
      const docs = queryPage_(since, after);
      for (let i = 0; i < docs.length; i++) {
        const d = docs[i];
        const id = d.name.split('/').pop();
        const r = decodeFields_(d.fields);
        if (!done[id]) {
          if (Date.now() - started > TIME_BUDGET_MS) {
            console.log('หมดเวลารอบนี้ เพิ่มแล้ว ' + added + ' รายการ จะทำต่อรอบหน้า');
            return;
          }
          const links = BACKUP_PHOTOS ? savePhotos_(id, r) : [];
          const rows = toRows_(id, r, links);
          sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HEADERS.length).setValues(rows);
          SpreadsheetApp.flush();
          done[id] = true;
          added++;
        }
        // เลื่อนจุดอ่านหลังเขียนสำเร็จเท่านั้น ถ้าผิดพลาดกลางทาง รอบหน้าจะทำซ้ำจากตรงนั้น
        if (!props.getProperty('cursor') || r.createdAt > props.getProperty('cursor')) props.setProperty('cursor', r.createdAt);
      }
      if (docs.length < PAGE_SIZE) break;
      after = docs[docs.length - 1].fields.createdAt.timestampValue;
    }
    console.log('สำรองเสร็จ เพิ่ม ' + added + ' รายการ');
  } finally {
    lock.releaseLock();
  }
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  const head = sheet.getRange(1, 1, 1, HEADERS.length);
  // เขียนหัวตารางใหม่ถ้ายังไม่มี หรือไม่ตรง (เช่นชีตเดิมที่ยังมีแค่ 17 คอลัมน์) — ไม่แตะข้อมูลแถวอื่น
  if (sheet.getLastRow() === 0 || head.getValues()[0].join('|') !== HEADERS.join('|')) {
    head.setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function existingIds_(sheet) {
  const ids = {};
  const last = sheet.getLastRow();
  if (last > 1) sheet.getRange(2, 1, last - 1, 1).getValues().forEach(function (v) { ids[v[0]] = true; });
  return ids;
}

function api_(url, body) {
  const options = {
    method: body ? 'post' : 'get',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true,
  };
  if (body) { options.contentType = 'application/json'; options.payload = JSON.stringify(body); }
  const res = UrlFetchApp.fetch(url, options);
  if (res.getResponseCode() !== 200) throw new Error('Firestore HTTP ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 500));
  return JSON.parse(res.getContentText());
}

function queryPage_(since, after) {
  const q = {
    from: [{ collectionId: 'returnReceipts' }],
    select: { fields: FIELDS.map(function (f) { return { fieldPath: f }; }) },
    where: { fieldFilter: { field: { fieldPath: 'createdAt' }, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: since } } },
    orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'ASCENDING' }],
    limit: PAGE_SIZE,
  };
  if (after) q.startAt = { values: [{ timestampValue: after }], before: false };
  return api_(BASE + ':runQuery', { structuredQuery: q })
    .filter(function (x) { return x.document; })
    .map(function (x) { return x.document; });
}

function decodeValue_(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue_);
  if ('mapValue' in v) return decodeFields_(v.mapValue.fields);
  return '';
}
function decodeFields_(fields) {
  const out = {};
  Object.keys(fields || {}).forEach(function (k) { out[k] = decodeValue_(fields[k]); });
  return out;
}

// บังคับให้เป็นข้อความ: กันสูตรแฝง (=...) และกันเลขออเดอร์/SKU ที่ขึ้นต้นด้วย 0 หาย
function text_(v) {
  return v === undefined || v === null || v === '' ? '' : "'" + String(v);
}

function toRows_(id, r, links) {
  const by = r.recordedBy || {};
  // รับกลับก่อน แล้วตามด้วยไม่ได้คืน; รายการเก่าที่มีแต่ items ก็ถือเป็น "รับกลับ"
  const lines = (r.items || []).map(function (i) { return ['รับกลับ', i || {}]; })
    .concat((r.notReturned || []).map(function (i) { return ['ไม่ได้คืน', i || {}]; }));
  if (!lines.length) lines.push(['รับกลับ', {}]);
  return lines.map(function (line, n) {
    const type = line[0], i = line[1];
    return [id, new Date(r.createdAt), text_(r.date), text_(r.time), text_(r.orderId), text_(r.customerName), text_(r.status), n + 1,
      text_(i.sku), text_(i.name), Number(i.qty) || 0, text_(r.inspector), text_(by.name), text_(by.code), text_(by.station),
      Number(r.photoCount) || 0, n === 0 ? links.join('\n') : '',
      text_(r.outboundOrderId), type, type === 'รับกลับ' ? text_(i.condition) : '', text_(r.note)];
  });
}

function photoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperty('photoFolderId');
  if (saved) return DriveApp.getFolderById(saved);
  const folder = DriveApp.createFolder(PHOTO_FOLDER_NAME);
  props.setProperty('photoFolderId', folder.getId());
  return folder;
}

// ไฟล์รูปใน Drive เป็นส่วนตัวตามค่าเริ่มต้น สคริปต์นี้ไม่เปลี่ยนการแชร์
function savePhotos_(id, r) {
  const count = Math.min(Number(r.photoCount) || 0, 5);
  const folder = photoFolder_();
  const links = [];
  for (let i = 0; i < count; i++) {
    const safeOrder = String(r.orderId || '').replace(/[^0-9A-Za-zก-๙_-]/g, '_');
    const fileName = r.date + '_' + safeOrder + '_' + id + '_' + (i + 1) + '.jpg';
    const found = folder.getFilesByName(fileName); // รอบก่อนอาจบันทึกรูปไปแล้วแต่ยังไม่ได้เขียนแถว
    let file;
    if (found.hasNext()) {
      file = found.next();
    } else {
      const photo = api_(BASE + '/returnReceipts/' + encodeURIComponent(id) + '/photos/' + i);
      const data = String(decodeFields_(photo.fields).data || '');
      const prefix = 'data:image/jpeg;base64,';
      if (data.indexOf(prefix) !== 0) continue;
      file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(data.slice(prefix.length)), 'image/jpeg', fileName));
    }
    links.push(file.getUrl());
  }
  return links;
}

// ---------- เครื่องมือตรวจสิทธิ์ (ใช้เมื่อขึ้น ACCESS_TOKEN_SCOPE_INSUFFICIENT) ----------
// 1) รัน resetAuth เพื่อล้างการอนุญาตเดิม  2) รัน checkScopes (หรือ backupReturns) แล้วอนุญาตใหม่ โดยติ๊กสิทธิ์ให้ครบ
function resetAuth() {
  ScriptApp.invalidateAuth();
}

// แสดงรายชื่อสิทธิ์ที่ได้จริง (ไม่แสดง token) ต้องมี .../auth/datastore
function checkScopes() {
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo', {
    method: 'post',
    payload: { access_token: ScriptApp.getOAuthToken() },
    muteHttpExceptions: true,
  });
  const info = JSON.parse(res.getContentText());
  if (!info.scope) {
    console.log('ตรวจไม่ได้: ' + (info.error_description || info.error));
    return;
  }
  const scopes = info.scope.split(' ');
  console.log(scopes.join('\n'));
  console.log(scopes.indexOf('https://www.googleapis.com/auth/datastore') >= 0 ? '✅ มีสิทธิ์ datastore' : '❌ ไม่มีสิทธิ์ datastore');
}
