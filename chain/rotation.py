"""Run only from a newly approved owner session. Never consume the old single-run grant."""
import base64
import hashlib
import json
import sqlite3
import struct
import subprocess
import tempfile
import time
import uuid
from pathlib import Path

import requests
from solders.keypair import Keypair
from solders.hash import Hash
from solders.pubkey import Pubkey
from solders.message import Message
from solders.instruction import AccountMeta, Instruction
from solders.transaction import Transaction
from initialize import initialize
import release as r
from release import check
from local_sponsor import FEE, FLOOR, approve_erase

STATE_CAP = 20_000_000
GENESIS = r.sol.GENESIS
BASE = "https://cellwork-colony.vercel.app/api/"
MODEL = "3ec684f20c1cc9892fa0ddc4d8e312fac7c01c5e0e84d7fb4add608f46aef547"
FINAL = {"commitment":"finalized"}
CONF = {"commitment":"confirmed"}
ROOT = Path(__file__).resolve().parents[1]


def enc(x):
    return base64.b64encode(bytes(x)).decode()


def tables(db):
    db.execute("""create table if not exists rotations (
        parent text primary key, run integer unique, cost integer not null,
        init text unique, state text unique, wire text, deadline integer,
        researcher text, created integer)""")
    db.execute("create table if not exists probes (started integer primary key, run integer, seq integer, unique(run,seq))")


def known(db, base, p):
    if p == base:
        return True
    row = db.execute("select state,init,researcher from rotations where run=?", (p["generation"],)).fetchone()
    return (row is not None and row==(p["state"],p["init"],p.get("researchActor"))
            and p["generation"]>4 and p["wireGeneration"]==p["generation"]-3
            and all(p[k]==base[k] for k in ("program","model","sponsor")))


def reconcile_expiry(call,sig,state,deadline):
    # Require a finalized tip beyond expiry, then query every source at or beyond that tip.
    tip=call("getEpochInfo",FINAL)
    if tip["blockHeight"]<=deadline+32:
        return False
    floor=tip["absoluteSlot"]
    status=call("getSignatureStatuses",[sig],{"searchTransactionHistory":True})
    check(status["context"]["slot"]>=floor and status["value"]==[None],"Prior signature requires review")
    opts={**FINAL,"minContextSlot":floor}
    account=call("getAccountInfo",state,{"encoding":"base64",**opts})
    check(account["context"]["slot"]>=floor and account["value"] is None,"Existing successor state")
    check(call("getSignaturesForAddress",state,{"limit":1,**opts})==[],"Existing successor history")
    return True


def prepare(db, p, payer, actor, guard, call=r.rpc, network=GENESIS, expired=None):
    """Only a fresh 16-byte account owned by the pinned program, plus its start and commitment."""
    number = p["generation"] - 2
    check(number>=2 and p["model"]=="cw5" and p["sponsor"]==str(payer.pubkey()),"Release mismatch")
    check(call("getGenesisHash")==network,"Incorrect chain")
    check(r.sol.program_info(call,p["program"],payer.pubkey())<=p["origin"],"Program changed")
    memo = subprocess.check_output(["node","tools/commitment.js","cw5",str(number)],cwd=ROOT,text=True).strip()
    check(memo.startswith(f"cellwork/2:{number}:cw5:{MODEL}:") and
          memo.endswith(":dcec802ce509eda67ad27b25449d562317f157f8d7e7b937ac20043733f47a46"),"Inscription changed")
    if actor:
        memo += ":research:"+str(actor.pubkey())
    rent = call("getMinimumBalanceForRentExemption",16,FINAL)
    check(type(rent) is int and 0<rent<=1_200_000,"Rent outside approval")
    bal=call("getBalance",p["sponsor"],CONF)["value"]
    block = call("getLatestBlockhash",CONF)["value"]
    state,tx=initialize(payer.pubkey(),Pubkey.from_string(p["program"]),number,
                        Hash.from_string(block["blockhash"]),rent,memo)
    cost=rent+FEE
    check(tx.verify_with_results()==[False,True] and call("getFeeForMessage",enc(tx.message),CONF)["value"]==FEE,"Unexpected fee")
    check(bal>=cost+FLOOR,"SOL reserve")
    sim=call("simulateTransaction",enc(tx),{"encoding":"base64","sigVerify":False,**CONF,
        "accounts":{"addresses":[p["sponsor"],str(state)],"encoding":"base64"}})["value"]
    check(sim["err"] is None and len(sim["accounts"])==2,"Initialization simulation failed")
    a,b=sim["accounts"]
    check(a["lamports"]==bal-cost and b["lamports"]==rent and b["owner"]==p["program"] and
          base64.b64decode(b["data"][0])==struct.pack("<QQ",number,0),"Simulation debit or state changed")
    with db:
        db.execute("begin immediate")
        if expired:
            db.execute("create table if not exists expired_rotations as select * from rotations where 0")
            cur=db.execute("insert into expired_rotations select * from rotations where parent=? and init=?",(p["state"],expired))
            check(cur.rowcount==1,"Prior receipt changed")
            db.execute("delete from rotations where parent=? and init=?",(p["state"],expired))
        spent=db.execute("select coalesce(sum(cost),0) from rotations").fetchone()[0]
        check(spent+cost<=STATE_CAP,"Rotation budget reached")
        check(not db.execute("select 1 from rotations where parent=?",(p["state"],)).fetchone(),"Already prepared")
        guard()
        tx.partial_sign([payer],tx.message.recent_blockhash)
        tx.verify()
        db.execute("insert into rotations values(?,?,?,?,?,?,?,?,?)",
            (p["state"],p["generation"]+1,cost,str(tx.signatures[0]),str(state),enc(tx),
             block["lastValidBlockHeight"],str(actor.pubkey()) if actor else None,int(time.time())))


