import test from "node:test";
import assert from "node:assert/strict";
import { differsAt, countDifferences } from "../public/difference.js";

test("Replay counts each changed cell once across all state planes", () => {
  for (const planes of [1, 3, 5]) {
    const a = new Uint8Array(planes * 8),
      b = a.slice();
    assert.equal(countDifferences(a, b, 8), 0);
    for (let p = 0; p < planes; p++) {
      b[p * 8 + p] = 1;
      assert.equal(differsAt(a, b, p, 8), true);
      assert.equal(countDifferences(a, b, 8), p + 1);
      b[p * 8] = 2;
      assert.equal(countDifferences(a, b, 8), p + 1);
    }
  }
  assert.throws(() =>
    countDifferences(new Uint8Array(5), new Uint8Array(3), 1),
  );
});
