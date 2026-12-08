const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

export function mapShortcut(e) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey) return null;
  const tag = e.target?.tagName?.toUpperCase?.();
  if (TYPING_TAGS.has(tag) || e.target?.isContentEditable) return null;

  const key = String(e.key || '');
  if (key === ' ' || key.toLowerCase() === 'k') return 'toggle-play';
  if (key === 'End' || key.toLowerCase() === 'n') return 'next';
  if (key === 'ArrowUp') return 'vol-up';
  if (key === 'ArrowDown') return 'vol-down';
  if (key.toLowerCase() === 'm') return 'mute';
  if (key.toLowerCase() === 'f') return 'tv';
  if (key === '0' || key.toLowerCase() === 'q') return 'qr';
  if (key === 'Escape') return 'close';
  if (key === '/') return 'search';
  return null;
}
