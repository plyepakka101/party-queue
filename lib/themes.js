export const THEMES = [
  { id: 'default', label: '🌈 ปกติ (Default)' },
  { id: 'neon', label: '🔥 Neon Rave' },
  { id: 'cyberpunk', label: '⚡ Cyberpunk' },
  { id: 'sunset', label: '🌅 Sunset Glow' },
  { id: 'ocean', label: '🌊 Ocean Breeze' },
  { id: 'midnight', label: '🌙 Midnight Minimal' },
];

export function isValidTheme(id) {
  return THEMES.some((t) => t.id === id);
}
