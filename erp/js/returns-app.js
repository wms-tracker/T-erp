// ===================================================================
// ระบบรับสินค้ารีเทิร์น (returns.html)
// Firestore: returnReceipts/{id} + returnReceipts/{id}/photos/{0..4}, returnSkuBook/s0..s15 (รายการสินค้า)
// รูปเต็มแยกเอกสารละ 1 รูป เพราะ Firestore จำกัด 1 MB ต่อเอกสาร — เอกสารหลักเก็บแค่รูปย่อ
// ===================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInAnonymously, signInWithPopup, GoogleAuthProvider, signOut, connectAuthEmulator
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs, query, where, orderBy, limit,
  onSnapshot, writeBatch, serverTimestamp, FieldPath, deleteField, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { returnsFirebaseConfig } from "./returns-firebase-config.js";
import { parseSkuText, decodeCsvBytes, skuShard, groupByShard } from "./returns-sku-import.js";
import {
  STATUSES, CONDITIONS, thaiDate, itemsOf, missingOf, qtyOf, missQtyOf, recorderOf, summaryText, CSV_HEADER, csvRows, normalizeInspectors, fixThaiLayout
} from "./returns-model.js";

const useEmulator = ['localhost', '127.0.0.1'].includes(location.hostname)
  && !!(new URLSearchParams(location.search).has('emulator') || sessionStorage.getItem('useFirebaseEmulator'));
// โหมดทดสอบใช้โปรเจกต์จำลอง (demo-*) ซึ่งต่อฐานข้อมูลจริงไม่ได้
const config = useEmulator
  ? { apiKey: 'demo-key', authDomain: 'demo-tong-wms.firebaseapp.com', projectId: 'demo-tong-wms' }
  : returnsFirebaseConfig;
if (!config?.projectId) {
  // ไม่ถอยไปใช้ tong-erp โดยอัตโนมัติ กันข้อมูลลงผิดโปรเจกต์
  document.getElementById('boot').textContent = '⚠ ระบบรีเทิร์นยังไม่ได้ตั้งค่าฐานข้อมูล — แอดมินต้องใส่ config ในไฟล์ erp/js/returns-firebase-config.js';
  throw new Error('returns-firebase-config-missing');
}

const app = initializeApp(config, 'returns');
const auth = getAuth(app);
const db = getFirestore(app);
if (useEmulator) {
  sessionStorage.setItem('useFirebaseEmulator', '1');
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8085);
}

const MAX_PHOTOS = 5;
const MAX_PHOTO_CHARS = 700000;   // กันเกินขีดจำกัด 1 MB ต่อเอกสาร
const PAGE_SIZE = 200;
const SCANNER_SRC = 'https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jpegOnly = s => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s || '') ? s : '';
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('returns.' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('returns.' + k, JSON.stringify(v)); } catch { /* โหมดส่วนตัว */ } },
};

let session = null;       // { name, code, station, mode: 'pda' | 'admin', isAdmin }
let signingIn = false;
let records = [];
let skuMap = new Map();   // sku -> ชื่อสินค้า
let photos = [];          // [{ full, thumb }]
let pendingPhotos = 0;
let pageSize = PAGE_SIZE;
let unsubscribe = [];
let timeEdited = false;

// ---------- ทั่วไป ----------
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3200);
}

let audioCtx;
function beep(ok = true) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume();
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.frequency.value = ok ? 1500 : 300;
    gain.gain.value = 0.2;
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + (ok ? 0.12 : 0.35));
  } catch { /* เครื่องไม่รองรับเสียง */ }
}

const statusBadge = s => {
  const i = STATUSES.indexOf(s);
  return s ? `<span class="st st-${i < 0 ? 'x' : i}">${esc(s)}</span>` : '';
};

function dbErrorText(err) {
  if (err.code === 'permission-denied') return 'ไม่มีสิทธิ์เข้าถึงฐานข้อมูล — ตรวจว่าได้ Publish กฎ Firestore ชุดล่าสุดแล้ว';
  return err.message || String(err);
}

// ---------- โหมดหน้าจอ ----------
function setMode(mode, remember = true) {
  document.body.classList.toggle('pda', mode === 'pda');
  $('mode-pda').classList.toggle('on', mode === 'pda');
  $('mode-pc').classList.toggle('on', mode !== 'pda');
  if (remember) store.set('mode', mode);
  syncHeadHeight();
}

// ให้แถวแท็บค้างต่อใต้หัวเว็บ: ถ้าหัวเว็บค้างอยู่ (sticky) ใช้ความสูงของมัน ไม่งั้นค้างที่ขอบบน
function syncHeadHeight() {
  requestAnimationFrame(() => {
    const head = document.querySelector('.top');
    const stuck = head && getComputedStyle(head).position === 'sticky';
    document.documentElement.style.setProperty('--head-h', stuck ? head.offsetHeight + 'px' : '0px');
  });
}
const headEl = document.querySelector('.top');
if (headEl && window.ResizeObserver) new ResizeObserver(syncHeadHeight).observe(headEl);   // หัวเว็บเปลี่ยนความสูง (ข้อความยาว/ขึ้นบรรทัดใหม่)
addEventListener('resize', syncHeadHeight);

// ---------- Login ----------
function showLoginTab(admin) {
  $('pane-admin').hidden = !admin;
  $('pane-pda').hidden = admin;
  $('tab-admin').classList.toggle('on', admin);
  $('tab-pda').classList.toggle('on', !admin);
  $('lg-msg').textContent = '';
}

function authErrorText(err) {
  if (['auth/operation-not-allowed', 'auth/admin-restricted-operation'].includes(err.code))
    return 'ยังไม่ได้เปิดวิธีเข้าสู่ระบบนี้ใน Firebase Console (Authentication → Sign-in method)';
  if (err.code === 'auth/unauthorized-domain') return 'โดเมนนี้ยังไม่ได้รับอนุญาตใน Firebase Console (Authorized domains)';
  if (err.code === 'auth/popup-blocked') return 'เบราว์เซอร์บล็อกหน้าต่าง Google — อนุญาต popup แล้วลองใหม่';
  if (err.code === 'auth/popup-closed-by-user') return 'ปิดหน้าต่าง Google ก่อนเข้าสู่ระบบเสร็จ';
  return dbErrorText(err);
}

async function startShift() {
  const name = $('lg-name').value.trim(), code = $('lg-code').value.trim(), station = $('lg-station').value;
  if (!name || !code || !station) { $('lg-msg').textContent = 'กรุณากรอกชื่อ รหัสพนักงาน และเลือกจุดปฏิบัติงาน'; return; }
  $('btn-start').disabled = true;
  signingIn = true;
  try {
    if (auth.currentUser && !auth.currentUser.isAnonymous) await signOut(auth);
    const { user } = await signInAnonymously(auth);
    const saved = { uid: user.uid, name, code, station };
    store.set('shift', saved);
    if ($('lg-autopda').checked) setMode('pda');
    enterApp({ ...saved, mode: 'pda', isAdmin: false });
  } catch (err) {
    $('lg-msg').textContent = authErrorText(err);
  } finally {
    signingIn = false;
    $('btn-start').disabled = false;
  }
}

