"""Full loopback exercise. Only --devnet uses the public test cluster with a dedicated test key."""
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json, os, time, subprocess, base64, sys, requests

sys.path.insert(0, str(Path('chain').resolve()))
from initialize import initialize, Keypair, Pubkey, Hash

devnet=sys.argv[1:]==["--devnet"]
endpoint = "https://api.devnet.solana.com" if devnet else "http://127.0.0.1:18899"
origin = 'http://127.0.0.1:4298'
program = Pubkey.from_string(os.environ.get('LOCAL_TEST_PROGRAM','6SytFRuvyHVUNwB2GgaYnX7kaFZq9izVcLWRPZvJt94f'))

session=requests.Session()
def rpc(method, *args):
    for attempt in range(4):
        try:
            response=session.post(endpoint,json=dict(jsonrpc='2.0',id=1,method=method,params=args),timeout=12,allow_redirects=False)
            response.raise_for_status()
            r=response.json()
            if 'error' in r:
                raise ValueError(r['error'])
            return r['result']
        except requests.RequestException:
            if method in ('requestAirdrop','sendTransaction') or attempt==3:
                raise
            time.sleep(1+attempt)
def final(sig):
    for _ in range(140):
        status = rpc('getSignatureStatuses',[sig])['value'][0]
        if status and status['err']:
            raise ValueError(status['err'])
        if status and status['confirmationStatus']=='finalized':
            return status['slot']
        time.sleep(1.4 if devnet else .4)
    raise TimeoutError('finality')

if devnet:
    if rpc("getGenesisHash")!="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG":
        raise ValueError("Devnet only")
    payer=Keypair.from_json(Path(os.environ["DEVNET_TEST_KEYFILE"]).read_text())
    sponsor=str(payer.pubkey())
    if sponsor!=os.environ["DEVNET_TEST_ADDRESS"]:
        raise ValueError("Wrong test account")
    program=Pubkey.from_string(os.environ["DEVNET_TEST_PROGRAM"])
    if rpc('getBalance',sponsor)['value']<15000000:
        raise ValueError("Insufficient test SOL")
else:
    if rpc('getGenesisHash').startswith(('5eykt','EtWTR','4uhcV')):
        raise ValueError('public genesis')
    payer=Keypair()
    sponsor=str(payer.pubkey())
    final(rpc('requestAirdrop',sponsor,150000000))
if devnet and os.getenv("DEVNET_TEST_INIT"):
    init=os.environ["DEVNET_TEST_INIT"]
    t=rpc("getTransaction",init,dict(encoding="json",commitment="finalized",maxSupportedTransactionVersion=0))
    keys=t["transaction"]["message"]["accountKeys"]
    if keys[0]!=sponsor or str(program) not in keys or t["meta"]["err"]:
        raise ValueError("Unexpected initialization")
    state=Pubkey.from_string(keys[1])
    data=rpc("getAccountInfo",str(state),dict(encoding="base64"))["value"]
    if data["owner"]!=str(program) or base64.b64decode(data["data"][0])!=(1).to_bytes(16,"little"):
        raise ValueError("Expected an unused generation state")
else:
    block=Hash.from_string(rpc('getLatestBlockhash')['value']['blockhash'])
    memo=subprocess.check_output(['node','tools/commitment.js','cw3','1','devnet' if devnet else 'local'],text=True).strip()
    state,transaction=initialize(payer.pubkey(),program,1,block,rpc('getMinimumBalanceForRentExemption',16),memo)
    transaction.partial_sign([payer],block)
    init=str(transaction.signatures[0])
    print("Initialization reference",init,flush=True)
    try:
        if rpc('sendTransaction',base64.b64encode(bytes(transaction)).decode(),dict(encoding='base64'))!=init:
            raise ValueError("wrong transaction signature")
    except requests.RequestException:
        print("Connection interrupted. Checking original signature.",flush=True)
