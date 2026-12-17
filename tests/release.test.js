import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { manifestText } from "../anchor.js";
import { create, database, Ledger } from "../ledger.js";
import { run, hash } from "../public/engine.js";
test("closed journal → new model, reproducible without modifying original release", async (t) => {
  const path = fs.mkdtempSync(join(tmpdir(), "cellwork-"));
  t.after(() => fs.rmSync(path, { recursive: true, force: true }));
  fs.cpSync("public", join(path, "public"), { recursive: true });
  const db = database(":memory:");
  create(db, 1, "cw3");
  const ledger = new Ledger(db, db.prepare("SELECT * FROM generations").get());
  ledger.apply(
    [{ id: "wound", seq: 1, generation: 1, x: 72, y: 40, size: 16, step: 100 }],
    400,
  );
  const record = ledger.export();
  db.close();
  assert.equal(record.reason, "extinct");
  const file = join(path, "source.json");
  const train = () =>
    spawnSync(
      process.execPath,
      [resolve("tools/train-pulse.js"), file, "cw900001"],
      { cwd: path, encoding: "utf8" },
    );
  fs.writeFileSync(file, JSON.stringify({ ...record, digest: "tamper" }));
  assert.notEqual(train().status, 0);
  fs.writeFileSync(file, JSON.stringify(record));
  const result = train();
  assert.equal(result.status, 0, result.stderr);
  const m = JSON.parse(fs.readFileSync(join(path, "public/cw900001.json")));
  assert.equal(m.parent, record.sha);
  assert.ok(m.trainingRows > 3600);
  assert.ok(run(m, [], 100).live > 100);
  const manifest = JSON.parse(
    fs.readFileSync(join(path, "public/models.json")),
  );
  assert.equal(manifest.models.at(-1).sha, await hash(JSON.stringify(m)));
  assert.notEqual(train().status, 0);
});
test("unregistered Bitcoin content blocks a mainnet release", () => {
  const ref = JSON.parse(fs.readFileSync("public/inscriptions.json")).cw3;
  if (!ref)
    assert.throws(() => manifestText("cw3", 1, "mainnet-beta"), /inscription/);
  assert.match(manifestText("cw3", 2, "local"), /^cellwork\/2:2:cw3:/);
});
test("a lost database write cannot silently commit an extinction", () => {
  const db = database(":memory:");
  create(db, 1, "cw3");
  const l = new Ledger(db, db.prepare("SELECT * FROM generations").get());
  l.apply(
    [{ id: "wound", seq: 1, generation: 1, x: 72, y: 40, size: 16, step: 100 }],
    100,
  );
  db.exec(
    "CREATE TRIGGER reject_cache BEFORE INSERT ON resume_state BEGIN SELECT RAISE(ABORT,'storage unavailable'); END",
  );
  assert.throws(() => l.apply([], 300), /storage unavailable/);
  assert.equal(l.result.step, 100);
  assert.equal(l.g.stop, null);
  db.exec("DROP TRIGGER reject_cache");
  l.apply([], 300);
  assert.equal(l.g.stop, 252);
  db.close();
});