async function googleSession(user) {
  let isAdmin = false;
  try {
    isAdmin = !!user.email && (await getDoc(doc(db, 'returnAdmins', user.email))).exists();
  } catch { /* อ่านไม่ได้ = ไม่ใช่แอดมิน */ }
  return { uid: user.uid, name: user.displayName || user.email, code: user.email || '', station: isAdmin ? 'แอดมิน' : 'คอมพิวเตอร์', mode: 'admin', isAdmin };
}

async function googleLogin() {
  $('btn-google').disabled = true;
  signingIn = true;
  try {
    const { user } = await signInWithPopup(auth, new GoogleAuthProvider());
    setMode('pc');
    enterApp(await googleSession(user));
  } catch (err) {
    $('lg-msg').textContent = authErrorText(err);
  } finally {
    signingIn = false;
    $('btn-google').disabled = false;
  }
}

function showLogin() {
  unsubscribe.forEach(f => f());
  unsubscribe = [];
  session = null;
  records = [];
  const saved = store.get('shift');
  if (saved) { $('lg-name').value = saved.name || ''; $('lg-code').value = saved.code || ''; $('lg-station').value = saved.station || ''; }
  $('boot').hidden = true;
  $('app-view').hidden = true;
  $('login-view').hidden = false;
}

function enterApp(s) {
  session = s;
  $('boot').hidden = true;
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  $('who').textContent = `👤 ${s.name}${s.mode === 'pda' ? ` (${s.code})` : ''} · ${s.station}`;
  pageSize = PAGE_SIZE;
  resetForm(true);
  listenRecords();
  listenSkus();
  listenInspectors();
}

onAuthStateChanged(auth, async user => {
  if (signingIn || session) { if (!user && session) showLogin(); return; }
  if (!user) return showLogin();
  if (user.isAnonymous) {
    const saved = store.get('shift');
    return saved?.uid === user.uid ? enterApp({ ...saved, mode: 'pda', isAdmin: false }) : showLogin();
  }
  enterApp(await googleSession(user));
});

// ---------- ข้อมูล real-time ----------
let stopRecords = null;
function recordsQuery(date, max) {
  const col = collection(db, 'returnReceipts');
  // กรองวันที่ที่ฝั่งเซิร์ฟเวอร์ เพื่อให้ได้ครบทุกรายการของวันนั้น (ไม่ต้องสร้าง composite index)
  if (date) return query(col, where('date', '==', date));
  return max ? query(col, orderBy('createdAt', 'desc'), limit(max)) : query(col, orderBy('createdAt', 'desc'));
}
const millis = r => r.createdAt?.toMillis?.() ?? Date.now();
const toRecords = snap => snap.docs.map(d => ({ ...d.data(), _id: d.id })).sort((a, b) => millis(b) - millis(a));

function listenRecords() {
  stopRecords?.();
  const date = $('q-date').value;
  stopRecords = onSnapshot(recordsQuery(date, pageSize), snap => {
    records = toRecords(snap);
    $('db-error').hidden = true;
    $('btn-more').hidden = !!date || snap.size < pageSize;
    renderList();
  }, err => {
    $('db-error').textContent = '⚠ ' + dbErrorText(err);
    $('db-error').hidden = false;
  });
  if (!unsubscribe.includes(stopAll)) unsubscribe.push(stopAll);
}
function stopAll() { stopRecords?.(); stopRecords = null; }

// รายการสินค้าอยู่ใน returnSkuBook/s0..s15 (เอกสารละหลายร้อย SKU → เปิดแอปอ่านแค่ ~16 ครั้ง)
// ยังอ่าน returnSkus (แบบเก่า เอกสารละ 1 SKU) ด้วย เพื่อไม่ให้รายการที่เคยจำไว้หาย; ชุดใหม่ชนะถ้า SKU ซ้ำ
let shardItems = {};
let legacyItems = new Map();
let rebuildTimer = null;

function rebuildSkus() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    const merged = new Map(legacyItems);
    for (const items of Object.values(shardItems)) for (const [sku, name] of Object.entries(items)) merged.set(sku, String(name ?? ''));
    skuMap = merged;
    $('sku-list').innerHTML = [...skuMap].map(([sku, name]) => `<option value="${esc(sku)}">${esc(name)}</option>`).join('');
    renderSkus();
  }, 50);   // รวมหลายชุดที่มาพร้อมกันให้วาดรอบเดียว
}

function listenSkus() {
  unsubscribe.push(onSnapshot(collection(db, 'returnSkuBook'), snap => {
    shardItems = {};
    snap.docs.forEach(d => { shardItems[d.id] = d.data().items || {}; });
    rebuildSkus();
  }, () => { /* แจ้งเตือนจาก listener หลักแล้ว */ }));
  unsubscribe.push(onSnapshot(collection(db, 'returnSkus'), snap => {
    legacyItems = new Map(snap.docs.map(d => [String(d.data().sku), String(d.data().name || '')]));
    rebuildSkus();
  }, () => { /* ไม่มีสิทธิ์/ไม่มีข้อมูลเดิม */ }));
}

// ---------- สินค้า (SKU) ----------
const SKU_SHOWN = 200;
// เขียนหลาย SKU: รวมเป็น 1 การเขียนต่อชุด (สูงสุด 16) ไม่ว่านำเข้ากี่รายการ; merge จึงไม่ทับ SKU อื่นในชุดเดียวกัน
function setSkus(batch, items) {
  for (const [shard, map] of Object.entries(groupByShard(items))) {
    batch.set(doc(db, 'returnSkuBook', shard), { items: map }, { merge: true });
  }
}

function renderSkus() {
  $('nav-sku-count').textContent = skuMap.size;
  const q = $('s-search').value.trim().toLowerCase();
  const list = [...skuMap]
    .filter(([sku, name]) => !q || sku.toLowerCase().includes(q) || name.toLowerCase().includes(q))
    .sort((a, b) => a[0].localeCompare(b[0], 'th', { numeric: true }));
  $('s-note').textContent = `พบ ${list.length} รายการ` + (list.length > SKU_SHOWN ? ` (แสดง ${SKU_SHOWN} รายการแรก — พิมพ์ค้นหาเพื่อดูรายการอื่น)` : '');
  $('s-rows').innerHTML = list.length ? list.slice(0, SKU_SHOWN).map(([sku, name]) => `
    <tr><td><b>${esc(sku)}</b></td><td>${esc(name)}</td><td class="nowrap">
      <button type="button" class="btn btn-outline mini" data-sku-edit="${esc(sku)}">แก้ไข</button>
      ${session?.isAdmin ? `<button type="button" class="btn btn-danger mini" data-sku-delete="${esc(sku)}">ลบ</button>` : ''}
    </td></tr>`).join('') : '<tr><td colspan="3" class="empty">ยังไม่มีสินค้า</td></tr>';
}

