"""Outbound-only fee worker. Never opens a wallet, signs a transfer or accepts deployment requests."""
import base64
import json
import os
from urllib.parse import urlparse
import sqlite3
import struct
import time

import requests
from solders.hash import Hash
from solders.pubkey import Pubkey
from solders.signature import Signature
from solders.message import Message
from solders.instruction import AccountMeta, Instruction
from solders.transaction import Transaction

import release as r
from release import check

URL = "https://cellwork-colony.vercel.app/api/relay"
FEE, CAP, FLOOR = 10000, 150000000, 10000000
OPT = {"commitment":"confirmed"}


def reconstruct(chain, job):
    def addr(name): return Pubkey.from_string(chain[name])
    payer, state, program = map(addr, ("sponsor","state","program"))
    actor = Pubkey.from_string(job["actor"])
    check(len({actor, payer, state, program}) == 4, "Duplicate account")
    x, y, size, seq, generation = [job[k] for k in ("x","y","size","seq","generation")]
    check(all(type(n) is int for n in (x,y,size,seq,generation)) and
          generation == chain["generation"] and 1 <= seq <= 100000 and size in (4,8,16)
          and 0 <= x <= 160-size and 0 <= y <= 96-size, "Invalid erase")
    ix = Instruction(program, struct.pack("<QQBBB5x",chain.get("wireGeneration",generation),seq,x,y,size),
                     [AccountMeta(state,False,True), AccountMeta(actor,True,False)])
    msg = Message.new_with_blockhash([ix], payer, Hash.from_string(job["blockhash"]))
    raw = base64.b64decode(job["raw"], validate=True)
    check(raw[:65] == bytes([2])+bytes(64) and raw[129:] == bytes(msg), "Different instructions")
    sig = Signature.from_bytes(raw[65:129])
    check(sig.verify(actor,bytes(msg)), "Bad user signature")
    return msg, str(sig)


def reserve(db, request, generation, seq, actor):
    db.execute("""create table if not exists charges (
        request text primary key, generation integer, seq integer, actor text, created integer,
        fee integer, wire text)""")
    now = int(time.time())
    with db:
        db.execute("BEGIN IMMEDIATE")
        hit = db.execute("select wire from charges where request=?",(request,)).fetchone()
        if hit:
            check(hit[0] is not None, "Reserved without receipt. Reconcile first.")
            return hit[0]
        cost, recent = db.execute("""select coalesce(sum(fee),0),
            count(*) filter(where (generation=? and seq=? and created>?) or (actor=? and created>?))
            from charges""",(generation,seq,now-100,actor,now-10)).fetchone()
        check(not recent and cost + FEE <= CAP, "Rate or budget")
        db.execute("insert into charges values (?,?,?,?,?,?,null)",(request,generation,seq,actor,now,FEE))


def approve_erase(chain, job, payer, db, guard, call=r.rpc, network=r.sol.GENESIS):
    check(chain["model"] == "cw5" and chain["sponsor"] == str(payer.pubkey()), "Unknown deployment")
    msg, request = reconstruct(chain,job)
    check(call("getGenesisHash") == network, "Wrong network")
    deployed = r.sol.program_info(call,chain["program"],payer.pubkey())
    check(deployed <= chain["origin"], "Program changed")
    state = call("getAccountInfo",chain["state"],{"encoding":"base64",**OPT})["value"]
    check(state and state["owner"] == chain["program"] and
          base64.b64decode(state["data"][0]) == struct.pack("<QQ",chain.get("wireGeneration",chain["generation"]),job["seq"]-1),
          "Wrong state")
    encode = lambda x: base64.b64encode(bytes(x)).decode()
    check(call("getFeeForMessage",encode(msg),OPT)["value"] == FEE, "Fee changed")
    check(call("getBalance",chain["sponsor"],OPT)["value"] >= FEE+FLOOR, "Balance reserve")
    check(call("simulateTransaction",job["raw"],{"encoding":"base64","sigVerify":False,**OPT})["value"]["err"] is None,
          "Invalid erase simulation")
    guard()
    wire = reserve(db,request,chain["generation"],job["seq"],job["actor"])
    if wire is None:
        guard()
        txn = Transaction.from_bytes(base64.b64decode(job["raw"]))
        txn.partial_sign([payer],msg.recent_blockhash)
        txn.verify()
        wire = encode(txn)
        with db:
            db.execute("update charges set wire=? where request=?",(wire,request))
    tx = Transaction.from_bytes(base64.b64decode(wire))
    check(tx.message_data() == bytes(msg), "Receipt mismatch")
    tx.verify()
    return {"request":request,"wire":wire}


class RotationRPC:
    """Reuse one authenticated HTTPS connection throughout the short blockhash lifetime."""
    allowed={"getGenesisHash","getAccountInfo","getMinimumBalanceForRentExemption",
        "getLatestBlockhash","getFeeForMessage","getBalance","simulateTransaction",
        "getSignatureStatuses","getSignaturesForAddress","getEpochInfo","sendTransaction"}
    def __init__(self,session,stop):
        self.session=session
        self.stop=stop
        self.url=os.environ.get("SOLANA_RPC","https://api.mainnet-beta.solana.com")
        check(urlparse(self.url).scheme=="https","HTTPS RPC required")
    def __call__(self,method,*params):
        check(method in self.allowed,"Unsupported RPC")
        for i in range(1 if method=="sendTransaction" else 3):
            check(not self.stop.is_set(),"Stopped")
            try:
                res=self.session.post(self.url,json={"jsonrpc":"2.0","id":1,"method":method,"params":params},
                    timeout=(4,6),allow_redirects=False)
                res.raise_for_status()
                data=res.json()
                check("result" in data and not data.get("error"),method+" rejected")
                return data["result"]
            except requests.RequestException:
                if i>=2 or method=="sendTransaction":raise
                self.stop.wait(0.8*(i+1))


