# Security และ privacy gates

ทุก PR ระบุข้อมูลที่เข้า ขอบเขตที่เชื่อถือได้ ปลายทาง วิธีป้องกัน และ test ที่พิสูจน์ได้ในใบงาน ตรวจตั้งแต่ design หากตอบไม่ได้ให้ปิดทางส่งข้อมูลนั้นก่อน ใช้ข้อมูลจำลองเท่านั้น

| ขอบเขต | กฎ | หลักฐานก่อนผ่าน |
| --- | --- | --- |
| form / IndexedDB → state | ถือว่าไม่น่าเชื่อถือทั้งหมด จำกัดขนาดก่อน parse (ยกเว้นจำนวนรายการในแผน ซึ่งเจ้าของเลือกไม่จำกัดตาม [CR-001](../changes/CR-001.md)) ตรวจ strict schema, key แปลก, ID ซ้ำ, range, ยอดสะสม, version และ invariant ก่อนแทนที่ | malformed, future version, oversized, prototype keys, ข้อความ HTML ต้องไม่ทำงานและแผนเดิมปลอดภัย ตรวจเพดานและ ID ทุกแผน |
| state → DOM | แสดงข้อความด้วย React escaping ห้าม HTML ดิบ, eval, remote scripts, dynamic URL จาก input | ทดสอบชื่อที่มี markup แสดงเป็นข้อความ ปรับค่าแล้วไม่มี navigation |
| state → browser / disk | ใช้ Dexie เฉพาะใน apps/web/src/adapters/indexeddb ห้ามเขียนลง URL, logs, cookies, crash report หรือ clipboard อัตโนมัติ แจ้งก่อนเริ่มว่าเก็บ Draft ในเครื่องแม้ยังไม่กด Save ตรวจร่างเหมือนแผน ล้างร่างที่เกี่ยวข้องเมื่อยืนยันทิ้งหรือลบแผน | storage ถูกปฏิเสธ เต็ม เสีย และสองแท็บ ห้ามแสดงว่าบันทึกสำเร็จถ้าเขียนไม่ได้ |
| browser → host | static assets ภายใน origin เท่านั้น ห้าม API, tracker, analytics, third-party font, session replay หรือส่งแผนไป host แม้ same origin | ใช้ browser ใหม่กับ production build บันทึก request ทุกประเภทและ CSP violations ตรวจ allowlist ของ path คงที่ ไม่มี query/body จากแผน หลังโหลดแล้วทดลองทุก flow รวมกู้ร่าง ย้อนกลับ Save และ Clone ต้องไม่มี request จากการแก้แผน |
| repo → CI | ใช้สิทธิ์อ่านขั้นต่ำ pin actions ด้วย commit SHA ตรวจ diff workflow และ lockfile ห้าม secret, real plan, screenshot จริง, public preview โดยพลการ | ตรวจ scan, dependency review และ diff โดยผู้ตรวจอิสระ ห้ามแนบ raw output ที่มีข้อมูลอ่อนไหว |

**ข้อจำกัดที่ต้องสื่อ** เว็บโฮสต์ยังเห็นคำขอโหลดหน้าเว็บ ผู้ที่ใช้ browser profile เดียวกันและสคริปต์ใน origin เดียวกันอาจอ่านแผนได้ แอปไม่มีชั้นเข้ารหัสข้อมูลใน IndexedDB ไม่มีบัญชีหรือระบบสำรอง ล้างข้อมูลเว็บไซต์อาจเสียแผนและร่างถาวร ใช้ origin แยกสำหรับ production และ HTTPS

## บังคับใช้เป็นชั้น

