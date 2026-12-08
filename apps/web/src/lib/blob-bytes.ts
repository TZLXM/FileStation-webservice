/**
 * 读取 Blob/File 的字节内容。
 *
 * Safari 14 之前没有 Blob.prototype.arrayBuffer()，直接调用会在上传开始时抛
 * "arrayBuffer is not a function"，表现为能创建上传会话却一个分块都发不出去。
 * 这里优先用原生方法，缺失时回退到 FileReader。
 */
export function readBlobBytes(blob: Blob): Promise<ArrayBuffer> {
  const native = (blob as Blob & { arrayBuffer?: () => Promise<ArrayBuffer> }).arrayBuffer;
  if (typeof native === 'function') {
    return native.call(blob);
  }

  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
        return;
      }
      reject(new Error('Blob read did not return an ArrayBuffer'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob bytes'));
    reader.onabort = () => reject(new Error('Blob read was aborted'));
    reader.readAsArrayBuffer(blob);
  });
}
