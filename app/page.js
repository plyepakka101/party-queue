'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  async function create() {
    const res = await fetch('/api/rooms', { method: 'POST' });
    if (!res.ok) return setError('สร้างห้องไม่สำเร็จ ตรวจค่า Supabase');
    const room = await res.json();
    localStorage.setItem(`host:${room.code}`, room.hostToken);
    router.push(`/room/${room.code}`);
  }

  return (
    <main>
      <h1>🎵 Party Queue</h1>
      <button onClick={create}>สร้างห้อง (เครื่องที่ต่อลำโพง)</button>
      <h2>เข้าห้องเพื่อน</h2>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (code) router.push(`/room/${code}`); }}>
        <input value={code} onChange={(e) => setCode(e.target.value.trim().toUpperCase())} maxLength={5} placeholder="รหัสห้อง 5 ตัว" />
        <button>เข้าร่วม</button>
      </form>
      <p>{error}</p>
    </main>
  );
}
