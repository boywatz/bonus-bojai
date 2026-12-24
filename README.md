# โบนัสโบใจ · BonusBoJai

เว็บหน้าเดียวสำหรับคนทำงานในไทยที่อยากรู้ว่าโบนัสหลังประมาณภาษีจะพอจ่ายหนี้ ใช้จ่าย และเก็บได้เท่าไร แผนอยู่ในเบราว์เซอร์

**สถาปัตยกรรมที่เลือก** React + Vite และ IndexedDB ผ่าน Dexie บันทึกได้ 5 แผนในเครื่อง อ่าน [Modular Hexagonal และ pnpm Workspaces](docs/technical/decisions/ADR-006.md) และ [การเก็บข้อมูล](docs/technical/decisions/ADR-005.md) ก่อนออกแบบงาน

**สถานะ** [Phase A · เอกสาร v1.0 RC1](docs/PHASE-A.md) พร้อมให้เจ้าของทวน รวม PWA shell จาก W01-A แล้ว ช่วงนี้พัฒนาบน local และยังไม่เชื่อม Vercel Production

ทดสอบด้วยตัวเองบน localhost ตาม [RUNBOOK](RUNBOOK.md)

## เริ่มทำงาน

เปิด [ดัชนี Wiki](docs/wiki/INDEX.md) และ [สถานะส่งต่อ](docs/wiki/HANDOFF.md) ก่อนเลือกเอกสารตามใบงาน

อ่าน [กติกากลาง](AGENTS.md) แล้วดู [ลำดับงาน](docs/PLAN.md) กับ GitHub Issue ที่ได้รับมอบหมาย ก่อนแก้ไฟล์ทุกครั้ง สำหรับเครื่องมือที่ไม่อ่าน AGENTS.md อัตโนมัติ ให้ orchestrator แนบข้อความนี้ทุกครั้ง โดยแทนค่าช่องในวงเล็บ

> อ่าน AGENTS.md และ docs/PLAN.md จาก repo ที่ checkout อยู่ก่อน งานหน้าจอให้อ่าน docs/ux/DESIGN-SYSTEM.md ด้วย ลงมือเฉพาะงาน [ID + ลิงก์ใบงานและ Issue] ในบทบาท [role] ตามขอบเขต [paths] บน [base SHA + branch + worktree] ตาม [สเปกและ revision ที่ยืนยัน] รายงานผลตรวจและส่งต่องานตามกติกากลาง หากไม่มีใบงานให้อ่านและเสนอแผนเท่านั้น

| คำถาม | เอกสาร |
| --- | --- |
| แนวคิดเริ่มจากอะไร | [ร่างต้นฉบับ](PRODUCT.md) และ [ผลทบทวน](docs/business/REVIEW.md) |
| ลูกค้าต้องทำอะไรได้ ตรวจรับอย่างไร | [Master requirements](docs/business/REQUIREMENTS.md) · [เหตุผลธุรกิจ](docs/business/decisions/) |
| ใช้อะไรสร้าง เก็บข้อมูลและป้องกันการรั่วอย่างไร | [Tech stack และสัญญาข้อมูล](docs/technical/DESIGN.md) · [Security](docs/technical/SECURITY.md) · [ADR](docs/technical/decisions/) |
| หน้าตาและการโต้ตอบ | [UX/UI Design System](docs/ux/DESIGN-SYSTEM.md) · [ทดลองปรับเงิน](docs/ux/preview.html) · [Tokens](docs/ux/tokens.css) · [PWA](docs/technical/decisions/ADR-003.md) |
| ติดตามสถานะและเปลี่ยนขอบเขตอย่างไร | [กติกา](docs/technical/decisions/ADR-007.md) · [แม่แบบ Issue](.github/ISSUE_TEMPLATE/work.md) · [แม่แบบ CR](docs/changes/TEMPLATE.md) |
| ตรวจและปล่อยรุ่นอย่างไร | [คู่มือ CI/CD](docs/technical/RELEASE.md) · [บันทึกการปล่อยรุ่น](docs/releases/TEMPLATE.md) |
| จะเริ่มและส่งงานอย่างไร | [แผน](docs/PLAN.md) · [สเปกงานแรก W01](docs/work/W01.md) · [แม่แบบใบงาน](docs/work/TEMPLATE.md) · [PR](.github/pull_request_template.md) · [แม่แบบบันทึกการตัดสินใจ](docs/DECISION.md) |

ตรวจพื้นฐานจาก root ด้วย `node scripts/check.mjs` บน Node 24 ไม่ต้องติดตั้ง package อ่านขอบเขตการตรวจใน Security ก่อนตีความผล