1. **มีใน repo แล้ว** รัน `node scripts/check.mjs` ที่ root และ workflow baseline บน push/PR ตรวจไฟล์ใน working tree ที่ git ติดตามรวมไฟล์ใหม่ที่ไม่ถูก ignore ตรวจไฟล์หลัก ลิงก์ Markdown แบบ relative พื้นฐาน ชื่อไฟล์ส่วนตัว รูปแบบ credential บางชนิด และ pattern เสี่ยงใน source มี self-test ในคำสั่งเดียว ตรวจทั้งไฟล์จึงอาจติด comment ได้ ตรวจ source ยกเว้น scripts, tests, e2e ที่ root ซึ่งยังต้อง review ครอบคลุมเฉพาะรูปแบบที่รู้จัก ไม่ตรวจ git history, staging แยก, binary เชิงลึก หรือพฤติกรรมขณะรัน
2. **ต้องเพิ่มในงานตั้งต้นแอป** ยกเลิกข้อยกเว้น storage ของโครงสร้างเดิมใน baseline และทดสอบว่าการ import Dexie นอก adapter, การเข้าถึง browser storage โดยตรง และการ import app จาก core ตกใน CI ใช้ ESLint AST rules จำกัด globals, imports และ sink ข้างต้น รวม alias และ computed access ที่ตรวจได้ ใช้ strict TS, สแกน secret ด้วย Gitleaks, ตรวจ dependency ทั้ง dev และ runtime ด้วย pnpm audit --audit-level high ที่ root ให้ high/critical ตก ตรวจ package scripts ก่อนติดตั้งและ lockfile ทุกครั้ง CI ต้องตกเมื่อเครื่องมือตรวจล้มเหลว ตั้ง required checks และ review บน host โดยเจ้าของหรือผู้ได้รับสิทธิ์ ห้ามแก้ rule ให้ผ่านงานรายครั้ง
3. **ก่อนปล่อย** ตั้ง HTTP headers ที่ static host ทดสอบกับ build จริง เริ่มจาก CSP ด้านล่าง สร้าง hash สำหรับ inline script ที่จำเป็นจาก artifact สุดท้าย ตรวจทุก build ว่าไม่มี inline ที่ไม่ได้อนุญาต ห้ามผ่อน script policy ด้วย unsafe-inline หรือ unsafe-eval ตรวจ CSS ที่ framework สร้างและใช้ hash หรือไฟล์ local ถ้าจำเป็น ห้ามปิด CSP เพื่อแก้หน้าเปล่า

```text
Content-Security-Policy: default-src 'none'; script-src 'self' <build-hashes>; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
Referrer-Policy: no-referrer
X-Content-Type-Options: nosniff
```

เป็นแม่แบบ ต้องแทน placeholder และพิสูจน์ว่าโหลด/ทำงานได้จริง ตรวจทั้ง request และ DOM เนื่องจาก [connect-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src) คุมเพียงบางช่องทาง

ถ้าพบการรั่ว ให้หยุดส่งมอบ แยก artifact แจ้งเจ้าของด้วยข้อมูลที่ปิดบังแล้ว ตรวจขอบเขตและให้ผู้มีสิทธิ์ถอน credential ถ้าเกี่ยวข้อง ย้อนรุ่นที่ปลอดภัย เพิ่ม regression test และทบทวนก่อนเปิดใหม่ ห้าม rewrite history หรือลบหลักฐานเอง

## PWA ใน W01

แม่แบบ CSP ด้านบนยังปิด worker และ manifest ให้เพิ่ม worker-src 'self' และ manifest-src 'self' ใน build ของ PWA คง connect-src 'none' สำหรับหน้าแอป ใช้ CSP ของไฟล์ worker แยก โดยอนุญาต connect-src 'self' เท่าที่ใช้โหลด static allowlist ตาม [ADR-003](decisions/ADR-003.md) ตรวจ cache และ network ใน context ที่เปิด worker และที่ bypass worker ด้วย

baseline ปัจจุบันยังห้าม fetch ทุกไฟล์ที่อยู่ในขอบเขต source หากต้องใช้ใน worker ให้ W01 เพิ่มกฎเฉพาะ path และตรวจ AST, URL ที่ build กำหนด, GET, origin, query และ negative tests ก่อนเปิดใช้ ห้ามยกเว้น worker ทั้งไฟล์หรือผ่อนกฎฝั่ง UI ตรวจคำขอติดตั้งและอัปเดตแยกจากการแก้แผนซึ่งต้องไม่สร้าง request ตรวจ generated worker ใน apps/web/dist/ เพิ่มจาก source ด้วย
