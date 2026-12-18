import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { init, capture } from "../hosted/schema.js";
import { Run, hash, digest, indices } from "../public/engine.js";
import { model } from "../ledger.js";
import { excerpt } from "../public/wall-worker.js";
import { randomUUID } from "node:crypto";

test("Postgres pre-cut states reproduce interrupted and overlapping cuts exactly", async () => {
  const db = new PGlite();
  try {
    const sql = (client) => {
      const tag = async (parts, ...params) =>
        (
          await client.query(
            parts.reduce((prev, x, i) => prev + "$" + i + x),
            params,
          )
        ).rows;
      tag.begin = (fn) => db.transaction((inner) => fn(sql(inner)));
      return tag;
    };
    const q = sql(db),
      m = model("cw3"),
      sha = await hash(JSON.stringify(m));
    await init(q, sha);
    await init(q, sha);
    const r = new Run(m),
      events = [];

    for (const [seq, x, step] of [
      [1, 80, 350],
      [2, 84, 351],
      [3, 76, 351],
    ]) {
      const e = {
        id: randomUUID(),
        generation: 1,
        seq,
        x,
        y: 44,
        size: 8,
        step,
      };
      const before = r.advance(events, step);
      e.removed = indices(e).filter((i) => before.s[i]).length;
      const stamp = await digest(m, events, step, before.s);
      await q.begin(async (tx) => {
        await tx`insert into cellwork.events values(1,${seq},${e.id},${JSON.stringify(e)})`;
        await capture(tx, 1, seq, stamp, before.s);
      });
      events.push(e);
    }
    const final = r.advance(events, 390);
    assert.equal(final.hits[0].end, -1);
    for (const e of events) {
      const [start] =
        await q`select stamp,data from cellwork.wall where generation=1 and seq=${e.seq}`;
      const g = { step: 390, events, stop: null };
      const clip = await excerpt(m, g, e, start);
      const fromSeed = await excerpt(m, g, e, null);
      assert.deepEqual(clip, fromSeed);
      assert.equal(clip.end, final.hits[e.seq - 1].end);
      assert.equal(clip.frames[1].filled, 0);
      await assert.rejects(
        excerpt(m, g, e, { ...start, stamp: "invalid" }),
        /stamp/,
      );
    }
  } finally {
    await db.close();
  }
});
