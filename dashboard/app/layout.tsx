import type { Metadata } from 'next';
import '@xyflow/react/dist/style.css';
import './style.css';

export const metadata: Metadata = { title: 'ArcLine', description: 'Visual application composition' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
