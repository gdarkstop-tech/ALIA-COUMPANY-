import { cssVariables, darkColors, lightColors, palette } from '@ghayarly/tokens';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { Providers } from '@/components/Providers';
import './globals.css';

const alyamama = localFont({
  src: [
    { path: '../fonts/Alyamama_400Regular.ttf', weight: '400' },
    { path: '../fonts/Alyamama_500Medium.ttf', weight: '500' },
    { path: '../fonts/Alyamama_600SemiBold.ttf', weight: '600' },
    { path: '../fonts/Alyamama_700Bold.ttf', weight: '700' },
  ],
  variable: '--font-alyamama',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Dress My Wound Admin',
  description: 'Operations & clinical review console',
  icons: { icon: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/favicon.png`, apple: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/favicon.png` },
  robots: { index: false, follow: false },
};

// --color-logo-plate stays light in both schemes: official logos keep their colours on dark surfaces.
// --color-side: the menu is navy in both schemes.
const themeCss = `:root{${cssVariables(lightColors)}--color-logo-plate:${lightColors.surface};--color-side:${palette.navy[900]};--color-side-text:${darkColors.text};color-scheme:light}@media (prefers-color-scheme: dark){:root{${cssVariables(darkColors)}--color-side:${darkColors.surfaceSunken};color-scheme:dark}}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={alyamama.variable} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCss }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
