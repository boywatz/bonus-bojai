# Backlog จาก PR #1

ทวนใน W07 ก่อนขออนุมัติ Production ตาม [คู่มือ Release](docs/technical/RELEASE.md) อ้างอิง [review รอบสาม](https://github.com/boywatz/bonus-bojai/pull/1#pullrequestreview-6495178027) ที่ commit `7c3bd78` ซึ่ง CI ผ่านครบ

| ID | ประเด็น | เกณฑ์ปิด |
| --- | --- | --- |
| BL-01 | **แก้แล้ว รอ review และ merge** เปิดใหม่ขณะออนไลน์แล้ว worker กู้เฉพาะไฟล์ใน allowlist ที่ SHA-256 ตรงกับรุ่นของตัวเอง | ผลตรวจอยู่ใน [ใบงาน W01](docs/work/W01.md) ครอบคลุมลบ cache, เปิดซ้ำแบบ offline และปฏิเสธไฟล์ต่างรุ่น บน Chromium และ WebKit |
| BL-02 | **ปิดแล้ว 24 ธ.ค. 2569** เจ้าของรับรอง [ADR-003](docs/technical/decisions/ADR-003.md) รวมคำถามคงที่ `offline-readiness` และการกู้ cache | ไม่มีข้อมูลแผนผ่านช่องทางนี้ ตรวจซ้ำเมื่อเพิ่มข้อความใหม่ |
| BL-03 | Visual workflow เก็บภาพ แต่ยังไม่มีภาพอ้างอิงที่รับรองสำหรับเปรียบเทียบ | รับรองภาพจาก browser และ viewport ที่กำหนด เปิดการเปรียบเทียบใน CI และพิสูจน์ว่าการเปลี่ยน UI โดยไม่ตั้งใจทำให้ตรวจไม่ผ่าน |
| BL-04 | ตั้ง branch protection บน `master` แล้ว 24 ธ.ค. 2569 บังคับ PR และ required checks 5 ตัวบน base ล่าสุด รวมผู้ดูแล ปิด force push และการลบ branch ยังไม่บังคับ approval เพราะมีผู้ร่วมงานบัญชีเดียว | เพิ่ม reviewer อีกบัญชีแล้วบังคับ independent review ตาม [คู่มือ Release](docs/technical/RELEASE.md) ระหว่างนี้บันทึกผู้ตรวจในใบงาน และซ้อมว่า PR ที่ตกถูกบล็อก |
| BL-05 | ยังไม่มีหลักฐานว่า merge แล้ว Vercel สร้าง Staged โดยโดเมนจริงคงเดิม ตรวจ 24 ธ.ค. 2569 ไม่พบ webhook, deployment, environment หรือ Actions secret บน GitHub และไม่มี check จาก Vercel บน `2ff5c9b` | ตรวจซ้ำก่อน merge ทุกครั้งตาม [AGENTS.md](AGENTS.md) และซ้อม Staged ใน W01-C เมื่อเจ้าของอนุมัติให้เชื่อม Vercel |
| BL-06 | ยังไม่ได้ตรวจบนอุปกรณ์จริง | ตรวจ standalone, offline และ update บน Android และ iOS ที่รองรับตาม W07 |

BL-05 เป็นเงื่อนไขก่อน merge ส่วนรายการอื่นให้ทวนตามช่วงที่ระบุและอีกครั้งก่อน Production เก็บสถานะงานใน GitHub Issues เมื่อมีการมอบหมาย อ้าง ID จากไฟล์นี้เพื่อเชื่อมข้อค้นพบกับงาน
