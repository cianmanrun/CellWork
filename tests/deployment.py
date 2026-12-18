"""Ephemeral validator-only test. This file cannot target a public endpoint."""
import sys,time,base64,requests
sys.path.insert(0,"chain")
from launch_sol import *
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
    packet=build(rpc,address,phase,record,network)
    txn=Transaction.from_bytes(base64.b64decode(packet["packet"]))
    txn.partial_sign([payer],txn.message.recent_blockhash)
    signed=base64.b64encode(bytes(txn)).decode()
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
