import { createHash } from "node:crypto";
import { encode, pub } from "./public/wire.js";
import { rpc } from "./rpc.js";

// Pin the complete release image, including ELF headers. Allow only zero-filled loader padding.
export const artifact = {
  length: 640,
  sha256: "30460abda7724e5f2393a7949186372319c7573cd40921e96c109a904171789d",
};
const loader = "BPFLoaderUpgradeab1e11111111111111111111111";
export async function checkProgram(
  program,
  call = rpc,
  commitment = "finalized",
) {
  pub(program);
  const read = async (address) => {
    const { value } = await call("getAccountInfo", address, {
      encoding: "base64",
      commitment,
    });
    if (!value || value.owner !== loader || value.data?.[1] !== "base64")
      throw Error("Untrusted program loader");
    return {
      executable: value.executable,
      bytes: Buffer.from(value.data[0], "base64"),
    };
  };
  const account = await read(program),
    stub = account.bytes;
  if (!account.executable || stub.length !== 36 || stub.readUInt32LE(0) !== 2)
    throw Error("Invalid program account");
  const dataAddress = encode(stub.subarray(4));
  const data = await read(dataAddress),
    b = data.bytes;
  if (
    data.executable ||
    b.length < 45 + artifact.length ||
    b.readUInt32LE(0) !== 3 ||
    b[12] > 1
  )
    throw Error("Invalid program data");
  const digest = createHash("sha256")
    .update(b.subarray(45, 45 + artifact.length))
    .digest("hex");
  if (
    digest !== artifact.sha256 ||
    b.subarray(45 + artifact.length).some(Boolean)
  )
    throw Error("Program bytecode mismatch");
  return {
    program,
    programData: dataAddress,
    slot: Number(b.readBigUInt64LE(4)),
    authority: b[12] ? encode(b.subarray(13, 45)) : null,
    sha256: digest,
  };
}
