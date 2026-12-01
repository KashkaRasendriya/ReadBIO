import { useEffect, useRef, type ReactNode } from 'react';
import Footer from '@/components/partials/Footer';
import Header from '@/components/partials/Header';
import SwitchTheme from '@/components/SwitchTheme';
import { useScrollReveal } from '@/hooks/useScrollReveal';

interface PublicLayoutProps {
  authorName?: string;
  pageTitle?: string;
  metaDescription?: string;
  revealKey: string | number;
  children: ReactNode;
}

export default function PublicLayout({
  authorName,
  pageTitle,
  metaDescription,
  revealKey,
  children,
}: PublicLayoutProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  useScrollReveal(containerRef, revealKey);

  useEffect(() => {
    document.title = pageTitle || authorName || 'Portfolio';
    if (metaDescription) {
      const descMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
      if (descMeta) descMeta.content = metaDescription;
    }
    const robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (robotsMeta) robotsMeta.content = 'index, follow';
  }, [authorName, pageTitle, metaDescription]);

  return (
    <div ref={containerRef} className="min-h-dvh overflow-x-clip bg-background text-foreground pb-12">
      <Header />
      <main className="pt-24">{children}</main>
      <Footer authorName={authorName} />
      <SwitchTheme />
    </div>
  );
}
