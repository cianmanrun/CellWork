// Each state is a sequence of planes. Count a site once, even if several
// channels changed. Some research models have fewer planes than the release.
export function differsAt(a, b, site, stride) {
  for (let i = site; i < a.length; i += stride) {
    if (a[i] !== b[i]) return true;
  }
  return false;
}

export function countDifferences(a, b, stride) {
  if (
    !Number.isSafeInteger(stride) ||
    stride < 1 ||
    !a.length ||
    a.length !== b.length ||
    a.length % stride
  )
    throw Error("Incompatible state grids");
  let count = 0;
  for (let i = 0; i < stride; i++) if (differsAt(a, b, i, stride)) count++;
  return count;
}
