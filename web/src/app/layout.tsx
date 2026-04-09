import './global.css';
import { Manrope, Space_Grotesk } from 'next/font/google';

const sans = Manrope({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-sans',
});
const display = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
});

export const metadata = {
  title: 'Intelligent Task Manager',
  description: 'Nx + Next + Nest + Postgres + LLM',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru">
      <body className={`${sans.variable} ${display.variable}`}>{children}</body>
    </html>
  );
}
