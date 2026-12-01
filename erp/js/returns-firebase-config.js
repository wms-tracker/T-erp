// ===================================================================
// Firebase ของ "ระบบรับสินค้ารีเทิร์น" เท่านั้น — โปรเจกต์ Tong-wms
// (ERP หน้าอื่นยังใช้ firebase-config.js ของ tong-erp ตามเดิม)
//
// ค่าจาก: Firebase Console → Tong-wms → ⚙️ Project settings → General → Your apps
// ค่าชุดนี้อยู่ในโค้ดหน้าเว็บได้ (ความปลอดภัยขึ้นกับกฎ erp/returns.firestore.rules)
// ห้ามใส่ Service Account หรือ private key
// ไม่ใส่ databaseURL: ระบบนี้ไม่ได้ใช้ Realtime Database
// ===================================================================
export const returnsFirebaseConfig = {
  apiKey: "AIzaSyDqEE0tqE1rgeB9MD3ZSrTy5RBznWrHUWE",
  authDomain: "tong-wms.firebaseapp.com",
  projectId: "tong-wms",
  messagingSenderId: "971808668057",
  appId: "1:971808668057:web:0ef5886a5bc1cb3f53fb08",
};
