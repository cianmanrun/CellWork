import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import {
  atlas,
  footprint,
  match,
  branch,
  receipt,
  horizon,
} from "../public/atlas-core.js";
import { Run, W, H, N, indices, digest } from "../public/engine.js";
import { model } from "../ledger.js";
import { pack, region } from "../public/clip.js";
const m = model("cw5"),
  e = { x: 40, y: 12, size: 16, seq: 1, step: 500, removed: 65 };
test("atlas counts repeatedly erased living sites, not brush intersections", () => {
  const f = footprint([
    { sites: [1, 2, 5] },
    { sites: [2, 6] },
    { sites: [2, 5] },
  ]);
  assert.deepEqual([f.total, f.distinct, f.repeat, f.peak], [7, 4, 2, 3]);
  assert.equal(f.hits[2], 3);
  assert.equal(f.hits[3], 0);
});
test("match is deterministic, independent of repair outcomes and respects the board edges", () => {
  const raw = new Uint8Array(N).fill(1),
    cut = { x: 0, y: 0, size: 4, removed: 16 };
  assert.deepEqual(match(raw, cut), { x: W - 4, y: H - 4 });
  const tie = { ...cut, x: (W - 4) / 2, y: (H - 4) / 2 };
  assert.deepEqual(match(raw, tie), { x: 0, y: 0 });
  raw.fill(0);
  for (const i of indices(cut)) raw[i] = 1;
  assert.equal(match(raw, cut), null);
  assert.equal(match(raw, { ...cut, removed: 0 }), null);
  assert.throws(() => branch(m, raw, cut, { x: W, y: 0 }));
});
test("atlas binds each checkpoint to its journal prefix and rejects altered counts, masks and bounds", async () => {
  const r = new Run(m);
  r.advance([], e.step);
  const data = gzipSync(r.c.s).toString("base64"),
    stamp = await digest(m, [], e.step, r.c.s);
  const seeds = { 1: { data, stamp } },
    g = { events: [e], step: e.step };
  const [row] = await atlas(m, g, seeds, 1, 1);
  assert.deepEqual(
    row.sites,
    indices(e).filter((i) => r.c.s[i]),
  );
  await assert.rejects(
    atlas(m, g, { 1: { data, stamp: "changed" } }, 1, 1),
    /mismatch/,
  );
  await assert.rejects(
    atlas(m, { ...g, events: [{ ...e, removed: 1 }] }, seeds, 1, 1),
    /Mask/,
  );
  await assert.rejects(atlas(m, g, seeds, 0, 1), /window/);
  await assert.rejects(atlas(m, g, {}, 1, 1), /checkpoint/);
});
test("relocation restores every channel and reports elapsed steps exactly like continuous replay", async () => {
  const source = new Run(m);
  source.advance([], e.step);
  const raw = source.c.s.slice(),
    copy = raw.slice(),
    pos = match(raw, e);
  assert.ok(pos);
  const z = branch(m, raw, e, pos),
    moved = { ...e, ...pos };
  assert.equal(z.removed, e.removed);
  for (let i = 0; i <= horizon; i++) {
    source.advance([moved], e.step + i);
    assert.deepEqual(z.frames[i], pack(source.c.s, region(moved)));
    assert.equal(
      z.curve[i],
      source.hits[0].cells.filter((j) => source.c.s[j]).length,
    );
  }
  assert.deepEqual(raw, copy);
  const end = source.hits[0].end;
  assert.equal(z.healed, end === null ? null : end - e.step);
  const a = await receipt("model", 5, e, z, z);
  const b = await receipt("model", 5, e, z, { ...z, curve: [1] });
  assert.notEqual(a.sha256, b.sha256);
});
