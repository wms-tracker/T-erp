// แปลงข้อความที่วางจาก Excel/Google Sheets หรือไฟล์ CSV เป็นรายการ { sku, name }
// ไม่พึ่ง DOM/Firebase เพื่อให้ทดสอบด้วย Node ได้ (erp/tests/returns/sku-import.test.mjs)

export const MAX_SKU = 100;
export const MAX_NAME = 300;

// อ่านแบบ CSV: รองรับช่องที่ครอบด้วย "..." (มีตัวคั่นหรือขึ้นบรรทัดใหม่ข้างในได้)
function parseTable(text, delimiter) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter(r => r.some(v => v.trim()));
}

const isSkuHeader = v => /^(sku|product[\s_]*id|product[\s_]*code|รหัส(สินค้า)?(\s*\(sku\))?)$/i.test(v);
// "Descrip..." ครอบคลุมหัวคอลัมน์ที่มีอีโมจิ/ข้อความตกแต่งนำหน้า เช่นในชีต Horizon Inventory
const isNameHeader = v => /descrip|product[\s_]*name|^name$|ชื่อ/i.test(v);
const isFormulaError = v => /^#(N\/A|REF!|VALUE!|NAME\?|DIV\/0!|NULL!|NUM!|ERROR!)/i.test(v);

/** คืน { items, invalid: [{ line, reason }], duplicates } — SKU ซ้ำในชุดเดียวกัน ใช้แถวล่างสุด */
export function parseSkuText(text) {
  const clean = String(text || '').replace(/^﻿/, '');
  const delimiter = clean.includes('\t') ? '\t' : ',';
  const rows = parseTable(clean, delimiter);
  let skuCol = 0, nameCol = 1, start = 0;
  if (rows.length) {
    const head = rows[0].map(v => v.trim());
    const s = head.findIndex(isSkuHeader);
    if (s >= 0) {
      const n = head.findIndex((v, i) => i !== s && isNameHeader(v));
      skuCol = s;
      nameCol = n >= 0 ? n : s + 1;   // มีหัว SKU แต่ไม่รู้หัวชื่อ: ใช้คอลัมน์ถัดไป
      start = 1;
    }
  }
  const map = new Map(), invalid = [];
  let duplicates = 0;
  for (let r = start; r < rows.length; r++) {
    const sku = (rows[r][skuCol] || '').trim();
    // ไม่มีหัวตารางและคั่นด้วยจุลภาค: จุลภาคที่เหลือถือเป็นส่วนของชื่อสินค้า
    const name = (start === 0 && delimiter === ',' ? rows[r].slice(1).join(',') : rows[r][nameCol] || '').trim();
    let reason = '';
    if (!sku) reason = 'ไม่มี SKU';
    else if (!name) reason = 'ไม่มีชื่อสินค้า';
    else if (sku.length > MAX_SKU) reason = `SKU ยาวเกิน ${MAX_SKU} ตัวอักษร`;
    else if (name.length > MAX_NAME) reason = `ชื่อยาวเกิน ${MAX_NAME} ตัวอักษร`;
    else if (sku === '.' || sku === '..' || /^__.*__$/.test(sku)) reason = 'SKU นี้ใช้ไม่ได้';
    else if (isFormulaError(sku) || isFormulaError(name)) reason = 'ค่าเป็นสูตรผิดพลาด (#N/A ฯลฯ)';
    if (reason) { invalid.push({ line: r + 1, reason }); continue; }
    if (map.has(sku)) duplicates++;
    map.set(sku, name);
  }
  return { items: [...map].map(([sku, name]) => ({ sku, name })), invalid, duplicates };
}

/** ไฟล์ CSV จาก Excel ภาษาไทยอาจเป็น Windows-874 แทน UTF-8 */
export function decodeCsvBytes(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-874').decode(buffer);
  }
}

// ---------- การเก็บรายการสินค้าแบบแบ่งชุด ----------
// เก็บเป็น 16 เอกสาร (returnSkuBook/s0..s15) เอกสารละหลายร้อยรายการ แทนเอกสารละ 1 SKU
// เปิดแอปครั้งหนึ่งจึงอ่านแค่ ~16 ครั้ง (แทนหลักพัน) — ประหยัดโควตา Firebase
export const SKU_SHARDS = 16;

/** FNV-1a: SKU เดียวกันได้ชุดเดียวกันเสมอ ไม่ต้องประสานงานระหว่างเครื่อง */
export function skuShard(sku) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(String(sku))) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return 's' + (h % SKU_SHARDS);
}

/** จัดกลุ่มรายการตามชุดเอกสาร: { s3: { SKU: ชื่อ, ... }, ... } */
export function groupByShard(items) {
  const out = {};
  for (const { sku, name } of items) (out[skuShard(sku)] ||= {})[sku] = name;
  return out;
}
