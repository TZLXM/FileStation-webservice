// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { watchMediaQuery } from '../lib/media-query';

type Listener = (event: { matches: boolean }) => void;

function modernQuery() {
  const listeners = new Set<Listener>();
  const query = {
    matches: false,
    addEventListener: vi.fn((_type: string, listener: Listener) => { listeners.add(listener); }),
    removeEventListener: vi.fn((_type: string, listener: Listener) => { listeners.delete(listener); }),
  };
  return {
    query: query as unknown as MediaQueryList,
    listeners,
    emit: (matches: boolean) => listeners.forEach((listener) => listener({ matches })),
  };
}

function legacyQuery() {
  const listeners = new Set<Listener>();
  const query = {
    matches: false,
    addListener: vi.fn((listener: Listener) => { listeners.add(listener); }),
    removeListener: vi.fn((listener: Listener) => { listeners.delete(listener); }),
  };
  return {
    query: query as unknown as MediaQueryList,
    listeners,
    emit: (matches: boolean) => listeners.forEach((listener) => listener({ matches })),
  };
}

describe('watchMediaQuery', () => {
  it('uses addEventListener when the engine provides it', () => {
    const harness = modernQuery();
    const onChange = vi.fn();

    const unsubscribe = watchMediaQuery(harness.query, onChange);
    harness.emit(true);

    expect(onChange).toHaveBeenCalledWith(true);
    unsubscribe();
    expect(harness.listeners.size).toBe(0);
  });

  it('falls back to addListener on engines that predate addEventListener', () => {
    const harness = legacyQuery();
    const onChange = vi.fn();

    const unsubscribe = watchMediaQuery(harness.query, onChange);
    harness.emit(true);

    expect(onChange).toHaveBeenCalledWith(true);
    unsubscribe();
    expect(harness.listeners.size).toBe(0);
  });

  it('does not throw when the engine exposes neither API', () => {
    const query = { matches: false } as unknown as MediaQueryList;

    const unsubscribe = watchMediaQuery(query, vi.fn());

    expect(() => unsubscribe()).not.toThrow();
  });
});
