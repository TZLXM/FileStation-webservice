import { BadRequestException } from '@nestjs/common';
import {
  absoluteShareUrl,
  normalizeForwardedPrefix,
  normalizePublicBaseUrl,
  resolvePublicBaseUrl,
  sharePath,
} from './public-base-url';

function expectInvalidBaseUrl(fn: () => unknown): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as BadRequestException).getResponse()).toMatchObject({
      code: 'INVALID_PUBLIC_BASE_URL',
    });
    return;
  }
  throw new Error('expected the value to be rejected');
}

function request(overrides: {
  protocol?: string;
  headers?: Record<string, string | string[] | undefined>;
} = {}) {
  return {
    protocol: overrides.protocol ?? 'http',
    headers: overrides.headers ?? {},
  } as any;
}

describe('public base URL resolution', () => {
  describe('normalizePublicBaseUrl', () => {
    it('treats an empty value as automatic detection', () => {
      expect(normalizePublicBaseUrl('')).toBeNull();
      expect(normalizePublicBaseUrl('   ')).toBeNull();
      expect(normalizePublicBaseUrl(null)).toBeNull();
    });

    it('keeps the configured origin and sub-path without a trailing slash', () => {
      expect(normalizePublicBaseUrl('https://files.example.com')).toBe('https://files.example.com');
      expect(normalizePublicBaseUrl('https://files.example.com/fs/')).toBe('https://files.example.com/fs');
      expect(normalizePublicBaseUrl(' http://127.0.0.1:8080/app ')).toBe('http://127.0.0.1:8080/app');
    });

    it.each([
      ['a relative path', '/fs'],
      ['an unsupported scheme', 'ftp://files.example.com'],
      ['embedded credentials', 'https://user:pass@files.example.com'],
      ['a query string', 'https://files.example.com/fs?x=1'],
      ['a fragment', 'https://files.example.com/fs#top'],
      ['parent-directory segments', 'https://files.example.com/fs/../admin'],
      ['encoded parent-directory segments', 'https://files.example.com/fs/%2e%2e/admin'],
      ['a backslash', 'https://files.example.com/fs\\admin'],
      ['repeated slashes', 'https://files.example.com/fs//nested'],
    ])('rejects %s', (_caseName, value) => {
      expectInvalidBaseUrl(() => normalizePublicBaseUrl(value));
    });
  });

  describe('normalizeForwardedPrefix', () => {
    it('normalizes a plain prefix', () => {
      expect(normalizeForwardedPrefix('/fs')).toBe('/fs');
      expect(normalizeForwardedPrefix('/fs/')).toBe('/fs');
      expect(normalizeForwardedPrefix('//fs//nested//')).toBe('');
      expect(normalizeForwardedPrefix(undefined)).toBe('');
      expect(normalizeForwardedPrefix('/')).toBe('');
    });

    it('refuses values that could escape the base path', () => {
      expect(normalizeForwardedPrefix('/fs/../admin')).toBe('');
      expect(normalizeForwardedPrefix('fs')).toBe('');
      expect(normalizeForwardedPrefix('/fs\\admin')).toBe('');
    });
  });

  describe('resolvePublicBaseUrl', () => {
    it('prefers the configured value over request headers', () => {
      const req = request({ headers: { 'x-forwarded-prefix': '/ignored', host: 'ignored.example.com' } });

      expect(resolvePublicBaseUrl(req, 'https://files.example.com/fs')).toBe('https://files.example.com/fs');
    });

    it('uses forwarded protocol, host and prefix when nothing is configured', () => {
      const req = request({
        headers: {
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'files.example.com',
          'x-forwarded-prefix': '/fs',
        },
      });

      expect(resolvePublicBaseUrl(req, '')).toBe('https://files.example.com/fs');
    });

    it('falls back to the request itself and ignores unsafe prefixes', () => {
      const req = request({ protocol: 'http', headers: { host: '127.0.0.1:8080', 'x-forwarded-prefix': '/a/../b' } });

      expect(resolvePublicBaseUrl(req, undefined)).toBe('http://127.0.0.1:8080');
    });

    it('ignores a stored value that no longer validates', () => {
      const req = request({ headers: { host: 'files.example.com' } });

      expect(resolvePublicBaseUrl(req, 'not a url')).toBe('http://files.example.com');
    });
  });

  it('builds share links under the resolved base', () => {
    const req = request({ headers: { 'x-forwarded-proto': 'https', host: 'files.example.com' } });

    expect(sharePath('abc123')).toBe('/s/abc123');
    expect(absoluteShareUrl(req, 'abc123', 'https://files.example.com/fs'))
      .toBe('https://files.example.com/fs/s/abc123');
    expect(absoluteShareUrl(req, 'abc123', '')).toBe('https://files.example.com/s/abc123');
  });
});