function skuMessage(text, ok = true) {
  $('s-msg').className = 'msg ' + (ok ? 'ok' : 'error');
  $('s-msg').textContent = text;
}

async function addSku() {
  const { items, invalid } = parseSkuText([$('s-sku').value, $('s-name').value]
    .map(v => `"${v.trim().replace(/"/g, '""')}"`).join('\t'));
  if (!items.length) { beep(false); toast('⚠ ' + (invalid[0]?.reason || 'กรุณากรอก SKU และชื่อสินค้า')); return; }
  const { sku, name } = items[0];
  const old = skuMap.get(sku);
  if (old !== undefined && old !== name && !confirm(`SKU ${sku} มีอยู่แล้ว\nชื่อเดิม: ${old}\nชื่อใหม่: ${name}\n\nเปลี่ยนชื่อใช่หรือไม่?`)) return;
  $('s-add').disabled = true;
  try {
    const batch = writeBatch(db);
    setSkus(batch, [{ sku, name }]);
    await batch.commit();
    beep();
    toast(`✔ บันทึกสินค้า ${sku} แล้ว`);
    $('s-sku').value = '';
    $('s-name').value = '';
    $('s-sku').focus();
  } catch (err) {
    toast('บันทึกไม่สำเร็จ: ' + dbErrorText(err));
  } finally {
    $('s-add').disabled = false;
  }
}

async function importSkus() {
  const { items, invalid, duplicates } = parseSkuText($('s-bulk').value);
  if (!items.length) return skuMessage(invalid.length ? `ไม่มีแถวที่นำเข้าได้ (แถว ${invalid[0].line}: ${invalid[0].reason})` : 'กรุณาวางรายการหรือเลือกไฟล์ก่อน', false);
  const added = items.filter(i => !skuMap.has(i.sku));
  const changed = items.filter(i => skuMap.has(i.sku) && skuMap.get(i.sku) !== i.name);
  const todo = [...added, ...changed];
  const skipped = invalid.length ? `\nข้ามแถวที่ผิด ${invalid.length} แถว: ${invalid.slice(0, 5).map(i => `แถว ${i.line} (${i.reason})`).join(', ')}` : '';
  const summary = `เพิ่มใหม่ ${added.length} / เปลี่ยนชื่อ ${changed.length} / เหมือนเดิม ${items.length - todo.length}`
    + (duplicates ? `\nSKU ซ้ำในชุดนี้ ${duplicates} แถว (ใช้แถวล่างสุด)` : '') + skipped;
  if (!todo.length) return skuMessage('ไม่มีอะไรต้องอัปเดต — ' + summary, true);
  if (!confirm(`ยืนยันนำเข้าสินค้า\n\n${summary}`)) return;

  $('s-import').disabled = true;
  try {
    skuMessage(`กำลังนำเข้า ${todo.length} รายการ...`);
    const batch = writeBatch(db);   // สูงสุด 16 การเขียน (หนึ่งต่อชุด) — สำเร็จหรือล้มเหลวพร้อมกัน
    setSkus(batch, todo);
    await batch.commit();
    $('s-bulk').value = '';
    skuMessage(`✔ นำเข้าแล้ว ${todo.length} รายการ` + skipped);
    beep();
  } catch (err) {
    skuMessage(`นำเข้าไม่สำเร็จ (ไม่มีรายการใดถูกบันทึก): ${dbErrorText(err)}`, false);
  } finally {
    $('s-import').disabled = false;
  }
}

async function loadSkuFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) return skuMessage('ไฟล์ใหญ่เกิน 2 MB กรุณาแบ่งไฟล์', false);
  $('s-bulk').value = decodeCsvBytes(await file.arrayBuffer());
  skuMessage(`โหลดไฟล์ ${file.name} แล้ว — ตรวจข้อมูลในช่องด้านบน แล้วกด "นำเข้า"`);
}

async function deleteSku(sku) {
  if (!confirm(`ลบสินค้า ${sku} ออกจากรายการ?\n(รายการรีเทิร์นที่บันทึกไว้แล้วไม่ถูกแก้)`)) return;
  try {
    const batch = writeBatch(db);
    const shard = skuShard(sku);
    if (shardItems[shard] && sku in shardItems[shard]) batch.update(doc(db, 'returnSkuBook', shard), new FieldPath('items', sku), deleteField());
    if (legacyItems.has(sku)) batch.delete(doc(db, 'returnSkus', encodeURIComponent(sku)));
    await batch.commit();
    toast('ลบสินค้าแล้ว');
  } catch (err) {
    toast('ลบไม่สำเร็จ: ' + dbErrorText(err));
  }
}

// ---------- ผู้ตรวจสอบ (ดรอปดาวน์ — เพิ่มชื่อเองได้ ใช้ร่วมกันทุกเครื่อง) ----------
// เก็บใน returnLists/inspectors { names: [...] } เอกสารเดียว (อ่านครั้งเดียว) ลบชื่อได้เฉพาะแอดมิน
let inspectorNames = [];
let inspectorValue = store.get('inspector') || '';
const inspectorRef = () => doc(db, 'returnLists', 'inspectors');

function renderInspectors() {
  const sel = $('f-inspector');
  const names = [...inspectorNames];
  // ชื่อที่เลือกค้างไว้ต้องไม่หาย แม้ยังไม่อยู่ในรายการ (เช่นรายการยังโหลดไม่เสร็จ)
  if (inspectorValue && !names.some(n => n.toLowerCase() === inspectorValue.toLowerCase())) names.push(inspectorValue);
  sel.innerHTML = '<option value="">— เลือกผู้ตรวจสอบ —</option>' + names.map(n => `<option>${esc(n)}</option>`).join('');
  sel.value = inspectorValue;
  $('btn-del-inspector').hidden = !(session?.isAdmin && sel.value);
}

function listenInspectors() {
  unsubscribe.push(onSnapshot(inspectorRef(), snap => {
    inspectorNames = normalizeInspectors(snap.data()?.names);
    renderInspectors();
  }, () => { /* แจ้งเตือนจาก listener หลักแล้ว */ }));
}

function chooseInspector(name) {
  inspectorValue = name;
  store.set('inspector', name);
  renderInspectors();
}

