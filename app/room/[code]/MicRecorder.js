'use client';
import { useEffect, useRef, useState } from 'react';
import { buildRecordingFilename, formatRecElapsed, pickRecorderMimeType } from '../../../lib/recorder.js';

const MAX_RECORD_SEC = 15 * 60;

export default function MicRecorder({ songTitle, onNotify }) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [clip, setClip] = useState(null);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const titleRef = useRef(songTitle);
  titleRef.current = songTitle;

  useEffect(() => {
    setSupported(Boolean(typeof window !== 'undefined' && window.MediaRecorder && navigator.mediaDevices?.getUserMedia));
    return () => {
      clearInterval(timerRef.current);
      recorderRef.current?.stop?.();
      streamRef.current?.getTracks?.().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    return () => {
      if (clip?.url) URL.revokeObjectURL(clip.url);
    };
  }, [clip?.url]);

  function stopRecording() {
    clearInterval(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { mime, ext } = pickRecorderMimeType();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      streamRef.current = stream;
      recorderRef.current = rec;
      chunksRef.current = [];

      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          setClip({ url, filename: buildRecordingFilename(titleRef.current, ext) });
          onNotify?.('อัดเสียงเสร็จแล้ว ฟังตัวอย่างหรือดาวน์โหลดได้เลย');
        }
      };

      rec.start(500);
      setElapsed(0);
      setRecording(true);
      timerRef.current = setInterval(() => {
        setElapsed((prev) => {
          if (prev + 1 >= MAX_RECORD_SEC) {
            stopRecording();
            return MAX_RECORD_SEC;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      onNotify?.('เปิดไมค์อัดเสียงไม่ได้ ตรวจสิทธิ์ไมโครโฟนในเบราว์เซอร์', 'error');
    }
  }

  if (!supported) return null;

  return (
    <>
      <button
        type="button"
        className={`tool-pill ${recording ? 'rec-on' : ''}`}
        onClick={recording ? stopRecording : startRecording}
      >
        {recording ? `⏹ หยุดอัด (${formatRecElapsed(elapsed)})` : '🔴 อัดเสียง'}
      </button>

      {clip && (
        <div className="rec-bar">
          <audio controls src={clip.url} />
          <a className="rec-dl" href={clip.url} download={clip.filename}>💾 ดาวน์โหลด</a>
          <button type="button" className="ghost icon-btn" aria-label="ลบไฟล์อัด" onClick={() => setClip(null)}>✕</button>
        </div>
      )}
    </>
  );
}
