"""Synthetic Wallet Standard providers. Never connect, sign, or broadcast with a real wallet."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright,expect
from threading import Thread
import functools
import json

class TestHost(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass

server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(TestHost,directory="public"))
Thread(target=server.serve_forever,daemon=True).start()
origin="http://127.0.0.1:"+str(server.server_port)
out=Path("test-results")
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel="chrome")
    for width in (1440,390,320):
        p=b.new_page(viewport={"width":width,"height":850 if width>320 else 640})
        p.set_default_timeout(8000)
        errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(origin+"/")
        p.evaluate("""async()=>{
          const {wallet}=await import('/wallet.js');
          window.calls=0;window.last="";
          const options=['Backpack',innerWidth===1440?'Zerion':innerWidth===390?'Zerion Wallet':'Zerion Wallet (Solana)','Phantom','Solflare','Coinbase Wallet','Trust Wallet','Exodus','Ledger','Brave Wallet','Glow','Coin98','MathWallet','TokenPocket','Torus','SafePal'];
          const providers=options.map(name=>({name,chains:['solana:mainnet'],features:{
            'standard:connect':{connect:async()=>{window.calls++;throw Error("Blocked due to suspicious activity")}},
            'solana:signTransaction':{signTransaction:async()=>{throw Error('Unexpected signing')}}}}));
          dispatchEvent(new CustomEvent("wallet-standard:register-wallet",{detail:api=>api.register(...providers)}));
          window.openPicker=()=>{wallet({network:'mainnet-beta',config:{sponsor:'fixture'}},{},s=>window.last=s);};
          openPicker();
        }""")
        p.wait_for_function("document.querySelectorAll('.wallet-icon img').length===15 && [...document.querySelectorAll('.wallet-icon img')].every(i=>i.naturalWidth>0)")
        assert p.evaluate("calls===0 && document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth")
        assert p.locator("#choice1 img").get_attribute("src").endswith("/brand/wallets/zerion.png")
        assert p.locator("#choice1 img").evaluate("i=>i.naturalWidth")==176
        expect(p.locator(".fee-note")).to_contain_text("You pay 0 SOL")
        p.screenshot(path=out/f"wallet-{width}.png")
        p.keyboard.press("Escape")
        expect(p.locator("dialog")).to_have_count(0)
        p.evaluate("openPicker()")
        p.locator("#choice0").click()
        p.wait_for_function("last.includes('blocked this request')")
        expect(p.locator("dialog")).to_have_count(0)
        p.evaluate("openPicker()")
        assert p.evaluate("calls===1 && !document.querySelector('dialog')")
        assert not errors,errors
        print(width,"15 icon fallbacks, cancellation, blocked origin and retry suppression passed",flush=True)
        p.close()
    # No network transport or wallet extension. Check failures at each boundary
    # and verify the sponsor and participant positions in the actual wire bytes.
    p=b.new_page(viewport={"width":390,"height":850})
    p.set_default_timeout(5000)
    p.goto(origin+"/")
    p.evaluate("""async()=>{
      const {wallet}=await import('/wallet.js'), {encode}=await import('/wire.js');
      const key=n=>encode(new Uint8Array(32).fill(n));
      const account={address:key(2),chains:['solana:mainnet'],features:['solana:signTransaction']};
      const config={program:key(4),state:key(3),sponsor:key(1)};
      const provider={name:'Phantom',accounts:[account],chains:account.chains,features:{
        'standard:connect':{connect:async()=>{
          if(mode==='cancel') throw {code:4001};
          if(mode==='disconnected') throw {code:4900};
          if(mode==='internal') throw {code:-32603};
          if(mode==='timeout') return new Promise(()=>{});
          return {accounts:[account]};
        }},
        'solana:signTransaction':{signTransaction:async({transaction:t})=>{
          window.signed++;window.gesture=navigator.userActivation.isActive;
          window.payerChecked=t[0]===2 && t[129]===2 && t[130]===1 &&
             encode(t.slice(133,165))===key(1) && encode(t.slice(165,197))===key(2);
          if(mode==='tamper')return [{signedTransaction:t.slice(1)}];
          throw {code:4001};
        }}
      }};
      const delay=window.setTimeout;
      window.setTimeout=(f,t,...args)=>delay(f,t===60000?150:t,...args);
      dispatchEvent(new CustomEvent('wallet-standard:register-wallet',{detail:api=>api.register(provider)}));
      window.fetch=async (url,opts)=>{
        if(url!=='/api/quote'){window.sent++;throw Error('no transport')}
        window.quotes++;
        if(!JSON.parse(opts.body).refresh) throw Error("missing refresh");
        if(mode==='sequence')return Response.json({error:'Sponsorship unavailable',code:'SEQUENCE'},{status:409});
        if(mode==='stale')return Response.json({error:'Sponsorship unavailable',code:'SELECTION'},{status:409});
        if(mode==='offline')throw TypeError('unavailable');
        if(mode==='denied')return Response.json({error:'Sponsorship unavailable'},{status:409});
        if(mode==='changed')provider.accounts=[];
        return Response.json({fee:mode==='fee'?20000:10000,blockhash:key(5),step:200,preview:32});
      };
      window.startTest=m=>{
        Object.assign(window,{mode:m,quotes:0,last:'',signed:0,sent:0,done:false,payerChecked:false});
        provider.accounts=[account];
        wallet({network:'mainnet-beta',config,id:4},{x:10,y:10,seq:1,size:8,step:1,preview:64},v=>window.last=v)
          .finally(()=>window.done=true);
      }
    }""")
    for case,reason in [
        ("cancel","connection declined"),("disconnected","disconnected"),
        ("internal","internal error"),("timeout","connection timed out"),("changed","account changed"),
        ("offline","refresh the network fee"),("denied","sponsorship is unavailable"),
        ("stale","selected cells changed"),("sequence","Another cut arrived"),("fee","fee changed"),("sign","signature declined"),("tamper","could not be verified")
    ]:
        p.evaluate("m=>startTest(m)",case)
        p.locator("#choice0").click()
        if case in ("sign","tamper"):
            expect(p.locator(".wallet-approve")).to_be_visible()
            expect(p.locator(".fee-note")).to_contain_text("You pay 0 SOL")
            expect(p.locator("dialog")).to_contain_text("0.00001 SOL")
            expect(p.locator("dialog dd",has_text="32").last).to_have_text("32")
            if case=="sign":
                p.screenshot(path=out/"wallet-fees.png")
                p.evaluate("()=>{const now=Date.now; Date.now=()=>now()+25000}")
                p.locator(".wallet-approve").click()
                p.wait_for_function("quotes===2")
                assert p.evaluate("signed===0")
                expect(p.locator(".wallet-approve")).to_be_visible()
            p.locator(".wallet-approve").click()
        p.wait_for_function("window.done")
        assert reason in p.evaluate("last"),(case,p.evaluate("last"))
        assert p.evaluate("sent===0 && !localStorage.getItem('cellwork-pending')")
        assert p.evaluate("quotes") == (0 if case in ("cancel","disconnected","timeout","internal") else 2 if case=="sign" else 1)
        assert p.evaluate("signed===1 && gesture && payerChecked" if case in ("sign","tamper") else "signed===0")
        print(case,"PASS",flush=True)
    p.close()
    p=b.new_page()
    p.goto(origin+"/")
    p.evaluate("""async()=>{
      const {mountWallet}=await import("/wallet.js"), {encode}=await import('/wire.js');
      document.body.insertAdjacentHTML("beforeend",'<button id="wallet-connect"></button><span id="wallet-account"></span>');
      mountWallet({network:"mainnet-beta", config:{sponsor:"fixture"}},message=>window.statusNote=message);
      window.opens=window.signs=window.posts=0;
      const acct={address:encode(new Uint8Array(32).fill(42)),chains:["solana:mainnet"]};
      const adapter={name:"Delayed wallet",chains:acct.chains,accounts:[acct],features:{
        "standard:connect":{connect:async()=>{opens++;return {accounts:[acct]}}},
        "standard:events":{on:(_,fn)=>{window.change=fn;return ()=>window.change=null}},
        "solana:signTransaction":{signTransaction:async()=>{window.signs++;throw Error("unexpected signature")}}
      }};
      window.late=()=>dispatchEvent(new CustomEvent("wallet-standard:register-wallet",{detail:api=>window.removeAdapter=api.register(adapter)}));
      const fetchRequest=window.fetch;
      window.fetch=(url,opt)=>{if(opt?.method==="POST")posts++;return fetchRequest(url,opt)};
    }""")
    p.click("#wallet-connect")
    expect(p.locator("dialog")).to_contain_text("No compatible wallet")
    p.evaluate("late()")
    expect(p.locator("dialog")).to_contain_text("Delayed wallet")
    p.click("#choice0")
    expect(p.locator("#wallet-account")).to_contain_text("Delayed wallet")
    p.evaluate("change({accounts:[]})")
    expect(p.locator("#wallet-connect")).to_have_text("Connect wallet")
    p.click("#wallet-connect")
    p.click("#choice0")
    expect(p.locator("#wallet-connect")).to_have_text("Disconnect")
    p.evaluate("removeAdapter()")
    expect(p.locator("#wallet-account")).to_be_hidden()
    assert p.evaluate("opens===2 && !signs && !posts")
    print("late registration, connection only, account change and removal PASS")
    p.close()
    p=b.new_page()
    p.goto(origin+"/")
    messages=p.evaluate("""async()=>{
      const {receipt}=await import('/wallet.js');
      const key='cellwork-pending', notes=[];
      for(const stage of ['queued','checking','not_received','signed','failed']){
        const item={request:'test-proof',height:50,generation:4};
        if(['signed','failed'].includes(stage)) item.sig='test-signature';
        localStorage.setItem(key,JSON.stringify(item));
        window.fetch=async(url,init)=>{
          if(init.method||!url.includes('/api/receipt?')) throw Error('unexpected request');
          return Response.json({stage,status:stage==='failed'?'failed':'unknown',height:51});
        };
        await receipt((text,sticky)=>{if(sticky) notes.push(text)});
        if(localStorage.getItem(key)) throw Error('expired request retained');
      }
      return notes
    }""")
    assert len(messages)==5 and all('You paid 0 SOL.' in m for m in messages),messages
    assert all(term in m for term,m in zip(['waiting','picked up','did not receive','without confirmation','rejected'],messages)),messages
    print("Receipt expiry, delivery, sponsorship and on-chain error distinctions PASS")
    p.close()
    b.close()
server.shutdown()
