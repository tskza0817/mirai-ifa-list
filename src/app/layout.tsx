import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'みらいIFA',
  description: 'IFA登録申請・管理画面',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