async function addInspector() {
  const name = $('f-inspector-new').value.trim();
  if (!name) { beep(false); toast('⚠ กรุณาพิมพ์ชื่อผู้ตรวจสอบ'); return; }
  const found = inspectorNames.find(n => n.toLowerCase() === name.toLowerCase());
  if (found) { chooseInspector(found); $('inspector-add').hidden = true; toast('มีชื่อนี้ในรายการแล้ว — เลือกให้แล้ว'); return; }
  if (inspectorNames.length >= 200) { toast('⚠ รายการเต็ม (สูงสุด 200 ชื่อ) ให้แอดมินลบชื่อที่ไม่ใช้ก่อน'); return; }
  $('btn-inspector-ok').disabled = true;
  try {
    const batch = writeBatch(db);
    batch.set(inspectorRef(), { names: arrayUnion(name) }, { merge: true });
    await batch.commit();
    inspectorNames = normalizeInspectors([...inspectorNames, name]);
    chooseInspector(name);
    $('f-inspector-new').value = '';
    $('inspector-add').hidden = true;
    toast(`✔ เพิ่มชื่อ ${name} ในรายการแล้ว`);
  } catch (err) {
    toast('เพิ่มชื่อไม่สำเร็จ: ' + dbErrorText(err));
  } finally {
    $('btn-inspector-ok').disabled = false;
  }
}

async function deleteInspector() {
  const name = $('f-inspector').value;
  if (!name || !confirm(`ลบชื่อ "${name}" ออกจากรายการผู้ตรวจสอบ?\n(รายการรับคืนที่บันทึกไว้แล้วไม่ถูกแก้)`)) return;
  try {
    const batch = writeBatch(db);
    batch.update(inspectorRef(), { names: arrayRemove(name) });
    await batch.commit();
    inspectorNames = inspectorNames.filter(n => n !== name);
    chooseInspector('');
    toast('ลบชื่อแล้ว');
  } catch (err) {
    toast('ลบไม่สำเร็จ: ' + dbErrorText(err));
  }
}

// ---------- ฟอร์ม ----------
function addItem(kind = 'ret', focus = false) {
  const n = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const row = document.createElement('div');
  row.className = 'item ' + kind;
  row.innerHTML = `
    <div class="f-sku"><label for="sku-${n}">รหัสสินค้า (SKU) *</label>
      <div class="row"><input id="sku-${n}" class="i-sku" list="sku-list" maxlength="100" autocomplete="off" enterkeyhint="next">
      <button type="button" class="btn btn-outline i-scan" aria-label="สแกน SKU ด้วยกล้อง">📷 สแกน</button></div></div>
    <div class="f-pname"><label for="name-${n}">ชื่อรายการสินค้า *</label><input id="name-${n}" class="i-name" maxlength="300" autocomplete="off"></div>
    <div><label for="qty-${n}">${kind === 'ret' ? 'จำนวนรับกลับ' : 'จำนวนที่ไม่ได้คืน'} *</label><input id="qty-${n}" class="i-qty" type="number" min="1" step="1" value="1" inputmode="numeric"></div>
    ${kind === 'ret' ? `<div class="f-cond"><label for="cond-${n}">สถานะก่อนเข้าคลัง *</label>
      <select id="cond-${n}" class="i-cond"><option value="">— เลือก —</option>${CONDITIONS.map(c => `<option>${c}</option>`).join('')}</select></div>` : ''}
    <button type="button" class="btn btn-danger i-del" aria-label="ลบรายการสินค้านี้">🗑</button>`;
  $(kind === 'ret' ? 'items' : 'items-miss').appendChild(row);
  if (focus) row.querySelector('.i-sku').focus();
}

// เติมชื่อสินค้าจาก SKU ที่เคยบันทึก (ไม่ทับชื่อที่ผู้ใช้พิมพ์เอง)
function fillName(row) {
  const name = skuMap.get(row.querySelector('.i-sku').value.trim());
  const input = row.querySelector('.i-name');
  if (name && (!input.value.trim() || input.dataset.auto === '1')) { input.value = name; input.dataset.auto = '1'; }
  else if (!name && input.dataset.auto === '1') { input.value = ''; input.dataset.auto = ''; }
}

// รหัสจากเครื่องยิง: ตัดช่องว่าง และแปลงกลับถ้ายิงตอนแป้นพิมพ์เป็นภาษาไทย
function cleanCode(input) {
  const raw = input.value.trim();
  const isSku = input.id === 's-sku' || input.classList.contains('i-sku');
  const fixed = isSku && skuMap.has(raw) ? raw : fixThaiLayout(raw);   // SKU ภาษาไทยที่มีจริงในรายการ ไม่แปลง
  input.value = fixed;
  if (fixed !== raw) toast(`แป้นพิมพ์เป็นภาษาไทย — แปลงรหัสเป็น ${fixed} ให้แล้ว`);
}

// ใช้ร่วมกันทั้งเครื่องยิง (Enter) และกล้อง
function scanned(input) {
  cleanCode(input);
  if (!input.value) return;
  beep();
  if (input.id === 'f-outbound') {
    if (!timeEdited) $('f-time').value = nowTime();
    $('f-order').focus();
  } else if (input.id === 'f-order') {
    if (!timeEdited) $('f-time').value = nowTime();
    if (records.some(r => r.orderId === input.value)) toast(`⚠ ออเดอร์รับกลับ ${input.value} เคยบันทึกแล้ว`);
    $('f-customer').focus();
  } else {
    const row = input.closest('.item');
    fillName(row);
    const name = row.querySelector('.i-name');
    const next = name.value ? row.querySelector('.i-qty') : name;
    next.focus();
    next.select();
  }
}

function resetForm(full = false) {
  $('f-date').value = today();
  $('f-time').value = nowTime();
  timeEdited = false;
  $('f-outbound').value = '';
  $('f-order').value = '';
  $('f-customer').value = '';
  $('f-status').value = '';
  $('f-status-badge').innerHTML = '';
  $('f-note').value = '';
  $('inspector-add').hidden = true;
  $('f-recorder').value = session ? `${session.name} (${session.code})` : '';
  $('items').innerHTML = '';
  $('items-miss').innerHTML = '';
  addItem('ret');
  photos = [];
  renderPhotos();
  $('form-msg').textContent = '';
}

function formError(text, el) {
  $('form-msg').className = 'msg error';
  $('form-msg').textContent = text;
  beep(false);
  el?.focus();
}

