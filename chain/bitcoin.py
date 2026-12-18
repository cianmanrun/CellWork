"""Inscribe an exact model and rule in an isolated Bitcoin Core regtest.
For a public inscription export bytes and verify separately with a local ord index.
"""
import argparse, hashlib, json, os, socket, subprocess, tempfile, time, urllib.request, re
from pathlib import Path
from embit import ec, hashes, script, transaction as tx
from embit.networks import NETWORKS
import requests

def payload(version):
    raw=Path('public',version+'.json').read_bytes()
    manifest=json.loads(Path('public/models.json').read_bytes())
    if not any(m['id']==version and m['sha']==hashlib.sha256(raw).hexdigest() for m in manifest['models']):raise ValueError('weights do not match manifest')
    model=json.loads(raw)
    initial="uint8[15360] = 0; state[model.origin] = 255"
    if model.get('rule')=='excitable-v1':
        size=76800 if model.get('shape') or model.get('repair') else 46080
        initial=f"uint8[{size}] = 0; state[origin] = state[origin+15360] = state[origin+30720] = 255"
        if model.get('shape'):initial+="; state[origin+46080] = state[origin+61440] = 128"
    path='public/engine-v1.js' if version in ('cw1','cw2','cw3','cw4') else 'public/engine.js'
    return json.dumps(dict(format='cellwork/1',model=model,initial=initial,source=Path(path).read_text(encoding='utf8')),separators=(',',':')).encode()

def push(data):
    n=len(data)
    if n>520: raise ValueError('oversized push')
    return (bytes([n]) if n<76 else b'\x4c'+bytes([n]) if n<256 else b'\x4d'+n.to_bytes(2,'little'))+data

def envelope(key,content):
    return push(key if isinstance(key,bytes) else key.xonly())+b'\xac\x00\x63'+push(b'ord')+push(b'\x01')+push(b'application/json')+b'\x00'+b''.join(push(content[i:i+520]) for i in range(0,len(content),520))+b'\x68'

def extract(code):
    marker=b'\xac\x00\x63'+push(b'ord')+push(b'\x01')+push(b'application/json')+b'\x00'
    if code[33:33+len(marker)]!=marker or code[-1]!=104: raise ValueError('invalid envelope')
    i=33+len(marker)
    out=bytearray()
    while i<len(code)-1:
        n=code[i];i+=1
        if n==76: n=code[i];i+=1
        elif n==77: n=int.from_bytes(code[i:i+2],'little');i+=2
        if not 0<n<=520: raise ValueError('invalid chunk')
        out+=code[i:i+n];i+=n
    if i!=len(code)-1: raise ValueError('length')
    return bytes(out)

def budget(content, rate, postage):
    """Unsigned weight calculation. No key, wallet or network access."""
    if rate < 1 or postage < 546:raise ValueError('invalid fee or postage')
    dest=script.Script(b'\x51\x20'+bytes(32))
    code=envelope(bytes(32),content)
    def vsize(outputs,witness):
        txn=tx.Transaction(vin=[tx.TransactionInput(bytes(32),0)],vout=[tx.TransactionOutput(postage,dest) for _ in range(outputs)])
        base=len(txn.serialize())
        txn.vin[0].witness=script.Witness(witness)
        return (3*base+len(txn.serialize())+3)//4
    commit=vsize(2,[bytes(64)])
    reveal=vsize(1,[bytes(64),code,bytes(33)])
    fee=(commit+reveal)*rate
    return dict(commit_vbytes=commit,reveal_vbytes=reveal,sat_per_vbyte=rate,fees_sat=fee,retained_postage_sat=postage,min_input_with_change_sat=fee+postage+546)

