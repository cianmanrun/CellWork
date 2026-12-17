// This process needs write access to the operator database. There is no HTTP writer.
import { database } from "../ledger.js";
import { pub } from "../public/wire.js";
const [key, value] = process.argv.slice(2);
if (!["ca", "x"].includes(key) || !value)
  throw Error("Use ca ADDRESS or x https://x.com/handle. Use - to clear.");
if (value !== "-") {
  if (key === "ca" && !/^0x[0-9a-fA-F]{40}$/.test(value)) pub(value);
  if (key === "x" && !/^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}\/?$/.test(value))
    throw Error("Use an X profile URL");
}
const db = database();
db.prepare("INSERT OR REPLACE INTO identity(name,value) VALUES(?,?)").run(
  key,
  value === "-" ? "" : value,
);
db.close();
console.log("Updated", key);