slot=final(init)
cfg=dict(sponsor=sponsor,state=str(state),program=str(program),origin=slot,init=init)
print('Finalized test state at',slot,init,flush=True)
server=subprocess.Popen(['node','tests/sponsored-validator.js']+sys.argv[1:],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
try:
    server.stdin.write(json.dumps(dict(cfg=cfg,testSecret=str(payer)))+'\n')
    server.stdin.flush()
    assert server.stdout.readline().strip()=='READY'
    deadline=time.monotonic()+65
    while rpc('getSlot',dict(commitment='finalized')) < slot+64:
        if time.monotonic()>deadline:
            raise TimeoutError('slow validator')
        time.sleep(1.5 if devnet else .5)
    balance=rpc('getBalance',sponsor)['value']
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel=os.getenv("CHROME_CHANNEL","chrome"))
        page=browser.new_page(viewport={"width":1440,"height":1020})
        page.on('pageerror',lambda e:print('pageerror',e))
        errors=[]
        page.on("requestfailed",lambda r:print("failed",r.url[:53],r.failure,flush=True))
        page.on('response',lambda r: errors.append((r.url,r.status)) if r.status>=500 and not r.url.endswith("/send") else None)
        page.goto(origin)
        expect(page.locator('#sync')).to_contain_text('Synchronized',timeout=15000)
        address=page.evaluate("""async chain=>{
          const {encode}=await import('/wire.js'),pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
          const address=encode(new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey)));
          const acct={address,chains:[chain]};
          window.connectionCount=0;window.signCount=0;
          const wallet={name:'Loopback actor',accounts:[acct],chains:acct.chains,features:{
            'standard:connect':{connect:async()=>{connectionCount++;return {accounts:[acct]}}},
            'solana:signTransaction':{signTransaction:async({transaction})=>{
              signCount++;
              if(transaction[0]!==2||transaction[129]!==2||transaction[130]!==1)throw Error('invalid header');
              transaction.set(new Uint8Array(await crypto.subtle.sign('Ed25519',pair.privateKey,transaction.slice(129))),65);
              return [{signedTransaction:transaction}]
            }}
          }};
          dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:a=>a.register(wallet)}));
          return address;
        }""", "solana:devnet" if devnet else "solana:local")
        assert rpc('getBalance',address)['value']==0
        status=page.evaluate("""async actor=>{
          const sample={actor,x:78,y:46,size:4,step:0,seq:1,generation:1,id:crypto.randomUUID()};
          const check=async data=> (await fetch('/api/quote',{method:'POST',body:JSON.stringify(data)})).json();
          const wrong=await check({...sample,refresh:true,seq:2});
          const blank=await check({...sample,refresh:true,x:0,y:0});
          const fresh=await check({...sample,refresh:true});
          return [wrong.code,blank.code,fresh.step,fresh.preview,fresh.fee];
        }""",address)
        assert status[:2]==["SEQUENCE","SELECTION"] and status[2]>0 and status[3]>0 and status[4]==10000,status
        print("Review refresh, empty selection and sequence conflict passed",flush=True)
        assert page.evaluate("async()=> (await fetch('/api/stroke',{method:'POST',body:'{}'})).status")==403
        page.locator('.toolrack .segments button',has_text='16').click()
        box=page.locator('#grid').bounding_box()
        page.click('#grid',position=dict(x=box['width']*.59,y=box['height']*.50))
        requests_seen=[]
        page.on('request',lambda r:requests_seen.append(r.url) if r.method=='POST' else None)
        page.click('#wallet-connect')
        page.click('#choice0')
        expect(page.locator('#wallet-account')).to_contain_text(address[:4])
        assert not requests_seen and page.evaluate('connectionCount===1 && signCount===0')
        page.click('#erase')
        expect(page.locator('dialog')).to_contain_text('0 SOL')
        expect(page.locator('dialog')).to_contain_text(sponsor)
        Path('test-results').mkdir(exist_ok=True)
        page.screenshot(path='test-results/fee-review.png')
        with page.expect_request('**/api/send') as sent:
            page.click('#choice0')
        assert page.evaluate('connectionCount===1 && signCount===1')
        cut=sent.value.post_data_json
        assert cut["size"] == 16
        prior=page.evaluate("async p=>(await fetch('/api/send',{method:'POST',body:JSON.stringify(p)})).json()",cut)
        assert prior.get("reconciled"),prior
        assert page.evaluate("async p=>(await fetch('/api/send',{method:'POST',body:JSON.stringify(p)})).status",{**cut,"x":cut["x"]+1})==409
        expect(page.locator('#damage')).to_have_text('1',timeout=50000)
        expect(page.locator('#events')).to_contain_text(address[:5])
        assert not errors,errors
        sig=page.evaluate("localStorage.getItem('cellwork-last-1')")
        assert sig and sig==prior["sig"]
        final(sig)
        assert balance-rpc('getBalance',sponsor)['value']==10000
        assert rpc('getBalance',address)['value']==0
        page.reload()
        expect(page.locator('#damage')).to_have_text('1')
        page.select_option('#cut-order','rank')
        expect(page.locator('#events')).to_contain_text(address[:5])
        if devnet:
            expect(page.locator('#recovery')).to_have_text('1',timeout=25000)
        browser.close()
    result=requests.get(origin+'/api/runs/1',timeout=8).json()
    assert result['events'][0]['tx']==sig and result['events'][0]['actor']==address
    path=Path('test-results/sponsored-devnet.json' if devnet else 'test-results/sponsored-local.json')
    path.write_text(json.dumps(result))
    subprocess.run(['node','tools/chain-check.js',str(path)],env={**os.environ,'SOLANA_RPC':endpoint,'VALIDATOR_GENESIS':rpc('getGenesisHash')},check=True)
    print('Proof',init,sig,flush=True)
    print('PASS. PostgreSQL + Agave + Chrome, blocked guest and duplicate, response lost, recovered by actor proof, fee 10000, actor 0.')
finally:
    server.terminate()
    server.wait()
