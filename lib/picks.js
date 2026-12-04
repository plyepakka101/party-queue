export const QUICK_PICKS = [
  'เพลงฮิตติดชาร์ต',
  'Silly Fools',
  'COCKTAIL',
  'Bodyslam',
  'Three Man Down',
  'Tilly Birds',
  'Potato',
  'ไผ่ พงศธร',
  'มนต์แคน แก่นคูน',
  'ลูกทุ่งฮิต',
  'เพลงยุค 90',
  'สากลฮิต',
];

export function pushRecentSearch(list, query, limit = 5) {
  const clean = String(query ?? '').trim();
  if (!clean || /^https?:\/\//i.test(clean)) return Array.isArray(list) ? list.slice(0, limit) : [];
  const lower = clean.toLowerCase();
  const rest = (Array.isArray(list) ? list : []).filter((item) => String(item).toLowerCase() !== lower);
  return [clean, ...rest].slice(0, limit);
}
