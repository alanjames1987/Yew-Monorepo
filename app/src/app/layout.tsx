import React from 'react';

// styles

import '@/styles/globals.css';

// components

import { ThemeProvider } from '@/components/theme-provider';

// Metadata

import type { Metadata } from 'next';

// setup utilities

export const metadata: Metadata = {
  title: 'Yew Search',
  description: 'Search for all your data in one place.',
};

// components

// import Sidebar from '@/components/Sidebar';

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head />
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <main className="min-h-screen w-full">{children}</main>
        </ThemeProvider>

        {/* <Sidebar /> */}
      </body>
    </html>
  );
}
