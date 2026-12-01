// ===================================================================
// shell.js — 2-panel sidebar navigation (Primary icon rail + Secondary sub-menu)
// แต่ละหน้าจะเรียก renderShell(profile, currentPageKey) แล้วแทรกเนื้อหาตัวเองลงใน #main-content
// ===================================================================
import { logout } from "./auth.js";

const ROLE_LABEL = {
  sales:          "ฝ่ายขาย",
  warehouse:      "คลังสินค้า",
  accounting:     "บัญชี",
  admin:          "แอดมิน",
  manager:        "ผู้บริหาร",
  safety_officer: "จป.",
  kpo:            "คปอ.",
};

// NAV แบบ Grouped: แต่ละ role มี array ของ group
// group = { groupKey, icon, label, items: [{key, label, href}] }
const NAV = {
  warehouse: [
    { groupKey: 'gs-import', icon: '📊', label: 'นำเข้า', items: [
      { key: 'import-dashboard', label: '⬇️ Import จาก Sheets',  href: 'dashboard-warehouse.html#import-dashboard' },
      { key: 'import-settings',  label: '⚙️ ตั้งค่า Import',      href: 'dashboard-warehouse.html#import-settings' },
    ]},
    { groupKey: 'manifest', icon: '📋', label: 'กำกับ', items: [
      { key: 'manifest-create', label: '🆕 สร้างกำกับสินค้า',  href: 'dashboard-warehouse.html#manifest-create' },
      { key: 'manifest',        label: '📂 จัดการกำกับสินค้า', href: 'dashboard-warehouse.html#manifest' },
    ]},
    { groupKey: 'receive', icon: '📥', label: 'รับเข้า', items: [
      { key: 'inbound',    label: 'รับสินค้าเข้า (Inbound)',          href: 'dashboard-warehouse.html#inbound' },
      { key: 'putaway',    label: 'จัดเก็บเข้าตำแหน่ง (Put Away)',    href: 'dashboard-warehouse.html#putaway' },
    ]},
    { groupKey: 'stock', icon: '📦', label: 'สต๊อก', items: [
      { key: 'stock',      label: 'จัดการสต๊อกสินค้า',                href: 'dashboard-warehouse.html#stock' },
      { key: 'cyclecount', label: 'ตรวจนับสต๊อก (Cycle Count)',       href: 'dashboard-warehouse.html#cyclecount' },
    ]},
    { groupKey: 'picking-mgmt', icon: '🗂', label: 'กลุ่มหยิบ', items: [
      { key: 'picking-strategy', label: '⚙️ กลยุทธ์จัดกลุ่ม',        href: 'dashboard-warehouse.html#picking-strategy' },
      { key: 'picking-groups',   label: '📋 กลุ่มงานหยิบ (PG)',       href: 'dashboard-warehouse.html#picking-groups' },
    ]},
    { groupKey: 'pipeline', icon: '🔄', label: 'ออเดอร์', items: [
      { key: 'picking',           label: '🛒 หยิบสินค้า (Picking)',           href: 'dashboard-warehouse.html#picking' },
      { key: 'verification',      label: '🔍 ตรวจสอบสินค้า',                  href: 'dashboard-warehouse.html#verification' },
      { key: 'verification-scan', label: '📱 สแกน PDA Mode',                  href: 'dashboard-warehouse.html#verification-scan' },
      { key: 'outbound',          label: '🚚 จัดส่งสินค้า (Outbound)',         href: 'dashboard-warehouse.html#outbound' },
    ]},
    { groupKey: 'damage', icon: '🧱', label: 'รายงาน คปอ', items: [
      { key: 'damage-dashboard', label: '📊 แดชบอร์ดรายงาน คปอ',  href: 'damage-reports.html' },
      { key: 'damage-create',    label: '🆕 แจ้งรายงาน คปอ',       href: 'damage-report-form.html' },
      { key: 'damage-plan',      label: '📅 แผนงาน คปอ ประจำปี',   href: 'damage-plan.html' },
    ]},
    { groupKey: 'freight', icon: '🚚', label: 'ค่าขนส่ง', items: [
      { key: 'freight-dashboard',    label: '📊 แดชบอร์ดค่าขนส่ง',    href: 'freight-dashboard.html' },
      { key: 'freight-calculator',   label: '🧮 คำนวณค่าขนส่ง',      href: 'freight-calculator.html' },
      { key: 'freight-compare',      label: '⚖️ เปรียบเทียบ Carrier', href: 'freight-compare.html' },
      { key: 'freight-calculations', label: '📋 ประวัติการคำนวณ',    href: 'freight-calculations.html' },
      { key: 'freight-zones',        label: '📍 Zone Mapping',        href: 'freight-zones.html' },
      { key: 'picklist-dimension',   label: '📐 Picklist Dimension',  href: 'https://picklist-dimension.web.app/', target: '_blank' },
    ]},
    { groupKey: 'control-tower', icon: '📡', label: 'Control Tower', items: [
      { key: 'control-tower',       label: '📡 Warehouse Control Tower', href: 'warehouse-control-tower.html' },
      { key: 'control-tower-entry', label: '📝 กรอกข้อมูลรายวัน',        href: 'control-tower-entry.html' },
      { key: 'employee-performance',label: '👤 Employee KPI',             href: 'employee-performance.html' },
    ]},
  ],
  admin: [
    { groupKey: 'orders', icon: '📋', label: 'ออเดอร์', items: [
      { key: 'orders',     label: 'ออเดอร์ทั้งหมด',                   href: 'dashboard-admin.html#orders' },
      { key: 'documents',  label: 'เอกสารขาย / ขนส่ง',               href: 'dashboard-admin.html#documents' },
      { key: 'routing',    label: 'จัดรูทขนส่ง / คัตออฟ',             href: 'dashboard-admin.html#routing' },
    ]},
    { groupKey: 'purchase', icon: '🛒', label: 'จัดซื้อ', items: [
      { key: 'po',         label: 'ใบสั่งซื้อ (PO)',                  href: 'dashboard-admin.html#po' },
    ]},
    { groupKey: 'damage', icon: '🧱', label: 'รายงาน คปอ', items: [
      { key: 'damage-dashboard', label: '📊 แดชบอร์ดรายงาน คปอ',       href: 'damage-reports.html' },
      { key: 'damage-create',    label: '🆕 แจ้งรายงาน คปอ',            href: 'damage-report-form.html' },
      { key: 'damage-plan',      label: '📅 แผนงาน คปอ ประจำปี',        href: 'damage-plan.html' },
      { key: 'kpo-dashboard',    label: '📊 Dashboard 12 หน้าที่ คปอ',  href: 'safety-kpo-dashboard.html' },
      { key: 'kpo-inspection',   label: '🔍 Module 06 สำรวจ & สถิติ',    href: 'safety-kpo-inspection.html' },
      { key: 'kpo-training',    label: '📚 Module 07 แผนฝึกอบรม',        href: 'safety-kpo-training.html' },
      { key: 'kpo-action',          label: '📌 Module 09 ติดตามผลดำเนินงาน',  href: 'safety-kpo-action.html' },
      { key: 'kpo-prevention',      label: '🛡 Module 02 ป้องกันอุบัติเหตุ',   href: 'safety-kpo-prevention.html' },
      { key: 'kpo-report-channel',  label: '📢 Module 08 ระบบรายงานไม่ปลอดภัย',href: 'safety-kpo-report-channel.html' },
      { key: 'kpo-campaign',        label: '🗣 Module 04 ส่งเสริมกิจกรรม',         href: 'safety-kpo-campaign.html' },
      { key: 'kpo-rules',           label: '📋 Module 05 กฎระเบียบและเอกสาร',      href: 'safety-kpo-rules.html' },
      { key: 'kpo-improvement',     label: '🌿 Module 03 เสนอแนะปรับปรุง',          href: 'safety-kpo-improvement.html' },
      { key: 'kpo-policy',         label: '📜 Module 01 นโยบายความปลอดภัย',         href: 'safety-kpo-policy.html' },
      { key: 'kpo-assignment',     label: '🔖 Module 12 งานที่ได้รับมอบหมาย',       href: 'safety-kpo-assignment.html' },
      { key: 'kpo-eval',           label: '✅ Module 11 ประเมินผลดำเนินงาน',         href: 'safety-kpo-eval.html' },
      { key: 'kpo-annual-report',  label: '📊 Module 10 รายงานผลประจำปี',           href: 'safety-kpo-annual-report.html' },
    ]},
    { groupKey: 'freight', icon: '🚚', label: 'ค่าขนส่ง', items: [
      { key: 'freight-dashboard',    label: '📊 แดชบอร์ดค่าขนส่ง',      href: 'freight-dashboard.html' },
      { key: 'freight-calculator',   label: '🧮 คำนวณค่าขนส่ง',        href: 'freight-calculator.html' },
      { key: 'freight-compare',      label: '⚖️ เปรียบเทียบ Carrier',   href: 'freight-compare.html' },
      { key: 'freight-calculations', label: '📋 ประวัติการคำนวณ',      href: 'freight-calculations.html' },
      { key: 'freight-carriers',     label: '🚚 Carrier',                href: 'freight-carriers.html' },
      { key: 'freight-rates',        label: '💴 Rate Card',              href: 'freight-rates.html' },
      { key: 'freight-zones',        label: '📍 Zone Mapping',           href: 'freight-zones.html' },
      { key: 'freight-import',       label: '⬇️ นำเข้าจาก Excel',        href: 'freight-import.html' },
      { key: 'picklist-dimension',   label: '📐 Picklist Dimension',     href: 'https://picklist-dimension.web.app/', target: '_blank' },
    ]},
    { groupKey: 'team', icon: '👥', label: 'ทีม', items: [
      { key: 'users',      label: 'จัดการผู้ใช้งาน & สิทธิ์',         href: 'dashboard-admin.html#users' },
    ]},
    { groupKey: 'reports', icon: '📊', label: 'รายงาน', items: [
      { key: 'reports',    label: 'รายงานประจำวัน',                   href: 'dashboard-admin.html#reports' },
    ]},
    { groupKey: 'goto', icon: '🔗', label: 'แผนกอื่น', items: [
      { key: 'go-warehouse',  label: 'คลังสินค้า',                    href: 'dashboard-warehouse.html#stock' },
      { key: 'go-accounting', label: 'บัญชี',                        href: 'dashboard-accounting.html#invoices' },
      { key: 'go-sales',      label: 'ฝ่ายขาย',                      href: 'dashboard-sales.html#orders' },
    ]},
    { groupKey: 'control-tower', icon: '📡', label: 'Control Tower', items: [
      { key: 'control-tower',       label: '📡 Warehouse Control Tower', href: 'warehouse-control-tower.html' },
      { key: 'control-tower-entry', label: '📝 กรอกข้อมูลรายวัน',        href: 'control-tower-entry.html' },
      { key: 'employee-performance',label: '👤 Employee KPI',             href: 'employee-performance.html' },
    ]},
    { groupKey: 'safety-home', icon: '🛡', label: 'ความปลอดภัย', items: [
      { key: 'safety-dashboard', label: 'KPO Safety Dashboard', href: 'safety.html' },
      { key: 'incident-list',    label: 'บันทึกอุบัติเหตุ',     href: 'safety-incident.html' },
      { key: 'capa',             label: 'CAPA Management',       href: 'safety-capa.html' },
    ]},
    { groupKey: 'esg', icon: '🌿', label: 'ESG', items: [
      { key: 'esg-dashboard',    label: '📊 ESG Dashboard',          href: 'esg-dashboard.html' },
      { key: 'esg-data',         label: '📝 บันทึกข้อมูล ESG',       href: 'esg-data.html' },
      { key: 'esg-monitoring',   label: '📋 แบบฟอร์มตรวจสอบ',        href: 'esg-monitoring.html' },
      { key: 'esg-environment', label: '🌿 Module E — สิ่งแวดล้อม',  href: 'esg-environment.html' },
      { key: 'esg-social',      label: '🤝 Module S — สังคม',         href: 'esg-social.html' },
      { key: 'esg-governance',  label: '🏛️ Module G — Governance',    href: 'esg-governance.html' },
    ]},
  ],
  sales: [
    { groupKey: 'orders', icon: '📋', label: 'ออเดอร์', items: [
      { key: 'orders',     label: 'ออเดอร์ของฉัน',                    href: 'dashboard-sales.html' },
    ]},
    { groupKey: 'stock', icon: '📦', label: 'สต๊อก', items: [
      { key: 'stock',      label: 'ตรวจสอบสต๊อก (ดูอย่างเดียว)',      href: 'view-stock.html' },
    ]},
    { groupKey: 'shipping', icon: '🚚', label: 'ขนส่ง', items: [
      { key: 'shipping',   label: 'ติดตามสถานะจัดส่ง',                href: 'view-shipping.html' },
    ]},
    { groupKey: 'freight', icon: '🧮', label: 'ค่าขนส่ง', items: [
      { key: 'freight-calculator',   label: '🧮 คำนวณค่าขนส่ง',      href: 'freight-calculator.html' },
      { key: 'freight-compare',      label: '⚖️ เปรียบเทียบ Carrier', href: 'freight-compare.html' },
      { key: 'freight-calculations', label: '📋 ประวัติการคำนวณ',    href: 'freight-calculations.html' },
      { key: 'picklist-dimension',   label: '📐 Picklist Dimension',  href: 'https://picklist-dimension.web.app/', target: '_blank' },
    ]},
  ],
  accounting: [
    { groupKey: 'docs', icon: '🧾', label: 'เอกสาร', items: [
      { key: 'invoices',   label: 'ใบแจ้งหนี้ / ใบกำกับภาษี',        href: 'dashboard-accounting.html#invoices' },
    ]},
    { groupKey: 'money', icon: '💵', label: 'รับ-จ่าย', items: [
      { key: 'payments',   label: 'รับ-จ่ายเงิน',                     href: 'dashboard-accounting.html#payments' },
      { key: 'ar-ap',      label: 'กระทบยอดลูกหนี้/เจ้าหนี้',        href: 'dashboard-accounting.html#arap' },
    ]},
    { groupKey: 'reports', icon: '📊', label: 'รายงาน', items: [
      { key: 'reports',    label: 'รายงานทางการเงิน',                 href: 'dashboard-accounting.html#reports' },
    ]},
  ],
  safety_officer: [
    { groupKey: 'safety-home', icon: '🛡', label: 'ภาพรวม', items: [
      { key: 'safety-dashboard', label: 'ภาพรวมความปลอดภัย', href: 'safety.html' },
      { key: 'kpo-dashboard',   label: '📊 Dashboard 12 หน้าที่ คปอ', href: 'safety-kpo-dashboard.html' },
      { key: 'kpo-inspection',  label: '🔍 Module 06 สำรวจ & สถิติ',   href: 'safety-kpo-inspection.html' },
      { key: 'kpo-training',   label: '📚 Module 07 แผนฝึกอบรม',       href: 'safety-kpo-training.html' },
      { key: 'kpo-action',          label: '📌 Module 09 ติดตามผลดำเนินงาน',  href: 'safety-kpo-action.html' },
      { key: 'kpo-prevention',      label: '🛡 Module 02 ป้องกันอุบัติเหตุ',   href: 'safety-kpo-prevention.html' },
      { key: 'kpo-report-channel',  label: '📢 Module 08 ระบบรายงานไม่ปลอดภัย',href: 'safety-kpo-report-channel.html' },
      { key: 'kpo-campaign',        label: '🗣 Module 04 ส่งเสริมกิจกรรม',         href: 'safety-kpo-campaign.html' },
      { key: 'kpo-rules',           label: '📋 Module 05 กฎระเบียบและเอกสาร',      href: 'safety-kpo-rules.html' },
      { key: 'kpo-improvement',     label: '🌿 Module 03 เสนอแนะปรับปรุง',          href: 'safety-kpo-improvement.html' },
      { key: 'kpo-policy',         label: '📜 Module 01 นโยบายความปลอดภัย',         href: 'safety-kpo-policy.html' },
      { key: 'kpo-assignment',     label: '🔖 Module 12 งานที่ได้รับมอบหมาย',       href: 'safety-kpo-assignment.html' },
      { key: 'kpo-eval',           label: '✅ Module 11 ประเมินผลดำเนินงาน',         href: 'safety-kpo-eval.html' },
      { key: 'kpo-annual-report',  label: '📊 Module 10 รายงานผลประจำปี',           href: 'safety-kpo-annual-report.html' },
    ]},
    { groupKey: 'safety-incident', icon: '⚠️', label: 'อุบัติเหตุ', items: [
      { key: 'incident-list',        label: 'รายการอุบัติเหตุ',             href: 'safety-incident.html' },
      { key: 'incident-create',      label: 'บันทึกอุบัติเหตุ/เหตุการณ์',  href: 'safety-incident.html#new' },
      { key: 'near-miss',            label: 'Near Miss / Unsafe Report',   href: 'safety-near-miss.html' },
      { key: 'safety-firstaid',     label: 'บันทึกปฐมพยาบาล',             href: 'safety-firstaid.html' },
      { key: 'safety-violation',    label: 'บันทึกการฝ่าฝืนกฎ',           href: 'safety-violation.html' },
      { key: 'safety-handover',     label: 'บันทึกส่งกะความปลอดภัย',      href: 'safety-handover.html' },
      { key: 'safety-suggestion',   label: 'ข้อเสนอแนะความปลอดภัย',       href: 'safety-suggestion.html' },
      { key: 'safety-eq-loan',      label: 'ยืม-คืนอุปกรณ์',               href: 'safety-eq-loan.html' },
      { key: 'safety-walk',         label: 'Safety Walk / ตรวจตรา',         href: 'safety-walk.html' },
      { key: 'safety-alert',        label: 'แจ้งเตือนความปลอดภัยด่วน',      href: 'safety-alert.html' },
      { key: 'safety-bulletin',      label: 'กระดานประกาศความปลอดภัย',      href: 'safety-bulletin.html' },
      { key: 'safety-observation',   label: 'Safety Observation (BBS)',     href: 'safety-observation.html' },
      { key: 'safety-contractor',    label: 'ผู้รับเหมา (Contractor)',       href: 'safety-contractor.html' },
      { key: 'safety-investigation', label: 'สอบสวนอุบัติเหตุ (RCA)',       href: 'safety-investigation.html' },
      { key: 'safety-jsa',          label: 'Job Safety Analysis (JSA)',    href: 'safety-jsa.html' },
    ]},
    { groupKey: 'safety-ops', icon: '🔍', label: 'ตรวจสอบ', items: [
      { key: 'safety-inspection', label: 'ตรวจสอบความปลอดภัย',   href: 'safety-inspection.html' },
      { key: 'risk-assessment',   label: 'ประเมินความเสี่ยง (HIRA)', href: 'safety-risk.html' },
      { key: 'capa',              label: 'CAPA Management',         href: 'safety-capa.html' },
      { key: 'safety-ptw',    label: 'ใบอนุญาตทำงาน (PTW)',         href: 'safety-ptw.html' },
      { key: 'safety-moc',    label: 'จัดการการเปลี่ยนแปลง (MoC)',  href: 'safety-moc.html' },
      { key: 'safety-loto',        label: 'Lockout/Tagout (LOTO)',        href: 'safety-loto.html' },
      { key: 'safety-work-height', label: 'งานบนที่สูง (WAH)',           href: 'safety-work-height.html' },
      { key: 'safety-cse',          label: 'พื้นที่อับอากาศ (CSE)',          href: 'safety-cse.html' },
      { key: 'safety-hot-work',    label: 'งานร้อน (Hot Work)',             href: 'safety-hot-work.html' },
      { key: 'safety-vehicle',     label: 'ตรวจสอบรถ/รถยก (Vehicle Check)',href: 'safety-vehicle.html' },
      { key: 'safety-gas',         label: 'ทะเบียนถังแก๊ส (Gas Cylinder)',  href: 'safety-gas.html' },
      { key: 'safety-lifting',     label: 'อุปกรณ์ยก (Lifting Equipment)',   href: 'safety-lifting.html' },
      { key: 'safety-5s',          label: 'ตรวจสอบ 5ส (5S Inspection)',      href: 'safety-5s.html' },
      { key: 'safety-electrical',  label: 'ตรวจสอบระบบไฟฟ้า (Electrical)',   href: 'safety-electrical.html' },
      { key: 'safety-spill',       label: 'รั่วไหลสารเคมี (Spill Response)',  href: 'safety-spill.html' },
      { key: 'safety-ppe-stock',   label: 'คลัง PPE (PPE Stock)',             href: 'safety-ppe-stock.html' },
      { key: 'safety-sign',        label: 'ป้ายความปลอดภัย (Safety Sign)',    href: 'safety-sign.html' },
      { key: 'safety-culture',     label: 'แบบสำรวจวัฒนธรรม (Culture Survey)',href: 'safety-culture.html' },
      { key: 'safety-audit',       label: 'ตรวจสอบภายใน (Audit)',   href: 'safety-audit.html' },
      { key: 'safety-fire-eq',label: 'อุปกรณ์ดับเพลิง',       href: 'safety-fire-eq.html' },
    ]},
    { groupKey: 'safety-committee', icon: '👥', label: 'คปอ.', items: [
      { key: 'committee',      label: 'กรรมการ คปอ.',       href: 'safety-committee.html' },
      { key: 'safety-meeting', label: 'ประชุม คปอ.',         href: 'safety-meeting.html' },
    ]},
    { groupKey: 'safety-training', icon: '📚', label: 'ฝึกอบรม', items: [
      { key: 'training',         label: 'ฝึกอบรมความปลอดภัย',   href: 'safety-training.html' },
      { key: 'safety-equipment', label: 'อุปกรณ์ความปลอดภัย',   href: 'safety-equipment.html' },
      { key: 'emergency',             label: 'ซ้อมแผนฉุกเฉิน',        href: 'safety-emergency.html' },
      { key: 'safety-emergency-plan', label: 'แผนรับมือฉุกเฉิน',       href: 'safety-emergency-plan.html' },
      { key: 'safety-talk',      label: 'Safety Talk / Toolbox',   href: 'safety-talk.html' },
      { key: 'safety-health',    label: 'ตรวจสุขภาพอาชีวอนามัย',   href: 'safety-health.html' },
      { key: 'safety-induction',  label: 'ปฐมนิเทศความปลอดภัย',     href: 'safety-induction.html' },
      { key: 'safety-ppe',        label: 'จ่าย PPE',                 href: 'safety-ppe.html' },
      { key: 'safety-ergo',       label: 'ประเมินการยศาสตร์',          href: 'safety-ergo.html' },
      { key: 'safety-passport',    label: 'Safety Passport รายบุคคล', href: 'safety-passport.html' },
      { key: 'training-matrix',   label: 'Training Matrix / Compliance', href: 'safety-training-matrix.html' },
    ]},
    { groupKey: 'safety-chemical', icon: '⚗️', label: 'สารเคมี', items: [
      { key: 'safety-chemical', label: 'ทะเบียนสารเคมีอันตราย',           href: 'safety-chemical.html' },
      { key: 'safety-env',      label: 'ตรวจวัดสภาพแวดล้อมการทำงาน',   href: 'safety-env.html' },
      { key: 'safety-waste',    label: 'การจัดการของเสีย',               href: 'safety-waste.html' },
      { key: 'safety-noise',    label: 'ตรวจวัดเสียง/สั่นสะเทือน (Noise)',href: 'safety-noise.html' },
      { key: 'safety-lux',      label: 'ตรวจวัดแสงสว่าง (Lux)',            href: 'safety-lux.html' },
    ]},
    { groupKey: 'safety-report', icon: '📊', label: 'รายงาน', items: [
      { key: 'safety-stats',         label: 'Man-Hours & อัตราอุบัติเหตุ',  href: 'safety-stats.html' },
      { key: 'safety-scorecard',     label: 'บัตรคะแนนความปลอดภัย (Score Card)', href: 'safety-scorecard.html' },
      { key: 'safety-project',       label: 'โครงการปรับปรุงความปลอดภัย', href: 'safety-project.html' },
      { key: 'safety-daily',         label: 'รายงานประจำวัน (Daily Report)', href: 'safety-daily.html' },
      { key: 'safety-contractor-eval', label: 'ประเมินผู้รับเหมา (Contractor Eval)', href: 'safety-contractor-eval.html' },
      { key: 'safety-occ-health',    label: 'เฝ้าระวังโรคอาชีวอนามัย',    href: 'safety-occ-health.html' },
      { key: 'safety-annual-plan',   label: 'แผนความปลอดภัยประจำปี',      href: 'safety-annual-plan.html' },
      { key: 'safety-mgmt-review',    label: 'การทบทวนของฝ่ายบริหาร',      href: 'safety-mgmt-review.html' },
      { key: 'safety-legal-comply',   label: 'ประเมินการปฏิบัติตามกฎหมาย', href: 'safety-legal-comply.html' },
      { key: 'safety-interested-party', label: 'ผู้มีส่วนได้ส่วนเสีย (§4.2)', href: 'safety-interested-party.html' },
      { key: 'safety-doc-control',   label: 'ทะเบียนควบคุมเอกสาร (§7.5)', href: 'safety-doc-control.html' },
      { key: 'safety-participation', label: 'การมีส่วนร่วมของพนักงาน (§5.4)', href: 'safety-participation.html' },
      { key: 'safety-improvement',  label: 'การปรับปรุงอย่างต่อเนื่อง (§10.3)', href: 'safety-improvement.html' },
      { key: 'safety-comm-plan',    label: 'แผนการสื่อสารความปลอดภัย (§7.4)', href: 'safety-comm-plan.html' },
      { key: 'safety-lessons',      label: 'บทเรียนที่ได้รับ (Lessons Learned)', href: 'safety-lessons.html' },
      { key: 'safety-context',      label: 'บริบทและประเด็น (§4.1)',      href: 'safety-context.html' },
      { key: 'safety-objectives',    label: 'วัตถุประสงค์และเป้าหมาย (§6.2)', href: 'safety-objectives.html' },
      { key: 'safety-hazard-register', label: 'ทะเบียนอันตราย (§6.1.2)',      href: 'safety-hazard-register.html' },
      { key: 'safety-op-controls',    label: 'การควบคุมการปฏิบัติงาน (§8.1)', href: 'safety-op-controls.html' },
      { key: 'safety-monitor-prog',   label: 'แผนติดตามผลการดำเนินงาน (§9.1)', href: 'safety-monitor-prog.html' },
      { key: 'safety-campaigns',     label: 'แคมเปญรณรงค์ความปลอดภัย (§7.3)', href: 'safety-campaigns.html' },
      { key: 'safety-rules',         label: 'ทะเบียนกฎความปลอดภัย (Golden Rules)', href: 'safety-rules.html' },
      { key: 'safety-talks',         label: 'Safety Talk / Tool Box Talk',    href: 'safety-talks.html' },
      { key: 'machine-check',        label: 'ตรวจสอบก่อนใช้งานเครื่องจักร',  href: 'safety-machine-check.html' },
      { key: 'bbs-observation',      label: 'BBS สังเกตพฤติกรรมความปลอดภัย', href: 'safety-bbs.html' },
      { key: 'safety-events',        label: 'กิจกรรมความปลอดภัย / Safety Events', href: 'safety-events.html' },
      { key: 'env-measure',          label: 'ตรวจวัดสภาพแวดล้อมการทำงาน',  href: 'safety-env-measure.html' },
      { key: 'safety-reports',       label: 'รายงานความปลอดภัย',         href: 'safety-reports.html' },
      { key: 'safety-analytics',     label: 'สถิติและวิเคราะห์',          href: 'safety-analytics.html' },
      { key: 'safety-kpi',           label: 'เป้าหมาย KPI',               href: 'safety-kpi.html' },
      { key: 'safety-budget',        label: 'งบประมาณความปลอดภัย',       href: 'safety-budget.html' },
      { key: 'safety-recognition',   label: 'รางวัลความปลอดภัย',          href: 'safety-recognition.html' },
      { key: 'safety-compensation',  label: 'กองทุนเงินทดแทน',            href: 'safety-compensation.html' },
      { key: 'safety-statutory',     label: 'ทะเบียนเครื่องจักรตาม กม.',  href: 'safety-statutory.html' },
      { key: 'safety-gov-report',    label: 'ทะเบียนรายงานต่อราชการ',     href: 'safety-gov-report.html' },
      { key: 'safety-aid-station',   label: 'ทะเบียนสถานีปฐมพยาบาล',     href: 'safety-aid-station.html' },
      { key: 'safety-action-plan',   label: 'แผนปฏิบัติการประจำปี',       href: 'safety-action-plan.html' },
      { key: 'legal-compliance',     label: 'กฎหมายความปลอดภัย',         href: 'safety-legal.html' },
      { key: 'safety-exec-dashboard',label: 'สรุปผู้บริหาร (Exec Dashboard)',href: 'safety-exec-dashboard.html' },
    ]},
    { groupKey: 'esg', icon: '🌿', label: 'ESG', items: [
      { key: 'esg-dashboard',  label: '📊 ESG Dashboard',    href: 'esg-dashboard.html' },
      { key: 'esg-data',       label: '📝 บันทึกข้อมูล ESG', href: 'esg-data.html' },
      { key: 'esg-monitoring', label: '📋 แบบฟอร์มตรวจสอบ',  href: 'esg-monitoring.html' },
      { key: 'esg-environment', label: '🌿 Module E — สิ่งแวดล้อม', href: 'esg-environment.html' },
      { key: 'esg-social',      label: '🤝 Module S — สังคม',        href: 'esg-social.html' },
      { key: 'esg-governance',  label: '🏛️ Module G — Governance',   href: 'esg-governance.html' },
    ]},
  ],
  kpo: [
    { groupKey: 'safety-home', icon: '🛡', label: 'ภาพรวม', items: [
      { key: 'safety-dashboard',      label: 'ภาพรวมความปลอดภัย',           href: 'safety.html' },
      { key: 'kpo-dashboard',         label: '📊 Dashboard 12 หน้าที่ คปอ',  href: 'safety-kpo-dashboard.html' },
      { key: 'kpo-policy',            label: '📜 Module 01 นโยบายความปลอดภัย',  href: 'safety-kpo-policy.html' },
      { key: 'kpo-prevention',        label: '🛡 Module 02 ป้องกันอุบัติเหตุ',   href: 'safety-kpo-prevention.html' },
      { key: 'kpo-improvement',       label: '🌿 Module 03 เสนอแนะปรับปรุง',     href: 'safety-kpo-improvement.html' },
      { key: 'kpo-campaign',          label: '🗣 Module 04 ส่งเสริมกิจกรรม',     href: 'safety-kpo-campaign.html' },
      { key: 'kpo-rules',             label: '📋 Module 05 กฎระเบียบและเอกสาร',  href: 'safety-kpo-rules.html' },
      { key: 'kpo-inspection',        label: '🔍 Module 06 สำรวจ & สถิติ',       href: 'safety-kpo-inspection.html' },
      { key: 'kpo-training',          label: '📚 Module 07 แผนฝึกอบรม',          href: 'safety-kpo-training.html' },
      { key: 'kpo-report-channel',    label: '📢 Module 08 ระบบรายงานไม่ปลอดภัย', href: 'safety-kpo-report-channel.html' },
      { key: 'kpo-action',            label: '📌 Module 09 ติดตามผลดำเนินงาน',   href: 'safety-kpo-action.html' },
      { key: 'kpo-annual-report',     label: '📊 Module 10 รายงานผลประจำปี',     href: 'safety-kpo-annual-report.html' },
      { key: 'kpo-eval',              label: '✅ Module 11 ประเมินผลดำเนินงาน',   href: 'safety-kpo-eval.html' },
      { key: 'kpo-assignment',        label: '🔖 Module 12 งานที่ได้รับมอบหมาย', href: 'safety-kpo-assignment.html' },
      { key: 'safety-exec-dashboard', label: 'สรุปผู้บริหาร (Exec Dashboard)',   href: 'safety-exec-dashboard.html' },
    ]},
    { groupKey: 'safety-committee', icon: '👥', label: 'คปอ.', items: [
      { key: 'committee',          label: 'กรรมการ คปอ.',               href: 'safety-committee.html' },
      { key: 'safety-meeting',     label: 'ประชุม คปอ.',                 href: 'safety-meeting.html' },
      { key: 'safety-action-plan', label: 'แผนปฏิบัติการประจำปี',       href: 'safety-action-plan.html' },
      { key: 'safety-kpi',         label: 'เป้าหมาย KPI',               href: 'safety-kpi.html' },
      { key: 'safety-campaigns',   label: 'แคมเปญรณรงค์ความปลอดภัย',   href: 'safety-campaigns.html' },
      { key: 'safety-events',      label: 'กิจกรรมความปลอดภัย',          href: 'safety-events.html' },
    ]},
    { groupKey: 'safety-incident', icon: '⚠️', label: 'อุบัติเหตุ', items: [
      { key: 'incident-list',        label: 'รายการอุบัติเหตุ',           href: 'safety-incident.html' },
      { key: 'near-miss',            label: 'Near Miss / Unsafe Report',   href: 'safety-near-miss.html' },
      { key: 'safety-observation',   label: 'Safety Observation (BBS)',    href: 'safety-observation.html' },
      { key: 'safety-violation',     label: 'บันทึกการฝ่าฝืนกฎ',          href: 'safety-violation.html' },
      { key: 'safety-investigation', label: 'สอบสวนอุบัติเหตุ (RCA)',      href: 'safety-investigation.html' },
      { key: 'safety-alert',         label: 'แจ้งเตือนความปลอดภัยด่วน',   href: 'safety-alert.html' },
      { key: 'safety-bulletin',      label: 'กระดานประกาศความปลอดภัย',    href: 'safety-bulletin.html' },
    ]},
    { groupKey: 'safety-ops', icon: '🔍', label: 'ตรวจสอบ', items: [
      { key: 'safety-inspection',  label: 'ตรวจสอบความปลอดภัย',           href: 'safety-inspection.html' },
      { key: 'risk-assessment',    label: 'ประเมินความเสี่ยง (HIRA)',       href: 'safety-risk.html' },
      { key: 'capa',               label: 'CAPA Management',               href: 'safety-capa.html' },
      { key: 'safety-ptw',         label: 'ใบอนุญาตทำงาน (PTW)',          href: 'safety-ptw.html' },
      { key: 'safety-moc',         label: 'จัดการการเปลี่ยนแปลง (MoC)',   href: 'safety-moc.html' },
      { key: 'safety-audit',       label: 'ตรวจสอบภายใน (Audit)',         href: 'safety-audit.html' },
      { key: 'safety-5s',          label: 'ตรวจสอบ 5ส (5S)',              href: 'safety-5s.html' },
      { key: 'safety-walk',        label: 'Safety Walk / ตรวจตรา',         href: 'safety-walk.html' },
      { key: 'machine-check',      label: 'ตรวจสอบก่อนใช้งานเครื่องจักร', href: 'safety-machine-check.html' },
      { key: 'safety-loto',        label: 'Lockout/Tagout (LOTO)',         href: 'safety-loto.html' },
      { key: 'safety-work-height', label: 'งานบนที่สูง (WAH)',             href: 'safety-work-height.html' },
      { key: 'safety-cse',         label: 'พื้นที่อับอากาศ (CSE)',          href: 'safety-cse.html' },
      { key: 'safety-hot-work',    label: 'งานร้อน (Hot Work)',             href: 'safety-hot-work.html' },
      { key: 'safety-electrical',  label: 'ตรวจสอบระบบไฟฟ้า',             href: 'safety-electrical.html' },
      { key: 'safety-vehicle',     label: 'ตรวจสอบรถ/รถยก',               href: 'safety-vehicle.html' },
      { key: 'safety-lifting',     label: 'อุปกรณ์ยก (Lifting)',           href: 'safety-lifting.html' },
      { key: 'safety-fire-eq',     label: 'อุปกรณ์ดับเพลิง',               href: 'safety-fire-eq.html' },
      { key: 'safety-sign',        label: 'ป้ายความปลอดภัย',               href: 'safety-sign.html' },
    ]},
    { groupKey: 'safety-training', icon: '📚', label: 'ฝึกอบรม', items: [
      { key: 'training',          label: 'ฝึกอบรมความปลอดภัย',           href: 'safety-training.html' },
      { key: 'safety-induction',  label: 'ปฐมนิเทศความปลอดภัย',          href: 'safety-induction.html' },
      { key: 'emergency',         label: 'ซ้อมแผนฉุกเฉิน',               href: 'safety-emergency.html' },
      { key: 'safety-talk',       label: 'Safety Talk / Toolbox',         href: 'safety-talk.html' },
      { key: 'safety-health',     label: 'ตรวจสุขภาพอาชีวอนามัย',        href: 'safety-health.html' },
      { key: 'safety-jsa',        label: 'Job Safety Analysis (JSA)',     href: 'safety-jsa.html' },
      { key: 'safety-ppe',        label: 'จ่าย PPE',                      href: 'safety-ppe.html' },
      { key: 'safety-ppe-stock',  label: 'คลัง PPE',                      href: 'safety-ppe-stock.html' },
      { key: 'safety-passport',   label: 'Safety Passport รายบุคคล',     href: 'safety-passport.html' },
      { key: 'training-matrix',   label: 'Training Matrix / Compliance',  href: 'safety-training-matrix.html' },
    ]},
    { groupKey: 'safety-chemical', icon: '⚗️', label: 'สารเคมี/สิ่งแวดล้อม', items: [
      { key: 'safety-chemical', label: 'ทะเบียนสารเคมีอันตราย',           href: 'safety-chemical.html' },
      { key: 'safety-spill',    label: 'รั่วไหลสารเคมี',                   href: 'safety-spill.html' },
      { key: 'safety-noise',    label: 'ตรวจวัดเสียง/สั่นสะเทือน',        href: 'safety-noise.html' },
      { key: 'safety-lux',      label: 'ตรวจวัดแสงสว่าง (Lux)',            href: 'safety-lux.html' },
      { key: 'safety-env',      label: 'ตรวจวัดสภาพแวดล้อม',              href: 'safety-env.html' },
      { key: 'env-measure',     label: 'ตรวจวัดสภาพแวดล้อมการทำงาน',      href: 'safety-env-measure.html' },
      { key: 'safety-waste',    label: 'การจัดการของเสีย',                 href: 'safety-waste.html' },
      { key: 'safety-gas',      label: 'ทะเบียนถังแก๊ส',                  href: 'safety-gas.html' },
    ]},
    { groupKey: 'safety-report', icon: '📊', label: 'รายงาน', items: [
      { key: 'safety-stats',          label: 'Man-Hours & อัตราอุบัติเหตุ',  href: 'safety-stats.html' },
      { key: 'safety-analytics',      label: 'สถิติและวิเคราะห์',            href: 'safety-analytics.html' },
      { key: 'safety-scorecard',      label: 'บัตรคะแนนความปลอดภัย',        href: 'safety-scorecard.html' },
      { key: 'safety-reports',        label: 'รายงานความปลอดภัย',            href: 'safety-reports.html' },
      { key: 'safety-daily',          label: 'รายงานประจำวัน',               href: 'safety-daily.html' },
      { key: 'safety-annual-plan',    label: 'แผนความปลอดภัยประจำปี',        href: 'safety-annual-plan.html' },
      { key: 'safety-project',        label: 'โครงการปรับปรุงความปลอดภัย',  href: 'safety-project.html' },
      { key: 'safety-budget',         label: 'งบประมาณความปลอดภัย',          href: 'safety-budget.html' },
      { key: 'safety-occ-health',     label: 'เฝ้าระวังโรคอาชีวอนามัย',      href: 'safety-occ-health.html' },
      { key: 'safety-contractor-eval',label: 'ประเมินผู้รับเหมา',             href: 'safety-contractor-eval.html' },
      { key: 'legal-compliance',      label: 'กฎหมายความปลอดภัย',            href: 'safety-legal.html' },
      { key: 'safety-rules',          label: 'ทะเบียนกฎความปลอดภัย',         href: 'safety-rules.html' },
      { key: 'safety-culture',        label: 'แบบสำรวจวัฒนธรรม',            href: 'safety-culture.html' },
      { key: 'safety-recognition',    label: 'รางวัลความปลอดภัย',            href: 'safety-recognition.html' },
      { key: 'safety-compensation',   label: 'กองทุนเงินทดแทน',              href: 'safety-compensation.html' },
      { key: 'safety-statutory',      label: 'ทะเบียนเครื่องจักรตาม กม.',   href: 'safety-statutory.html' },
      { key: 'safety-gov-report',     label: 'ทะเบียนรายงานต่อราชการ',      href: 'safety-gov-report.html' },
      { key: 'safety-aid-station',    label: 'ทะเบียนสถานีปฐมพยาบาล',       href: 'safety-aid-station.html' },
      { key: 'safety-lessons',        label: 'บทเรียนที่ได้รับ',              href: 'safety-lessons.html' },
    ]},
    { groupKey: 'iso-system', icon: '⚖', label: 'ISO 45001', items: [
      { key: 'safety-context',          label: 'บริบทและประเด็น (§4.1)',              href: 'safety-context.html' },
      { key: 'safety-interested-party', label: 'ผู้มีส่วนได้ส่วนเสีย (§4.2)',         href: 'safety-interested-party.html' },
      { key: 'safety-participation',    label: 'การมีส่วนร่วมของพนักงาน (§5.4)',       href: 'safety-participation.html' },
      { key: 'safety-objectives',       label: 'วัตถุประสงค์และเป้าหมาย (§6.2)',       href: 'safety-objectives.html' },
      { key: 'safety-hazard-register',  label: 'ทะเบียนอันตราย (§6.1.2)',              href: 'safety-hazard-register.html' },
      { key: 'safety-comm-plan',        label: 'แผนการสื่อสารความปลอดภัย (§7.4)',     href: 'safety-comm-plan.html' },
      { key: 'safety-doc-control',      label: 'ทะเบียนควบคุมเอกสาร (§7.5)',          href: 'safety-doc-control.html' },
      { key: 'safety-op-controls',      label: 'การควบคุมการปฏิบัติงาน (§8.1)',       href: 'safety-op-controls.html' },
      { key: 'safety-monitor-prog',     label: 'แผนติดตามผลการดำเนินงาน (§9.1)',      href: 'safety-monitor-prog.html' },
      { key: 'safety-improvement',      label: 'การปรับปรุงอย่างต่อเนื่อง (§10.3)',   href: 'safety-improvement.html' },
      { key: 'safety-mgmt-review',      label: 'การทบทวนของฝ่ายบริหาร',               href: 'safety-mgmt-review.html' },
      { key: 'safety-legal-comply',     label: 'ประเมินการปฏิบัติตามกฎหมาย',          href: 'safety-legal-comply.html' },
    ]},
  ],
  manager: [
    { groupKey: 'overview', icon: '📊', label: 'ภาพรวม', items: [
      { key: 'overview',   label: 'ภาพรวมทุกแผนก',                   href: 'dashboard-manager.html#overview' },
    ]},
    { groupKey: 'orders', icon: '📋', label: 'ออเดอร์', items: [
      { key: 'orders',     label: 'ออเดอร์ทั้งหมด (ดูอย่างเดียว)',   href: 'dashboard-manager.html#orders' },
    ]},
    { groupKey: 'finance', icon: '💰', label: 'การเงิน', items: [
      { key: 'finance',    label: 'รายงานการเงิน (ดูอย่างเดียว)',     href: 'dashboard-manager.html#finance' },
    ]},
    { groupKey: 'shipping', icon: '🚚', label: 'ส่งออก', items: [
      { key: 'shipping',   label: 'ยอดส่งออกประจำเดือน',              href: 'dashboard-export-trend.html' },
    ]},
    { groupKey: 'damage', icon: '🧱', label: 'รายงาน คปอ', items: [
      { key: 'damage-dashboard', label: 'แดชบอร์ดรายงาน คปอ (ดูอย่างเดียว)', href: 'damage-reports.html' },
      { key: 'damage-plan',      label: '📅 แผนงาน คปอ ประจำปี',              href: 'damage-plan.html' },
      { key: 'kpo-dashboard',    label: '📊 Dashboard 12 หน้าที่ คปอ',        href: 'safety-kpo-dashboard.html' },
      { key: 'kpo-inspection',   label: '🔍 Module 06 สำรวจ & สถิติ',          href: 'safety-kpo-inspection.html' },
      { key: 'kpo-training',    label: '📚 Module 07 แผนฝึกอบรม',              href: 'safety-kpo-training.html' },
      { key: 'kpo-action',          label: '📌 Module 09 ติดตามผลดำเนินงาน',  href: 'safety-kpo-action.html' },
      { key: 'kpo-prevention',      label: '🛡 Module 02 ป้องกันอุบัติเหตุ',   href: 'safety-kpo-prevention.html' },
      { key: 'kpo-report-channel',  label: '📢 Module 08 ระบบรายงานไม่ปลอดภัย',href: 'safety-kpo-report-channel.html' },
      { key: 'kpo-campaign',        label: '🗣 Module 04 ส่งเสริมกิจกรรม',         href: 'safety-kpo-campaign.html' },
      { key: 'kpo-rules',           label: '📋 Module 05 กฎระเบียบและเอกสาร',      href: 'safety-kpo-rules.html' },
      { key: 'kpo-improvement',     label: '🌿 Module 03 เสนอแนะปรับปรุง',          href: 'safety-kpo-improvement.html' },
      { key: 'kpo-policy',         label: '📜 Module 01 นโยบายความปลอดภัย',         href: 'safety-kpo-policy.html' },
      { key: 'kpo-assignment',     label: '🔖 Module 12 งานที่ได้รับมอบหมาย',       href: 'safety-kpo-assignment.html' },
      { key: 'kpo-eval',           label: '✅ Module 11 ประเมินผลดำเนินงาน',         href: 'safety-kpo-eval.html' },
      { key: 'kpo-annual-report',  label: '📊 Module 10 รายงานผลประจำปี',           href: 'safety-kpo-annual-report.html' },
    ]},
    { groupKey: 'freight', icon: '🚚', label: 'ค่าขนส่ง', items: [
      { key: 'freight-dashboard',    label: '📊 แดชบอร์ดค่าขนส่ง (ดูอย่างเดียว)', href: 'freight-dashboard.html' },
      { key: 'freight-calculations', label: '📋 ประวัติการคำนวณค่าขนส่ง',          href: 'freight-calculations.html' },
      { key: 'picklist-dimension',   label: '📐 Picklist Dimension',               href: 'https://picklist-dimension.web.app/', target: '_blank' },
    ]},
    { groupKey: 'control-tower', icon: '📡', label: 'Control Tower', items: [
      { key: 'control-tower', label: '📡 Warehouse Control Tower', href: 'warehouse-control-tower.html' },
    ]},
    { groupKey: 'safety-home', icon: '🛡', label: 'ความปลอดภัย', items: [
      { key: 'safety-dashboard', label: 'KPO Safety Dashboard', href: 'safety.html' },
    ]},
    { groupKey: 'esg', icon: '🌿', label: 'ESG', items: [
      { key: 'esg-dashboard',  label: '📊 ESG Dashboard',   href: 'esg-dashboard.html' },
      { key: 'esg-monitoring',  label: '📋 แบบฟอร์มตรวจสอบ',  href: 'esg-monitoring.html' },
      { key: 'esg-environment', label: '🌿 Module E — สิ่งแวดล้อม', href: 'esg-environment.html' },
      { key: 'esg-social',      label: '🤝 Module S — สังคม',        href: 'esg-social.html' },
      { key: 'esg-governance',  label: '🏛️ Module G — Governance',   href: 'esg-governance.html' },
    ]},
  ],
};

