import { database, create, Ledger } from "../ledger.js";
import { sync } from "../rpc.js";
import fs from "node:fs";
const db = database(),
  [action, name = "cw3", filename] = process.argv.slice(2);
const latest = db
  .prepare("SELECT * FROM generations ORDER BY id DESC LIMIT 1")
  .get();
if (action === "close" && latest?.stop === null) {
  const ledger = new Ledger(db, latest);
  ledger.tick();
  await ledger.poll();
  if (!ledger.available()) throw Error("Not synchronized");
  db.prepare(
    "UPDATE generations SET stop=?,reason='closed' WHERE id=? AND stop IS NULL",
  ).run(ledger.result.step, latest.id);
} else if (action === "open") {
  const id = (latest?.id ?? 0) + 1;
  if (!filename) create(db, id, name);
  else {
    const {
      network,
      init,
      program,
      state,
      origin,
      open = 0,
      tick = 400,
    } = JSON.parse(fs.readFileSync(filename));
    const config = { program, state, origin, open, tick, init };
    if (network === "mainnet-beta" || init) {
      const { verifyAnchor } = await import("../anchor.js");
      await verifyAnchor({ id, model: name, config, network });
    }
    if (!Number.isSafeInteger(origin) || origin <= 0)
      throw Error("initialization slot required");
    await sync({ id, network, config }, []);
    create(db, id, name, network, config);
  }
} else throw Error("Stop server, then use open cw3 [network.json] or close");
console.log(db.prepare("SELECT id,model,network,stop FROM generations").all());