// อ่านแถวสินค้าหนึ่งกลุ่ม (kind: 'ret' รับกลับ มีสถานะก่อนเข้าคลัง / 'miss' ไม่ได้คืน) — แถวที่ SKU และชื่อว่างทั้งคู่ไม่นับ
function readLines(boxId, kind) {
  const label = kind === 'ret' ? 'สินค้ารับกลับ' : 'สินค้าที่ไม่ได้คืน';
  const lines = [];
  for (const row of $(boxId).querySelectorAll('.item')) {
    const sku = row.querySelector('.i-sku'), name = row.querySelector('.i-name'), qtyEl = row.querySelector('.i-qty');
    if (!sku.value.trim() && !name.value.trim()) continue;
    const qty = Number(qtyEl.value);
    if (!sku.value.trim()) return { error: [`กรุณาระบุ SKU ให้ครบทุกรายการ (${label})`, sku] };
    if (!name.value.trim()) return { error: [`กรุณาระบุชื่อสินค้าให้ครบทุกรายการ (${label})`, name] };
    if (!Number.isInteger(qty) || qty < 1) return { error: [`จำนวน (${label}) ต้องเป็นจำนวนเต็มตั้งแต่ 1`, qtyEl] };
    const line = { sku: sku.value.trim(), name: name.value.trim(), qty };
    if (kind === 'ret') {
      const cond = row.querySelector('.i-cond');
      if (!CONDITIONS.includes(cond.value)) return { error: [`กรุณาเลือกสถานะก่อนเข้าคลังของ ${line.sku}`, cond] };
      line.condition = cond.value;
    }
    lines.push(line);
  }
  return { lines };
}

function readForm() {
  const v = id => $(id).value.trim();
  if (!v('f-date')) return formError('กรุณาระบุวันที่', $('f-date'));
  if (!v('f-time')) return formError('กรุณาระบุเวลารับคืน', $('f-time'));
  if (!v('f-outbound')) return formError('กรุณาระบุเลขออเดอร์ส่งออก', $('f-outbound'));
  if (!v('f-order')) return formError('กรุณาระบุเลขออเดอร์รับกลับ', $('f-order'));
  if (!v('f-customer')) return formError('กรุณาระบุชื่อลูกค้า', $('f-customer'));
  if (!STATUSES.includes(v('f-status'))) return formError('กรุณาเลือกสถานะสินค้า', $('f-status'));
  const ret = readLines('items', 'ret');
  if (ret.error) return formError(...ret.error);
  const miss = readLines('items-miss', 'miss');
  if (miss.error) return formError(...miss.error);
  if (!ret.lines.length && !miss.lines.length) return formError('กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ', $('btn-add-item'));
  if (ret.lines.length > 50 || miss.lines.length > 50) return formError('เพิ่มรายการสินค้าได้ไม่เกิน 50 รายการต่อกลุ่ม');
  if (pendingPhotos) return formError('กำลังย่อรูป กรุณารอสักครู่');
  if (photos.length < 1 || photos.length > MAX_PHOTOS) return formError('กรุณาแนบรูปถ่ายหลักฐาน 1–5 รูป', $('in-camera'));
  if (!v('f-inspector')) return formError('กรุณาเลือกผู้ตรวจสอบ', $('f-inspector'));
  return {
    date: v('f-date'), time: v('f-time'), outboundOrderId: v('f-outbound'), orderId: v('f-order'), customerName: v('f-customer'),
    status: v('f-status'), items: ret.lines, notReturned: miss.lines, inspector: v('f-inspector'), note: v('f-note'),
  };
}

let saving = false;
async function save() {
  if (saving) return;
  const data = readForm();
  if (!data) return;
  saving = true;
  $('btn-save').disabled = true;
  $('btn-clear').disabled = true;
  try {
    const dup = await getDocs(query(collection(db, 'returnReceipts'), where('orderId', '==', data.orderId), limit(1)));
    if (!dup.empty && !confirm(`ออเดอร์รับกลับ ${data.orderId} เคยบันทึกแล้ว\nต้องการบันทึกเพิ่มอีกรายการใช่หรือไม่?`)) return;
    $('form-msg').className = 'msg';
    $('form-msg').textContent = 'กำลังบันทึก... (ถ้าสัญญาณอ่อน อย่าปิดหน้านี้)';

    const ref = doc(collection(db, 'returnReceipts'));
    const batch = writeBatch(db);   // เอกสารหลัก + รูป สำเร็จหรือล้มเหลวพร้อมกัน
    batch.set(ref, {
      ...data,
      recordedBy: { uid: session.uid, name: session.name, code: session.code, station: session.station },
      photoCount: photos.length,
      thumbs: photos.map(p => p.thumb),
      createdAt: serverTimestamp(),
    });
    photos.forEach((p, i) => batch.set(doc(ref, 'photos', String(i)), { data: p.full }));
    await batch.commit();

    // จำเฉพาะ SKU ใหม่ (ไม่ให้ชื่อที่พิมพ์ในฟอร์มไปทับชื่อในรายการสินค้า) — แยกจากการบันทึกหลัก
    // ถ้าขั้นนี้ล้มเหลว (เช่นกฎยังไม่ได้อัปเดต) การรับคืนก็ยังถูกบันทึกแล้ว
    const fresh = parseSkuText([...data.items, ...data.notReturned].filter(i => !skuMap.has(i.sku))
      .map(i => `"${i.sku.replace(/"/g, '""')}"\t"${i.name.replace(/"/g, '""')}"`).join('\n')).items;
    if (fresh.length) {
      try {
        const skuBatch = writeBatch(db);
        setSkus(skuBatch, fresh);
        await skuBatch.commit();
      } catch (err) {
        console.warn('จำ SKU ใหม่ไม่สำเร็จ:', err);
      }
    }

    beep();
    toast(`✔ บันทึกรับคืนออเดอร์ ${data.orderId} แล้ว`);
    resetForm();            // คงชื่อผู้ตรวจสอบไว้สำหรับกล่องถัดไป
    $('f-outbound').focus();
  } catch (err) {
    formError('บันทึกไม่สำเร็จ: ' + dbErrorText(err));
  } finally {
    saving = false;
    $('btn-save').disabled = false;
    $('btn-clear').disabled = false;
  }
}

