"""Real browser Ed25519 signatures and LiteSVM execution; test-only RPC transport."""
import sys,os,threading,json,tempfile,subprocess,base64,time
from http.server import BaseHTTPRequestHandler,HTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
cmd=['wsl.exe','--exec','env','PYTHONPATH='+os.getenv('VM_PYTHONPATH',''),'python3'] if os.name=='nt' else [sys.executable]
vm=subprocess.Popen(cmd+['chain/pipe_vm.py'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
s=json.loads(vm.stdout.readline())
slot=200
record=[]
def rpc(method,params):
    global slot,s
    if method=='getGenesisHash':return 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
    if method=='getAccountInfo':return dict(context=dict(slot=slot),value=dict(owner=s['program'],data=[s['data'],'base64']))
    if method=='getLatestBlockhash':return dict(value=dict(blockhash=s['blockhash'],lastValidBlockHeight=500))
    if method=='getFeeForMessage':return dict(value=5000)
    if method=='sendTransaction':
        vm.stdin.write(params[0]+'\n');vm.stdin.flush()
        s=json.loads(vm.stdout.readline())
        assert 'error' not in s,s
        slot+=1
        record.append(dict(slot=slot,signature=s['signature']))
        return s['signature']
    if method=='getBlockHeight':return slot
    if method=='getSignatureStatuses':return dict(value=[dict(confirmationStatus='finalized')])
    if method=='getSignaturesForAddress':return record
    if method=='getTransaction':
        m=s['tx']['message']
        return dict(slot=slot,meta={},transaction=dict(message=dict(accountKeys=[s['state'],s['program']],instructions=[dict(programIdIndex=1,accounts=[0,0],data=encoded)])))
    raise ValueError(method)
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_POST(self):
        global encoded
        call=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        if call['method']=='sendTransaction':
            n=int.from_bytes(base64.b64decode(call['params'][0])[-24:],'big')
            encoded=''
            while n:
                encoded='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[n%58]+encoded;n//=58
        body=json.dumps(dict(result=rpc(call['method'],call['params']))).encode()
        self.send_response(200);self.end_headers();self.wfile.write(body)
http=HTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=http.serve_forever,daemon=True).start()
with tempfile.TemporaryDirectory() as d:
    origin='http://127.0.0.1:4293'
    env={**os.environ,'PORT':'4293','ORIGIN':origin,'DB':d+'/test.sqlite','SOLANA_RPC':'http://127.0.0.1:'+str(http.server_port),'HOST':'127.0.0.1'}
    Path(d,'network.json').write_text(json.dumps(dict(state=s['state'],program=s['program'],origin=100,network='devnet')))
    subprocess.run(['node','tools/admin.js','open','cw1',d+'/network.json'],env=env,check=True)
    server=subprocess.Popen(['node','server.js'],env=env)
    try:
        with sync_playwright() as pw:
            b=pw.chromium.launch(channel=os.getenv('CHROME_CHANNEL','chrome'))
            p=b.new_page();p.set_default_timeout(9000)
            p.on('pageerror',lambda e:print(e))
            p.goto(origin+'/shared');expect(p.locator('#sync')).to_contain_text('Synchronized')
            p.evaluate("""async()=>{
             const {encode}=await import('/wire.js'), pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify'])
             const address=encode(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)))
             const acct={address,chains:['solana:devnet']}
             const w={name:'Ephemeral test signer',accounts:[acct],chains:acct.chains,features:{
              'standard:connect':{connect:async()=>({accounts:[acct]})},
              'solana:signTransaction':{signTransaction:async({transaction})=>{
                if(mode==='timeout')return new Promise(()=>{})
                if(mode==='reject')throw Error('cancel')
                if(mode==='switch')w.accounts=[]
                transaction.set(new Uint8Array(await crypto.subtle.sign('Ed25519',pair.privateKey,transaction.slice(65))),1)
                if(mode==='tamper')transaction[110]^=1
                return [{signedTransaction:transaction}]
              }}}}
             window.resetSigner=()=>w.accounts=[acct]
             const wait=window.setTimeout
             window.setTimeout=(fn,ms,...args)=>wait(fn,ms>=59999?300:ms,...args)
             dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:api=>api.register(w)}))
            }""")
            p.click('#grid')
            for mode in ['reject','switch','tamper','timeout','approve']:
                p.evaluate('m=>{window.mode=m;resetSigner()}',mode)
                p.click('#erase');p.click('#choice0')
                expect(p.locator('dialog')).to_contain_text('lamports')
                p.click('#choice0')
                if mode!='approve':
                    p.wait_for_timeout(650)
                    expect(p.locator('#erase')).to_be_enabled()
                    expect(p.locator('#feedback')).to_contain_text('Nothing was sent')
                    assert not record
                else:
                    expect(p.locator('#damage')).to_have_text('1')
                    assert len(record)==1
                print(mode,'PASS')
            b.close()
    finally:
        server.terminate();server.wait();vm.terminate();http.shutdown()
