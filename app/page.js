'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Idle from './Idle.js';

const FEATURES = [
  ['📱', 'สแกน QR เข้าห้อง', 'ไม่ต้องโหลดแอปหรือสมัครสมาชิก'],
  ['⚖️', 'สลับคิวเท่าเทียม', 'ทุกคนได้เพลงของตัวเอง'],
  ['🎙️', 'ค้นด้วยเสียง', 'พูดชื่อเพลงได้ในเบราว์เซอร์ที่รองรับ'],
  ['🎤', 'โหมดคาราโอเกะ', 'ค้นเฉพาะแนวร้องตาม'],
  ['🙅', 'โหวตข้ามเพลง', 'ตั้งจำนวนโหวตได้'],
  ['📺', 'โหมดทีวีและรีโมต', 'คุมเพลงจากมือถือเจ้าของห้อง'],
];

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastRoom, setLastRoom] = useState('');

  // offer to go back to the last room if it still exists
  useEffect(() => {
    const last = localStorage.getItem('lastRoom');
    if (last) fetch(`/api/rooms/${last}`).then((res) => res.ok && setLastRoom(last)).catch(() => {});
  }, []);

  async function create() {
    setBusy(true);
    setError('');
    const res = await fetch('/api/rooms', { method: 'POST' }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setBusy(false);
      return setError(data?.error ?? 'สร้างห้องไม่สำเร็จ ลองใหม่อีกครั้ง');
    }
    localStorage.setItem(`host:${data.code}`, data.hostToken);
    localStorage.setItem('lastRoom', data.code);
    router.push(`/room/${data.code}`);
  }

  return (
    <main className="home">
      <header className="bar">
        <span className="brand"><img src="/icon-192.png" alt="" />Party Queue</span>
        <span className="chip">ต่อคิวเพลงกับเพื่อนบนลำโพงเดียว</span>
      </header>

      <section className="panel">
        <div className="stage tall">
          <Idle text="พร้อมเปิดปาร์ตี้" />
        </div>
        <div className="row wrap">
          <button className="big" disabled={busy} onClick={create}>
            {busy ? 'กำลังสร้าง…' : '▶ สร้างห้อง (เครื่องที่ต่อลำโพง)'}
          </button>
          {lastRoom && <button className="ghost" onClick={() => router.push(`/room/${lastRoom}`)}>↩ กลับห้อง {lastRoom}</button>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <section className="panel">
        <h2>เข้าห้องเพื่อน</h2>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (code) router.push(`/room/${code}`); }}>
          <input value={code} onChange={(e) => setCode(e.target.value.trim().toUpperCase())} maxLength={5} placeholder="รหัสห้อง 5 ตัว" />
          <button>เข้าร่วม</button>
          <button type="button" className="ghost" disabled={code.length !== 5} onClick={() => router.push(`/room/${code}/display`)}>🖥️ จอที่ 2</button>
        </form>
        <div className="tiles">
          {FEATURES.map(([icon, title, detail]) => (
            <div className="tile" key={title}>
              <span aria-hidden="true">{icon}</span>
              <b>{title}</b>
              <small>{detail}</small>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
