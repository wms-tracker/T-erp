// Emulator (Auth + Firestore) ของระบบรีเทิร์น ใช้กฎจริงจาก erp/returns.firestore.rules
// ใช้:  node emulators.mjs   แล้ว  node rules-check.mjs
// เปิดหน้าเว็บ:  http://localhost:8099/erp/returns.html?emulator=1
// (Java อ่าน path ภาษาไทยไม่ได้ จึงคัดลอกกฎไปไว้ในโฟลเดอร์ temp)
import { copyFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const work = join(tmpdir(), 'returns-emulator');
mkdirSync(work, { recursive: true });
copyFileSync(new URL('../../returns.firestore.rules', import.meta.url), join(work, 'firestore.rules'));
writeFileSync(join(work, 'firebase.json'), JSON.stringify({
  firestore: { rules: 'firestore.rules' },
  emulators: { firestore: { port: 8085 }, auth: { port: 9099 }, ui: { enabled: false } },
}, null, 2));
const p = spawn('firebase emulators:start --only firestore,auth --project demo-tong-wms', { cwd: work, stdio: 'inherit', shell: true });
p.on('exit', c => process.exit(c ?? 0));
