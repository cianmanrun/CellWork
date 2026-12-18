# Run at the end of tests/deployment.py with its temporary, loopback-only payer.
from rotation import tables, prepare, known, probe, STATE_CAP
import json, subprocess
tables(db)
assert network!=GENESIS
assert known(db,chain,chain)
def guard():pass
actor=Keypair()
try:
    prepare(db,chain,payer,actor,lambda:(_ for _ in ()).throw(ValueError("stopped")),rpc,network)
    raise AssertionError("stopped session")
except ValueError as e:assert str(e)=="stopped"
assert db.execute("select count(*) from rotations").fetchone()[0]==0
for generation in (5,6,7):
    prepare(db,chain,payer,actor,guard,rpc,network)
    sig,state,wire,cost=db.execute("select init,state,wire,cost from rotations where run=?",(generation,)).fetchone()
    assert cost<=1210000 and cost>10000
    assert rpc("sendTransaction",wire,{"encoding":"base64","preflightCommitment":"confirmed"})==sig
    confirm(sig)
    target=dict(chain,generation=generation,state=state,wireGeneration=generation-3,init=sig,researchActor=str(actor.pubkey()))
    assert known(db,chain,target)
    assert not known(db,chain,dict(target,state=chain["state"]))
    config=dict(target,origin=500000000,instance=generation,proof=wire)
    run={"id":generation,"sha":"3ec684f20c1cc9892fa0ddc4d8e312fac7c01c5e0e84d7fb4add608f46aef547","config":config}
    subprocess.run(["node","--input-type=module","-e","import {proveSuccessor} from './public/succession-proof.js';import fs from 'node:fs';import assert from 'node:assert/strict';const g=JSON.parse(fs.readFileSync(0));await proveSuccessor(g);for(const key of ['state','init','researchActor','program','sponsor','wireGeneration','proof'])await assert.rejects(proveSuccessor({...g,config:{...g.config,[key]:'changed'}}));"],input=json.dumps(run),text=True,check=True)
    cell=rpc("getAccountInfo",state,{"encoding":"base64","commitment":"finalized"})["value"]
    assert base64.b64decode(cell["data"][0])==struct.pack("<QQ",generation-3,0)
    print("Finalized successor, verified proof and rejected substitutions",generation-3,flush=True)
    chain=target
print("Three distinct states, cumulative cost",db.execute("select sum(cost) from rotations").fetchone()[0])

# The actor is deliberately unfunded and the fee payer is a test-validator fixture.
import hashlib
from rotation import enc
fixture=bytearray(76800)
fixture[7000:9000]=bytes([200])*2000
digest=hashlib.sha256(fixture).hexdigest()
g={"id":7,"step":2500,"count":0,"stop":None,"synced":True,"digest":digest,"events":[],
   "snapshot":{"bytes":enc(fixture)},"stateHash":digest}
jobs=[]
def post(route,data):
    if route=="quote":
        return {"fee":10000,"blockhash":rpc("getLatestBlockhash",{"commitment":"confirmed"})["value"]["blockhash"]}
    jobs.append(data)
probe(db,chain,actor,g,lambda _:g,post,guard)
probe(db,chain,actor,g,lambda _:g,post,guard)
assert len(jobs)==1
time.sleep(11)
ticket=approve_erase(chain,jobs[0],payer,db,guard,rpc,network)
confirm(rpc("sendTransaction",ticket["wire"],{"encoding":"base64","preflightCommitment":"confirmed"}))
acct=rpc("getAccountInfo",chain["state"],{"encoding":"base64","commitment":"finalized"})["value"]
assert base64.b64decode(acct["data"][0])==struct.pack("<QQ",4,1)
print("Research cut finalized with separate actor, cooldown verified.")