// ---------- รูปถ่าย ----------
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`เปิดไฟล์รูป "${file.name}" ไม่ได้ (รองรับ JPG/PNG)`)); };
    img.src = url;
  });
}
function toJpeg(img, maxWidth, quality) {
  // จำกัดความกว้างตามสเปก และจำกัดความสูงไว้ด้วยกันรูปแนวตั้งยาวผิดปกติ
  const scale = Math.min(1, maxWidth / img.naturalWidth, (maxWidth * 1.8) / img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}
async function compress(file) {
  const img = await loadImage(file);
  let width = 1000, full = toJpeg(img, width, 0.7);
  while (full.length > MAX_PHOTO_CHARS && width > 400) { width -= 200; full = toJpeg(img, width, 0.65); }
  if (full.length > MAX_PHOTO_CHARS) throw new Error(`รูป "${file.name}" ใหญ่เกินไป`);
  return { full, thumb: toJpeg(img, 160, 0.6) };
}

async function addPhotos(input) {
  const files = [...input.files];
  input.value = '';
  const room = MAX_PHOTOS - photos.length - pendingPhotos;
  if (files.length > room) toast(`แนบได้สูงสุด ${MAX_PHOTOS} รูป — รับเพิ่มได้อีก ${Math.max(0, room)} รูป`);
  for (const file of files.slice(0, Math.max(0, room))) {
    pendingPhotos++;
    const target = photos;   // ถ้าล้างฟอร์มระหว่างย่อรูป รูปจะไม่หลุดไปออเดอร์ถัดไป
    try {
      const p = await compress(file);
      if (target === photos) photos.push(p);
    } catch (err) {
      toast('⚠ ' + err.message);
    } finally {
      pendingPhotos--;
      renderPhotos();
    }
  }
}

function renderPhotos() {
  $('photo-count').textContent = `(${photos.length}/${MAX_PHOTOS})`;
  $('photo-preview').innerHTML = photos.map((p, i) => `
    <div class="thumb"><img src="${p.full}" alt="รูปที่ ${i + 1}" data-preview="${i}">
    <button type="button" data-remove="${i}" aria-label="ลบรูปที่ ${i + 1}">✕</button></div>`).join('');
  // เฉพาะปุ่มรูปหลักฐาน — ปุ่มถ่ายรูปบาร์โค้ด/ไฟล์ CSV ต้องใช้ได้แม้รูปครบแล้ว
  ['in-camera', 'in-album'].map(id => $(id).closest('.file-btn')).forEach(el => {
    const full = photos.length >= MAX_PHOTOS;
    el.classList.toggle('off', full);
    el.querySelector('input').disabled = full;
  });
}

// ---------- Lightbox ----------
let lb = { list: [], i: 0, title: '' };
function showShot() {
  $('lb-image').src = lb.list[lb.i] || '';
  $('lb-text').textContent = `${lb.title} — รูป ${lb.i + 1}/${lb.list.length}`;
  $('lb-l').hidden = $('lb-r').hidden = lb.list.length < 2;
}
function openLightbox(list, i, title) {
  lb = { list, i, title };
  showShot();
  $('lightbox').hidden = false;
  $('lb-x').focus();
}
const stepShot = d => { lb.i = (lb.i + d + lb.list.length) % lb.list.length; showShot(); };

async function openRecordPhotos(r, i) {
  openLightbox((r.thumbs || []).map(jpegOnly), i, r.orderId);   // แสดงรูปย่อก่อนระหว่างโหลดรูปเต็ม
  const opened = lb;
  try {
    const snap = await getDocs(collection(db, 'returnReceipts', r._id, 'photos'));
    const full = snap.docs.sort((a, b) => Number(a.id) - Number(b.id)).map(d => jpegOnly(d.data().data));
    if (lb === opened && full.length) { lb.list = full; showShot(); }
  } catch (err) {
    toast('โหลดรูปเต็มไม่สำเร็จ: ' + dbErrorText(err));
  }
}

// ---------- รายการ ----------

function applyFilters(list) {
  const q = $('q').value.trim().toLowerCase(), st = $('q-status').value, date = $('q-date').value;
  return list.filter(r => (!st || r.status === st) && (!date || r.date === date) &&
    (!q || [r.orderId, r.outboundOrderId, r.customerName, r.inspector, r.note, ...[...itemsOf(r), ...missingOf(r)].flatMap(i => [i.sku, i.name, i.condition])]
      .some(v => String(v || '').toLowerCase().includes(q))));
}

function shots(r, all) {
  const thumbs = r.thumbs || [];
  return (all ? thumbs : thumbs.slice(0, 1)).map((t, i) =>
    `<button type="button" class="shot" data-photo="${i}" data-id="${esc(r._id)}" aria-label="ดูรูปหลักฐานขยาย"><img src="${jpegOnly(t)}" alt="" loading="lazy">${!all && thumbs.length > 1 ? `<span>${thumbs.length}</span>` : ''}</button>`).join('');
}
const condBadge = c => { const i = CONDITIONS.indexOf(c); return c ? `<span class="cond cond-${i < 0 ? 2 : i}">${esc(c)}</span>` : ''; };
const itemLines = r => itemsOf(r).map(i => `<div><code>${esc(i.sku)}</code> ${esc(i.name)} <b>× ${Number(i.qty) || 0}</b> ${condBadge(i.condition)}</div>`).join('')
  + missingOf(r).map(i => `<div class="miss-line">✖ ไม่ได้คืน: <code>${esc(i.sku)}</code> ${esc(i.name)} <b>× ${Number(i.qty) || 0}</b></div>`).join('');
const actions = r => `
  <button type="button" class="btn btn-outline mini" data-copy="${esc(r._id)}">📋 คัดลอกส่ง LINE</button>
  ${session?.isAdmin ? `<button type="button" class="btn btn-danger mini" data-delete="${esc(r._id)}">ลบ</button>` : ''}`;

function renderList() {
  const list = applyFilters(records);
  const date = $('q-date').value;
  // "ออเดอร์วันนี้" นับจากทุกรายการที่โหลดมา ส่วนอีก 3 ช่องนับตามตัวกรอง
  $('st-today').textContent = date && date !== today() ? '–' : new Set(records.filter(r => r.date === today()).map(r => r.orderId)).size;
  $('st-qty').textContent = list.reduce((s, r) => s + qtyOf(r), 0).toLocaleString('th-TH');
  $('st-miss').textContent = list.reduce((s, r) => s + missQtyOf(r), 0).toLocaleString('th-TH');
  $('st-normal').textContent = list.filter(r => r.status === STATUSES[0]).length;
  $('st-problem').textContent = list.filter(r => r.status !== STATUSES[0]).length;
  $('nav-count').textContent = records.length;
  $('list-note').textContent = `แสดง ${list.length} รายการ` + (date ? ` ของวันที่ ${thaiDate(date)}`
    : !$('btn-more').hidden ? ` (ค้นหาและสถิติคิดจาก ${records.length} รายการล่าสุด — กด "โหลดรายการเก่าเพิ่ม" ด้านล่าง)` : '');

  $('rows').innerHTML = list.length ? list.map(r => `
    <tr>
      <td class="nowrap">${esc(thaiDate(r.date))}</td><td>${esc(r.time)}</td><td class="nowrap">${esc(r.outboundOrderId || '-')}</td><td class="nowrap"><b>${esc(r.orderId)}</b></td><td>${esc(r.customerName)}</td>
      <td class="items-cell">${itemLines(r)}</td><td>${qtyOf(r)}${missQtyOf(r) ? `<div class="muted">ไม่ได้คืน ${missQtyOf(r)}</div>` : ''}</td><td>${statusBadge(r.status)}</td><td>${esc(r.inspector)}</td><td class="note-cell">${esc(r.note || '')}</td>
      <td>${esc(recorderOf(r))}<div class="muted">${esc(r.recordedBy?.station)}</div></td><td>${shots(r, false)}</td><td class="nowrap">${actions(r)}</td>
    </tr>`).join('') : '<tr><td colspan="13" class="empty">ไม่มีรายการ</td></tr>';

  $('cards').innerHTML = list.length ? list.map(r => `
    <article class="rc">
      <div class="rc-head"><div><div class="rc-order">${esc(r.orderId)}</div><div class="muted">${esc(thaiDate(r.date))} · ${esc(r.time)} น.</div></div>${statusBadge(r.status)}</div>
      <div class="rc-line muted">ออเดอร์ส่งออก: ${esc(r.outboundOrderId || '-')}</div>
      <div class="rc-line">👤 ${esc(r.customerName)}</div>
      <div class="rc-line">${itemLines(r)}</div>
      ${r.note ? `<div class="rc-line rc-note">📝 ${esc(r.note)}</div>` : ''}
      <div class="rc-line muted">ผู้ตรวจ: ${esc(r.inspector)} · ผู้ลงข้อมูล: ${esc(recorderOf(r))}</div>
      <div class="thumbs">${shots(r, true)}</div>
      <div class="rc-actions">${actions(r)}</div>
    </article>`).join('') : '<p class="empty">ไม่มีรายการ</p>';
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // สำรองสำหรับ PDA ที่เปิดผ่าน http หรือเบราว์เซอร์รุ่นเก่า
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) { prompt('คัดลอกข้อความด้านล่าง', text); return; }
  }
  toast('✔ คัดลอกแล้ว — วางในกลุ่ม LINE ได้เลย');
}

