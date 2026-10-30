import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createElement, isValidElement, type ReactElement } from 'react';
import { formatDate, formatMessage, formatNumber } from './formatMessage';

describe('formatMessage', () => {
  it('returns the message unchanged without placeholders', () => {
    assert.strictEqual(formatMessage('Sign in'), 'Sign in');
  });

  it('fills string and number placeholders into a string', () => {
    assert.strictEqual(
      formatMessage('{statusCode} - {error}', {
        statusCode: 404,
        error: 'Page Not Found',
      }),
      '404 - Page Not Found'
    );
  });

  it('leaves a missing value empty', () => {
    assert.strictEqual(formatMessage('Hi {name}!', {}), 'Hi !');
  });

  it('wraps tags with the matching function and returns a node', () => {
    const node = formatMessage('<strong>{title}</strong> requested', {
      title: 'Alien',
      strong: (chunks) => createElement('strong', null, chunks),
    }) as ReactElement<{ children: unknown[] }>;

    assert.ok(isValidElement(node));
    const [before, strong, after] = node.props.children as [
      string,
      ReactElement<{ children: unknown }>,
      string,
    ];
    assert.strictEqual(before, '');
    assert.strictEqual(strong.type, 'strong');
    assert.strictEqual(strong.props.children, 'Alien');
    assert.strictEqual(after, ' requested');
  });
});

describe('formatDate and formatNumber', () => {
  it('format in English', () => {
    assert.strictEqual(
      formatDate('2024-03-05T00:00:00Z', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }),
      'March 5, 2024'
    );
    assert.strictEqual(formatNumber(12345), '12,345');
  });
});
