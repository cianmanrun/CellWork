import { manifestText } from "../anchor.js";
const [model, id, network = "mainnet-beta"] = process.argv.slice(2);
console.log(manifestText(model, Number(id), network));
