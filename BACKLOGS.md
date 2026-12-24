# Backlog จาก PR #1

ทวนใน W07 ก่อนขออนุมัติ Production ตาม [คู่มือ Release](docs/technical/RELEASE.md) อ้างอิง [review รอบสาม](https://github.com/boywatz/bonus-bojai/pull/1#pullrequestreview-6495178027) ที่ commit `7c3bd78` ซึ่ง CI ผ่านครบ

| ID | ประเด็น | เกณฑ์ปิด |
| --- | --- | --- |
| BL-01 | cache หายแล้วแอปเปิดออนไลน์ได้ แต่การเปิดใหม่ยังไม่ฟื้นความพร้อมออฟไลน์ | ทดสอบลบ cache แล้วกู้เฉพาะไฟล์ใน allowlist หรือกำหนดวิธีกู้ที่ข้อความใน UI อธิบายได้จริง ตรวจเปิดซ้ำแบบ offline บน Chromium และ WebKit |
| BL-02 | ADR-003 ยัง Proposed และข้อความเรื่อง payload ครอบคลุมคำถามคงที่ `offline-readiness` ด้วย | ตอนรับรอง ADR ระบุว่าคำถามคงที่และคำตอบ boolean ใช้ได้ ยืนยันว่าไม่มีข้อมูลแผนผ่าน channel |
| BL-03 | Visual workflow เก็บภาพ แต่ยังไม่มีภาพอ้างอิงที่รับรองสำหรับเปรียบเทียบ | รับรองภาพจาก browser และ viewport ที่กำหนด เปิดการเปรียบเทียบใน CI และพิสูจน์ว่าการเปลี่ยน UI โดยไม่ตั้งใจทำให้ตรวจไม่ผ่าน |
| BL-04 | `master` ยังไม่มี branch protection ที่ตรวจพบ | ตั้งและตรวจ required checks กับ independent review ตาม W01-B |
| BL-05 | ยังไม่มีหลักฐานว่า merge แล้ว Vercel สร้าง Staged โดยโดเมนจริงคงเดิม | ยืนยันก่อน merge ตาม [AGENTS.md](AGENTS.md) และซ้อม Staged ใน W01-C หากยังไม่เชื่อม Production ให้มีหลักฐานว่าการ merge ไม่มีช่องทาง deploy ไป Production |
| BL-06 | ยังไม่ได้ตรวจบนอุปกรณ์จริง | ตรวจ standalone, offline และ update บน Android และ iOS ที่รองรับตาม W07 |

BL-05 เป็นเงื่อนไขก่อน merge ส่วนรายการอื่นให้ทวนตามช่วงที่ระบุและอีกครั้งก่อน Production เก็บสถานะงานใน GitHub Issues เมื่อมีการมอบหมาย อ้าง ID จากไฟล์นี้เพื่อเชื่อมข้อค้นพบกับงาน
