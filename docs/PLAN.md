# Implementation Plan v1.0 · RC1

23 ธ.ค. 2569 · รอบ W00 · [Phase A](PHASE-A.md) / รอทวนสเปก · ยังไม่อนุมัติ coding หรือ shipment

ใช้ GitHub Issues สำหรับสถานะงานและ Backlog ตารางนี้ระบุลำดับและขอบเขต อ่าน [กติกา](../AGENTS.md) ก่อน ใช้ [ใบงาน](work/TEMPLATE.md) แยกต่อหนึ่ง slice ตารางนี้เป็นลำดับเสนอ ไม่ใช่การมอบหมาย ทุกงาน W01 เป็นต้นไปยังไม่มีผู้รับหรือจองไฟล์

## Grounding log

- ยืนยันจากคำขอ W00 — ใช้ SDLC วนรอบ, กติกาข้ามผู้ให้บริการ, คุม scope, living documents, แยก business/technical decisions และตรวจ security ตั้งแต่ design งานรอบนี้คือทบทวนและวาง repo เท่านั้น
- ยืนยัน Q1–Q5 ตาม [BDR-002](business/decisions/BDR-002.md) และ [Master](business/REQUIREMENTS.md) ใช้ Journey ประมาณเงินเข้า → เลือกงบ → ลองรายการ → บันทึกหรือทำสำเนา ตัด Auto-Split ออกจาก backlog ปัจจุบัน
- ยืนยัน [Q6–Q8](business/decisions/BDR-003.md) ฟอร์มครบ บังคับชื่อกับยอดเท่านั้น เกินงบได้ เก็บร่างอัตโนมัติแยกจาก Save และย้อนกลับฉบับยืนยันล่าสุดได้
- ยืนยัน [ทิศทาง UX](business/decisions/BDR-004.md) ใช้ [Design System](ux/DESIGN-SYSTEM.md) ร่วมทุก session ทวน [PWA](technical/decisions/ADR-003.md) เมื่ออนุมัติ W01
- [BDR-005](business/decisions/BDR-005.md) ล็อกสี 0.1 เจ้าของเท่านั้นที่ออก CR สีได้
- [BDR-006](business/decisions/BDR-006.md) เจ้าของยืนยัน [Preview 0.2](ux/preview.html) แล้ว เพิ่มตัวเลือกไอคอนในฟอร์มสร้างรายการตาม AC21
- Q9–13 ยืนยัน [React + Vite และ monorepo](technical/decisions/ADR-004.md), [IndexedDB + Dexie](technical/decisions/ADR-005.md) และ [สูงสุด 5 แผน ไม่มีบัญชี backup หรือโหมดซ่อนยอด](business/decisions/BDR-007.md)
- Q14–17 ยืนยัน [ADR-006](technical/decisions/ADR-006.md) ใช้ Modular Hexagonal สอง workspace, pnpm, feature branch + worktree แยกต่อผู้ลงมือ, PR review และ Spec Driven Development
- Q18–21 ยืนยัน [ADR-007](technical/decisions/ADR-007.md) เจ้าของอนุมัติ Idea, Requirement, Spec & Design และ Production Release ใช้ Backlog, CR สี่ระดับ และ GitHub Issues คู่กับ Markdown
- Q22 B ยืนยัน [ADR-008](technical/decisions/ADR-008.md) GitHub Actions ทำ Full CI และ Vercel ทำ CD เจ้าของกด Promote เองตาม [คู่มือ CI/CD](technical/RELEASE.md)
- รอทวนเครื่องมือเสริมและสเปก W01 ส่วนสมมติฐานข้อมูลไม่ครบและปีภาษีต้องสรุปก่อนล็อกสัญญา W02
- ขอบเขต W00 รอบนี้รวม Design System, tokens, ตัวอย่าง UX, กติกากลางและ baseline ตรวจ baseline และตัวอย่างตัวเลข ไม่มอบหมาย coding

## ลำดับส่งมอบ

ระบุ AC ที่ต้องตรวจในแต่ละชั้น รายละเอียด paths, สิ่งที่ห้ามแตะ, ผลลัพธ์, negative cases และ rollback อยู่ในใบงานที่ลิงก์ จองเฉพาะ path ย่อยที่จำเป็นเมื่อระบุผู้ทำจริง

