# ทดสอบ BonusBoJai บน localhost

บน master ตอนนี้ทดสอบหน้าเริ่มต้นภาษาไทย คู่มือติดตั้ง และการเปิดซ้ำแบบออฟไลน์ได้ ฟอร์มรายได้ การคำนวณโบนัส และการบันทึกแผนจะตามมาใน W02–W06

## 1. เตรียมเครื่อง

เปิด Terminal ในโฟลเดอร์ repo ที่มี package.json หากยังไม่มี checkout ให้เริ่มด้วย

```sh
git clone https://github.com/boywatz/bonus-bojai.git
cd bonus-bojai
```

ถ้ามี checkout แล้ว ให้ใช้ master เวอร์ชันล่าสุดเมื่อ working tree สะอาด

```sh
git status -sb
git switch master
git pull --ff-only
```

ตรวจเครื่องมือ

```sh
node --version
pnpm --version
```

แนะนำ Node ตามไฟล์ .node-version (24.24.0) สคริปต์รับ Node ตั้งแต่ 24.2.0 ถึงก่อน 25 ใช้ pnpm 10.34.10 หากมี Node แล้วแต่ยังไม่มี pnpm ให้ติดตั้งด้วย `npm install --global pnpm@10.34.10` จากนั้นติดตั้ง dependency ที่ root

```sh
pnpm install --frozen-lockfile --ignore-scripts
```

## 2. เปิดแอปแบบพัฒนา

```sh
pnpm run dev
```

เปิด URL ที่ Vite แสดงใน Terminal โดยปกติคือ http://localhost:5173 ค้าง Terminal ไว้และกด Ctrl+C เมื่อต้องการหยุด โหมดนี้ใช้ตรวจหน้าตาและ interaction สถานะในหน้าจอจะแจ้งให้ใช้รุ่น build สำหรับทดสอบออฟไลน์

## 3. เปิดรุ่น build เพื่อทดสอบ PWA

เปิดอีก Terminal ที่ root ของ repo หรือหยุด dev server ก่อน แล้วรัน

```sh
pnpm run build
pnpm run preview
```

เปิด http://127.0.0.1:4173 ใช้ URL นี้ให้เหมือนเดิมทุกครั้ง เพราะ localhost กับ 127.0.0.1 และพอร์ตอื่นมี cache แยกกัน

| ลองทำ | ผลที่ควรเห็น |
| --- | --- |
| เปิดครั้งแรกขณะออนไลน์ | เห็นหน้า “โบนัสออกแล้ว อย่าเพิ่งใจหาย” และสถานะเปลี่ยนเป็น “พร้อมเปิดแบบออฟไลน์” |
| กด “วิธีเพิ่มไว้บนหน้าจอหลัก” | เปิดคู่มือ กด “เข้าใจแล้ว” หรือ Esc เพื่อปิด ลองใช้ Tab และ Enter ด้วย |
| ย่อหน้าต่างหรือเปิดโหมดมือถือใน DevTools | หน้าอ่านได้ ปุ่มยังกดได้ ไม่มีการเลื่อนแนวนอน |
| หลังขึ้นว่าพร้อม เปิด Chrome DevTools → Network → Offline แล้ว reload แบบปกติ | หน้าและคู่มือยังเปิดได้ จากนั้นคืน Network เป็น Online |
| เปิดเมนูติดตั้งของ browser หากมี | ลองติดตั้งและเปิดจากไอคอน แอปยังเข้าได้ผ่าน URL ปกติ |

ใช้ reload ปกติสำหรับทดสอบ offline เพราะ hard reload อาจข้าม service worker หาก cache ถูกลบ หน้าเปิดแบบออนไลน์ได้ แต่การ reload อย่างเดียวอาจยังไม่ทำให้ออฟไลน์พร้อมอีกครั้ง ดู [Backlog](BACKLOGS.md) หากต้องการเริ่มทดสอบจากครั้งแรก ใช้โปรไฟล์ทดสอบใหม่ หรือเปิด DevTools → Application → Service Workers → Unregister และล้างข้อมูลเฉพาะ origin ทดสอบ แล้วเปิดใหม่ขณะออนไลน์

## 4. ทดลอง Planner ที่ออกแบบไว้

เปิด [UX Preview](docs/ux/preview.html) โดยตรงจากไฟล์ใน browser เช่น รัน `open docs/ux/preview.html` บน macOS ลองเพิ่มค่าตั๋ว เลื่อนเหรียญ เปิดปิดรายการ และเลื่อนเฉพาะรายการในจอมือถือ ตัวอย่างใช้ข้อมูลสมมติและไม่บันทึกแผน

## ถ้าเปิดไม่ได้

- Terminal ขึ้น `command not found` ให้ตรวจ Node และ pnpm ตามข้อ 1 แล้วเปิด Terminal ใหม่
- พอร์ต dev เปลี่ยน ให้เปิด URL ที่ Vite พิมพ์จริง หาก preview แจ้ง `EADDRINUSE` ให้หยุด preview รอบก่อนด้วย Ctrl+C แล้วลองใหม่
- Preview หาไฟล์ไม่พบ ให้รัน `pnpm run build` ก่อน และรันคำสั่งจาก root ของ repo
- รายงานปัญหาด้วย browser, เวอร์ชัน, URL, โหมด dev หรือ preview, ขั้นที่ทำ และผลที่เห็น ใช้ข้อมูลสมมติเท่านั้น

หากอยากเทียบกับชุดตรวจอัตโนมัติ ให้หยุด preview ก่อนเพื่อคืนพอร์ต 4173 แล้วรัน `pnpm exec playwright install chromium webkit` ตามด้วย `pnpm run build`, `pnpm run test:e2e` และ `pnpm run test:visual`