def audit(p,g):
    check(g["id"]==p["generation"] and g["config"]["state"]==p["state"] and g["network"]=="mainnet-beta"
          and g["synced"] and g["sha"]==MODEL and g["model"]=="cw5" and g["reason"]=="extinct"
          and g["live"]==0 and g["stop"]==g["step"] and type(g["stop"]) is int,"Extinction not confirmed")
    for k,v in p.items():
        if k!="generation":
            check(g["config"].get(k)==v,"Release changed")
    if g["id"]==4:
        original=json.loads((ROOT/"public/archive/4/journal.json").read_bytes())
        check(g["digest"]=="a4b8ace921953e79c236b393090f49ab509e50fdbe619fe261e3f22b59a0097d"
              and all(original[k]==g[k] for k in ("digest","events","stop","config","stateHash")),"First archive changed")
        return
    with tempfile.TemporaryDirectory(dir=ROOT.parent) as tmp:
        file=Path(tmp)/"journal.json"
        file.write_text(json.dumps(g),encoding="utf8")
        import os
        env={**os.environ,"SOLANA_RPC":os.environ.get("SOLANA_RPC","https://api.mainnet-beta.solana.com")}
        result=subprocess.run(["node","tools/chain-check.js",str(file)],cwd=ROOT,env=env,
                              stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=1800)
        check(result.returncode==0,"Waiting for independent replay and chain evidence")


def next_state(db,p,payer,actor,guard,read,relay,call=r.rpc,network=GENESIS):
    def pending():
        return db.execute("select init,state,wire,deadline,researcher from rotations where parent=?",(p["state"],)).fetchone()
    guard()
    fresh=not pending()
    if fresh:
        audit(p,read("runs/"+str(p["generation"])))
        guard()
        prepare(db,p,payer,actor,guard,call,network)
    sig,state,wire,deadline,researcher=pending()
    def submit():
        guard()
        check(call("sendTransaction",wire,{"encoding":"base64","preflightCommitment":"confirmed","maxRetries":2})==sig,"Unexpected receipt")
    if fresh:
        submit()
        return None
    check(call("getGenesisHash")==network,"Incorrect network")
    tx=Transaction.from_bytes(base64.b64decode(wire))
    tx.verify()
    check(not researcher or (actor and researcher==str(actor.pubkey())),"Pending state includes research. Review before resuming.")
    check(str(tx.signatures[0])==sig and str(tx.message.account_keys[0])==p["sponsor"]
          and str(tx.message.account_keys[1])==state,"Rotation receipt mismatch")
    status=call("getSignatureStatuses",[sig],{"searchTransactionHistory":True})["value"][0]
    if not status:
        if reconcile_expiry(call,sig,state,deadline):
            audit(p,read("runs/"+str(p["generation"])))
            guard()
            prepare(db,p,payer,actor,guard,call,network,expired=sig)
            sig,state,wire,deadline,researcher=pending()
        submit()
        return None
    check(status["err"] is None,"Initialization failed. Inspect receipt.")
    if status.get("confirmationStatus")!="finalized":
        return None
    guard()
    return relay(dict(operation="rotate",previous=p["generation"],origin=status["slot"],
                      init=sig,state=state,researchActor=researcher))


def probe(db,p,actor,g,read,post,guard):
    # Long quiet windows only. Never compete with incoming participants.
    if not actor or p.get("researchActor")!=str(actor.pubkey()) or not g["synced"] or g["stop"] is not None or g["step"]<1600:
        return
    now=int(time.time())
    latest,total=db.execute("select coalesce(max(started),0),count(*) filter(where started>?) from probes",(now-86400,)).fetchone()
    if now-latest<900 or total>=24:
        return
    data=read("runs/"+str(g["id"])+"?resume=1")
    if data["stop"] is not None or not data["synced"] or data["count"]!=g["count"] or (data["events"] and data["step"]-data["events"][-1]["step"]<1500):
        return
    cells=base64.b64decode(data["snapshot"]["bytes"])
    check(len(cells)==76800 and hashlib.sha256(cells).hexdigest()==data["stateHash"],"Incorrect snapshot")
    regions=[]
    n=[4,8,8,4,16][g["count"]%5]
    for y in range(0,97-n,4):
        for x in range(0,161-n,4):
            if sum(bool(v) for j in range(y,y+n) for v in cells[160*j+x:160*j+x+n])>=n*n//2:
                regions.append((x,y))
    if not regions:
        return
    x,y=regions[int(data["digest"][:8],16)%len(regions)]
    req=dict(id=str(uuid.uuid4()),actor=p["researchActor"],seq=g["count"]+1,generation=g["id"],
             step=data["step"],x=x,y=y,size=n)
    guard()
    q=post("quote",req)
    check(q["fee"]==FEE,"Research fee changed")
    h=Hash.from_string(q["blockhash"])
    ix=Instruction(Pubkey.from_string(p["program"]),struct.pack("<QQBBB5x",p["wireGeneration"],req["seq"],x,y,n),
                   [AccountMeta(Pubkey.from_string(p["state"]),False,True),AccountMeta(actor.pubkey(),True,False)])
    tx=Transaction.new_unsigned(Message.new_with_blockhash([ix],Pubkey.from_string(p["sponsor"]),h))
    with db:
        db.execute("insert into probes values(?,?,?)",(now,g["id"],req["seq"]))
    guard()
    tx.partial_sign([actor],h)
    post("send",{**req,"blockhash":str(h),"raw":enc(tx)})
