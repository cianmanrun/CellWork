"""Loopback-only integration test with an ephemeral payer, not a public cluster."""
import sys,os,json,time,requests,base64,struct,subprocess,tempfile
from pathlib import Path
sys.path.insert(0,str(Path('chain').resolve()))
from initialize import initialize,Keypair,Pubkey,Hash,Instruction,AccountMeta,Transaction
url='http://127.0.0.1:18899'
def rpc(method,*params):
    r=requests.post(url,json=dict(jsonrpc='2.0',id=1,method=method,params=params),timeout=8,allow_redirects=False).json()
    if 'error' in r:raise ValueError(r['error'])
    return r['result']
def confirm(sig):
    for _ in range(125):
        status=rpc('getSignatureStatuses',[sig])['value'][0]
        if status and status['err']:raise ValueError(status['err'])
        if status and status['confirmationStatus']=='finalized':return status['slot']
        time.sleep(.4)
    raise TimeoutError('finality')
def block():return Hash.from_string(rpc('getLatestBlockhash')['value']['blockhash'])
def send(tx):
    tx.verify()
    sig=rpc('sendTransaction',base64.b64encode(bytes(tx)).decode(),dict(encoding='base64'))
    return sig,confirm(sig)
genesis=rpc('getGenesisHash')
if genesis.startswith(('5eykt','EtWTR','4uhcV')):raise ValueError('public genesis')
payer=Keypair()
pid=Pubkey.from_string(os.environ.get('LOCAL_TEST_PROGRAM','6SytFRuvyHVUNwB2GgaYnX7kaFZq9izVcLWRPZvJt94f'))
confirm(rpc('requestAirdrop',str(payer.pubkey()),1000000000))
memo=subprocess.check_output(['node','tools/commitment.js','cw3','1','local'],text=True).strip()
bh=block()
state,tx=initialize(payer.pubkey(),pid,1,bh,rpc('getMinimumBalanceForRentExemption',16),memo)
tx.partial_sign([payer],bh)
init,origin=send(tx)
print('Initialized',state,origin,flush=True)
while rpc("getSlot")<origin+38:time.sleep(.45)
for seq,x in [(1,82),(2,68)]:
    data=struct.pack('<QQBBB5x',1,seq,x,44,4)
    ix=Instruction(pid,data,[AccountMeta(state,False,True),AccountMeta(payer.pubkey(),True,True)])
    sig,slot=send(Transaction.new_signed_with_payer([ix],payer.pubkey(),[payer],block()))
    print('Finalized',seq,sig,slot,flush=True)
with tempfile.TemporaryDirectory() as d:
    env={**os.environ,'SOLANA_RPC':url,'VALIDATOR_GENESIS':genesis,'DB':d+'/db.sqlite'}
    Path(d,'cfg.json').write_text(json.dumps(dict(network='local',init=init,program=str(pid),origin=origin,state=str(state))))
    subprocess.run(['node','tools/admin.js','open','cw3',d+'/cfg.json'],check=True,env=env)
    dest=Path('test-results/validator.json')
    dest.parent.mkdir(exist_ok=True)
    script="""import {database,Ledger} from './ledger.js';import fs from 'node:fs';const db=database();const l=new Ledger(db,db.prepare('select * from generations').get());await l.poll();if(!l.available()||l.events.length!==2)throw Error('missing events');fs.writeFileSync('test-results/validator.json',JSON.stringify(l.export()))"""
    subprocess.run(['node','--input-type=module','-e',script],check=True,env=env)
    for tool in ['verify','chain-check']:
        subprocess.run(['node','tools/'+tool+'.js',str(dest)],check=True,env=env)
