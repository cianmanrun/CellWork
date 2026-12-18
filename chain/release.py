"""CellWork owner console. Loopback only. Signatures are supplied by connected wallets."""
from http.server import HTTPServer, BaseHTTPRequestHandler
import argparse, base64, hashlib, json, os, secrets, sys, webbrowser, threading, time
from pathlib import Path
from urllib.parse import urlparse
import requests
import bitcoin,inscription_plan as btc,launch_sol as sol

ROOT=Path(__file__).resolve().parent
DIR=Path('data/owner-cw5')
APIS=['https://mempool.space/api/','https://blockstream.info/api/']
HOST='127.0.0.1'
PORT=46185
ORIGIN=f'http://{HOST}:{PORT}'
TOKEN=secrets.token_hex(32)
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
reader=requests.Session()
reader.mount('https://',HTTPAdapter(max_retries=Retry(total=4,backoff_factor=.6,allowed_methods={'GET'},status_forcelist=[500,502,503,504])))
def write(name,data):
    temp=DIR/(name+'.tmp')
    with temp.open('w',encoding='utf8') as f:
        json.dump(data,f,indent=2);f.flush();os.fsync(f.fileno())
    temp.replace(DIR/name)
def read(name):
    return json.loads((DIR/name).read_bytes())
def check(ok,msg):
    if not ok:raise ValueError(msg)

def rpc(method,*params):
    url=os.environ.get('SOLANA_RPC','https://api.mainnet-beta.solana.com')
    if urlparse(url).scheme!='https':raise ValueError('HTTPS RPC required')
    for attempt in range(4):
        try:
            r=requests.post(url,json={'jsonrpc':'2.0','id':1,'method':method,'params':params},allow_redirects=False,timeout=18)
            if r.status_code not in (429,500,502,503,504) or method=="sendTransaction":break
        except requests.RequestException:
            if attempt==3 or method=="sendTransaction":raise
        time.sleep(1.5*2**attempt)
    r.raise_for_status()
    result=r.json()
    check('result' in result,'Solana RPC rejected the request. Check network and expiry.')
    return result['result']

def get(url):
    r=reader.get(url,allow_redirects=False,timeout=14)
    check(r.status_code==200,'Awaiting independent chain evidence')
    return r
def coin(config):
    return config['btc'],config['txid'],config['vout'],config['sats'],'main'
def check_input(config):
    owner,txid,vout,value,_=coin(config)
    for api in APIS:
        u=get(api+'address/'+owner+'/utxo').json()
        check(any(r['txid']==txid and r['vout']==vout and r['value']==value and r['status']['confirmed'] for r in u),'Expected confirmed unspent input missing')
        prev=get(api+'tx/'+txid).json()
        o=prev['vout'][vout]
        check(prev['txid']==txid and o['value']==value and o['scriptpubkey_address']==owner,'Funding transaction mismatch')
def setup(config):
    DIR.mkdir(exist_ok=True,parents=True)
    check(not (DIR/'plan.json').exists(),'A plan already exists. Preserve the original reveal.')
    check_input(config)
    check(rpc('getGenesisHash')==sol.GENESIS,'Wrong Solana cluster')
    check(rpc('getBalance',config['sol'],{'commitment':'finalized'})['value']>=20000000,'Insufficient SOL')
    data=bitcoin.payload('cw5')
    plan=btc.prepare(*coin(config)[:4],data,rate=config['rate'])
    btc.validate(plan,coin(config),data)
    write('config.json',config)
    write('plan.json',plan)
    (DIR/'commit.psbt').write_bytes(base64.b64decode(plan['psbt']))
    write('record.json',{'reserved':0})
    print('Unsigned funding transaction prepared.',plan['quote'])
def check_bitcoin(p,raw):
    txid=p['expected_id'][:-2]
    for api in APIS:
        record=get(api+'tx/'+txid).json()
        check(record['txid']==txid and record['status']['confirmed'],'Waiting for a Bitcoin block')
        block=record['status']['block_hash']
        if api==APIS[0]: first_block=block
        check(first_block==block,'Block disagreement')
        check(record['vin'][0]['txid']==p['commit'] and record['vin'][0]['vout']==0,'Unexpected parent')
        check(record['vout'][0]['scriptpubkey_address']==p['owner'] and record['vout'][0]['value']==10000,'Wrong inscription output')
        check(get(api+'tx/'+txid+'/hex').text.strip()==p['reveal'],'Witness mismatch')
    # Verify the single-input, single-envelope reveal directly. No dependency on
    # a third-party inscription index, and no assertion about its indexing status.
    verify_witness(p, raw)
    return True