// ----- รับคืนสินค้า (returns.html): แทรกเป็นกลุ่มที่ 2 ของบทบาทที่เกี่ยวข้อง -----
for (const role of ['admin', 'warehouse', 'sales', 'accounting', 'manager']) {
  NAV[role].splice(1, 0, { groupKey: 'returns', icon: '↩️', label: 'รีเทิร์น', items: [
    { key: 'returns', label: 'ระบบรับสินค้ารีเทิร์น', href: 'returns.html' },
  ] });
}

// ----- SOP Management (sop.html):ทุกบทบาทเห็นเมนู SOP — สิทธิ์ละเอียดกำหนดในหน้า "สิทธิ์ SOP" -----
const SOP_ITEMS = [
  { key: 'sop-dashboard', label: 'Dashboard SOP',        href: 'sop.html#/dashboard' },
  { key: 'sop-list',      label: 'ทะเบียน SOP',          href: 'sop.html#/sops' },
  { key: 'sop-tasks',     label: 'งานที่รอฉันดำเนินการ', href: 'sop.html#/tasks' },
  { key: 'sop-new',       label: 'สร้าง SOP ใหม่',       href: 'sop.html#/new' },
  { key: 'sop-activity',  label: 'ประวัติการดำเนินการ',  href: 'sop.html#/activity' },
];
for (const role of Object.keys(NAV)) {
  NAV[role].push({ groupKey: 'sop', icon: '📘', label: 'SOP', items: role !== 'admin' ? SOP_ITEMS : [...SOP_ITEMS,
    { key: 'sop-members',  label: 'สิทธิ์ SOP',  href: 'sop.html#/admin/members' },
    { key: 'sop-depts',    label: 'แผนก SOP',   href: 'sop.html#/admin/departments' },
    { key: 'sop-settings', label: 'ตั้งค่า SOP', href: 'sop.html#/admin/settings' },
  ] });
}

