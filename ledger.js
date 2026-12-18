import { gzipSync } from "node:zlib";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { Run, validate, indices, valid } from "./public/engine.js";
import { sync } from "./rpc.js";
export const sha = (s) => createHash("sha256").update(s).digest("hex");
const read = (f) => fs.readFileSync(f, "utf8");
export function model(id) {
  const item = JSON.parse(read("public/models.json")).models.find(
    (v) => v.id === id,
  );
  if (!item) throw Error("model");
  const raw = read("public/" + id + ".json");
  if (sha(raw) !== item.sha) throw Error("hash");
  return JSON.parse(raw);
}
export function database(path = process.env.DB || "data/runs.sqlite") {
  fs.mkdirSync("data", { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(read("schema.sql"));
  return db;
}
export function create(db, id, name, network = "sandbox", config = {}) {
  if (
    !Number.isSafeInteger(id) ||
    id < 1 ||
    db.prepare("SELECT 1 FROM generations WHERE stop IS NULL OR id>=?").get(id)
  )
    throw Error("active or invalid generation");
  const opts = { tick: 250, open: 0, ...config, instance: id };
  if (
    !Number.isSafeInteger(opts.tick) ||
    opts.tick < 100 ||
    !Number.isSafeInteger(opts.open) ||
    opts.open < 0
  )
    throw Error("settings");
  db.prepare("INSERT INTO generations VALUES(?,?,?,?,?,?,NULL,NULL)").run(
    id,
    name,
    sha(JSON.stringify(model(name))),
    Date.now(),
    network,
    JSON.stringify(opts),
  );
}
export class Ledger {
  constructor(db, row) {
    this.db = db;
    this.g = { ...row, config: JSON.parse(row.config) };
    this.model = model(row.model);
    if (sha(JSON.stringify(this.model)) !== row.sha)
      throw Error("model changed");
    this.events = db
      .prepare("SELECT body FROM events WHERE generation=? ORDER BY seq")
      .all(row.id)
      .map((r) => JSON.parse(r.body));
    const cp = db
      .prepare("SELECT * FROM checkpoints WHERE generation=?")
      .get(row.id);
    this.run = new Run(this.model);
    const cached = db
      .prepare("SELECT * FROM resume_state WHERE generation=?")
      .get(row.id);
    this.savedAt = 0;
    if (
      cached &&
      cached.step === (cp?.step ?? -1) &&
      sha(cached.data) === cached.checksum
    ) {
      const snapshot = JSON.parse(cached.data);
      this.run.restore(snapshot, Buffer.from(snapshot.bytes, "base64"));
      this.savedAt = cached.step;
    }
    const step = cp?.step ?? row.stop ?? 0;
    validate(this.events, step);
    this.result = this.run.advance(this.events, step);
    if (cp && (cp.n !== this.events.length || cp.digest !== this.digest()))
      throw Error("checkpoint");
    if (row.stop !== null && row.stop > step)
      this.result = this.run.advance(this.events, row.stop);
    this.synced = row.network === "sandbox" || row.stop !== null;
    this.last = Date.now();
  }
  digest() {
    return sha(
      JSON.stringify([
        this.g.sha,
        this.events,
        this.result.step,
        sha(this.result.s),
      ]),
    );
  }
  checkpoint() {
    const s = this.result;
    const data = JSON.stringify({
      step: s.step,
      cursor: this.run.cursor,
      bytes: Buffer.from(s.s).toString("base64"),
      hits: s.hits,
      history: s.history,
      changed: s.changed,
    });
    this.db
      .prepare("INSERT OR REPLACE INTO resume_state VALUES(?,?,?,?)")
      .run(this.g.id, s.step, data, sha(data));
    this.db
      .prepare("INSERT OR REPLACE INTO checkpoints VALUES(?,?,?,?)")
      .run(this.g.id, s.step, this.events.length, this.digest());
    this.savedAt = s.step;
  }
  finish() {
    if (this.result.live) return;
    this.db
      .prepare("UPDATE generations SET stop=?,reason='extinct' WHERE id=?")
      .run(this.result.step, this.g.id);
    this.g.stop = this.result.step;
    this.g.reason = "extinct";
  }
  apply(added, step) {
    if (this.g.stop !== null) return;
    if (step < this.result.step || added.some((e) => e.step < this.result.step))
      throw Error("late");
    const log = this.events.concat(added);
    if (added.length) validate(log, step);
    // Only publish a new in-memory journal after the SQLite transaction commits.
    const db = this.db,
      g = this.g;
    if (!added.length) {
      const oldStep = this.result.step,
        oldSaved = this.savedAt;
      this.result = this.run.advance(log, step);
      if (this.result.step - this.savedAt >= 256 || !this.result.live) {
        db.exec("BEGIN IMMEDIATE");
        try {
          this.finish();
          this.checkpoint();
          db.exec("COMMIT");
        } catch (err) {
          db.exec("ROLLBACK");
          this.run = new Run(this.model);
          this.result = this.run.advance(this.events, oldStep);
          this.savedAt = oldSaved;
          this.g.stop = this.g.reason = null;
          throw err;
        }
      }
      return;
    }
    db.exec("BEGIN IMMEDIATE");
    const previous = this.events,
      oldStep = this.result.step,
      oldSaved = this.savedAt;
    try {
      for (const e of added) {
        const before = this.run.advance(this.events, e.step);
        if (!before.live) break;
        const removed = indices(e).filter((i) => before.s[i]).length;
        const record = { ...e, removed };
        const stamp = sha(
          JSON.stringify([g.sha, this.events, e.step, sha(before.s)]),
        );
        this.events = this.events.concat(record);
        db.prepare("INSERT INTO events VALUES(?,?,?,?,?)").run(
          g.id,
          e.seq,
          e.id,
          e.step,
          JSON.stringify(record),
        );
        db.prepare("INSERT INTO wall VALUES(?,?,?,?)").run(
          g.id,
          e.seq,
          stamp,
          gzipSync(before.s, { level: 3 }).toString("base64"),
        );
      }
      this.result = this.run.advance(this.events, step);
      this.finish();
      this.checkpoint();
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      this.events = previous;
      this.run = new Run(this.model);
      this.result = this.run.advance(previous, oldStep);
      this.savedAt = oldSaved;
      g.stop = g.reason = null;
      throw err;
    }
  }
  tick() {
    const g = this.g;
    if (g.network === "sandbox" && g.stop === null)
      this.apply(
        [],
        Math.max(
          this.result.step,
          Math.floor((Date.now() - g.started) / g.config.tick),
        ),
      );
  }
  async poll(call) {
    if (this.busy || this.g.stop !== null || this.g.network === "sandbox")
      return;
    this.busy = true;
    try {
      const { added, step } = await sync(this.g, this.events, call);
      if (added[0]?.step <= this.result.step) throw Error("late");
      this.apply(added, step);
      this.last = Date.now();
      this.synced = true;
      this.error = null;
    } catch (e) {
      this.synced = false;
      this.error = ["gap", "late", "network", "account", "generation"].includes(
        e.message,
      )
        ? e.message
        : "rpc";
    } finally {
      this.busy = false;
    }
  }
  check(p) {
    this.tick();
    if (
      !valid(p) ||
      !this.available() ||
      !this.result.live ||
      p.generation !== this.g.id ||
      p.seq !== this.events.length + 1 ||
      p.seq > 100000 ||
      this.result.step < this.g.config.open ||
      !Number.isSafeInteger(p.step) ||
      p.step > this.result.step ||
      this.result.step - p.step > 120 ||
      !indices(p).some((i) => this.result.s[i])
    )
      throw Error("expired");
  }
  stroke(p) {
    if (this.g.network !== "sandbox" || !/^[-a-f0-9]{36}$/.test(p.id))
      throw Error("mode");
    const old = this.events.find((e) => e.id === p.id);
    if (old) return old;
    this.check(p);
    const { id, x, y, size, seq, generation } = p;
    this.apply(
      [{ id, x, y, size, seq, generation, step: this.result.step }],
      this.result.step,
    );
    return this.events.at(-1);
  }
  available() {
    return (
      this.synced &&
      (this.g.stop !== null ||
        this.g.network === "sandbox" ||
        Date.now() - this.last < 20000)
    );
  }
  summary() {
    this.tick();
    const { live, step, recovered, hits } = this.result;
    return {
      ...this.g,
      step,
      live,
      recovered,
      damage: hits.length,
      count: this.events.length,
      synced: this.available(),
      error: this.error,
      last: this.g.network === "sandbox" ? Date.now() : this.last,
    };
  }
  export(from = 0, fast = false) {
    this.tick();
    const cache =
      fast && this.savedAt > 256
        ? this.db
            .prepare(
              "SELECT data,checksum FROM resume_state WHERE generation=?",
            )
            .get(this.g.id)
        : null;
    return {
      ...this.summary(),
      ...(cache && sha(cache.data) === cache.checksum
        ? { snapshot: JSON.parse(cache.data) }
        : {}),
      digest: this.digest(),
      stateHash: sha(this.result.s),
      events: this.events.slice(from),
      count: this.events.length,
      format: "cellwork/1",
    };
  }
}
