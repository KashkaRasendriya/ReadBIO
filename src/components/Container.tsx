import type { ElementType, ReactNode } from 'react';

interface ContainerProps {
  as?: ElementType;
  className?: string;
  children?: ReactNode;
}

export default function Container({
  as: Tag = 'div',
  className = '',
  children,
}: ContainerProps) {
  return (
    <Tag className={`w-full max-w-[40rem] md:max-w-[44rem] lg:max-w-[46rem] mx-auto px-4 sm:px-6 ${className}`.trim()}>
      {children}
    </Tag>
  );
}
