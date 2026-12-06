export const INTERMISSION_OPTIONS = [
  [0, 'ปิด (เล่นต่อทันที)'],
  [5, 'พักคั่น 5 วินาที'],
  [8, 'พักคั่น 8 วินาที'],
  [10, 'พักคั่น 10 วินาที'],
  [-1, 'หยุดรอจนกดพร้อม'],
];

export function normalizeIntermission(value) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return -1;
  return Math.min(30, n);
}

export function intermissionBadge(seconds) {
  const n = normalizeIntermission(seconds);
  if (n === -1) return '⏸ รอกดพร้อมก่อนเริ่ม';
  if (n > 0) return `⏳ พักคั่น ${n} วิ`;
  return '';
}
