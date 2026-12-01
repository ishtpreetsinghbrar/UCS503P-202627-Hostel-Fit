import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { apiVersion } from '@hostelfit/contracts';
import './globals.css';

export const metadata: Metadata = {
  title: 'HostelFit | Student Portal',
  description:
    'Mess Calorie & Workout Tracker for hostel students. Private student workspace.',
  other: { 'hostelfit-api-contract': apiVersion },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a tabIndex={0} className="skip-link" href="#main-content">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
