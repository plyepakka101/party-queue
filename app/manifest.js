export default function manifest() {
  return {
    name: 'Party Queue',
    short_name: 'Party Queue',
    description: 'ต่อคิวเพลง YouTube กับเพื่อนผ่าน QR',
    lang: 'th',
    start_url: '/',
    display: 'standalone',
    background_color: '#101318',
    theme_color: '#101318',
    icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })),
  };
}
