import './globals.css';
import AppBanners from './AppBanners.js';

export const metadata = {
  title: 'Party Queue',
  appleWebApp: { capable: true, title: 'Party Queue', statusBarStyle: 'black' },
};
export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#101318' };

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <body>
        <AppBanners />
        {children}
      </body>
    </html>
  );
}
