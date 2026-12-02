// โครงสร้างข้อมูลรายการรับคืน + ข้อความสรุป LINE + แถว CSV (ไม่ผูกกับ DOM/Firebase เพื่อให้ทดสอบด้วย Node ได้)
//
// เอกสาร returnReceipts:
//   orderId          เลขออเดอร์รับกลับ (ช่องเดิม "เลขออเดอร์")
//   outboundOrderId  เลขออเดอร์ส่งออก (ใหม่ — รายการเก่าไม่มี)
//   items[]          สินค้ารับกลับ  { sku, name, qty, condition }  (รายการเก่าไม่มี condition)
//   notReturned[]    สินค้าที่ไม่ได้คืน { sku, name, qty }       (รายการเก่าไม่มี)
//   status           สถานะสินค้า (หมวดปัญหา)   inspector, note, ...

export const STATUSES = ['ปกติ/ขายต่อได้', 'ชำรุด/เสียหาย', 'ส่งผิดรุ่น/ผิดไซส์', 'ไม่ครบชุด/ขาดอุปกรณ์', 'หมดอายุ', 'รอตรวจสอบเพิ่มเติม'];
// สถานะก่อนเข้าคลัง (รายตัวสินค้ารับกลับ)
export const CONDITIONS = ['สินค้าสภาพสมบูรณ์พร้อมขายต่อ', 'ต้องเปลี่ยนบรรจุภัณฑ์', 'ชำรุด'];

export const thaiDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s.split('-').reverse().join('/') : (s || '-');
export const itemsOf = r => Array.isArray(r?.items) ? r.items : [];
export const missingOf = r => Array.isArray(r?.notReturned) ? r.notReturned : [];
const sum = list => list.reduce((s, i) => s + (Number(i?.qty) || 0), 0);
export const qtyOf = r => sum(itemsOf(r));
export const missQtyOf = r => sum(missingOf(r));
export const recorderOf = r => `${r?.recordedBy?.name || '-'} (${r?.recordedBy?.code || '-'})`;

export function summaryText(r) {
  const lines = [
    '📦 สรุปรับสินค้ารีเทิร์น',
    `วันที่: ${thaiDate(r.date)}  เวลา: ${r.time} น.`,
    `เลขออเดอร์ส่งออก: ${r.outboundOrderId || '-'}`,
    `เลขออเดอร์รับกลับ: ${r.orderId}`,
    `ลูกค้า: ${r.customerName}`,
    `สถานะ: ${r.status}`,
  ];
  if (itemsOf(r).length) {
    lines.push('สินค้ารับกลับ:');
    itemsOf(r).forEach((i, n) => lines.push(`${n + 1}. ${i.sku} - ${i.name} × ${i.qty}${i.condition ? ` [${i.condition}]` : ''}`));
    lines.push(`รวมรับกลับ: ${qtyOf(r)} ชิ้น`);
  }
  if (missingOf(r).length) {
    lines.push('สินค้าที่ไม่ได้คืน:');
    missingOf(r).forEach((i, n) => lines.push(`${n + 1}. ${i.sku} - ${i.name} × ${i.qty}`));
    lines.push(`รวมไม่ได้คืน: ${missQtyOf(r)} ชิ้น`);
  }
  lines.push(`ผู้ตรวจสอบ: ${r.inspector}`);
  if (r.note) lines.push(`หมายเหตุ: ${r.note}`);
  lines.push(`ผู้ลงข้อมูล: ${recorderOf(r)}`);
  return lines.join('\n');
}

export const CSV_HEADER = ['วันที่', 'เวลา', 'เลขออเดอร์ส่งออก', 'เลขออเดอร์รับกลับ', 'ชื่อลูกค้า', 'สถานะสินค้า', 'ประเภทรายการ', 'ลำดับรายการ',
  'รหัสสินค้า (SKU)', 'ชื่อสินค้า', 'จำนวน', 'สถานะก่อนเข้าคลัง', 'ผู้ตรวจสอบ', 'หมายเหตุ', 'ผู้ลงข้อมูล', 'รหัสพนักงาน', 'จุดปฏิบัติงาน', 'จำนวนรูป'];

/** หนึ่งแถวต่อสินค้า 1 บรรทัด: "รับกลับ" ตามด้วย "ไม่ได้คืน" */
export function csvRows(list) {
  const rows = [];
  for (const r of list) {
    const lines = [...itemsOf(r).map(i => ['รับกลับ', i]), ...missingOf(r).map(i => ['ไม่ได้คืน', i])];
    lines.forEach(([type, i], n) => rows.push([
      r.date, r.time, r.outboundOrderId, r.orderId, r.customerName, r.status, type, n + 1,
      i.sku, i.name, i.qty, type === 'รับกลับ' ? i.condition : '', r.inspector, r.note,
      r.recordedBy?.name, r.recordedBy?.code, r.recordedBy?.station, r.photoCount,
    ]));
  }
  return rows;
}

/** รายชื่อผู้ตรวจสอบ: ตัดช่องว่าง ไม่รับชื่อซ้ำ (ไม่สนตัวพิมพ์เล็กใหญ่) เรียงตามอักษร */
export function normalizeInspectors(names) {
  const seen = new Set();
  return (Array.isArray(names) ? names : [])
    .map(n => String(n ?? '').trim())
    .filter(n => n && n.length <= 80 && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'th'));
}
