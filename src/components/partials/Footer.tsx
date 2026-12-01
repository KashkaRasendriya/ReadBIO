import Container from '@/components/Container';

interface FooterProps {
  authorName?: string;
}

export default function Footer({ authorName }: FooterProps) {
  return (
    <Container as="footer" className="pt-16 sm:pt-24">
      <p data-reveal className="text-center text-muted-foreground text-sm [overflow-wrap:anywhere]">
        &copy; {new Date().getFullYear()}. {authorName?.trim() || 'Portfolio'}.
      </p>
    </Container>
  );
}
