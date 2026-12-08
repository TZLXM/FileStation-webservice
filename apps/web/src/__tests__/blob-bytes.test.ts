// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { readBlobBytes } from '../lib/blob-bytes';

describe('readBlobBytes', () => {
  it('uses the native Blob.arrayBuffer when the engine provides it', async () => {
    const native = vi.fn(async () => new Uint8Array([1, 2, 3]).buffer);
    const blob = { arrayBuffer: native } as unknown as Blob;

    const bytes = await readBlobBytes(blob);

    expect(native).toHaveBeenCalledTimes(1);
    expect([...new Uint8Array(bytes)]).toEqual([1, 2, 3]);
  });

  it('falls back to FileReader when Blob.arrayBuffer is missing', async () => {
    const blob = new Blob([new Uint8Array([9, 8, 7])]);
    Object.defineProperty(blob, 'arrayBuffer', { value: undefined });

    const bytes = await readBlobBytes(blob);

    expect([...new Uint8Array(bytes)]).toEqual([9, 8, 7]);
  });

  it('rejects when the reader reports an error', async () => {
    const blob = new Blob([new Uint8Array([1])]);
    Object.defineProperty(blob, 'arrayBuffer', { value: undefined });
    const originalReader = globalThis.FileReader;
    class BrokenReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      error = new Error('read failed');
      result: ArrayBuffer | null = null;
      readAsArrayBuffer() {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('FileReader', BrokenReader as unknown as typeof FileReader);

    try {
      await expect(readBlobBytes(blob)).rejects.toThrow('read failed');
    } finally {
      vi.stubGlobal('FileReader', originalReader);
    }
  });
});
