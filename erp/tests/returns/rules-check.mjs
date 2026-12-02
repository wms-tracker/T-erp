// ทดสอบกฎ erp/returns.firestore.rules บน Emulator เท่านั้น (รัน emulators.mjs ก่อน)
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1', FS = 'http://127.0.0.1:8085/v1';
const ROOT = 'projects/demo-tong-wms/databases/(default)/documents';
const post = (url, body, token) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) });
const anon = async () => (await post(`${AUTH}/accounts:signUp?key=fake`, { returnSecureToken: true })).json();
// บัญชี Google จำลองของ Emulator
const google = async email => (await post(`${AUTH}/accounts:signInWithIdp?key=fake`, {
  postBody: 'providerId=google.com&id_token=' + encodeURIComponent(JSON.stringify({ sub: email, email, email_verified: true })),
  requestUri: 'http://localhost', returnSecureToken: true,
})).json();
const a = await anon(), b = await anon();
const boss = await google('boss@test.local'), other = await google('other@test.local');
await fetch(`${FS}/${ROOT}/returnAdmins/boss@test.local`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: '{"fields":{}}' });

const V = v => Array.isArray(v) ? { arrayValue: { values: v.map(V) } } : typeof v === 'number' ? { integerValue: String(v) }
  : typeof v === 'object' ? { mapValue: { fields: F(v) } } : { stringValue: v };
const F = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, V(v)]));
const commit = (writes, u) => post(`${FS}/${ROOT}:commit`, { writes }, u?.idToken);
const rec = (u, over = {}) => ({ date: '2026-12-01', time: '10:00', orderId: 'T-1', customerName: 'ทดสอบ', status: 'ชำรุด/เสียหาย',
  items: [{ sku: 'A', name: 'a', qty: 1 }], inspector: 'qc', recordedBy: { uid: u.localId, name: 'x', code: '1', station: 's' },
  photoCount: 1, thumbs: ['data:image/jpeg;base64,AA=='], ...over });
const main = (id, data) => ({ update: { name: `${ROOT}/returnReceipts/${id}`, fields: F(data) }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] });
const photo = (id, n) => ({ update: { name: `${ROOT}/returnReceipts/${id}/photos/${n}`, fields: F({ data: 'data:image/jpeg;base64,AA==' }) } });
const del = path => ({ delete: `${ROOT}/${path}` });
const get = (path, u) => fetch(`${FS}/${ROOT}/${path}`, { headers: u ? { Authorization: 'Bearer ' + u.idToken } : {} });

let failed = 0;
async function check(label, allowed, req) {
  const r = await req;
  const ok = allowed ? r.ok : r.status === 403;
  if (!ok) { failed++; console.log(await r.text()); }
  console.log(ok ? 'PASS' : 'FAIL', allowed ? 'allow' : 'deny ', label, r.status);
}
const id = 'r' + Date.now();
await check('anon creates record + photo', true, commit([main(id, rec(a)), photo(id, 0)], a));
await check('another anon reads record', true, get('returnReceipts/' + id, b));
await check('not signed in reads record', false, get('returnReceipts/' + id));
await check('create without photo', false, commit([main(id + 'n', rec(a))], a));
await check('create claiming 6 photos', false, commit([main(id + 's', rec(a, { photoCount: 6, thumbs: Array(6).fill('x') })), photo(id + 's', 0)], a));
await check('spoofed recorder uid', false, commit([main(id + 'p', rec(b)), photo(id + 'p', 0)], a));
await check('unknown status', false, commit([main(id + 'u', rec(a, { status: 'zzz' })), photo(id + 'u', 0)], a));
await check('anon overwrites record', false, commit([main(id, rec(a, { customerName: 'hack' }))], a));
await check('other anon adds photo later', false, commit([photo(id, 1)], b));
await check('anon deletes record', false, commit([del('returnReceipts/' + id)], a));
await check('unlisted Google user deletes record', false, commit([del('returnReceipts/' + id)], other));
await check('listed admin reads own admin doc', true, get('returnAdmins/boss@test.local', boss));
await check('anon makes self admin', false, commit([{ update: { name: `${ROOT}/returnAdmins/x@x.com`, fields: {} } }], a));
await check('anon saves SKU', true, commit([{ update: { name: `${ROOT}/returnSkus/A`, fields: F({ sku: 'A', name: 'a' }) } }], a));
await check('anon reads unrelated collection', false, get('orders/1', a));
await check('anon writes unrelated collection', false, commit([{ update: { name: `${ROOT}/users/${a.localId}`, fields: F({ role: 'admin' }) } }], a));
// รายการสินค้าแบบแบ่งชุด
const book = (shard, items) => ({ update: { name: `${ROOT}/returnSkuBook/${shard}`, fields: F({ items }) } });
const bookMerge = (shard, items) => ({ update: { name: `${ROOT}/returnSkuBook/${shard}`, fields: F({ items }) }, updateMask: { fieldPaths: Object.keys(items).map(k => 'items.`' + k + '`') } });
await check('anon creates SKU shard', true, commit([book('s3', { A: 'a', 'B.1': 'b' })], a));
await check('anon adds a SKU to existing shard (merge)', true, commit([bookMerge('s3', { C: 'c' })], b));
await check('anon renames a SKU (same count)', true, commit([book('s3', { A: 'a2', 'B.1': 'b', C: 'c' })], a));
await check('anon removes a SKU (shrinks shard)', false, commit([book('s3', { A: 'a2' })], a));
await check('unlisted Google user removes a SKU', false, commit([book('s3', { A: 'a2' })], other));
await check('shard id out of range', false, commit([book('s16', { A: 'a' })], a));
await check('shard id not s<number>', false, commit([book('hack', { A: 'a' })], a));
await check('shard with extra field', false, commit([{ update: { name: `${ROOT}/returnSkuBook/s4`, fields: F({ items: { A: 'a' }, role: 'x' }) } }], a));
await check('shard over 4000 entries', false, commit([book('s5', Object.fromEntries(Array.from({ length: 4001 }, (_, i) => ['k' + i, 'v'])))], a));
await check('not signed in reads shard', false, get('returnSkuBook/s3'));
await check('listed admin removes a SKU', true, commit([book('s3', { A: 'a2' })], boss));
await check('anon deletes shard doc', false, commit([del('returnSkuBook/s3')], a));
await check('listed admin deletes shard doc', true, commit([del('returnSkuBook/s3')], boss));
await check('listed admin deletes record + photo', true, commit([del(`returnReceipts/${id}/photos/0`), del('returnReceipts/' + id)], boss));
console.log(failed ? failed + ' FAILED' : 'ALL PASSED');
process.exitCode = failed ? 1 : 0;
