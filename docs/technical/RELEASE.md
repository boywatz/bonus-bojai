# CI/CD และการปล่อย BonusBoJai MVP

ใช้ [ADR-008](decisions/ADR-008.md) และ [Security](SECURITY.md) ทุกครั้ง สถานะ W00 มีเฉพาะ baseline.yml ใน repo ขั้นตอนด้านล่างคือข้อกำหนดสำหรับ W01 เป็นต้นไป ตรวจสถานะจริงจาก GitHub และ Vercel ก่อนอ้างว่าเปิดใช้งานแล้ว

## 1. เส้นทางส่งมอบ

| เหตุการณ์ | GitHub Actions | Vercel | ผู้รับผิดชอบ |
| --- | --- | --- | --- |
| ทำงานใน worktree | ตรวจในเครื่องตามใบงาน | Local | ผู้เขียน |
| Push branch และเปิด PR | ตรวจ revision ล่าสุด | Preview สำหรับตรวจ UX | ผู้เขียนกับ reviewer |
| Merge เข้า production branch | ตรวจซ้ำบน SHA ที่รวมจริง | สร้าง Staged Production ให้ทดสอบที่ URL เฉพาะ | Coordinator |
| ยืนยัน release | ตรวจผลและหลักฐานของ SHA เดียวกัน | เจ้าของกด Promote deployment ที่ทดสอบ | Owner |
| หลังปล่อย | บันทึกผลใน Issue และ release record | Smoke ที่ production domain | ผู้ตรวจและเจ้าของ |

ใช้สาม environment คือ Local, Preview และ Production โดย Staged เป็นสถานะของ Production ใช้ข้อมูลสมมติในทุกการทดสอบ ห้ามนำข้อมูลจริงไปใส่ Preview หรือ URL เฉพาะรุ่น IndexedDB แยกตาม origin จึงต้องรักษา production origin เดิมและทดสอบการเปลี่ยนรุ่นบน origin เดียวกันในพื้นที่จำลองด้วย

## 2. ตั้งค่าครั้งแรกใน W01