| ใบงาน | ต้องผ่านก่อน | ผลลัพธ์ | ตรวจรับ |
| --- | --- | --- | --- |
| [W00](PHASE-A.md) | คำขอเริ่มต้น | ตรวจสเปกและความพร้อมส่งต่อ | ตรวจเอกสารและตัวเลขตัวอย่าง |
| [W01](work/W01.md) | W00 และ initial commit ที่ยืนยันแล้ว | ตั้ง monorepo และพิสูจน์เส้นทางปล่อยรุ่น | AC09, AC10, AC17, AC19 |
| [W02](work/W02.md) | W01 และผลตัดสินเรื่องปีและข้อมูลไม่ครบ | สัญญาข้อมูล เงิน และ PlanStore | AC03, AC06, AC07, AC08, AC11, AC12, AC13, AC15, AC16, AC21, AC22 |
| [W03](work/W03.md) | W02 | ประมาณรายรับและภาษี | AC01, AC02, AC03, AC05, AC11, AC12 |
| [W04](work/W04.md) | W02 ทำขนานกับ W03 ได้ | คำนวณงบและรายการ | AC04, AC05, AC06, AC13, AC14, AC18 |
| [W05](work/W05.md) | W03 และ W04 รวมบน base เดียวกันแล้ว | บันทึกแผนและกู้ร่างในเครื่อง | AC05, AC07, AC08, AC14, AC15, AC16, AC21, AC22 |
| [W06](work/W06.md) | W05 | ประกอบ Journey บนมือถือและจอใหญ่ | AC01, AC02, AC03, AC04, AC05, AC06, AC07, AC08, AC09, AC11, AC12, AC13, AC14, AC15, AC16, AC17, AC18, AC20, AC21 |
| [W07](work/W07.md) | W06 แล้วเลือก Staged ของ SHA ล่าสุดหลังรวมงานตรวจ | พิสูจน์ Release Candidate | AC01–22 |
| [W08](work/W08.md) | W07 ผ่านและเจ้าของอนุมัติ deployment ID กับโดเมนเฉพาะ | เจ้าของปล่อยรุ่นและตรวจผล | AC05, AC07, AC09, AC10, AC15, AC19 |

ก่อน W01 ต้องมี base commit สำหรับแตก branch และ worktree ตาม [กติกา](../AGENTS.md) และใบงานที่ระบุสเปกพร้อมหลักฐานการยืนยัน

W03 และ W04 ทำขนานได้เมื่อมีการมอบหมายแยกและสัญญา W02 คงที่ การเปลี่ยนสัญญาให้หยุดผู้ใช้สัญญาส่วนนั้นก่อน แล้วทดสอบรวมบน revision เดียวกัน

## Definition of Done

- ทุกงานต้องมี diff ตรงใบงาน, reviewer, ผล AC ที่เกี่ยวข้อง, หลักฐาน security และเอกสารล่าสุด ผู้ประสานงานปิด Issue หลังตรวจผลรวมตามใบงาน
- ตอนนี้รันได้เฉพาะ `node scripts/check.mjs` หลัง W01 ต้องกำหนดและรัน `pnpm install --frozen-lockfile`, `pnpm run lint`, `pnpm run lint:security`, `pnpm run typecheck`, `pnpm run test`, `pnpm run build`, `pnpm run test:e2e` และ `pnpm run test:visual` ใน CI ตามคู่มือ รวม baseline และ scan ที่บังคับใน Security
- ก่อน shipment ต้องมี release record ระบุ commit, artifact digest, ปีและผู้ตรวจภาษี, ผลทุก AC, browser, headers, diff schema, ข้อจำกัด, ผู้อนุมัติ, URL และรุ่นย้อนกลับ ถ้าตรวจยอดผิด มีข้อมูลรั่ว หรือแผนเสีย ให้หยุดและทำตามแผนฉุกเฉินที่อนุมัติในคู่มือ CI/CD ตรวจความเข้ากันได้ของ schema และ worker ก่อนย้อน ห้ามล้างข้อมูลเครื่องผู้ใช้
