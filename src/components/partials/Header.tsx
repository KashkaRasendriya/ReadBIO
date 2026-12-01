import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Container from '@/components/Container';

export default function Header() {
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);

  const isHomePage = pathname === '/';
  const isWritingPage = pathname.startsWith('/writing');

  useEffect(() => {
    let ticking = false;
    const update = () => {
      setScrolled(window.scrollY > 16);
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return (
    <Container as="header" className="w-full max-w-full flex justify-center items-center">
      <div
        data-site-header
        className={`w-max max-w-[calc(100vw-6.5rem)] fixed top-0 z-40 mt-5 bg-muted-foreground/40 backdrop-blur-md border border-border rounded-full p-1 transition-shadow duration-300 ${
          scrolled ? 'shadow-md' : ''
        }`}
      >
        <nav aria-label="Main navigation" className="flex items-center">
          <ul className="flex items-center gap-1">
            <li>
              <Link
                to="/"
                className={`text-sm sm:text-base font-medium transition-colors duration-200 block px-4 sm:px-5 py-2 rounded-full hover:text-headings ${
                  isHomePage ? 'text-headings bg-muted-foreground/40' : ''
                }`}
              >
                Home
              </Link>
            </li>
            <li>
              <Link
                to="/writing"
                className={`text-sm sm:text-base font-medium transition-colors duration-200 block px-4 sm:px-5 py-2 rounded-full hover:text-headings ${
                  isWritingPage ? 'text-headings bg-muted-foreground/40' : ''
                }`}
              >
                Writing
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </Container>
  );
}
