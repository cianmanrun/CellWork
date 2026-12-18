export async function unpack(seed, length) {
  const packed = Uint8Array.from(atob(seed.data), (c) => c.charCodeAt(0));
  const reader = new Blob([packed])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .getReader();
  let n = 0;
  const bytes = new Uint8Array(length);
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > length) {
      await reader.cancel();
      throw Error("oversize");
    }
    bytes.set(value, n);
    n += value.length;
  }
  if (n !== length) throw Error("length");
  return bytes;
}
