import { StrictMode, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { useShell } from './pwa/status'
import './style.css'

const states = {
  checking: 'กำลังเตรียมไฟล์สำหรับใช้แบบออฟไลน์',
  ready: 'พร้อมเปิดแบบออฟไลน์',
  unavailable: 'ยังไม่พร้อมใช้ออฟไลน์ ลองเปิดใหม่เมื่อเชื่อมต่ออินเทอร์เน็ต',
  update: 'มีรุ่นใหม่ เมื่อพร้อมให้ออกจากแอปและปิดทุกแท็บของโบนัสโบใจ แล้วเปิดอีกครั้ง',
}

function Pocket() {
  return (
    <div className="pocket" aria-hidden="true">
      <svg
        viewBox="0 0 320 212"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect
          x="28"
          y="64"
          width="262"
          height="110"
          rx="22"
          fill="var(--pressed)"
          stroke="var(--brand)"
        />
        <g transform="rotate(-14 110 75)">
          <rect x="52" y="45" width="150" height="84" rx="10" fill="var(--sun)" />
          <rect x="62" y="54" width="130" height="66" rx="6" />
        </g>
        <g className="bill" transform="rotate(10 212 66)">
          <rect x="120" y="23" width="146" height="92" rx="10" fill="var(--mint)" />
          <rect x="130" y="33" width="126" height="72" rx="6" />
          <circle cx="193" cy="69" r="25" fill="var(--surface)" />
          <path d="M185 62v4m16-4v4m-12 6q4 6 9 0" />
        </g>
        <g className="coin">
          <circle cx="102" cy="70" r="35" fill="var(--sun)" />
          <circle cx="102" cy="70" r="29" stroke="var(--caution)" strokeWidth="1.8" />
          <path d="M90 62v4m24-4v4m-18 6q6 8 12 0" strokeWidth="4" />
          <path d="M83 71h4m30 0h4" stroke="var(--pop)" strokeWidth="5" />
        </g>
        <g stroke="var(--brand)">
          <rect x="24" y="89" width="270" height="116" rx="24" fill="var(--pop)" />
          <rect x="24" y="82" width="270" height="116" rx="24" fill="var(--tint)" />
          <rect
            x="33"
            y="91"
            width="252"
            height="98"
            rx="17"
            strokeDasharray="4 5"
            strokeWidth="1.5"
            stroke="var(--pop)"
          />
          <path d="M302 122h-36a19 19 0 0 0 0 38h36z" fill="var(--pop)" />
          <circle cx="267" cy="141" r="9" fill="var(--sun)" />
          <path d="M127 133v4m41-4v4m-29 9q9 10 18 0" strokeWidth="6" />
          <path d="M34 16v22m-11-11h22M292 35v16m-8-8h16" />
        </g>
      </svg>
    </div>
  )
}
function App() {
  const { state, online } = useShell()
  const help = useRef<HTMLDialogElement>(null)
  return (
    <div className="shell">
      <header className="flex items-center justify-between">
        <div className="brand flex items-center">
          <img src="/icons/192.png" alt="" width="32" height="32" />
          โบนัสโบใจ
        </div>
        <span className="tag">{online ? 'ออนไลน์' : 'ออฟไลน์'}</span>
      </header>
      <main>
        <Pocket />
        <h1>
          โบนัสออกแล้ว
          <br />
          อย่าเพิ่งใจหาย
        </h1>
        <p>มาจัดสรรให้โบใจในหน้าเดียว</p>
        <button type="button" onClick={() => help.current?.showModal()}>
          วิธีเพิ่มไว้บนหน้าจอหลัก
        </button>
        <div className="status" role="status">
          {import.meta.env.DEV ? 'โหมดพัฒนา · ทดสอบออฟไลน์ได้ในรุ่นที่ build แล้ว' : states[state]}
        </div>
      </main>
      <footer>รุ่นทดสอบการติดตั้ง · ยังไม่มีการบันทึกแผน</footer>
      <dialog ref={help} aria-labelledby="help-title">
        <h2 id="help-title">เพิ่มโบนัสโบใจไว้ใกล้มือ</h2>
        <p>
          <strong>iPhone หรือ iPad</strong>
          <br />
          เปิดใน Safari แตะปุ่มแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”
        </p>
        <p>
          <strong>Android หรือคอมพิวเตอร์</strong>
          <br />
          เปิดเมนูของเบราว์เซอร์ เลือก “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก” หากมีตัวเลือกนี้
        </p>
        <p>ใช้ผ่านเว็บได้เสมอโดยไม่ต้องติดตั้ง</p>
        <form method="dialog">
          <button type="submit">เข้าใจแล้ว</button>
        </form>
      </dialog>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