1. ตรวจ repo, default branch และ production branch จริงให้ตรงกัน อย่าเดาว่าเป็น main ตรวจสิทธิ์ของบัญชีที่ merge และบัญชีเจ้าของ รวมถึงข้อจำกัดของแผนบริการ
2. เปิด [GitHub branch protection](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) กำหนด PR, independent review อย่างน้อยหนึ่งคนที่ GitHub ยอมรับ, required checks ชื่อไม่ซ้ำและตรงกับ jobs ที่รันจริง ตรวจซ้ำเมื่อ head หรือ base เปลี่ยน ปิด direct push, force push และการ bypass ของผู้รวมงาน หาก reviewer ใช้บัญชีเดียวกับผู้เขียน ห้ามนับเป็น approval อิสระของ GitHub
3. ใช้ [Vercel Git Integration](https://vercel.com/docs/git) กับ project ของเว็บ กำหนด root ที่ repo, Node และ pnpm ให้ตรง CI, install ด้วย pnpm install --frozen-lockfile, build ด้วย pnpm run build และ output เฉพาะ apps/web/dist ตรวจว่าแก้ packages/core แล้วเว็บถูก build ด้วย ไม่ใส่ Vercel deploy token ใน Actions
4. ก่อนเชื่อมโดเมนจริง ป้องกันการเผยแพร่ครั้งแรกโดยไม่ได้รับอนุมัติ ใช้พื้นที่ทดลองที่ไม่มีข้อมูลจริง ตรวจสิทธิ์เข้าถึง URL ของ Preview และ Staged ด้วย เพราะ URL เหล่านี้อาจถูกเปิดได้แม้ยังไม่ Promote
5. ที่ Settings → Environments → Production → Branch Tracking ปิด **Auto-assign Custom Production Domains** ตาม [Vercel manual promotion](https://vercel.com/docs/deployments/promoting-a-deployment) ให้เจ้าของเป็นผู้เดียวที่ใช้สิทธิ์ Promote ไม่ให้ agent เข้าถึงบัญชีหรือ credential ที่มีสิทธิ์นี้ ตรวจว่าไม่มี deploy hook หรือ workflow อื่นที่ปล่อยข้ามขั้น
6. ซ้อมด้วย PR ทดสอบในพื้นที่ที่อนุมัติ ตรวจว่าการทดสอบที่ตกบล็อก merge, PR ที่ผ่านมี Preview, merge แล้วเกิด Staged และ production domain ทุกตัวคง deployment เดิม หรือยังไม่ผูกโดเมนในรุ่นแรก บันทึกหลักฐานก่อนให้ Agent รวมงาน หากบังคับไม่ได้หยุดที่ PR แล้วแจ้งเจ้าของ ห้ามเปิด repo สาธารณะหรือเปลี่ยนแพ็กเกจบริการเอง

## 3. Quality gates ที่ต้องสร้างใน W01

| Workflow | ผลที่ต้องตรวจ |
| --- | --- |
| baseline.yml | ตรวจเอกสาร กฎพื้นฐาน และ palette lock ด้วย node scripts/check.mjs |
| ci.yml | frozen lockfile, lint, import boundaries, typecheck, unit, contract, component และ production build |
| security.yml | Gitleaks, dependency audit, security lint และ negative tests ตาม Security |
| e2e.yml | Playwright กับ static build รวม flow ที่สร้างแล้ว, offline, storage, CSP และ network privacy |
| visual.yml | ภาพอ้างอิง UX06, responsive, reduced motion, keyboard และ accessibility |

ตรวจ PR และ push ที่ production branch ให้ครบ ใช้สิทธิ์ขั้นต่ำ pin action ด้วย commit SHA ห้ามให้โค้ด PR เข้าถึง secret ของ host ใช้ผลจาก build ของ revision เดียวกันหรือ build ซ้ำด้วย toolchain ที่ตรึงไว้ ห้ามให้ workflow หนึ่งถือว่าอีก workflow เสร็จแล้วเพราะเริ่มพร้อมกัน เริ่มด้วย smoke ที่ตรวจ shell ได้จริงใน W01 แล้วเติม AC ตามแต่ละงาน ห้ามนับ test ที่ยังไม่มีหรือถูกข้ามว่าผ่าน

## 4. ตรวจและปล่อยรุ่นใน W07–W08

- ใช้ [แม่แบบ release](../releases/TEMPLATE.md) เสนอเลข vMAJOR.MINOR.PATCH ระบุ SHA และ deployment ID เสมอ แยก digest ของ CI artifact ออกจาก deployment ที่ Vercel build เอง เก็บ digest ของรายการไฟล์พร้อม hash จากผล build ของ Vercel ด้วย ห้ามสรุปว่าไฟล์เหมือนกันจาก SHA เพียงอย่างเดียว
- W07 ตรวจ AC01–22, security, ปีภาษี, schema compatibility และการย้อนรุ่นกับข้อมูลจำลอง ทดสอบ URL ของ Staged ที่ระบุ ตรวจกฎ CSP, โหลดหน้า, คำนวณ, เพิ่มและปรับรายการ, Save/เปิดใหม่, กู้ร่าง, offline หลัง cache พร้อม และตรวจว่าไม่มี request จากข้อมูลแผน
- หาก build ใหม่แม้ใช้ SHA เดิม ให้ตรวจ deployment ID ใหม่และขออนุมัติใหม่ หากตรวจไม่ผ่านให้คงรุ่นเดิมและเปิด Issue แก้ไข
- W08 เจ้าของตรวจสรุปความเสี่ยง รุ่น เป้าหมายและแผนย้อนกลับ แล้วกด Promote เฉพาะ Staged ที่ทดสอบแล้ว ห้ามเลือก Preview หรือสั่ง rebuild แทน รอจนโดเมนชี้ไป deployment นั้น ตรวจซ้ำด้วยโปรไฟล์ทดสอบแยกจากผู้ใช้จริง บันทึกผลก่อนปิด Issue

## 5. เมื่อรุ่นใหม่มีปัญหา

ยอดผิด ข้อมูลรั่ว แผนเสีย หรือโหลดไม่ได้ ให้หยุดปล่อยเพิ่ม แจ้งเจ้าของทันที พร้อมหลักฐานที่ไม่มีข้อมูลจริง ดำเนินการตามแผนฉุกเฉินที่เจ้าของอนุมัติไว้

- ตรวจ eligibility ของ [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback) และความเข้ากันได้กับ IndexedDB ที่ถูกอัปเกรดแล้วก่อนย้อนโดเมน Hobby จำกัดที่รุ่นก่อนหน้าทันที บันทึกรุ่นสำรองที่ใช้ได้จริงทุกครั้ง
- ถ้ารุ่นเดิมอ่าน schema ใหม่ไม่ได้ ให้ระงับการใช้งานส่วนเสี่ยงและส่งรุ่นแก้ที่อ่านข้อมูลได้ผ่านขั้นตรวจและอนุมัติเดิม รุ่นแรกที่ไม่มีตัวเลือกย้อนให้ใช้แผนถอนหน้าที่อนุมัติไว้ ห้ามล้างข้อมูลผู้ใช้
- การสลับโดเมนไม่ย้อนฐานข้อมูลหรือ cache ในเครื่อง ทดสอบทั้งโปรไฟล์ใหม่และโปรไฟล์ที่มี worker รุ่นปัญหา จัดส่ง worker แก้ไขเมื่อจำเป็นตาม [ADR-003](decisions/ADR-003.md) ตรวจการกลับมาออนไลน์ draft และการเปิดแผนเดิมซ้ำ บันทึกผลและ regression test
