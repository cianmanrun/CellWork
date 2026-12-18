"""Ephemeral validator-only test. This file cannot target a public endpoint."""
import sys,time,base64,requests
sys.path.insert(0,"chain")
from launch_sol import *
from session import deploy_packet
session=requests.Session()
session.trust_env=False
def rpc(method,*params):
    data=session.post("http://127.0.0.1:18899",json={"method":method,"id":1,"jsonrpc":"2.0","params":params},timeout=12).json()
    if "error" in data:raise RuntimeError(data["error"])
    return data["result"]
def confirm(sig):
    for i in range(100):
        row=rpc("getSignatureStatuses",[sig])["value"][0]
        if row and row["err"]:raise ValueError(row)
        if row and row["confirmationStatus"]=="finalized":return
        time.sleep(.4)
    raise TimeoutError(sig)
network=rpc("getGenesisHash")
if network in [GENESIS,"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG","4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY"]:raise ValueError("Not local")
payer=Keypair();address=str(payer.pubkey())
confirm(rpc("requestAirdrop",address,200000000))
record={"generation":4,"reserved":0}
for phase in ["buffer","program","state"]:
    packet,signed=deploy_packet(rpc,payer,phase,record,lambda:None,network)
    txn=Transaction.from_bytes(base64.b64decode(signed))
    sig=verify(packet,signed)
    assert rpc("sendTransaction",signed,{"encoding":"base64","preflightCommitment":"confirmed"})==sig
    confirm(sig)
    record[phase]=packet["account"]
    record["reserved"]+=packet["max_rent"]+packet["fee"]
    print(phase,"finalized",record[phase],len(bytes(txn)),flush=True)
assert program_info(rpc,record["program"],payer.pubkey())>0
state=rpc("getAccountInfo",record["state"],{"encoding":"base64","commitment":"finalized"})["value"]
assert state["owner"]==record["program"] and base64.b64decode(state["data"][0])==struct.pack("<QQ",4,0)
print("Verified program bytecode, payer, owner and state. Same deployment and sponsor address.")

import sqlite3
from local_sponsor import approve_erase, reconstruct
chain=dict(generation=4,model="cw5",sponsor=address,state=record["state"],program=record["program"],
           origin=rpc("getSlot",{"commitment":"finalized"}))
actor=Keypair()
block=Hash.from_string(rpc("getLatestBlockhash",{"commitment":"confirmed"})["value"]["blockhash"])
ix=Instruction(Pubkey.from_string(chain["program"]),struct.pack("<QQBBB5x",4,1,72,40,16),
               [AccountMeta(Pubkey.from_string(chain["state"]),False,True),AccountMeta(actor.pubkey(),True,False)])
tx=Transaction.new_unsigned(Message.new_with_blockhash([ix],payer.pubkey(),block))
tx.partial_sign([actor],block)
job=dict(x=72,y=40,size=16,seq=1,generation=4,actor=str(actor.pubkey()),blockhash=str(block),
         raw=base64.b64encode(bytes(tx)).decode())
db=sqlite3.connect(":memory:")
for change in [dict(x=74),dict(size=32),dict(seq=2),dict(actor=address),dict(raw=job["raw"]+"AAAA")]:
    try:reconstruct(chain,{**job,**change})
    except ValueError:pass
    else:raise ValueError("unsafe erase accepted")
# Exercise the desktop reader over the local validator, including a dropped
# first RPC response. Credentials and production RPC are never used.
import threading
from local_sponsor import ReadRPC
class Link:
    dropped = False
    def post(self, url, **opts):
        assert opts["json"]["method"] in ReadRPC.allowed
        if not self.dropped:
            self.dropped = True
            raise requests.ReadTimeout()
        return session.post("http://127.0.0.1:18899", **opts)
link=Link()
call=ReadRPC(link, threading.Event())
try:
    call("sendTransaction")
    raise AssertionError("writer accepted")
except ValueError:
    pass
result=approve_erase(chain,job,payer,db,lambda:None,call,network)
assert link.dropped and call.method is None
assert result==approve_erase(chain,job,payer,db,lambda:None,rpc,network)
assert db.execute("select sum(fee) from charges").fetchone()[0]==10000
confirm(rpc("sendTransaction",result["wire"],{"encoding":"base64","preflightCommitment":"confirmed"}))
data=rpc("getAccountInfo",chain["state"],{"encoding":"base64","commitment":"finalized"})["value"]
assert base64.b64decode(data["data"][0])==struct.pack("<QQ",4,1)
print("Local sponsored erase finalized, sequence advanced once, replay deduplicated, tampering rejected.")
