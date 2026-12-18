import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { init } from "../hosted/schema.js";
import { handleIdentity } from "../hosted/identity.js";
import { encode } from "../public/wire.js";
test("Only a fresh CA publication for the current revision can change the public record", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const sql = (c) => {
    const tag = async (parts, ...p) =>
      (
        await c.query(
          parts.reduce((s, x, i) => s + "$" + i + x),
          p,
        )
      ).rows;
    tag.begin = (f) => db.transaction((tx) => f(sql(tx)));
    return tag;
  };
  const q = sql(db);
  await init(q, "test");
  const keys = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const { privateKey, publicKey } = keys();
  const point = publicKey.export({ format: "jwk" });
  const key = Buffer.concat(
    [point.x, point.y].map((x) => Buffer.from(x, "base64url")),
  ).toString("base64");
  const ca = encode(randomBytes(32));
  const auth = (
    op,
    revision,
    value = "-",
    time = Date.now(),
    k = privateKey,
  ) => ({
    op,
    revision,
    time,
    value,
    signature: sign(
      "sha256",
      Buffer.from(
        ["cellwork-colony.vercel.app/ca/v1", op, revision, time, value].join(
          "|",
        ),
      ),
      { key: k, dsaEncoding: "ieee-p1363" },
    ).toString("base64"),
  });
  const call = async (
    body,
    env = { CELLWORK_CA_PUBLIC_KEY: key },
    headers = {},
  ) => {
    const res = {
      status(s) {
        this.code = s;
        return this;
      },
      json(data) {
        return { code: this.code, ...data };
      },
      setHeader() {},
    };
    return handleIdentity(
      {
        method: body ? "POST" : "GET",
        body,
        headers: { "content-type": "application/json", ...headers },
      },
      res,
      async () => q,
      env,
    );
  };
  assert.equal((await call()).ca, null);
  const signed = auth("set", 0, ca);
  for (const req of [
    {},
    auth("set", 0, "xxx"),
    auth("set", 0, "1".repeat(32)),
    auth("set", 0, ca, Date.now() - 90000),
    auth("set", 0, ca, Date.now() + 50000),
    auth("set", 0, ca, Date.now(), keys().privateKey),
    { ...signed, revision: 1 },
    { ...signed, value: encode(randomBytes(32)) },
  ]) {
    assert.equal((await call(req)).code, 403);
  }
  assert.equal((await call(signed, {})).code, 403);
  assert.equal(
    (await call(signed, undefined, { origin: "https://example.org" })).code,
    403,
  );
  assert.equal((await call(auth("check", 0))).revision, 0);
  assert.equal((await call(signed)).ca, ca);
  assert.equal((await call(signed)).code, 409);
  await init(q, "test");
  assert.equal((await call()).ca, ca);
  assert.equal((await call(auth("check", 1))).revision, 1);
  assert.equal((await call(auth("clear", 1))).ca, null);
  assert.equal((await call(undefined, { PUBLIC_CA: ca })).ca, null);
  assert.equal((await call()).revision, 2);
});
