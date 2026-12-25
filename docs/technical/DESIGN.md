# Technical Specification v1.0 · BonusBoJai MVP

RC1 · ดู [สถานะ Phase A](../PHASE-A.md) และ [Master](../business/REQUIREMENTS.md) สำหรับเงื่อนไขการยืนยันก่อนเริ่มแต่ละงาน

ยืนยัน React + Vite, monorepo และ IndexedDB + Dexie ใน W00 ตาม [ADR-004](decisions/ADR-004.md) และ [ADR-005](decisions/ADR-005.md) ยืนยัน Modular Hexagonal สอง workspace และ pnpm ตาม [ADR-006](decisions/ADR-006.md) ตารางเครื่องมือเสริมเป็นข้อเสนอ RC1 ให้ทวนพร้อม W01 และตรึงรุ่นที่เข้ากันตอนติดตั้ง ยังไม่มี package ติดตั้ง

## เครื่องมือ

| ส่วน | ข้อกำหนด |
| --- | --- |
| Toolchain | Node 24, pnpm Workspaces, root private, pnpm-lock.yaml เดียว, pnpm install --frozen-lockfile, TypeScript strict + noUncheckedIndexedAccess, ESLint flat config และ Prettier เลือก patch ที่เข้ากันเมื่อเริ่ม W01 |
| หน้าเว็บ | React + Vite, Tailwind CSS อ้าง [tokens](../ux/tokens.css), native controls, SVG local, CSS และ Web Animations API ตาม [Design System](../ux/DESIGN-SYSTEM.md) |
| State | useReducer + Context สำหรับ session ที่เปิด แยก string ที่พิมพ์ค้างจากค่าที่ตรวจแล้ว คำนวณผลด้วย pure functions ใน core |
| Data | Zod schema ใน core เป็นแหล่งเดียวของรูปข้อมูล plan และ draft ชนิด TypeScript สร้างจาก schema ตรวจ invariant ใน core ตาม [ADR-009](decisions/ADR-009.md), IndexedDB ผ่าน Dexie adapter เท่านั้น |
| PWA | เสนอ vite-plugin-pwa + Workbox แบบ injectManifest ตรวจไฟล์ที่ cache ตาม [ADR-003](decisions/ADR-003.md) ไม่เปิด runtime caching ทั่วไป |
| Verify | Vitest, Testing Library + user-event, Playwright Chromium และ WebKit, axe-core, keyboard และ device จริง |
| Delivery | pnpm run build ที่ root เรียก [Vite build](https://vite.dev/guide/static-deploy.html) ของเว็บ เสิร์ฟเฉพาะ apps/web/dist บน Vercel ผ่าน Git Integration ตาม [ADR-008](decisions/ADR-008.md) ใช้ [GitHub Actions และ Owner Promote](RELEASE.md) ตรวจ headers และ [Security](SECURITY.md) ไม่มี API หรือ runtime secret |

## Modular Hexagonal · ขอบเขตที่ยืนยัน

โครงสร้างเป้าหมายเริ่มสร้างเมื่ออนุมัติ W01 เท่านั้น ระบุ apps/web และ packages/core ใน pnpm-workspace.yaml ที่ root ตรึง pnpm รุ่นเดียวใน packageManager และ CI ให้ web อ้าง core ด้วย workspace:* ผ่าน public exports เท่านั้น ประกาศ dependency ใน workspace ที่ใช้จริงและตรวจว่า build core ก่อน web หากใช้ compiled exports

~~~text
apps/web/src/
  app/                   ประกอบ adapter กับ use cases ที่จุดเริ่มแอป
  features/              income, budget, expenses, plans และ React state
  components/ui/         ส่วนแสดงผลร่วม
  adapters/indexeddb/    Dexie, schema version, migration และ mapping
  pwa/                   worker, install และ update
packages/core/src/
  domain/                money, tax, bonus, budget และกฎแผน
  application/           use cases และ ports/plan-store.ts
  index.ts               public exports
tests/                   contracts, domain, adapter และ UI
e2e/                     production build
~~~

| ฝั่งที่เรียก | เรียกได้ | ข้อห้าม |
| --- | --- | --- |
| domain | pure TypeScript ภายใน domain และ zod | ห้าม React, Dexie, DOM, network, เวลาและ ID แบบสุ่มในสูตร |
| application | domain และ port ที่เป็นเจ้าของ | ห้าม import adapter หรือ app |
| React features | public API ของ core, UI และ use cases ที่รับเข้ามา | ห้าม deep import, DB และสูตรที่ซ้ำกับ core |
| Dexie adapter | port, types และ validator ที่ core export กับ Dexie | ห้ามพึ่ง React หรือส่ง object ของ Dexie ออกนอก adapter |
| app | ประกอบ instance และส่ง dependency ผ่านพารามิเตอร์ | ห้ามทำ business logic ใน bootstrap |

ตัวอย่าง Save จาก React → savePlan ตรวจข้อมูลและกฎใน core → PlanStore.commit → Dexie transaction → ผลลัพธ์กลับ UI ส่วนการเลื่อน Slider เรียกเฉพาะการคำนวณในหน่วยความจำ กำหนดทิศ import ด้วย ESLint และ package exports ใน W01 ตรวจ core บน Node โดยไม่มี browser globals

เริ่มด้วย port เดียวที่สะท้อนงานจริง มี list, load, readDraft, writeDraft, commit, discardDraft, deletePlan, deleteUnreadablePlan และ discardUnreadableDraft แบบ async สองคำสั่งหลังลบได้เฉพาะ record ที่ตรวจไม่ผ่าน และ UI ต้องให้ผู้ใช้ยืนยันก่อนเรียก ใช้ข้อมูลธรรมดาและผลลัพธ์ที่จำแนก invalid, conflict, limit, quota และ unavailable ได้ ไม่ expose ตารางหรือ generic CRUD ให้ UI ส่งเวลาและ ID เข้าผ่านขอบเขตแอป ทดสอบสัญญาเดียวกันกับ in-memory fake และ Dexie จริง

หากมีงาน backend ที่อนุมัติภายหลัง จึงเพิ่ม apps/api และตัวเชื่อม HTTP ตาม ADR-004 แยกโมดูลโฆษณาออกจากข้อมูลแผนโดยสิ้นเชิง ไม่สร้าง workspace เปล่าหรือ SDK ล่วงหน้า

## สัญญาข้อมูล v1

IndexedDB ชื่อ bonusbojai มีสอง object stores แยกรุ่นโครงสร้าง DB จาก schemaVersion ของข้อมูล ตัวอย่าง PRODUCT §5 เป็นร่างก่อน release ไม่มีการนำเข้าโดยอัตโนมัติ

| ส่วน | ข้อมูล |
| --- | --- |
| plans | key id, schemaVersion, revision เพิ่มต่อการ Save สำเร็จ เก็บไม่เกิน MAX_PLANS = 5 ตาม [BDR-007](../business/decisions/BDR-007.md) |
| drafts | key planId หรือช่อง new สำหรับแผนใหม่และสำเนา เสนอหนึ่งร่างต่อช่อง มี schemaVersion, draftId, draftRevision, baseRevision, updatedAt, payload อนุญาตชื่อแผนยังไม่ครบ |
| plan | id, name, updatedAt ISO UTC, payoutMonth 1–12, payoutYearBE, taxRuleId (null เมื่อไม่ใช้กฎภาษี), includeSalary boolean, income, expenses[] |
| income | netMonthlySatang?, grossMonthlySatang?, annualBeforeBonusSatang?, deductionsSatang?, bonus, taxChoice แยกค่าที่ไม่รู้จาก 0 |
| bonus | kind fixed + amountSatang หรือ months + hundredths และ basisSatang? อิงลำดับใน Master เมื่อไม่ได้ระบุฐานเอง |
| taxChoice | kind auto หรือ percent + rateBps (0–10000) หรือ amount + amountSatang (ไม่เกินโบนัส) เก็บสมมติฐานรายได้และลดหย่อนไว้ทุกโหมด |
| expense | id, name, amountSatang, enabled boolean (เริ่มเปิด), iconId?, category?, priority? (must/should/nice), sliderMaxSatang? หมวดต้องครอบคลุม R04 จัดเก็บรายจ่าย ออมและลงทุนแบบเดียวกัน |

เสนอเก็บ iconId เป็นรหัสคงที่ในชุดไอคอนภายในแอป เก็บต่อรายการใน Draft, Save และ Clone หากไม่มีรหัสให้แสดงไอคอนเริ่มต้น ห้ามอ้างด้วยลำดับแถว ชื่อ หมวด URL หรือ SVG ที่ผู้ใช้ส่งมา

เสนอให้ช่วง Slider เริ่มที่ 0 ปลายช่วงใช้ค่าสูงสุดระหว่างยอดปัจจุบันกับเพดานที่ระบุ ถ้าไม่ระบุให้ตั้งช่วงอัตโนมัติเท่างบตั้งต้น (ขั้นต่ำ 1 บาท) ถ้ายังไม่ทราบงบตั้งต้นใช้ยอดเมื่อเปิดฟอร์ม และคำนวณช่วงใหม่เมื่องบตั้งต้นเปลี่ยน ตาม [CR-002](../changes/CR-002.md) คงช่วงขณะลาก พิมพ์เกินช่วงได้และขยายช่วงตาม ห้ามตัดยอดเมื่อแก้เพดาน ตัวคำนวณรายจ่ายอ่านเฉพาะ enabled และ amountSatang ผลต่างงบติดลบได้

ใช้ crypto.randomUUID() สร้าง id ตรวจไม่ซ้ำใน collection สำหรับแผน และภายในแผนสำหรับรายการ ชื่อ trim 1–100 code points ไม่รับ control characters ปฏิเสธ unknown keys ทุกระดับ เงินและสัดส่วนเก็บเป็น safe integer ไม่ติดลบ ตรวจยอดรวมด้วย ช่องเงิน UI แปลงจาก decimal string ไม่เกิน 2 ตำแหน่ง ไม่รับ exponent, NaN หรือ Infinity เก็บค่าที่กำลังพิมพ์แยกจากผลล่าสุด

ใช้ BigInt ภายในคูณหาร เก็บเป็น number ใน IndexedDB หลังตรวจช่วง 100 bps = 1% ปัด half-up ถึงสตางค์ที่โบนัสจากเดือน ค่าเหมา ภาษีรายปีหลังรวมทุกขั้น ภาษีจากอัตราเอง และเงินเดือนประมาณ อัตราจริงปัดเพื่อแสดงสองตำแหน่งเท่านั้น ห้ามบันทึกยอดคำนวณทับ input ใช้ปีรับเงินเลือกชุดกฎที่ตรวจแล้ว แสดงข้อจำกัดเมื่อไม่มีชุดกฎ ห้ามสลับปีเงียบ ๆ

## วงจรข้อมูลและเงื่อนไขที่ต้องทดสอบ

1. อ่านและตรวจ schema ก่อนใช้ทุก record หากเปิด DB ไม่ได้หรือพบข้อมูลเสีย ให้ระบุสถานะ ทำงานชั่วคราวใน memory ได้ ห้าม seed ทับ ห้ามล้าง DB หรือ downgrade เมื่อรุ่นไม่เข้ากัน
2. เปิด working copy ในหน่วยความจำ Clone คัดลอกลึกและใช้ id ใหม่ทั้งแผนและรายการ คง iconId เดิม ร่างไม่ใช้ช่องแผนที่ Save เตือนก่อนทิ้งงานหรือแทนที่ร่าง new
3. เก็บร่างหลังหยุดแก้ 250 ms หรือจบ gesture ห้ามเขียนทุกเฟรม จัดคิวต่อร่าง ตรวจ draftId, draftRevision และ baseRevision ใน transaction ทุกครั้ง ห้ามทับข้อมูลที่อีกแท็บเปลี่ยน ก่อนสลับแผนให้รอการเขียนสำเร็จ pagehide เป็นเพียง best effort
4. Save ยกเลิก timer รอการเขียนที่เริ่มแล้วและกันคำสั่งซ้ำ เปิด readwrite transaction ครอบ plans และ drafts อ่าน revision และตรวจร่างอีกครั้ง ถ้าเป็นแผนใหม่ให้ตรวจจำนวนด้วย MAX_PLANS จาก core ภายใน transaction แล้วใช้ add ป้องกัน id ชน ถ้าแก้ของเดิมให้ตรวจ expected revision ก่อน update โดยไม่ใช้ช่องเพิ่ม
5. เพิ่ม revision ของแผนและลบเฉพาะร่างที่ตรงกันใน transaction เดียวกัน แสดงว่าสำเร็จเมื่อ commit แล้วเท่านั้น หากขัดแย้ง เต็ม หรือเขียนพลาดให้ abort ทั้งชุด คง working copy และแจ้งทางเลือก ห้าม retry แบบทับอีกแท็บ ทดสอบ 4 → 5 พร้อมกันสองแท็บและกรณีบันทึกฉบับที่ 5 ซ้ำตาม AC08,16,22
6. การย้อนกลับลบเฉพาะร่างที่ตรงกันแล้วโหลด Save ล่าสุด การลบแผนหลังยืนยันให้ตรวจ revision และลบแผนพร้อมร่างที่เกี่ยวข้องใน transaction เดียว ป้องกัน timer เก่าสร้างร่างคืน ไม่มีไฟล์ backup, account หรือ cloud sync ใน MVP

## use cases และการเปิดฐานข้อมูล · W05

หน้าจอเรียกเฉพาะ `createPlanner` จาก core ส่วน `apps/web/src/app/planner.ts` เป็นจุดเดียวที่ต่อ Dexie, ID และเวลาเข้ากับ use cases

- working copy หนึ่งชุดคือ editor หนึ่งตัว คำสั่งเขียนร่างและ Save ทำทีละคำสั่งตามลำดับ Save ใช้เนื้อหา ณ ตอนกด สิ่งที่แก้ระหว่าง Save กลายเป็นร่างของ revision ใหม่
- สร้างใหม่และทำสำเนาปฏิเสธเมื่อครบ MAX_PLANS และตรวจซ้ำตอน Save ร่าง new ที่ค้างอยู่ยังเปิดทำต่อได้ สำเนาใช้ชื่อเดิมและ ID ใหม่ทั้งหมด
- มีร่าง new ค้าง ต้องทำต่อหรือทิ้งก่อนเริ่มแผนใหม่ ร่างของแผนที่อ่านไม่ได้ไม่บังการเปิดแผนที่บันทึกไว้ และแยกร่างจากรุ่นใหม่กว่าออกจากร่างเสีย Save ที่กดระหว่างย้อนกลับไม่บันทึกอะไร
- อ่าน storage ไม่ได้ยังทำงานใน memory ได้ การเขียนร่างและ Save รายงาน unavailable
- adapter เปิดฐานข้อมูลตามสภาพที่มีโดยไม่ประกาศ schema และสร้าง store เฉพาะฐานข้อมูลใหม่ที่ว่าง ถ้ารุ่นใหม่กว่าหรือ store ไม่ครบจะไม่อ่าน ไม่เขียน และไม่แก้ การเปิดแบบประกาศ schema ทำให้ Dexie เพิ่ม store และเลขรุ่นของฐานข้อมูลที่รุ่นใหม่เขียนได้

## UX และ PWA ตั้งแต่ W01

ประกอบ BudgetSummary และกระเป๋าแบบย่อสำหรับจอเตี้ยจาก selector เดียวกัน ตรึงงบไว้เหนือพื้นที่เลื่อนรายการบนมือถือ ทดสอบ standalone, offline และการสลับรุ่นโดยไม่เสียร่าง แยก cache ของไฟล์แอปออกจาก IndexedDB ของผู้ใช้

## กรณีขอบของสัญญา RC1

- W02 ใช้ schemaVersion 1 แยกจากเวอร์ชันสเปกและ DB รุ่นฐานเริ่ม revision 1 การแก้และลบตรวจ expectedRevision แผนใหม่ใช้ null การเขียนร่างใช้คู่ draftId และ draftRevision ป้องกันแท็บเก่าทับร่างใหม่ ห้ามใช้เวลาแทน revision
- กรณีสองแท็บสร้างใหม่ ช่อง new เก็บได้หนึ่งร่าง ผู้แพ้การเขียนร่างต้องคง working copy พร้อมเตือน ไม่รับประกันกู้สำเนาที่ยังไม่เขียนหลังปิดแท็บ ตรวจ AC22 ทั้งที่ UI และที่ port โดยให้คำสั่งสองรายการพยายามใช้ช่องสุดท้ายจริง ห้ามลบร่างคนละ draftId
- pay period เป็นเดือนกับปีพุทธศักราชที่ผู้ใช้เลือก ใช้ UTC เฉพาะเวลาแก้ไข ค่า optional ที่ไม่ได้ระบุให้ละฟิลด์ ห้ามใช้ falsy check แทนการตรวจว่ามีค่า หน่วยเดือนและอัตรารับทศนิยมไม่เกินสองตำแหน่ง ยอดเกินงบเป็นผลลัพธ์มีเครื่องหมาย ไม่ใช่ข้อผิดพลาดของข้อมูลเข้า
- เก็บภาษีที่เลือกใน taxChoice และเก็บตัวแปรเดิมสำหรับคำนวณซ้ำ เมื่อใช้ auto หรือคำนวณ M จาก Gross ต้องระบุ taxRuleId ที่ใช้จริง ไม่พบกฎให้แจ้งผลลัพธ์ส่วนที่คำนวณไม่ได้ ให้ผู้ใช้กรอกเองหรือแก้ข้อมูลก่อน Save เฉพาะเมื่อขาดผลจำเป็นสำหรับงบที่เลือก
- เสนอ category เป็น home, travel, fun, tax, savings, investment, other ส่วน iconId ใช้ home, pig, plane, game, cat, gift ตามตัวอย่าง โดยไม่ผูกกับหมวด ให้ตัวเลือกเริ่มต้นเป็น pig เมื่อไม่มี iconId การเพิ่มชุดรูปให้ทวนกับ UX04
- หากข้อมูลค้างผิดรูป แสดงผลล่าสุดพร้อมสถานะยังไม่ใช้ค่าใหม่ ห้าม Save จนแก้ ผ่านการตรวจเฉพาะฟิลด์ที่จำเป็นต่อโหมดนั้น ห้ามแปลงข้อมูลที่เสียเป็นแผนว่าง แสดงผลแก้ในหน่วยความจำได้แม้ storage ล้มเหลวและแจ้งความเสี่ยงก่อนออก