def verify_witness(p, raw):
    tx=btc.tx.Transaction.parse(bytes.fromhex(p['reveal']))
    check(len(tx.vin)==len(tx.vout)==1 and tx.txid().hex()+'i0'==p['expected_id'],'Wrong reveal')
    witness=tx.vin[0].witness.items
    check(len(witness)==3 and witness[1]==bitcoin.envelope(witness[1][1:33],raw),'Noncanonical envelope')
    check(bitcoin.extract(witness[1])==raw,'Wrong inscription bytes')

def operate(action,data):
    if (DIR/'RETIRED').exists():
        raise ValueError('Retired release. Do not sign or fund these addresses. Use new independent wallets.')
    c,p,r=read('config.json'),read('plan.json'),read('record.json')
    raw=bitcoin.payload('cw5')
    btc.validate(p,coin(c),raw)
    if action=='summary':
        return dict(ready=(DIR/'signed-btc.json').exists(),btc=c['btc'],sol=c['sol'],input=p['input_sat'],change=p['change_sat'],quote=p['quote'],sha=p['content_sha256'],commit=p['commit'],expected=p['expected_id'],psbt=p['psbt'],record=r)
    if action=='bitcoin-check':
        check_input(c)
        first,second=btc.finalize(p,coin(c),raw,data['signed'])
        write('signed-btc.json',{'signed':data['signed']})
        return {'message':'Signature and both transactions verified. No broadcast yet.'}
    if action=='bitcoin-send':
        check(data.get('confirm')==p['commit'],'Confirm exact commit')
        first,second=btc.finalize(p,coin(c),raw,read('signed-btc.json')['signed'])
        # Save both complete wires before the first submission. Retry never changes the outpoint.
        for key,wire,txid in [('commit',first,p['commit']),('reveal',second,p['expected_id'][:-2])]:
            if r.get(key)==txid:continue
            seen=requests.get(APIS[0]+'tx/'+txid,allow_redirects=False,timeout=15)
            if seen.status_code==404:
                if key=='commit':check_input(c)
                result=requests.post(APIS[0]+'tx',data=wire,headers={'Content-Type':'text/plain'},timeout=18,allow_redirects=False)
                check(result.status_code==200 and result.text.strip()==txid,'No relay confirmation. Retry the same signed plan only.')
            else:check(seen.status_code==200 and seen.json()['txid']==txid,'Cannot reconcile submission')
            r[key]=txid;write('record.json',r)
        return {'message':'Submitted. Waiting for Bitcoin confirmation and matching witnesses.'}
    if action=='bitcoin-read':
        check_bitcoin(p,raw)
        r['inscription']=p['expected_id']
        refs=json.loads(Path('public/inscriptions.json').read_bytes())
        item=dict(id=r['inscription'],sha=p['content_sha256'],bytes=len(raw))
        check('cw5' not in refs or refs['cw5']==item,'A different CW5 inscription is already registered')
        refs['cw5']=item
        Path('public/inscriptions.json').write_text(json.dumps(refs,indent=2)+'\n',encoding='utf8')
        write('record.json',r)
        return {'message':'Bitcoin evidence matched. Publish the verified manifest with the release.'}
    check(r.get('inscription')==p['expected_id'],'Wait for Bitcoin and verify it first')
    check(rpc('getGenesisHash')==sol.GENESIS,'Wrong network')
    phase=next((k for k in ['buffer','program','state'] if k not in r),None)
    if not phase:raise ValueError('Deployment already recorded')
    if action=='solana-build':
        check('pending' not in r,'Check the pending signature before retrying')
        if phase=='state':
            run=get('https://cellwork-colony.vercel.app/api/runs').json()[0]
            check(run['network']=='community','Review active generation before activation')
            r['generation']=int(run['id'])+1
            write('record.json',r)
        request=sol.build(rpc,c['sol'],phase,r)
        write('packet.json',request)
        return request
    packet=read('packet.json')
    check(packet['phase']==phase and packet['payer']==c['sol'] and packet['image']==sol.IMAGE,'Stale packet')
    if action=='solana-send':
        check('pending' not in r and data['confirm']==packet['account'],'Wrong phase')
        sig=sol.verify(packet,data['signed'])
        check(rpc('getBlockHeight',{'commitment':'confirmed'})<=packet['expires'],'Blockhash expired. Rebuild.')
        sim=rpc('simulateTransaction',data['signed'],{'encoding':'base64','commitment':'confirmed','sigVerify':True})
        check(sim['value']['err'] is None,'Simulation rejected')
        r['pending']=sig;write('record.json',r)
        check(rpc('sendTransaction',data['signed'],{'encoding':'base64','preflightCommitment':'confirmed'})==sig,'Signature mismatch')
        return {'message':'Submitted '+sig}
    if action=='solana-read':
        sig=r.get('pending');check(sig,'No pending signature')
        hit=rpc('getSignatureStatuses',[sig],{'searchTransactionHistory':True})['value'][0]
        if not hit:
            check(rpc('getBlockHeight',{'commitment':'finalized'})>packet['expires']+32,'Waiting for finality')
            check(rpc('getAccountInfo',packet['account'],{'commitment':'finalized','encoding':'base64'})['value'] is None,'Account exists. Reconcile via archive RPC.')
            del r['pending'];write('record.json',r)
            return {'message':'Expired without an account. Build a fresh request.'}
        check(hit['confirmationStatus']=='finalized','Waiting for finalized status')
        if hit['err'] is not None:
            r['reserved']+=packet['fee'];del r['pending'];write('record.json',r)
            return {'message':'Failed on chain. Fee recorded. Review the receipt.'}
        if phase=='program':sol.program_info(rpc,packet['account'],sol.Pubkey.from_string(c['sol']))
        if phase=='state':
            info=rpc('getAccountInfo',packet['account'],{'commitment':'finalized','encoding':'base64'})['value']
            check(info['owner']==r['program'] and int.from_bytes(base64.b64decode(info['data'][0])[:8],'little')==r['generation'],'State mismatch')
            r['origin']=hit['slot'];r['init']=sig
            write('chain.json',dict(model='cw5',generation=r['generation'],program=r['program'],state=packet['account'],origin=r['origin'],init=sig,sponsor=c['sol']))
        r[phase]=packet['account'];r[phase+'_receipt']=sig;r['reserved']+=packet['fee']+packet['max_rent']
        del r['pending'];write('record.json',r)
        return {'message':phase+' finalized. Receipt saved.'}
    raise ValueError('Unsupported action')

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def send(self,code,body,kind='application/json'):
        self.send_response(code)
        self.send_header('Content-Type',kind+'; charset=utf-8')
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Referrer-Policy','no-referrer')
        self.end_headers();self.wfile.write(body)
    def do_GET(self):
        if self.headers.get('Host')!=f'{HOST}:{PORT}':return self.send(403,b'{}')
        if self.path=='/':return self.send(200,(ROOT/'release.html').read_bytes().replace(b'__TOKEN__',TOKEN.encode()),'text/html')
        if self.path=='/release.js':return self.send(200,(ROOT/'release.js').read_bytes(),'text/javascript')
        self.send(404,b'{}')
    def do_POST(self):
        if self.headers.get('Host')!=f'{HOST}:{PORT}' or self.headers.get('Origin')!=ORIGIN or self.headers.get('X-Release')!=TOKEN:return self.send(403,b'{}')
        try:
            n=int(self.headers['Content-Length'])
            check(0<n<100000 and self.headers.get('Content-Type')=='application/json','Size or content type')
            out=operate(self.path[1:],json.loads(self.rfile.read(n)))
            self.send(200,json.dumps(out).encode())
        except Exception as exc:
            msg=str(exc) if type(exc) is ValueError else 'Request failed. Verify the network and current step. No automatic retry.'
            self.send(400,json.dumps({'message':msg[:160]}).encode())

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--setup',type=Path)
    parser.add_argument('--open',action='store_true')
    args=parser.parse_args()
    if args.setup:setup(json.loads(args.setup.read_bytes()))
    else:
        if (DIR/'RETIRED').exists():
            print('Retired plan. No signing or publishing permitted.')
            raise SystemExit(1)
        operate('summary',{})
        srv=HTTPServer((HOST,PORT),Handler)
        if args.open:threading.Timer(.5,lambda:webbrowser.open(ORIGIN)).start()
        print(ORIGIN,flush=True)
        srv.serve_forever()
