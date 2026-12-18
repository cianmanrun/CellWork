"""Build an unsigned release from a manually chosen, reviewed Taproot outpoint."""
import argparse
import hashlib
import json
import secrets
import os
from pathlib import Path
import session as s


def prepare(txid, vout, amount):
    if len(txid)!=64 or bytes.fromhex(txid).hex()!=txid: raise ValueError("Invalid txid")
    s.r.DIR=s.HOME
    if s.HOME.exists() or s.BACKUP.exists():raise ValueError("Preserve the existing release")
    if not s.keys.PATH.is_file():raise ValueError("Open the owner wallet first")
    addresses=json.loads((s.keys.HOME/"public.json").read_bytes())
    run=s.r.get("https://cellwork-colony.vercel.app/api/runs").json()[0]
    s.check(run["network"]=="community" and run["model"]=="cw5","Unexpected generation")
    s.check("cw5" not in json.loads(Path("public/inscriptions.json").read_bytes()),"Already registered")
    s.check(hashlib.sha256(s.r.bitcoin.payload("cw5")).hexdigest()==s.PAYLOAD,"Review release")
    s.r.sol.artifact()
    config=dict(**addresses,txid=txid,vout=vout,sats=amount,rate=2,previous=run["id"])
    s.r.setup(config)
    s.BACKUP.mkdir()
    for name in ("config.json","plan.json","commit.psbt"):
        with (s.BACKUP/name).open("xb") as out:
            out.write((s.HOME/name).read_bytes())
            out.flush()
            os.fsync(out.fileno())
    s.verified_plan()
    with (s.HOME/"operator.token").open("x",encoding="ascii") as f:
        f.write(secrets.token_hex(32))
    print("Unsigned plan checked. Back up the release plan before approval.")


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("txid")
    cli.add_argument("vout",type=int)
    cli.add_argument("sats",type=int)
    args=cli.parse_args()
    prepare(args.txid,args.vout,args.sats)
