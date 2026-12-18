import fs from "node:fs";
import path from "node:path";
const root = process.argv[2] || "dist/vercel";
for (const name of [
  "package.json",
  "package-lock.json",
  "vercel.json",
  "api/colony.js",
  "service.js",
  "schema.js",
  "chain.js",
  "relay.js",
  "../public/wire.js",
  "../public/succession-proof.js",
  "../public/models.json",
  "../public/inscriptions.json",
  "../public/engine.js",
  "../public/engine-v1.js",
  "../public/clock.js",
  ...JSON.parse(fs.readFileSync("public/models.json")).models.map(({ id }) => {
    if (!/^cw[1-9]\d*$/.test(id)) throw Error("Invalid release name");
    return "../public/" + id + ".json";
  }),
]) {
  const dest = path.join(root, name.replace("../public/", "runtime/"));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync("hosted/" + name, dest);
}

fs.writeFileSync(
  path.join(root, "identity.js"),
  fs
    .readFileSync("hosted/identity.js", "utf8")
    .replace('"../public/', '"./runtime/'),
);
for (const file of ["rpc.js", "anchor.js", "sponsorship.js", "program.js"]) {
  const src = fs
    .readFileSync(file, "utf8")
    .replaceAll('"./public/', '"./runtime/')
    .replaceAll('"public/', '"runtime/');
  fs.writeFileSync(path.join(root, file), src);
}

// The token dashboard is isolated from the signing and relay routes.
for (const name of ["token-proof.js", "token-records.json"]) {
  fs.copyFileSync("public/" + name, path.join(root, "runtime", name));
}
fs.writeFileSync(
  path.join(root, "api/token.js"),
  fs
    .readFileSync("hosted/api/token.js", "utf8")
    .replaceAll('"../../public/', '"../runtime/'),
);
