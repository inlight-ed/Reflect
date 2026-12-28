import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type CardProps = Omit<HTMLAttributes<HTMLElement>, 'className'> & {
  /**
   * Required on purpose, so density is always chosen explicitly:
   * "none" for a table or a list edge to edge (like .card today), "default" for content (like .card.card-pad).
   */
  padding: 'none' | 'default';
  /** section/article when the card is a self-contained region with its own heading. */
  as?: 'div' | 'section' | 'article' | 'aside' | 'form' | 'ol';
  className?: string;
  /** With as="form": the form validates in code and shows its own messages. */
  noValidate?: boolean;
  children: ReactNode;
};

/** The base surface for grouped content. */
export function Card({ padding, as: Element = 'div', className, children, ...rest }: CardProps) {
  return <Element {...rest} className={cn('rf-card', padding === 'default' && 'rf-card--pad', className)}>{children}</Element>;
}

export type CardHeaderProps = {
  /** The card's title: a heading for a region, plain text otherwise. */
  title: ReactNode;
  /** Short context on the right: a count, a unit. Muted, never coloured. */
  meta?: ReactNode;
  /** Heading level when the card is a region with its own heading; plain text when left out. */
  level?: 2 | 3;
  id?: string;
};

/** Title row of a card that holds a table or list (padding "none"); separated from the content by one line. */
export function CardHeader({ title, meta, level, id }: CardHeaderProps) {
  const Title = level ? (`h${level}` as const) : 'span';
  return (
    <div className="rf-card__head">
      <Title className="rf-card__title" id={id}>{title}</Title>
      {meta !== undefined && <span className="rf-card__meta">{meta}</span>}
    </div>
  );
}
