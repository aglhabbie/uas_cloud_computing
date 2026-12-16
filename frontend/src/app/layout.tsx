import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RuangSimpan - Cloud Storage",
  description: "Kelola dokumen dalam satu ruang penyimpanan cloud.",
};

const themeScript = `(() => { try { const t = localStorage.getItem('ruangsimpan-theme'); document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light'; } catch {} })();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
