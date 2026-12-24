# Release vX.Y.Z · BonusBoJai

- Work ID / Issue / PR / วันเวลา / ผู้ตรวจ
- Production branch / merge SHA / CI runs และผล required checks / digest ของ CI artifact
- Vercel project / Staged deployment ID / URL เฉพาะรุ่น / source SHA / digest ของรายการไฟล์ที่ build บน Vercel
- โดเมนปลายทาง / deployment ที่ให้บริการอยู่ / หลักฐานว่าไม่มี auto-promotion
- AC01–22 / ปีภาษีและผู้ทวน / browser และอุปกรณ์ / headers, network, offline, ผล smoke ก่อนปล่อย
- Schema ก่อนและหลัง / การทดสอบข้ามรุ่นบน origin เดียวกัน / worker และ cache revision
- ความเสี่ยงคงเหลือ / เงื่อนไขหยุด / เป้าหมาย rollback และผลตรวจ compatibility / ทางออกหากย้อนรุ่นไม่ได้
- Owner อนุมัติหรือปฏิเสธ / deployment ID และโดเมนที่ครอบคลุม / เวลา / หลักฐาน
- ผู้กด Promote / เวลา / deployment ที่โดเมนชี้จริง / ผล smoke หลังปล่อย / rollback ถ้ามี / Issue ติดตาม

ใช้คู่กับ [คู่มือ CI/CD](../technical/RELEASE.md) เก็บเฉพาะข้อมูลสังเคราะห์และลิงก์ที่ไม่มี token