def regtest(directory,content):
    with socket.socket() as s:
        s.bind(('127.0.0.1',0))
        port=s.getsockname()[1]
    node=subprocess.Popen([os.environ.get('BITCOIND','bitcoind'),'-regtest','-listen=0','-networkactive=0','-server','-txindex=1','-fallbackfee=0.0002','-datadir='+directory,'-rpcport='+str(port)],stdout=subprocess.DEVNULL)
    def call(method,*params):
        cookie=Path(directory,'regtest','.cookie').read_text().strip().split(':',1)
        r=requests.post('http://127.0.0.1:'+str(port),auth=tuple(cookie),json={'id':1,'method':method,'params':list(params)},timeout=180).json()
        if r['error']: raise ValueError(r['error'])
        return r['result']
    try:
        for _ in range(100):
            try:
                if call('getblockchaininfo')['chain']=='regtest':break
            except Exception:time.sleep(.2)
        else: raise RuntimeError('isolated node unavailable')
        call('createwallet','cellwork-test')
        from inscription_plan import prepare,validate,finalize
        addr=call('getnewaddress','','bech32m')
        call('generatetoaddress',101,addr)
        if content == payload("cw5"):
            from session import funding_psbt
            from embit.networks import NETWORKS
            temp_key=ec.PrivateKey(os.urandom(32))
            addr=script.p2tr(temp_key.get_public_key()).address(NETWORKS["regtest"])
        source=call('sendtoaddress',addr,0.00054734)
        call('generatetoaddress',1,addr)
        idx=next(o['n'] for o in call('getrawtransaction',source,True)['vout'] if o['scriptPubKey'].get('address')==addr)
        coin=(addr,source,idx,54734,'regtest')
        p=prepare(*coin[:4],content,network='regtest')
        validate(p,coin,content)
        for key,value in [('change_sat',99),('owner','other'),('reveal',p['reveal'][:-12]+'ff'*6)]:
            try:validate({**p,key:value},coin,content)
            except ValueError:pass
            else:raise ValueError('Tampering was accepted')
        if content == payload("cw5"):
            signature=funding_psbt(p,coin,temp_key)
        else:
            signed=call('walletprocesspsbt',p['psbt'],True,'DEFAULT',True,True)
            if not signed['complete']:raise ValueError('regtest wallet signature absent')
            signature=signed['psbt']
        first,second=finalize(p,coin,content,signature)
        check=call('testmempoolaccept',[first,second])
        if not all(r['allowed'] for r in check):raise ValueError(check)
        for r,k in zip(check,['commit_vbytes','reveal_vbytes']):
            if r['vsize']!=p['quote'][k]:raise ValueError('size mismatch')
        if call('sendrawtransaction',first)!=p['commit']:raise ValueError('commit mismatch')
        rid=call('sendrawtransaction',second)
        if rid+'i0'!=p['expected_id']:raise ValueError('reveal mismatch')
        call('generatetoaddress',1,addr)
        record=call('getrawtransaction',rid,True)
        restored=extract(bytes.fromhex(record['vin'][0]['txinwitness'][1]))
        if restored!=content or record['confirmations']<1: raise ValueError('readback failed')
        print('regtest',rid+'i0','confirmations',record['confirmations'],'byte-for-byte OK')
    finally:
        try: call('stop')
        except Exception: node.terminate()
        node.wait(timeout=180)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['export','verify','regtest','budget'])
    parser.add_argument('--model',default='cw3',choices=[item['id'] for item in json.loads(Path('public/models.json').read_bytes())['models']])
    parser.add_argument('--inscription')
    parser.add_argument('--register',action='store_true',help='record an operator-checked mainnet reference from ordinals.com')
    parser.add_argument('--ord',default='http://127.0.0.1:80')
    parser.add_argument('--rate',type=int,default=2)
    parser.add_argument('--postage',type=int,default=10000)
    args=parser.parse_args()
    data=payload(args.model)
    print('payload',len(data),hashlib.sha256(data).hexdigest())
    if args.action=='budget':print(json.dumps(budget(data,args.rate,args.postage)))
    elif args.action=='export':
        Path('dist').mkdir(exist_ok=True)
        Path('dist/'+args.model+'.inscription.json').write_bytes(data)
    elif args.action=='verify':
        if not re.fullmatch('[a-f0-9]{64}i[0-9]+',args.inscription or ''): raise ValueError('inscription ID')
        r=requests.get(args.ord.rstrip('/')+'/content/'+args.inscription,timeout=180)
        r.raise_for_status()
        if r.content!=data: raise ValueError('content mismatch')
        print('Exact content match through specified ord endpoint')
        if args.register:
            if args.ord!='https://ordinals.com' or r.url!=args.ord+'/content/'+args.inscription:raise ValueError('unexpected source')
            path=Path('public/inscriptions.json')
            entries=json.loads(path.read_bytes())
            entries[args.model]=dict(id=args.inscription,sha=hashlib.sha256(data).hexdigest(),bytes=len(data))
            path.write_text(json.dumps(entries,indent=2)+'\n')
    else:
        with tempfile.TemporaryDirectory() as directory:regtest(directory,data)
