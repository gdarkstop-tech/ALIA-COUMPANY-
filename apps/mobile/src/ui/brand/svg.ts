import { useId } from 'react';

/** Ids inside an SVG must be unique per document: in the browser every inline drawing shares one page. */
export function useSvgId(tag: string): string {
  return `${tag}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

/** Decoration: say what it means in text next to it. */
export const DECORATIVE = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true } as const;
