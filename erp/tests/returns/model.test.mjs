// node --test model.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summaryText, csvRows, CSV_HEADER, qtyOf, missQtyOf, normalizeInspectors, CONDITIONS } from '../../js/returns-model.js';

const full = {
  date: '2026-12-02', time: '09:30', outboundOrderId: 'OUT-1', orderId: 'RET-1', customerName: 'สมชาย', status: 'ชำรุด/เสียหาย',
  items: [{ sku: 'A', name: 'หมอน', qty: 2, condition: CONDITIONS[0] }, { sku: 'B', name: 'ที่นอน', qty: 1, condition: CONDITIONS[2] }],
  notReturned: [{ sku: 'C', name: 'ผ้าห่ม', qty: 3 }],
  inspector: 'QC1', note: 'กล่องเปียก', photoCount: 2, recordedBy: { name: 'พนง', code: '007', station: 'จุด QC' },
};
const legacy = { date: '2026-11-01', time: '10:00', orderId: 'OLD-1', customerName: 'x', status: 'ปกติ/ขายต่อได้',
  items: [{ sku: 'Z', name: 'z', qty: 4 }], inspector: 'q', photoCount: 1, recordedBy: { name: 'n', code: '1', station: 's' } };

test('จำนวนรวมแยกรับกลับ/ไม่ได้คืน', () => {
  assert.equal(qtyOf(full), 3);
  assert.equal(missQtyOf(full), 3);
  assert.equal(missQtyOf(legacy), 0);
});

test('ข้อความ LINE มีเลขออเดอร์ทั้งสอง สถานะก่อนเข้าคลัง รายการไม่ได้คืน และหมายเหตุ', () => {
  const t = summaryText(full);
  for (const s of ['เลขออเดอร์ส่งออก: OUT-1', 'เลขออเดอร์รับกลับ: RET-1', '1. A - หมอน × 2 [สินค้าสภาพสมบูรณ์พร้อมขายต่อ]',
    '2. B - ที่นอน × 1 [ชำรุด]', 'รวมรับกลับ: 3 ชิ้น', 'สินค้าที่ไม่ได้คืน:', '1. C - ผ้าห่ม × 3', 'รวมไม่ได้คืน: 3 ชิ้น', 'หมายเหตุ: กล่องเปียก'])
    assert.ok(t.includes(s), 'ขาด: ' + s);
});

test('รายการเก่า (ไม่มีฟิลด์ใหม่) ยังสร้างข้อความได้ ไม่มีหัวข้อว่าง', () => {
  const t = summaryText(legacy);
  assert.ok(t.includes('เลขออเดอร์ส่งออก: -'));
  assert.ok(!t.includes('สินค้าที่ไม่ได้คืน') && !t.includes('หมายเหตุ') && !t.includes('['));
});

test('CSV: หนึ่งแถวต่อบรรทัดสินค้า มีประเภทรายการ และสถานะก่อนเข้าคลังเฉพาะรับกลับ', () => {
  const rows = csvRows([full, legacy]);
  assert.equal(rows.length, 4);
  assert.ok(rows.every(r => r.length === CSV_HEADER.length));
  const idx = h => CSV_HEADER.indexOf(h);
  assert.deepEqual(rows.slice(0, 3).map(r => [r[idx('ประเภทรายการ')], r[idx('ลำดับรายการ')], r[idx('รหัสสินค้า (SKU)')], r[idx('สถานะก่อนเข้าคลัง')]]),
    [['รับกลับ', 1, 'A', CONDITIONS[0]], ['รับกลับ', 2, 'B', CONDITIONS[2]], ['ไม่ได้คืน', 3, 'C', '']]);
  assert.equal(rows[3][idx('เลขออเดอร์ส่งออก')], undefined);
});

test('รายชื่อผู้ตรวจสอบ: ตัดช่องว่าง ไม่ซ้ำ ไม่รับค่าว่าง/ยาวเกิน', () => {
  // ไม่ตรวจลำดับ เพราะลำดับไทย/อังกฤษขึ้นกับชุดภาษาของเครื่อง
  assert.deepEqual(normalizeInspectors([' สมชาย ', 'สมชาย', 'A', 'a', '', null, 'x'.repeat(81)]).sort(), ['A', 'สมชาย'].sort());
  assert.deepEqual(normalizeInspectors(undefined), []);
});

import { fixThaiLayout } from '../../js/returns-model.js';

test('เครื่องยิงตอนแป้นเป็นภาษาไทย: แปลงกลับเป็นรหัสเดิม', () => {
  assert.equal(fixThaiLayout('ฯ๊ธขถจจๅ'), 'OUT-5001');
  assert.equal(fixThaiLayout('ฤ็?จจจจจจจจจๅ'), 'AHM0000000001');
  assert.equal(fixThaiLayout('ๅ/-ภถุึคตจ'), '1234567890');
});

test('ไม่แตะรหัสที่ถูกอยู่แล้ว และข้อความไทยที่ไม่ได้มาจากการยิงผิดแป้น', () => {
  for (const ok of ['OUT-5001', 'AHM0000000001', 'A.B/C', '', 'abc xyz']) assert.equal(fixThaiLayout(ok), ok);
  assert.equal(fixThaiLayout('หมอน A1'), 'หมอน A1', 'มีตัวอังกฤษ/เลขปนกับไทย ถือว่าตั้งใจพิมพ์');
  assert.equal(fixThaiLayout('ฝ๗'), fixThaiLayout('ฝ๗'));
});
