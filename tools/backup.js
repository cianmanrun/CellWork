// Take a consistent snapshot of an active WAL database, then verify its integrity offline.
import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, renameSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { Ledger } from "../ledger.js";
const source = resolve(process.env.DB || "data/runs.sqlite");
const output = resolve(process.argv[2] || "data/backups");
mkdirSync(output, { recursive: true });
const dest =
  output +
  "/cellwork-" +
  new Date().toISOString().replaceAll(":", "-") +
  ".sqlite";
if (existsSync(dest) || existsSync(dest + ".partial"))
  throw Error("Backup exists");
const db = new DatabaseSync(source, { readOnly: true });
await backup(db, dest + ".partial");
db.close();
const copy = new DatabaseSync(dest + ".partial", { readOnly: true });
if (copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
  throw Error("SQLite integrity");
for (const row of copy.prepare("SELECT * FROM generations").all()) {
  const l = new Ledger(copy, row);
  console.log(row.id, row.model, l.result.step, l.digest());
}
copy.close();
renameSync(dest + ".partial", dest);
console.log(dest);