async function removeRecord(r) {
  if (!confirm(`ลบรายการรับคืนของออเดอร์ ${r.orderId} ถาวร?\nรูปหลักฐานจะถูกลบด้วย และย้อนกลับไม่ได้`)) return;
  try {
    const ref = doc(db, 'returnReceipts', r._id);
    const snap = await getDocs(collection(ref, 'photos'));
    const batch = writeBatch(db);
    snap.forEach(d => batch.delete(d.ref));
    batch.delete(ref);
    await batch.commit();
    toast('ลบรายการแล้ว');
  } catch (err) {
    toast('ลบไม่สำเร็จ: ' + dbErrorText(err));
  }
}

// ---------- Export CSV ----------
function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // กันสูตรแฝงเมื่อเปิดใน Excel
  return `"${s.replace(/"/g, '""')}"`;
}
async function exportCSV() {
  $('btn-export').disabled = true;
  try {
    // ดึงจากเซิร์ฟเวอร์ใหม่ เพื่อให้ได้ครบ ไม่ใช่เฉพาะรายการที่โหลดบนจอ
    const list = applyFilters(toRecords(await getDocs(recordsQuery($('q-date').value))));
    if (!list.length) { toast('ไม่มีข้อมูลตามตัวกรอง'); return; }
    const rows = [CSV_HEADER, ...csvRows(list)];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(x => x.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `returns_${$('q-date').value || today()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`ส่งออก ${list.length} ออเดอร์แล้ว`);
  } catch (err) {
    toast('ส่งออกไม่สำเร็จ: ' + dbErrorText(err));
  } finally {
    $('btn-export').disabled = false;
  }
}

// ---------- สแกนด้วยกล้อง ----------
let scanner = null, scanToken = 0;
function loadScanner() {
  if (window.Html5Qrcode) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCANNER_SRC;
    s.onload = resolve;
    s.onerror = () => { s.remove(); reject(new Error('โหลดตัวสแกนไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต')); };
    document.head.appendChild(s);
  });
}
let scanTarget = null;
// ใช้ตัวอ่านบาร์โค้ดของเครื่อง (BarcodeDetector) เมื่อรองรับ อ่านบาร์โค้ดเส้นได้ดีกว่าไลบรารีมาก
const newReader = id => new window.Html5Qrcode(id, { verbose: false, experimentalFeatures: { useBarCodeDetectorIfSupported: true } });

function deliverScan(text) {
  const input = scanTarget;
  if (!input) return;
  input.value = String(text).trim().slice(0, input.maxLength > 0 ? input.maxLength : 100);
  scanned(input);
}

async function openScanner(input) {
  await closeScanner();
  const token = ++scanToken;
  scanTarget = input;
  $('scan-msg').textContent = '';
  $('scan-modal').hidden = false;
  try {
    await loadScanner();
    if (token !== scanToken) return;
    const s = newReader('scan-reader');
    let done = false;
    await s.start({ facingMode: 'environment' }, {
      fps: 15,
      // กรอบกว้างและเตี้ย เหมาะกับบาร์โค้ดเส้น (ยังอ่าน QR ได้)
      qrbox: (w, h) => ({ width: Math.max(50, Math.round(w * 0.92)), height: Math.max(50, Math.round(Math.min(h * 0.7, w * 0.55))) }),
      videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    }, async text => {
      if (done || token !== scanToken) return;
      done = true;
      await closeScanner();
      deliverScan(text);
    });
    if (token !== scanToken) { await s.stop(); return; }   // ผู้ใช้กดปิดระหว่างกล้องกำลังเปิด
    scanner = s;
  } catch (err) {
    if (token === scanToken) $('scan-msg').textContent = 'เปิดกล้องสดไม่ได้: ' + (err.message || err) + ' — ใช้ปุ่ม "ถ่ายรูปบาร์โค้ด" แทนได้';
  }
}

// สำรองเมื่อกล้องสดอ่านไม่ติดหรือเปิดไม่ได้: ถ่ายรูปบาร์โค้ดแล้วอ่านจากรูป
async function scanPhoto(fileInput) {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  const token = ++scanToken;
  $('scan-msg').textContent = 'กำลังอ่านบาร์โค้ดจากรูป...';
  try {
    await loadScanner();
    const live = scanner;
    scanner = null;
    if (live) { try { await live.stop(); live.clear(); } catch { /* ปิดไปแล้ว */ } }
    const text = await newReader('scan-file-reader').scanFile(file, false);
    if (token !== scanToken) return;
    await closeScanner();
    deliverScan(text);
  } catch (err) {
    if (token === scanToken) {
      beep(false);
      $('scan-msg').textContent = 'อ่านบาร์โค้ดจากรูปไม่ได้ — ถ่ายใหม่ให้บาร์โค้ดคมชัดและกว้างเกือบเต็มรูป หรือพิมพ์รหัสเอง';
    }
  }
}

async function closeScanner() {
  scanToken++;
  $('scan-modal').hidden = true;
  const s = scanner;
  scanner = null;
  if (s) { try { await s.stop(); s.clear(); } catch { /* ปิดไปแล้ว */ } }
}

// ---------- ผูก event ----------
const statusOptions = STATUSES.map(s => `<option>${s}</option>`).join('');
$('f-status').innerHTML = '<option value="">— เลือกสถานะ —</option>' + statusOptions;
$('q-status').innerHTML = '<option value="">ทุกสถานะ</option>' + statusOptions;
setMode(store.get('mode') || (matchMedia('(max-width: 700px)').matches ? 'pda' : 'pc'), false);

$('tab-pda').addEventListener('click', () => showLoginTab(false));
$('tab-admin').addEventListener('click', () => showLoginTab(true));
$('btn-start').addEventListener('click', startShift);
$('lg-code').addEventListener('keydown', e => { if (e.key === 'Enter') startShift(); });
$('btn-google').addEventListener('click', googleLogin);
$('btn-logout').addEventListener('click', async () => {
  if (!confirm('ออกจากระบบ / จบกะงาน?')) return;
  showLogin();
  await signOut(auth);
});
$('mode-pc').addEventListener('click', () => setMode('pc'));
$('mode-pda').addEventListener('click', () => setMode('pda'));

function showTab(name) {
  for (const t of ['form', 'list', 'sku']) {
    $('view-' + t).hidden = t !== name;
    $('nav-' + t).classList.toggle('on', t === name);
  }
}
$('nav-form').addEventListener('click', () => showTab('form'));
$('nav-list').addEventListener('click', () => showTab('list'));
$('nav-sku').addEventListener('click', () => { showTab('sku'); renderSkus(); });
$('s-add').addEventListener('click', addSku);
// เครื่องยิงส่ง Enter: SKU -> ชื่อสินค้า -> บันทึก
$('s-sku').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (!$('s-sku').value.trim()) return;
  beep();
  $('s-name').value ||= skuMap.get($('s-sku').value.trim()) || '';
  $('s-name').focus();
});
$('s-name').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addSku(); } });
$('s-import').addEventListener('click', importSkus);
$('s-file').addEventListener('change', e => loadSkuFile(e.target));
$('s-search').addEventListener('input', renderSkus);
$('s-rows').addEventListener('click', e => {
  const b = e.target.closest('[data-sku-edit],[data-sku-delete]');
  if (!b) return;
  if (b.dataset.skuDelete !== undefined) return deleteSku(b.dataset.skuDelete);
  $('s-sku').value = b.dataset.skuEdit;
  $('s-name').value = skuMap.get(b.dataset.skuEdit) || '';
  $('s-name').focus();
  $('s-name').scrollIntoView({ block: 'center' });
});

$('btn-now').addEventListener('click', () => { $('f-time').value = nowTime(); timeEdited = false; });
$('f-time').addEventListener('input', () => { timeEdited = true; });
$('f-status').addEventListener('change', () => { $('f-status-badge').innerHTML = statusBadge($('f-status').value); });
for (const id of ['f-outbound', 'f-order']) {
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); scanned(e.target); } });
}
document.querySelectorAll('[data-scan]').forEach(b => b.addEventListener('click', () => openScanner($(b.dataset.scan))));
$('btn-add-item').addEventListener('click', () => addItem('ret', true));
$('btn-add-miss').addEventListener('click', () => addItem('miss', true));
for (const [boxId, kind] of [['items', 'ret'], ['items-miss', 'miss']]) {
  $(boxId).addEventListener('click', e => {
    const row = e.target.closest('.item');
    if (e.target.closest('.i-scan')) openScanner(row.querySelector('.i-sku'));
    if (e.target.closest('.i-del')) {
      row.remove();
      if (kind === 'ret' && !$(boxId).children.length) addItem('ret');   // รายการรับกลับต้องเหลืออย่างน้อย 1 แถวว่างให้กรอก
    }
  });
  $(boxId).addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.classList.contains('i-sku')) { e.preventDefault(); scanned(e.target); }
  });
  $(boxId).addEventListener('input', e => {
    if (e.target.classList.contains('i-sku')) fillName(e.target.closest('.item'));
    if (e.target.classList.contains('i-name')) e.target.dataset.auto = '';
  });
}
$('f-inspector').addEventListener('change', e => chooseInspector(e.target.value));
$('btn-add-inspector').addEventListener('click', () => { $('inspector-add').hidden = false; $('f-inspector-new').focus(); });
$('btn-inspector-cancel').addEventListener('click', () => { $('inspector-add').hidden = true; });
$('btn-inspector-ok').addEventListener('click', addInspector);
$('f-inspector-new').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addInspector(); } });
$('btn-del-inspector').addEventListener('click', deleteInspector);
$('in-camera').addEventListener('change', e => addPhotos(e.target));
$('in-album').addEventListener('change', e => addPhotos(e.target));
$('photo-preview').addEventListener('click', e => {
  if (saving) return;
  if (e.target.dataset.remove !== undefined) { photos.splice(Number(e.target.dataset.remove), 1); renderPhotos(); }
  else if (e.target.dataset.preview !== undefined) openLightbox(photos.map(p => p.full), Number(e.target.dataset.preview), 'ตัวอย่าง');
});
$('btn-save').addEventListener('click', save);
$('btn-clear').addEventListener('click', () => { if (confirm('ล้างข้อมูลในฟอร์ม?')) resetForm(); });

$('q').addEventListener('input', renderList);
$('q-status').addEventListener('change', renderList);
$('q-date').addEventListener('change', listenRecords);
$('btn-reset').addEventListener('click', () => { $('q').value = ''; $('q-status').value = ''; $('q-date').value = ''; listenRecords(); });
$('btn-more').addEventListener('click', () => { pageSize += PAGE_SIZE; listenRecords(); });
$('btn-export').addEventListener('click', exportCSV);

$('view-list').addEventListener('click', e => {
  const b = e.target.closest('[data-photo],[data-copy],[data-delete]');
  if (!b) return;
  const r = records.find(x => x._id === (b.dataset.id || b.dataset.copy || b.dataset.delete));
  if (!r) return;
  if (b.dataset.photo !== undefined) openRecordPhotos(r, Number(b.dataset.photo));
  else if (b.dataset.copy) copyText(summaryText(r));
  else removeRecord(r);
});

$('scan-close').addEventListener('click', closeScanner);
$('scan-file').addEventListener('change', e => scanPhoto(e.target));
// เครื่องยิงบางรุ่นส่ง Tab หรือไม่ส่งอะไรต่อท้าย: แปลงแป้นไทยตอนออกจากช่องด้วย
document.addEventListener('change', e => {
  const t = e.target;
  if (!(t.id === 'f-outbound' || t.id === 'f-order' || t.id === 's-sku' || t.classList?.contains('i-sku'))) return;
  cleanCode(t);
  if (t.classList.contains('i-sku')) fillName(t.closest('.item'));
});
$('lb-x').addEventListener('click', () => { $('lightbox').hidden = true; });
$('lb-l').addEventListener('click', () => stepShot(-1));
$('lb-r').addEventListener('click', () => stepShot(1));
$('lightbox').addEventListener('click', e => { if (e.target.id === 'lightbox') $('lightbox').hidden = true; });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { $('lightbox').hidden = true; if (!$('scan-modal').hidden) closeScanner(); }
  if (!$('lightbox').hidden && e.key === 'ArrowLeft') stepShot(-1);
  if (!$('lightbox').hidden && e.key === 'ArrowRight') stepShot(1);
});
