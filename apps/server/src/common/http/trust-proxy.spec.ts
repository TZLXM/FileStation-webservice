import { isLoopbackOnly, parseTrustProxy } from './trust-proxy';

describe('parseTrustProxy', () => {
  it('defaults to trusting only loopback proxies', () => {
    expect(parseTrustProxy(undefined)).toBe('loopback');
    expect(parseTrustProxy('')).toBe('loopback');
    expect(parseTrustProxy('   ')).toBe('loopback');
  });

  it.each(['false', 'off', 'none', 'no', 'FALSE'])('disables trusting proxy headers for %s', (value) => {
    expect(parseTrustProxy(value)).toBe(false);
  });

  it.each(['true', 'on', 'yes'])('accepts an explicit blanket trust for %s', (value) => {
    expect(parseTrustProxy(value)).toBe(true);
  });

  it('keeps a single preset or address as a string', () => {
    expect(parseTrustProxy('loopback')).toBe('loopback');
    expect(parseTrustProxy('10.0.0.0/8')).toBe('10.0.0.0/8');
  });

  it('splits a comma separated proxy list', () => {
    expect(parseTrustProxy('loopback, 10.0.0.0/8 ,::1')).toEqual(['loopback', '10.0.0.0/8', '::1']);
    expect(parseTrustProxy(' , ')).toBe(false);
  });
});

describe('isLoopbackOnly', () => {
  it('reports whether only loopback peers are trusted', () => {
    expect(isLoopbackOnly('loopback')).toBe(true);
    expect(isLoopbackOnly(['loopback'])).toBe(true);
    expect(isLoopbackOnly(['loopback', '10.0.0.0/8'])).toBe(false);
    expect(isLoopbackOnly('linklocal')).toBe(false);
    expect(isLoopbackOnly(false)).toBe(false);
    expect(isLoopbackOnly(true)).toBe(false);
  });
});
