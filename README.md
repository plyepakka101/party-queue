# Party Queue

แอปต่อคิวเพลง YouTube ผ่าน QR สำหรับใช้เองในกลุ่มเพื่อน

## ติดตั้ง
1. สร้างโปรเจกต์ใน Supabase แล้วรัน `supabase/schema.sql` ใน SQL Editor
   - ถ้าเคยรัน schema รุ่นก่อนแล้ว ให้รัน `supabase/upgrade.sql` แทน
2. คัดลอก `.env.example` เป็น `.env.local` แล้วใส่ค่า
   - SUPABASE_URL และ SUPABASE_SERVICE_ROLE_KEY: จากหน้าตั้งค่า API ของโปรเจกต์ (ห้ามเผยแพร่)
   - YOUTUBE_API_KEY (ไม่บังคับ): ตัวสำรองเมื่อ YouTube.js ค้นไม่ได้ สร้างจาก Google Cloud > เปิด YouTube Data API v3 > สร้าง API key
   - การค้นหาหลักใช้ YouTube.js (ไลบรารีไม่ทางการ ไม่ต้องมีคีย์ อาจพังได้เมื่อ YouTube เปลี่ยนระบบ ให้ลอง `npm update youtubei.js`)
3. `npm install` แล้ว `npm run build` และ `npm start`

## ติดตั้งเป็นแอป (PWA)
ต้องเปิดผ่าน HTTPS เช่นบน Vercel
- Android/คอม (Chrome, Edge): เมนู > ติดตั้งแอป
- iPhone (Safari): ปุ่มแชร์ > เพิ่มไปยังหน้าจอโฮม

## ใช้งาน
- รีโมตเจ้าของห้อง: กด "QR รีโมตเจ้าของห้อง" บนจอเล่นเพลง แล้วสแกนด้วยมือถือของเจ้าของเท่านั้น
- ค้นด้วยเสียง: ปุ่ม 🎙️ แสดงเฉพาะเบราว์เซอร์ที่รองรับ ต้องเปิดผ่าน HTTPS และอนุญาตไมโครโฟน (เสียงอาจถูกส่งไปประมวลผลที่ผู้ให้บริการเบราว์เซอร์)
- ทดสอบกับมือถือ: เปิดเว็บบนคอมด้วย IP ของเครื่องในวง Wi-Fi (ไม่ใช่ localhost) เพื่อให้ QR สแกนได้
- หรือ deploy ขึ้น Vercel แล้วใส่ environment variables ชุดเดียวกัน
- เครื่อง Host ต้องกด "แตะเพื่อเริ่มเล่น" หนึ่งครั้ง