// ไอคอนเส้น (line icon) แบบ Lucide — ใช้แทน emoji ในแถบเมนู เพื่อให้หน้าตาเหมือนกันทุกเครื่องและดูทันสมัย
// key = groupKey ของ NAV; ใช้ stroke=currentColor เลยเปลี่ยนสีตามธีมได้
const ICON_PATHS = {
  'gs-import': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  manifest: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  receive: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  stock: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  'picking-mgmt': '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  pipeline: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  damage: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  freight: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  orders: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  purchase: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  team: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  reports: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  goto: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  'control-tower': '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.2 19.1 19.1"/>',
  docs: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  money: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  overview: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
  finance: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  brand: '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
  'safety-home':      '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  'safety-incident':  '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  'safety-ops':       '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  'safety-committee': '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'safety-training':  '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  'safety-report':    '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  'safety-chemical':  '<path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18"/>',
  esg: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  fallback: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/>',
};
ICON_PATHS.shipping = ICON_PATHS.freight;
ICON_PATHS.returns = '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>';
ICON_PATHS.sop = '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h8"/><path d="M8 11h6"/>';
ICON_PATHS.home = '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>';
ICON_PATHS['iso-system'] = '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21H17"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>';

const HOME_HREF = {
  warehouse:      'dashboard-warehouse.html',
  admin:          'dashboard-admin.html',
  sales:          'dashboard-sales.html',
  accounting:     'dashboard-accounting.html',
  manager:        'dashboard-manager.html',
  safety_officer: 'safety.html',
  kpo:            'safety-kpo-dashboard.html',
};
function navIcon(key, size = 24) {
  const p = ICON_PATHS[key] || ICON_PATHS.fallback;
  return `<svg class="nav-svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}
// ตัด emoji นำหน้าข้อความเมนูย่อยออก ให้เหมือนเมนูแบบมินิมอล (ไอคอนอยู่ที่ระดับกลุ่มแล้ว)
const stripLeadingEmoji = (s) => String(s)
  .replace(/^[\p{Extended_Pictographic}️‍\s]+/u, '')
  .replace(/^Module\s+\d+\s*/i, '');

const PAGE_DEPARTMENT = {
  "dashboard-sales.html":       "sales",
  "dashboard-warehouse.html":   "warehouse",
  "dashboard-accounting.html":  "accounting",
  "dashboard-admin.html":       "admin",
  "dashboard-manager.html":     "manager",
  "damage-plan.html":           "warehouse",
  "safety-kpo-dashboard.html":   "safety_officer",
  "safety-kpo-inspection.html": "safety_officer",
  "safety-kpo-training.html":  "safety_officer",
  "safety-kpo-action.html":          "safety_officer",
  "safety-kpo-prevention.html":      "safety_officer",
  "safety-kpo-report-channel.html":  "safety_officer",
  "safety-kpo-campaign.html":        "safety_officer",
  "safety-kpo-rules.html":           "safety_officer",
  "safety-kpo-improvement.html":     "safety_officer",
  "safety-kpo-policy.html":          "safety_officer",
  "safety-kpo-assignment.html":      "safety_officer",
  "safety-kpo-eval.html":            "safety_officer",
  "safety-kpo-annual-report.html":   "safety_officer",
  "safety.html":                "safety_officer",
  "safety-incident.html":       "safety_officer",
  "safety-near-miss.html":      "safety_officer",
  "safety-inspection.html":     "safety_officer",
  "safety-risk.html":           "safety_officer",
  "safety-capa.html":           "safety_officer",
  "safety-committee.html":      "safety_officer",
  "safety-meeting.html":        "safety_officer",
  "safety-training.html":       "safety_officer",
  "safety-equipment.html":      "safety_officer",
  "safety-emergency.html":      "safety_officer",
  "safety-reports.html":        "safety_officer",
  "safety-legal.html":          "safety_officer",
  "safety-ptw.html":            "safety_officer",
  "safety-audit.html":          "safety_officer",
  "safety-induction.html":      "safety_officer",
  "safety-analytics.html":      "safety_officer",
  "safety-fire-eq.html":        "safety_officer",
  "safety-talk.html":           "safety_officer",
  "safety-chemical.html":       "safety_officer",
  "safety-investigation.html":  "safety_officer",
  "safety-observation.html":    "safety_officer",
  "safety-contractor.html":     "safety_officer",
  "safety-kpi.html":            "safety_officer",
  "safety-emergency-plan.html": "safety_officer",
  "safety-jsa.html":            "safety_officer",
  "safety-health.html":         "safety_officer",
  "safety-action-plan.html":    "safety_officer",
  "safety-env.html":            "safety_officer",
  "safety-waste.html":          "safety_officer",
  "safety-ppe.html":            "safety_officer",
  "safety-firstaid.html":       "safety_officer",
  "safety-violation.html":      "safety_officer",
  "safety-handover.html":       "safety_officer",
  "safety-suggestion.html":     "safety_officer",
  "safety-eq-loan.html":        "safety_officer",
  "safety-walk.html":           "safety_officer",
  "safety-budget.html":         "safety_officer",
  "safety-loto.html":           "safety_officer",
  "safety-work-height.html":    "safety_officer",
  "safety-cse.html":            "safety_officer",
  "safety-hot-work.html":       "safety_officer",
  "safety-vehicle.html":        "safety_officer",
  "safety-gas.html":            "safety_officer",
  "safety-lifting.html":        "safety_officer",
  "safety-5s.html":             "safety_officer",
  "safety-electrical.html":     "safety_officer",
  "safety-spill.html":          "safety_officer",
  "safety-ppe-stock.html":      "safety_officer",
  "safety-sign.html":           "safety_officer",
  "safety-culture.html":        "safety_officer",
  "safety-recognition.html":    "safety_officer",
  "safety-compensation.html":   "safety_officer",
  "safety-statutory.html":      "safety_officer",
  "safety-gov-report.html":     "safety_officer",
  "safety-aid-station.html":    "safety_officer",
  "safety-ergo.html":           "safety_officer",
  "safety-alert.html":          "safety_officer",
  "safety-noise.html":          "safety_officer",
  "safety-lux.html":            "safety_officer",
  "safety-exec-dashboard.html": "safety_officer",
  "safety-passport.html":       "safety_officer",
  "safety-moc.html":            "safety_officer",
  "safety-stats.html":          "safety_officer",
  "safety-training-matrix.html":"safety_officer",
  "safety-scorecard.html":      "safety_officer",
  "safety-bulletin.html":       "safety_officer",
  "safety-project.html":        "safety_officer",
  "safety-daily.html":          "safety_officer",
  "safety-contractor-eval.html":"safety_officer",
  "safety-occ-health.html":     "safety_officer",
  "safety-annual-plan.html":    "safety_officer",
  "safety-mgmt-review.html":    "safety_officer",
  "safety-legal-comply.html":      "safety_officer",
  "safety-interested-party.html":  "safety_officer",
  "safety-doc-control.html":       "safety_officer",
  "safety-participation.html":     "safety_officer",
  "safety-improvement.html":       "safety_officer",
  "safety-comm-plan.html":         "safety_officer",
  "safety-lessons.html":           "safety_officer",
  "safety-context.html":           "safety_officer",
  "safety-objectives.html":        "safety_officer",
  "safety-hazard-register.html":   "safety_officer",
  "safety-op-controls.html":       "safety_officer",
  "safety-monitor-prog.html":      "safety_officer",
  "safety-campaigns.html":         "safety_officer",
  "safety-rules.html":             "safety_officer",
  "safety-talks.html":             "safety_officer",
  "safety-machine-check.html":     "safety_officer",
  "safety-bbs.html":               "safety_officer",
  "safety-events.html":            "safety_officer",
  "safety-env-measure.html":       "safety_officer",
};

// ===================================================================
// ฟังก์ชันหลัก: สร้าง shell แบบ 2-panel
// ===================================================================
export function renderShell(profile, activeKey, title) {
  const currentPage = location.pathname.split('/').pop();
  const navKey = (profile.role === 'admin' && PAGE_DEPARTMENT[currentPage])
    ? PAGE_DEPARTMENT[currentPage]
    : profile.role;

  // ถ้า user มี kpo/safety_officer ใน roles แต่ primary role ไม่ใช่ ให้ merge KPO groups เข้า nav
  const userRoles = profile.roles || [profile.role];
  const hasSafetyRole = !['admin','kpo','safety_officer'].includes(navKey) &&
    userRoles.some(r => ['kpo','safety_officer'].includes(r));
  const safetyNavKey = userRoles.includes('kpo') ? 'kpo' : 'safety_officer';
  let groups = NAV[navKey] || [];
  if (hasSafetyRole && NAV[safetyNavKey]) {
    const existingKeys = new Set(groups.map(g => g.groupKey));

    // ถ้ามี damage group อยู่แล้ว → merge safety-home items เข้าใน damage แทนที่จะเพิ่ม group ใหม่
    const safetyHomeGroup = NAV[safetyNavKey].find(g => g.groupKey === 'safety-home');
    if (safetyHomeGroup && existingKeys.has('damage')) {
      const damageItemKeys = new Set(groups.find(g => g.groupKey === 'damage').items.map(i => i.key));
      const newItems = safetyHomeGroup.items.filter(i => !damageItemKeys.has(i.key));
      groups = groups.map(g =>
        g.groupKey === 'damage' ? { ...g, items: [...g.items, ...newItems] } : g
      );
      existingKeys.add('safety-home'); // ถือว่าจัดการแล้ว ไม่ต้องเพิ่มเป็น group ใหม่
    }

    // append safety groups ที่เหลือ ที่ยังไม่ซ้ำกับ groupKey ที่มีอยู่
    const extraGroups = NAV[safetyNavKey].filter(g => !existingKeys.has(g.groupKey));
    groups = [...groups, ...extraGroups];
  }

  // หา group ที่ activeKey อยู่ใน
  const activeGroup = groups.find(g => g.items.some(i => i.key === activeKey)) || groups[0];

  const isAdminViewing = profile.role === 'admin' && navKey !== 'admin';
  const homeHref = HOME_HREF[profile.role] || '#';

  // ---- CSS inline สำหรับ 2-panel ----
  const css = `
    *{box-sizing:border-box;margin:0;padding:0;}
    body{font-family:'Sarabun',sans-serif;background:#f0f2f8;overflow:hidden;}
    .erp-shell{display:flex;height:100dvh;width:100vw;overflow:hidden;}
    .nav-drawer{display:flex;background:#fff;} /* wraps primary+secondary — inline row on desktop, slide-in unit on mobile (see media query) */

    /* === Primary rail === */
    .nav-primary{
      width:70px;flex-shrink:0;
      background:linear-gradient(180deg,#1170f5 0%,#0a55d0 100%);
      display:flex;flex-direction:column;align-items:center;
      padding:0;overflow-y:auto;overflow-x:hidden;
      scrollbar-width:none;z-index:20;
    }
    .nav-primary::-webkit-scrollbar{display:none;}
    .nav-brand{padding:16px 0 6px;line-height:1;color:#fff;display:flex;}
    .nav-brand .nav-svg{width:30px;height:30px;}
    .nav-brand-label{font-size:0.6rem;color:rgba(255,255,255,0.8);text-align:center;padding:0 4px 12px;line-height:1.3;}
    .nav-group-btn{
      display:flex;flex-direction:column;align-items:center;gap:3px;
      width:56px;padding:9px 4px;border-radius:10px;
      text-decoration:none;cursor:pointer;border:none;background:none;
      transition:background .15s;margin-bottom:3px;color:#fff;
    }
    .nav-group-btn:hover{background:rgba(255,255,255,0.12);}
    .nav-group-btn.active{background:rgba(255,255,255,0.24);box-shadow:inset 0 0 0 1px rgba(255,255,255,0.18);}
    .nav-group-btn:focus-visible{outline:2px solid #fff;outline-offset:2px;}
    .nav-group-btn .g-icon{display:flex;line-height:1;}
    .nav-group-btn .g-icon .nav-svg{width:24px;height:24px;}
    .nav-group-btn .g-label{font-size:0.64rem;color:rgba(255,255,255,0.9);text-align:center;line-height:1.3;word-break:keep-all;}
    .nav-group-btn.active .g-label{color:#fff;font-weight:700;}
    .nav-logout{
      margin-top:auto;padding:12px 0 10px;width:100%;
      display:flex;flex-direction:column;align-items:center;gap:6px;
    }
    .nav-avatar{
      width:34px;height:34px;border-radius:50%;
      background:rgba(255,255,255,0.18);
      display:flex;align-items:center;justify-content:center;
      font-size:1rem;color:#fff;font-weight:700;
    }
    .nav-logout-btn{
      font-size:0.64rem;color:rgba(255,255,255,0.85);
      background:rgba(255,255,255,0.12);border:none;border-radius:6px;
      padding:5px 8px;cursor:pointer;width:52px;text-align:center;
    }
    .nav-logout-btn:hover{background:rgba(255,255,255,0.2);color:#fff;}
    .nav-home-btn{
      display:flex;align-items:center;justify-content:center;
      width:42px;height:42px;border-radius:10px;
      color:#fff;text-decoration:none;
      transition:background .15s;margin-bottom:4px;
    }
    .nav-home-btn:hover{background:rgba(255,255,255,0.2);}
    .nav-home-btn .nav-svg{width:22px;height:22px;}

    /* === Secondary panel === */
    .nav-secondary{
      width:196px;flex-shrink:0;
      background:#fff;
      border-right:1px solid #e0e3ef;
      display:flex;flex-direction:column;
      overflow-y:auto;overflow-x:hidden;
      scrollbar-width:thin;
    }
    .nav-sec-header{
      padding:16px 14px 4px;
      font-size:0.95rem;font-weight:700;color:#0f2a5c;
      letter-spacing:0.2px;display:flex;align-items:center;gap:8px;
    }
    .nav-sec-header .nav-svg{width:20px;height:20px;color:#1170f5;flex-shrink:0;}
    .nav-sec-role{
      padding:2px 14px 10px;
      font-size:0.72rem;color:#6b7280;
    }
    .nav-sec-items{padding:4px 8px;flex:1;}
    .nav-sec-item{
      display:block;padding:9px 12px;border-radius:8px;
      text-decoration:none;font-size:0.84rem;
      color:#444;margin-bottom:2px;
      transition:background .12s,color .12s;
      line-height:1.4;
    }
    .nav-sec-item:hover{background:#f0f3ff;color:#1a237e;}
    .nav-sec-item.active{
      background:rgba(26,115,232,0.1);
      color:#1a73e8;font-weight:700;
    }
    .nav-admin-badge{
      margin:8px 10px 4px;
      background:linear-gradient(135deg,#fff3cd,#ffe9a8);
      color:#7a5b00;font-size:0.72rem;padding:8px 10px;
      border-radius:10px;text-align:center;
    }
    .nav-admin-badge a{
      display:inline-block;margin-top:6px;
      background:#7a5b00;color:#fff;padding:4px 10px;
      border-radius:6px;text-decoration:none;font-size:0.7rem;font-weight:600;
    }

    /* === Main content === */
    .erp-main{flex:1;overflow-y:auto;overflow-x:hidden;background:#f0f2f8;}
    .erp-main-inner{padding:20px 24px;max-width:1400px;}
    .erp-main h1{font-size:1.3rem;font-weight:700;color:#1a237e;margin-bottom:16px;}

    /* Pass-through classes ที่ components ใช้ */
    .main{} /* alias */
    .card{background:#fff;border-radius:14px;padding:18px 20px;margin-bottom:16px;box-shadow:0 2px 8px rgba(60,80,160,0.07);}
    .btn{display:inline-flex;align-items:center;gap:5px;padding:8px 14px;border-radius:8px;border:none;cursor:pointer;font-size:0.85rem;font-family:inherit;transition:filter .15s;}
    .btn:hover{filter:brightness(1.08);}
    .btn-primary{background:#1a73e8;color:#fff;}
    .btn-success{background:#1a8a3a;color:#fff;}
    .btn-danger{background:#d23;color:#fff;}
    .btn-outline{background:#fff;border:1.5px solid #c5c8d6;color:#333;}
    .btn-warning{background:#f59e0b;color:#fff;}
    .badge{display:inline-block;padding:3px 8px;border-radius:20px;font-size:0.75rem;font-weight:600;}
    .badge-pending{background:#fff3cd;color:#7a5b00;}
    .badge-progress{background:#cce5ff;color:#004085;}
    .badge-done{background:#d4edda;color:#155724;}
    .badge-cancel{background:#f8d7da;color:#721c24;}
    table{width:100%;border-collapse:collapse;font-size:0.86rem;}
    th,td{padding:9px 12px;text-align:left;border-bottom:1px solid #eef0f6;}
    th{background:#f4f6ff;font-weight:600;color:#333;}
    tr:hover td{background:#fafbff;}
    input,select,textarea{font-family:inherit;}
    .msg{font-size:0.86rem;min-height:18px;padding:4px 0;}
    .msg.ok{color:#1a8a3a;}
    .msg.error{color:#c00;}
    .mono{font-family:monospace;}

    /* === Mobile topbar (hamburger + title) — hidden on desktop === */
    .mobile-topbar{
      display:none;align-items:center;gap:10px;
      height:52px;flex-shrink:0;padding:0 12px;
      background:#fff;border-bottom:1px solid #e0e3ef;
      position:sticky;top:0;z-index:15;
    }
    .hamburger-btn{
      width:38px;height:38px;flex-shrink:0;border:none;border-radius:9px;
      background:#f0f2f8;color:#1a237e;font-size:1.2rem;cursor:pointer;
      display:flex;align-items:center;justify-content:center;
    }
    .hamburger-btn:hover{background:#e5e8f5;}
    .mobile-topbar-title{
      font-size:0.98rem;font-weight:700;color:#1a237e;
      overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
    }
    .nav-backdrop{
      display:none;position:fixed;inset:0;background:rgba(15,20,40,0.45);z-index:29;
    }

    /* Mobile responsive — drawer takes over below 768px per the design spec's own breakpoint */
    @media(max-width:768px){
      .mobile-topbar{display:flex;}
      .erp-main h1{display:none;} /* shown in the mobile topbar instead, avoid duplicate title */
      .nav-drawer{
        position:fixed;top:0;left:0;height:100dvh;z-index:30;
        transform:translateX(-100%);transition:transform .22s ease;
      }
      .nav-drawer.open{transform:translateX(0);box-shadow:6px 0 24px rgba(0,0,0,0.18);}
      .nav-backdrop.open{display:block;}
      .nav-secondary{width:220px;}
    }
    @media(max-width:420px){
      .nav-primary{width:64px;}
      .nav-group-btn{width:52px;}
      .nav-secondary{width:190px;}
      .erp-main-inner{padding:14px 12px;}
    }
  `;

  // ---- สร้าง HTML ----
  const initGroupKey = activeGroup ? activeGroup.groupKey : (groups[0]?.groupKey || '');
  const userName = (profile.name || profile.email || '?');
  const userInitial = userName.charAt(0).toUpperCase();

  document.body.innerHTML = `
    <style>${css}</style>
    <div class="erp-shell">

      <div class="nav-backdrop" id="nav-backdrop"></div>

      <!-- Nav drawer: primary rail + secondary panel together — inline on desktop, slide-in on mobile -->
      <div class="nav-drawer" id="nav-drawer">
        <!-- Primary rail -->
        <nav class="nav-primary">
          <div class="nav-brand">${navIcon('brand', 30)}</div>
          <div class="nav-brand-label">Web<br>ERP</div>
          <a href="${homeHref}" class="nav-home-btn" title="หน้าหลัก">${navIcon('home', 22)}</a>
          <div id="nav-primary-items" style="display:flex;flex-direction:column;align-items:center;width:100%;padding:0 7px;gap:2px;">
            ${groups.map(g => `
              <button class="nav-group-btn ${g.groupKey === initGroupKey ? 'active' : ''}"
                data-gkey="${g.groupKey}"
                title="${g.label}">
                <span class="g-icon">${navIcon(g.groupKey)}</span>
                <span class="g-label">${g.label}</span>
              </button>
            `).join('')}
          </div>
          <div class="nav-logout">
            <div class="nav-avatar">${userInitial}</div>
            <button class="nav-logout-btn" id="btn-logout">ออกจาก<br>ระบบ</button>
          </div>
        </nav>

        <!-- Secondary panel -->
        <aside class="nav-secondary" id="nav-secondary">
          <!-- filled by JS below -->
        </aside>
      </div>

      <!-- Main -->
      <div class="erp-main">
        <div class="mobile-topbar">
          <button class="hamburger-btn" id="btn-hamburger" aria-label="เปิดเมนู">☰</button>
          <div class="mobile-topbar-title">${title}</div>
        </div>
        <div class="erp-main-inner">
          <h1>${title}</h1>
          <div id="main-content"></div>
        </div>
      </div>

    </div>
  `;

  // ---- render secondary panel ----
  function renderSecondary(group) {
    if (!group) return;
    const sec = document.getElementById('nav-secondary');
    sec.innerHTML = `
      <div class="nav-sec-header">${navIcon(group.groupKey, 20)}<span>${group.label}</span></div>
      <div class="nav-sec-role">${ROLE_LABEL[profile.role] || profile.role}</div>
      <div class="nav-sec-items">
        ${group.items.map(item => `
          <a href="${item.href}"
             class="nav-sec-item ${item.key === activeKey ? 'active' : ''}"
             ${item.target ? `target="${item.target}" rel="noopener noreferrer"` : ''}>
            ${stripLeadingEmoji(item.label)}
          </a>
        `).join('')}
      </div>
    `;
  }

  // ---- wire up primary buttons ----
  document.querySelectorAll('.nav-group-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const gkey = btn.dataset.gkey;
      const group = groups.find(g => g.groupKey === gkey);
      // update active highlight
      document.querySelectorAll('.nav-group-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderSecondary(group);
    });
  });

  // ---- render initial secondary ----
  renderSecondary(activeGroup || groups[0]);

  // ---- logout ----
  document.getElementById('btn-logout').addEventListener('click', async () => {
    await logout();
    location.href = 'login.html';
  });

  // ---- mobile hamburger drawer ----
  const drawer = document.getElementById('nav-drawer');
  const backdrop = document.getElementById('nav-backdrop');
  const openDrawer = () => { drawer.classList.add('open'); backdrop.classList.add('open'); document.body.style.overflow = 'hidden'; };
  const closeDrawer = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); document.body.style.overflow = ''; };
  document.getElementById('btn-hamburger').addEventListener('click', openDrawer);
  backdrop.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

  return document.getElementById('main-content');
}

// ===================================================================
// Floating Action Button — mobile-only (hidden on desktop via CSS),
// opt-in per page: call renderFAB([{icon,label,href}, ...]) from a page
// that wants a quick-add shortcut (e.g. the damage-reports dashboard).
// Not baked into renderShell() itself since it's a per-feature action,
// not something every department's page needs.
// ===================================================================
export function renderFAB(items) {
  if (!items || !items.length) return;
  if (document.getElementById('fab-root')) return; // avoid duplicates if called twice

  const style = document.createElement('style');
  style.textContent = `
    .fab-root{display:none;}
    @media(max-width:768px){
      .fab-root{display:block;position:fixed;right:18px;bottom:22px;z-index:40;}
      .fab-main{
        width:56px;height:56px;border-radius:50%;border:none;
        background:linear-gradient(135deg,#2e6cf6,#1a73e8);color:#fff;font-size:1.6rem;
        box-shadow:0 6px 18px rgba(26,115,232,0.45);cursor:pointer;
        display:flex;align-items:center;justify-content:center;
        transition:transform .18s ease;
      }
      .fab-root.open .fab-main{transform:rotate(45deg);}
      .fab-menu{
        position:absolute;right:0;bottom:68px;display:flex;flex-direction:column;
        align-items:flex-end;gap:10px;opacity:0;pointer-events:none;transform:translateY(8px);
        transition:opacity .16s ease,transform .16s ease;
      }
      .fab-root.open .fab-menu{opacity:1;pointer-events:auto;transform:translateY(0);}
      .fab-item{
        display:flex;align-items:center;gap:10px;text-decoration:none;
        background:#fff;color:#1a237e;font-size:0.84rem;font-weight:600;
        padding:9px 14px 9px 9px;border-radius:26px;box-shadow:0 4px 14px rgba(20,30,60,0.18);
        white-space:nowrap;
      }
      .fab-item .fi{
        width:32px;height:32px;border-radius:50%;background:#eaf1ff;
        display:flex;align-items:center;justify-content:center;font-size:1rem;flex-shrink:0;
      }
      .fab-backdrop{display:none;position:fixed;inset:0;z-index:39;}
      .fab-root.open .fab-backdrop{display:block;}
    }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'fab-root';
  root.id = 'fab-root';
  root.innerHTML = `
    <div class="fab-backdrop"></div>
    <div class="fab-menu">
      ${items.map((it) => `<a class="fab-item" href="${it.href}"><span class="fi">${it.icon}</span>${it.label}</a>`).join("")}
    </div>
    <button class="fab-main" id="fab-main" aria-label="เพิ่ม">＋</button>
  `;
  document.body.appendChild(root);

  const toggle = () => root.classList.toggle('open');
  document.getElementById('fab-main').addEventListener('click', toggle);
  root.querySelector('.fab-backdrop').addEventListener('click', toggle);
}

// ===================================================================
// Notification bell — opt-in per page, same pattern as renderFAB.
// items: [{ tone:'critical'|'warning'|'overdue'|'success', icon, title, desc, href }]
// This is a load-time snapshot (computed once when the calling page loads
// its data), not a live listener — matches the rest of the app, which has
// no real-time updates anywhere else either.
// ===================================================================
export function renderNotifications(items) {
  if (document.getElementById('notif-root')) return;
  items = items || [];

  const style = document.createElement('style');
  style.textContent = `
    .notif-root{position:fixed;top:10px;right:16px;z-index:41;}
    .notif-bell{
      width:38px;height:38px;border-radius:50%;border:none;background:#fff;
      box-shadow:0 2px 10px rgba(20,30,60,0.12);cursor:pointer;font-size:1.1rem;
      display:flex;align-items:center;justify-content:center;position:relative;
    }
    .notif-badge{
      position:absolute;top:-2px;right:-2px;background:#c62828;color:#fff;
      font-size:0.62rem;font-weight:700;min-width:16px;height:16px;border-radius:9px;
      display:flex;align-items:center;justify-content:center;padding:0 3px;
    }
    .notif-panel{
      display:none;position:absolute;top:46px;right:0;width:320px;max-width:calc(100vw - 32px);
      background:#fff;border-radius:14px;box-shadow:0 12px 32px rgba(15,20,45,0.2);
      max-height:70vh;overflow-y:auto;
    }
    .notif-root.open .notif-panel{display:block;}
    .notif-header{padding:14px 16px 10px;font-weight:700;color:#1a237e;font-size:0.92rem;border-bottom:1px solid #eef0f7;}
    .notif-item{display:flex;gap:10px;padding:11px 16px;text-decoration:none;border-bottom:1px solid #f4f5fa;}
    .notif-item:last-child{border-bottom:none;}
    .notif-item:hover{background:#f7f9ff;}
    .notif-item .ni-icon{font-size:1.05rem;flex-shrink:0;line-height:1.3;}
    .notif-item .ni-title{font-size:0.84rem;font-weight:600;color:#222;line-height:1.35;}
    .notif-item .ni-desc{font-size:0.76rem;color:#6b7280;margin-top:1px;}
    .notif-empty{padding:28px 16px;text-align:center;color:#6b7280;font-size:0.84rem;}
    @media(max-width:768px){ .notif-root{top:7px;right:56px;} }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'notif-root';
  root.id = 'notif-root';
  root.innerHTML = `
    <button class="notif-bell" id="notif-bell" aria-label="การแจ้งเตือน">
      🔔
      ${items.length ? `<span class="notif-badge">${items.length > 9 ? "9+" : items.length}</span>` : ""}
    </button>
    <div class="notif-panel">
      <div class="notif-header">🔔 การแจ้งเตือน (${items.length})</div>
      ${items.length
        ? items.map((it) => `<a class="notif-item" href="${it.href}"><span class="ni-icon">${it.icon}</span><div><div class="ni-title">${it.title}</div><div class="ni-desc">${it.desc || ""}</div></div></a>`).join("")
        : `<div class="notif-empty">ไม่มีการแจ้งเตือนใหม่</div>`}
    </div>
  `;
  document.body.appendChild(root);

  document.getElementById('notif-bell').addEventListener('click', (e) => {
    e.stopPropagation();
    root.classList.toggle('open');
  });
  document.addEventListener('click', (e) => {
    if (!root.contains(e.target)) root.classList.remove('open');
  });
}

export function statusBadge(status) {
  const map = {
    'รอดำเนินการ':    'badge-pending',
    'กำลังดำเนินการ': 'badge-progress',
    'กำลังแพ็ค':      'badge-progress',
    'จัดส่งแล้ว':     'badge-progress',
    'เสร็จสิ้น':      'badge-done',
    'ยกเลิก':         'badge-cancel',
  };
  return `<span class="badge ${map[status] || 'badge-pending'}">${status}</span>`;
}

// ── โหมดดูเอกสาร (อ่านอย่างเดียว) — ใช้ร่วมกันทุกหน้า Safety ──────────────
window.__safetyViewMode = (title) => {
  window.__safetyDocTitle = title || null;
  setTimeout(() => {
    const body = document.getElementById('panel-body') || document.getElementById('panelBody') || document.getElementById('modalBody');
    if (!body) return;
    // ล็อก input ทั้งหมด
    body.querySelectorAll('input, select, textarea').forEach(el => {
      el.disabled = true;
      el.style.background = '#f8fafc';
      el.style.cursor = 'default';
    });
    // ซ่อนปุ่ม save / delete / action
    body.querySelectorAll('button').forEach(el => {
      const t = el.textContent.trim();
      if (/บันทึก|Save|ส่ง|Submit|ยืนยัน|ปิดงาน|อนุมัติ|สร้าง|เพิ่ม|แนบ/.test(t)) el.style.display = 'none';
    });
    // ซ่อน input[file] และ label ที่เป็น upload
    body.querySelectorAll('input[type=file], label[for*="attach"], label[for*="file"], #f-attach-wrapper').forEach(el => { el.style.display = 'none'; });
    // แสดง banner แจ้งโหมดดู + ปุ่มพิมพ์
    if (!body.querySelector('.__view-banner')) {
      const b = document.createElement('div');
      b.className = '__view-banner';
      b.style.cssText = 'background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:8px 14px;margin-bottom:12px;font-size:.82rem;color:#0369a1;display:flex;align-items:center;gap:8px;';
      b.innerHTML = '👁 <b>โหมดดูเอกสาร</b> — อ่านอย่างเดียว ไม่สามารถแก้ไขได้'
        + '<button onclick="window.__printPanel()" style="margin-left:auto;padding:5px 14px;border-radius:6px;border:1px solid #0369a1;background:#0369a1;color:#fff;cursor:pointer;font-size:.82rem;white-space:nowrap;">🖨 พิมพ์</button>';
      body.prepend(b);
    }
    // เปลี่ยน title ถ้าส่งมา
    if (title) {
      const t = document.getElementById('panel-title') || document.getElementById('panelTitle') || document.getElementById('modalTitle');
      if (t) t.textContent = '👁 ' + title;
    }
  }, 60);
};

window.__printPanel = () => {
  const body = document.getElementById('panel-body') || document.getElementById('panelBody') || document.getElementById('modalBody');
  const titleEl = document.getElementById('panel-title') || document.getElementById('panelTitle') || document.getElementById('modalTitle');
  if (!body) return;
  const rawTitle = titleEl ? titleEl.textContent.replace(/^👁 /, '') : document.title;
  const title = window.__safetyDocTitle || rawTitle.replace(/^(แก้ไข|เพิ่ม|สร้าง|ออก)/, '').trim();
  window.__safetyDocTitle = null;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>${title}</title>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  @page{size:A4 portrait;margin:1.2cm 1.5cm;}
  *{box-sizing:border-box;margin:0;padding:0;}
  body{font-family:'Sarabun',sans-serif;font-size:11px;color:#1e293b;line-height:1.5;}
  .doc-header{text-align:center;margin-bottom:12px;padding-bottom:8px;border-bottom:2px solid #1e3a5f;}
  .doc-header h1{font-size:15px;font-weight:700;color:#1e3a5f;}
  .form-label{font-size:9.5px;font-weight:600;color:#64748b;display:block;margin-bottom:2px;margin-top:7px;}
  .form-control,input:not([type=checkbox]):not([type=hidden]),select,textarea{width:100%;border:1px solid #cbd5e1;border-radius:3px;padding:3px 7px;font-size:11px;font-family:inherit;background:#f8fafc;color:#1e293b;}
  textarea{resize:none;}
  .form-group{margin-bottom:2px;}
  .section-title{font-size:9.5px;font-weight:700;color:#1e3a5f;border-bottom:1px solid #e2e8f0;padding-bottom:2px;margin:10px 0 4px;letter-spacing:.4px;}
  .__view-banner,button,.btn,#f-attach-wrapper,input[type=file],label[for*=attach],label[for*=file],#panel-msg{display:none!important;}
  .type-chip.on{display:inline-block!important;border:1px solid #ea580c;background:#fff7ed;color:#ea580c;padding:2px 8px;border-radius:12px;font-size:10px;}
  .type-chip:not(.on){display:none!important;}
  .type-grid{margin:2px 0 4px;}
  .checklist-item{display:flex!important;align-items:flex-start;gap:5px;padding:2px 2px;border-bottom:1px dotted #f1f5f9;font-size:10.5px;line-height:1.4;}
  .checklist-item.checked{background:#f0fdf4;}
  .checklist-item input[type=checkbox]{display:inline-flex!important;margin-top:2px;flex-shrink:0;width:13px;height:13px;}
  img{max-width:80px;max-height:80px;object-fit:cover;border-radius:3px;}
  @media print{body{padding:0;}}
</style></head><body>
<div class="doc-header"><h1>${title}</h1></div>
${body.innerHTML}
<script>window.onload=()=>{document.querySelectorAll('textarea').forEach(t=>{t.style.height='auto';t.style.height=t.scrollHeight+'px';t.style.overflow='hidden';});window.print();window.close();}<\/script>
</body></html>`;
  const w = window.open('', '_blank', 'width=820,height=1050');
  if (w) { w.document.write(html); w.document.close(); }
};
