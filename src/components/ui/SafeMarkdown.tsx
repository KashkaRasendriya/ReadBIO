import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { sanitizeHref, sanitizeImageSrc } from '@shared/sanitize';

interface SafeMarkdownProps {
  content?: string | null;
  className?: string;
}

/**
 * XSS-safe Markdown renderer built on react-markdown + remark-gfm.
 * - Strictly NO rehype-raw and ZERO dangerouslySetInnerHTML (fixes S1)
 * - Enforces safe protocol allowlist on links and images (fixes S3)
 */
export default function SafeMarkdown({ content, className = '' }: SafeMarkdownProps) {
  if (!content || !content.trim()) return null;

  return (
    <div className={`min-w-0 w-full [overflow-wrap:anywhere] ${className}`.trim()}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url, key) => {
          if (key === 'src') {
            return sanitizeImageSrc(url) ?? '';
          }
          return sanitizeHref(url) ?? '';
        }}
        components={{
          a: ({ href, children, ...props }) => {
            const safe = sanitizeHref(href);
            if (!safe) {
              return <span className="text-foreground [overflow-wrap:anywhere]">{children}</span>;
            }
            const isExternal = safe.startsWith('http://') || safe.startsWith('https://');
            return (
              <a
                {...props}
                href={safe}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                className="underline decoration-border underline-offset-2 transition-colors hover:text-headings [overflow-wrap:anywhere]"
              >
                {children}
              </a>
            );
          },
          table: ({ children, ...props }) => (
            <div className="my-4 w-full overflow-x-auto">
              <table {...props}>{children}</table>
            </div>
          ),
          img: ({ src, alt }) => {
            const safeSrc = sanitizeImageSrc(src);
            if (!safeSrc) return null;
            return (
              <img
                src={safeSrc}
                alt={alt || ''}
                loading="lazy"
                decoding="async"
                className="rounded-lg border border-border/60 max-w-full h-auto"
              />
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
