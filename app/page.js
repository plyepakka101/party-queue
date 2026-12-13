'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Idle from './Idle.js';
import { LIBRARY_MODES, generateProfileCode, normalizeProfileCode } from '../lib/profile.js';

const FEATURES = [
  ['📱', 'สแกน QR เข้าห้อง', 'ไม่ต้องโหลดแอปหรือสมัครสมาชิก'],
  ['⚖️', 'สลับคิวเท่าเทียม', 'ทุกคนได้เพลงของตัวเอง'],
  ['📚', 'คลังเพลงซิงก์ข้ามเครื่อง', 'ย้ายเครื่องได้ ไม่ต้องค้นเพลงใหม่'],
  ['🎤', 'โหมดคาราโอเกะ', 'ค้นเฉพาะแนวร้องตาม + เนื้อเพลงซิงก์'],
  ['🙅', 'โหวตข้าม & เชียร์เพลง', 'โหวตข้ามและกด 👍 ดันเพลงได้'],
  ['📺', 'โหมดทีวีและรีโมต', 'คุมเพลงจากมือถือเจ้าของห้อง'],
];

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastRoom, setLastRoom] = useState('');
  const [libraryMode, setLibraryMode] = useState('shared');
  const [profileId, setProfileId] = useState('');
  const [importCode, setImportCode] = useState('');
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => {
    const last = localStorage.getItem('lastRoom');
    if (last) fetch(`/api/rooms/${last}`).then((res) => res.ok && setLastRoom(last)).catch(() => {});

    let pid = normalizeProfileCode(localStorage.getItem('profileId'));
    if (!pid) {
      pid = generateProfileCode();
      localStorage.setItem('profileId', pid);
    }
    setProfileId(pid);
    fetch(`/api/profile?id=${encodeURIComponent(pid)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setSavedCount(d.songs?.length ?? 0);
      })
      .catch(() => {});
  }, []);

  async function create() {
    setBusy(true);
    setError('');
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerProfile: profileId, libraryMode }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setBusy(false);
      return setError(data?.error ?? 'สร้างห้องไม่สำเร็จ ลองใหม่อีกครั้ง');
    }
    localStorage.setItem(`host:${data.code}`, data.hostToken);
    localStorage.setItem('lastRoom', data.code);
    router.push(`/room/${data.code}`);
  }

  async function switchProfile(e) {
    e.preventDefault();
    const pid = normalizeProfileCode(importCode);
    if (!pid) return setError('รหัสโปรไฟล์ต้องมีตัวอักษร/ตัวเลขอย่างน้อย 4 ตัว');
    setError('');
    const res = await fetch(`/api/profile?id=${encodeURIComponent(pid)}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok || !data) return setError('โหลดโปรไฟล์ไม่สำเร็จ');
    localStorage.setItem('profileId', pid);
    localStorage.setItem('favorites', JSON.stringify(data.favorites ?? []));
    setProfileId(pid);
    setImportCode('');
    setSavedCount(data.songs?.length ?? 0);
    setNotice(`ย้ายโปรไฟล์ ${pid} สำเร็จ (พบ ${data.songs?.length ?? 0} เพลง, เพลงโปรด ${data.favorites?.length ?? 0} เพลง)`);
  }

  function startFreshProfile() {
    const fresh = generateProfileCode();
    localStorage.setItem('profileId', fresh);
    localStorage.setItem('favorites', '[]');
    setProfileId(fresh);
    setSavedCount(0);
    setError('');
    setNotice(`เริ่มต้นโปรไฟล์ใหม่แล้ว (${fresh}) — ไม่มีเพลงที่บันทึกไว้เดิม`);
  }

  async function copyProfile() {
    if (!profileId) return;
    try {
      await navigator.clipboard.writeText(profileId);
      setNotice(`คัดลอกรหัสโปรไฟล์ ${profileId} แล้ว`);
    } catch {}
  }

  return (
    <main className="home">
      <header className="bar">
        <span className="brand"><img src="/icon-192.png" alt="" />Party Queue</span>
        <span className="chip">ต่อคิวเพลงกับเพื่อนบนลำโพงเดียว</span>
        {profileId && <span className="chip">🔑 โปรไฟล์ <b>{profileId}</b></span>}
      </header>

      <section className="panel">
        <div className="stage tall">
          <Idle text="พร้อมเปิดปาร์ตี้" />
        </div>
        <label className="row" style={{ marginTop: 12 }}>
          <span>📚 คลังเพลงของห้อง</span>
          <select value={libraryMode} onChange={(e) => setLibraryMode(e.target.value)}>
            {LIBRARY_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        <div className="row wrap">
          <button className="big" disabled={busy} onClick={create}>
            {busy ? 'กำลังสร้าง…' : '▶ สร้างห้อง (เครื่องที่ต่อลำโพง)'}
          </button>
          {lastRoom && <button className="ghost" onClick={() => router.push(`/room/${lastRoom}`)}>↩ กลับห้อง {lastRoom}</button>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p><small>{notice}</small></p>}
      </section>

      <section className="panel">
        <h2>เข้าห้องเพื่อน</h2>
        <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (code) router.push(`/room/${code}`); }}>
          <input style={{ flex: '1 1 150px' }} value={code} onChange={(e) => setCode(e.target.value.trim().toUpperCase())} maxLength={5} placeholder="รหัสห้อง 5 ตัว" />
          <button>เข้าร่วม</button>
          <button type="button" className="ghost" disabled={code.length !== 5} onClick={() => router.push(`/room/${code}/display`)}>🖥️ จอที่ 2</button>
        </form>

        <details className="settings-box">
          <summary>🔑 ย้ายเครื่อง / ซิงก์คลังเพลงส่วนตัว ({savedCount} เพลง)</summary>
          <div className="settings-group">
            <div className="row wrap">
              <span>รหัสโปรไฟล์ของคุณ: <b>{profileId || '—'}</b></span>
              <button type="button" className="ghost" onClick={copyProfile}>📋 คัดลอก</button>
              <button type="button" className="ghost" onClick={startFreshProfile}>🆕 เริ่มใหม่ (คลังว่าง)</button>
            </div>
            <form className="row" onSubmit={switchProfile}>
              <input
                value={importCode}
                maxLength={16}
                onChange={(e) => setImportCode(e.target.value.trim().toUpperCase())}
                placeholder="ใส่รหัสโปรไฟล์จากเครื่องเดิมเพื่อดึงเพลงมาด้วย"
              />
              <button type="submit">📲 ย้ายมาเครื่องนี้</button>
            </form>
          </div>
        </details>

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
