export function computeRms(bytes) {
  if (!bytes || !bytes.length) return 0;
  let sum = 0;
  for (let i = 0; i < bytes.length; i++) {
    const v = (bytes[i] - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / bytes.length));
}

export function scoreGrade(score) {
  if (score >= 95) return { grade: '🏆 S+', label: 'ระดับศิลปิน! เวทีลุกเป็นไฟ!' };
  if (score >= 88) return { grade: '🌟 S', label: 'เสียงดีมาก! เพื่อนๆ ปรบมือรัว!' };
  if (score >= 80) return { grade: '🎤 A', label: 'ร้องมันส์มาก! เอาอีกเพลงเลย!' };
  if (score >= 70) return { grade: '👏 B', label: 'สนุกใช้ได้! วอร์มเสียงพร้อมแล้ว!' };
  if (score > 0) return { grade: '🎵 C', label: 'เน้นมันส์ไม่เน้นตรงคีย์ ปาร์ตี้ต่อ!' };
  return { grade: '🔇', label: 'ไม่ได้ยินเสียงร้องเลย ลองจับไมค์ใกล้ขึ้นอีกนิด!' };
}

export function evaluateKaraokeScore({ activeSamples = 0, totalSamples = 0, energySum = 0, peakCount = 0 } = {}) {
  if (activeSamples < 5 || totalSamples <= 0) {
    return { score: 0, ...scoreGrade(0) };
  }
  const activityRatio = Math.min(1, activeSamples / Math.max(20, totalSamples * 0.55));
  const avgEnergy = Math.min(1, (energySum / activeSamples) / 0.16);
  const peakBonus = Math.min(1, peakCount / 18);

  const raw = 62 + activityRatio * 18 + avgEnergy * 13 + peakBonus * 7;
  const score = Math.min(100, Math.max(60, Math.round(raw)));
  return { score, ...scoreGrade(score) };
}
