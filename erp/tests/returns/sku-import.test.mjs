// node --test sku-import.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSkuText, decodeCsvBytes } from '../../js/returns-sku-import.js';

test('วางจาก Excel (คั่นด้วย tab) เลข 0 นำหน้าอยู่ครบ', () => {
  assert.deepEqual(parseSkuText('001\tหมอน, นุ่ม\r\nA-2\tที่นอน\r\n\r\n').items,
    [{ sku: '001', name: 'หมอน, นุ่ม' }, { sku: 'A-2', name: 'ที่นอน' }]);
});

test('CSV มีหัวตาราง สลับคอลัมน์ได้ และข้ามคอลัมน์อื่น', () => {
  assert.deepEqual(parseSkuText('﻿ชื่อสินค้า,ราคา,SKU\n"หมอน ""XL"", ขาว",100,P1').items,
    [{ sku: 'P1', name: 'หมอน "XL", ขาว' }]);
});

test('ไม่มีหัวตาราง ชื่อที่มีจุลภาคไม่ถูกตัด', () => {
  assert.deepEqual(parseSkuText('P1,เก้าอี้ สีดำ,ขาไม้').items, [{ sku: 'P1', name: 'เก้าอี้ สีดำ,ขาไม้' }]);
});

test('แจ้งแถวผิด และ SKU ซ้ำใช้แถวล่างสุด', () => {
  const r = parseSkuText(`A\tหนึ่ง\n\tไม่มีรหัส\nB\t\nA\tสอง\n..\tx\n${'x'.repeat(101)}\tยาว`);
  assert.deepEqual(r.items, [{ sku: 'A', name: 'สอง' }]);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(r.invalid.map(i => i.line), [2, 3, 5, 6]);
});

test('ข้อความว่าง', () => assert.deepEqual(parseSkuText('  \n').items, []));

test('อ่านไฟล์ได้ทั้ง UTF-8 และ Windows-874', () => {
  assert.equal(decodeCsvBytes(new TextEncoder().encode('กข')), 'กข');
  assert.equal(decodeCsvBytes(new Uint8Array([0xA1, 0xA2])), 'กข');
});

test('คัดลอก 2 คอลัมน์จากชีตสินค้า (หัว SKU / ʕ⊙ᴥ⊙ʔ Descrip...) ไม่เอาแถวหัวตารางเข้าไป', () => {
  const r = parseSkuText('SKU\tʕ⊙ᴥ⊙ʔ       (≖ᴗ≖✿)     Descrip...\nAHM0000000001\tเตียง 3.5FT Ashman\nAHM0000000002\tเตียง 5FT Ashman');
  assert.deepEqual(r.items, [{ sku: 'AHM0000000001', name: 'เตียง 3.5FT Ashman' }, { sku: 'AHM0000000002', name: 'เตียง 5FT Ashman' }]);
  assert.equal(r.invalid.length, 0);
});

test('หัว Product ID / Description และหัวที่ไม่รู้จักชื่อ', () => {
  assert.deepEqual(parseSkuText('Product ID\tDescription\tจำนวนรับ\nP1\tหมอน\t5').items, [{ sku: 'P1', name: 'หมอน' }]);
  assert.deepEqual(parseSkuText('product_id\tproduct_name\ttype\nP2\tที่นอน\tACTUAL').items, [{ sku: 'P2', name: 'ที่นอน' }]);
  assert.deepEqual(parseSkuText('SKU\tอะไรก็ได้\nP3\tโซฟา').items, [{ sku: 'P3', name: 'โซฟา' }]);
});

test('ค่าสูตรเสียจากชีตถูกข้ามและแจ้งเตือน', () => {
  const r = parseSkuText('#N/A\tหมอน\nP1\t#REF!\nP2\tโอเค');
  assert.deepEqual(r.items, [{ sku: 'P2', name: 'โอเค' }]);
  assert.deepEqual(r.invalid.map(i => i.line), [1, 2]);
});

import { skuShard, groupByShard, SKU_SHARDS } from '../../js/returns-sku-import.js';

test('แบ่งชุด: SKU เดียวกันได้ชุดเดิมเสมอ และอยู่ในช่วง s0..s15', () => {
  assert.equal(skuShard('AHM0000000001'), skuShard('AHM0000000001'));
  for (const s of ['A', 'ก', '😀', 'x'.repeat(100), '001']) assert.match(skuShard(s), /^s([0-9]|1[0-5])$/);
});

test('แบ่งชุด: SKU เรียงเลข 2,500 รายการกระจายไม่เบี้ยว (ไม่ชนเพดาน 4,000 ต่อชุด)', () => {
  const items = Array.from({ length: 2500 }, (_, i) => ({ sku: 'AHM' + String(i + 1).padStart(10, '0'), name: 'x' }));
  const groups = groupByShard(items);
  const sizes = Object.values(groups).map(g => Object.keys(g).length);
  assert.equal(sizes.reduce((a, b) => a + b, 0), 2500);
  assert.ok(Object.keys(groups).length <= SKU_SHARDS);
  assert.ok(Math.max(...sizes) < (2500 / SKU_SHARDS) * 1.5, 'ใหญ่สุด ' + Math.max(...sizes));
});

test('groupByShard เก็บ SKU ที่มีจุด/ขีดทับเป็นคีย์ตรงตัว', () => {
  const g = groupByShard([{ sku: 'A.B/C', name: 'n' }]);
  assert.deepEqual(Object.values(g)[0], { 'A.B/C': 'n' });
});