class ReadRPC:
    """Keep the verified HTTPS connection warm. No submission method exists here."""
    allowed = {"getGenesisHash", "getAccountInfo", "getFeeForMessage", "getBalance",
               "simulateTransaction"}

    def __init__(self, session, stop):
        self.session = session
        self.stop = stop
        self.url = os.environ.get("SOLANA_RPC", "https://api.mainnet-beta.solana.com")
        check(urlparse(self.url).scheme == "https", "HTTPS RPC required")
        self.method = None

    def __call__(self, method, *params):
        check(method in self.allowed, "Read-only RPC required")
        self.method = method
        for attempt in range(3):
            check(not self.stop.is_set(), "Stopped")
            try:
                response = self.session.post(self.url, json={
                    "jsonrpc":"2.0", "id":1, "method":method, "params":params,
                }, timeout=(3,4), allow_redirects=False)
                if response.status_code in (429,500,502,503,504):
                    response.raise_for_status()
                check(response.status_code == 200, "RPC rejected " + method)
                data = response.json()
                check("result" in data and not data.get("error"), "RPC rejected " + method)
                self.method = None
                return data["result"]
            except requests.RequestException:
                if attempt == 2:
                    raise
                self.stop.wait(0.4 * (2 ** attempt))


def serve(payer, chain, home, stop, log, across=False, research=False):
    record = r.read("record.json")
    expected = dict(model="cw5",generation=record["generation"],program=record["program"],
                    state=record["state"],origin=record["origin"],init=record["init"],sponsor=str(payer.pubkey()))
    check(chain == expected, "Unrecognized deployment")
    auth = (home/"operator.token").read_text(encoding="ascii").strip()
    check(len(auth)==64,"Operator credential missing")
    headers = {"Authorization":"Bearer "+auth}
    db = sqlite3.connect(home/"sponsored.sqlite")
    def guard():
        check(not stop.is_set() and not (home/"RETIRED").exists() and r.read("chain.json")==chain,
              "Sponsorship stopped")
    transport = requests.Session()
    node = requests.Session()
    call = ReadRPC(node, stop)
    def relay(data):
        res = transport.post(URL, json=data, headers=headers, allow_redirects=False,
                             timeout=(3, 12 if data["operation"] == "submit" else 4))
        check(res.status_code == 200, "Waiting for hosted activation or RPC")
        return res.json()
    def read(path):
        res = transport.get(URL[:-5]+path, allow_redirects=False, timeout=(4,16))
        check(res.status_code==200,"Cannot sync the public experiment")
        return res.json()
    def post(path,data):
        res=transport.post(URL[:-5]+path, json=data, allow_redirects=False,timeout=(4,15),
                           headers={"Origin":"https://cianmanrun.github.io"})
        check(res.status_code==200,"No research slot. Public erases take priority.")
        return res.json()
    live=chain
    last_sync=0
    if across:
        from rotation import tables,known,next_state,probe
        from solders.keypair import Keypair
        import hashlib
        tables(db)
        rotation_rpc=RotationRPC(node,stop)
        # Separate, reproducible, unfunded identity. Never issue a key to the server.
        actor = Keypair.from_seed(hashlib.sha256(b"CellWork/research/v1"+bytes(payer)[:32]).digest()) if research else None
        log("Cross-generation session. CW1 only. No new Bitcoin inscription.")
    last_probe=-100
    last = None
    try:
        while not stop.is_set():
            guard()
            try:
                stage = "Fetch"
                if across and time.monotonic()-last_sync>12:
                    stage="Generation check"
                    g=read("health")
                    status=relay({"operation":"status"})
                    live=status["plan"]
                    check(known(db,chain,live) and live["generation"]==g["id"] and
                          g["config"]["state"]==live["state"] and live["origin"]>=chain["origin"],
                          "Unknown generation or stale response")
                    if g["stop"] is not None:
                        stage="Succession"
                        if last!=stage: log("Verifying extinction before creating the next state.")
                        last=stage
                        new=next_state(db,live,payer,actor,guard,read,relay,rotation_rpc)
                        if new: log("Generation "+str(new["wireGeneration"])+" active. Initialization "+new["init"])
                        stop.wait(4)
                        continue
                    last_sync=time.monotonic()
                generation=live["generation"]
                job = relay({"operation":"next","generation":generation})["job"]
                if not job and across and research and time.monotonic()-last_probe>40:
                    last_probe=time.monotonic()
                    stage="Research"
                    probe(db,live,actor,g,read,post,guard)
                if job:
                    if live.get("researchActor")==job["actor"]:
                        check(across and research and actor is not None and str(actor.pubkey())==job["actor"],
                              "Research was not approved")
                    stage = "Verification"
                    call.method = None
                    log("Checking signed erase " + str(job["seq"]))
                    paid = approve_erase(live,job,payer,db,guard,call)
                    stage = "Receipt submission"
                    guard()
                    response = relay({"operation":"submit","generation":generation,**paid})
                    note = "Submitted erase "+str(job["seq"])+": "+response["sig"]
                else: note = "Sponsorship active. Waiting for signed erases."
                pause = 2 if job else 4
            except (requests.RequestException, KeyError, ValueError, TypeError, sqlite3.IntegrityError) as exc:
                if stage == "Verification" and call.method:
                    stage = call.method
                detail = str(exc)[:100] if type(exc) is ValueError else type(exc).__name__
                note = stage + ": " + detail + ". Rechecking the queue."
                pause = 2 if isinstance(exc, requests.RequestException) else 6
            if last != note: log(note)
            last = note
            stop.wait(pause)
    finally:
        db.close()
        node.close()
        transport.close()
