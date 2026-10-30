import { Fragment, createElement, type ReactNode } from 'react';

type Primitive = string | number | null | undefined;
type RichValue = ReactNode | ((chunks: ReactNode) => ReactNode);

// `<tag>text</tag>` calls values.tag(text); `{name}` inserts values.name
const TOKEN = /<(\w+)>([\s\S]*?)<\/\1>|\{(\w+)\}/g;

/**
 * Fills placeholders in a message string. Returns a string when every value
 * is a string or number, and a React node when any value is an element or a
 * tag function.
 */
export function formatMessage(
  message: string,
  values?: Record<string, Primitive>
): string;
export function formatMessage(
  message: string,
  values: Record<string, RichValue>
): ReactNode;
export function formatMessage(
  message: string,
  values: Record<string, RichValue> = {}
): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of message.matchAll(TOKEN)) {
    parts.push(message.slice(last, match.index));
    const [, tag, inner, name] = match;
    if (tag) {
      const wrap = values[tag];
      const content = formatMessage(inner, values);
      parts.push(typeof wrap === 'function' ? wrap(content) : content);
    } else {
      const value = values[name];
      parts.push(typeof value === 'function' ? null : value);
    }
    last = match.index + match[0].length;
  }
  parts.push(message.slice(last));

  return parts.every(
    (part) => part == null || ['string', 'number'].includes(typeof part)
  )
    ? parts.join('')
    : createElement(Fragment, null, ...parts);
}

export const formatDate = (
  value: Date | string | number,
  options?: Intl.DateTimeFormatOptions
) => new Intl.DateTimeFormat('en', options).format(new Date(value));

export const formatNumber = (
  value: number,
  options?: Intl.NumberFormatOptions
) => new Intl.NumberFormat('en', options).format(value);
