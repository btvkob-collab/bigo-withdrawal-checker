import type { Metadata } from 'next';
import './globals.css';
import AppSidebar from './components/AppSidebar';

export const metadata: Metadata = {
  title: 'BIGO Withdrawal Checker',
  description: 'BIGO Withdrawal Monitoring System',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <body>
        <div className="app-shell">
          <AppSidebar />

          <main className="app-main">{children}</main>
        </div>
      </body>
    </html>
  );
}
