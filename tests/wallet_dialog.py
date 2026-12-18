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
          const options=['Backpack','Phantom','Solflare','Coinbase Wallet','Trust Wallet','Exodus','Ledger','Brave Wallet','Glow','Coin98','MathWallet','TokenPocket','Torus','SafePal'];
          const providers=options.map(name=>({name,chains:['solana:mainnet'],features:{
            'standard:connect':{connect:async()=>{window.calls++;throw Error("Blocked due to suspicious activity")}},
            'solana:signTransaction':{signTransaction:async()=>{throw Error('Unexpected signing')}}}}));
          dispatchEvent(new CustomEvent("wallet-standard:register-wallet",{detail:api=>api.register(...providers)}));
          window.openPicker=()=>{wallet({network:'mainnet-beta'},{},s=>window.last=s);};
          openPicker();
        }""")
        p.wait_for_function("document.querySelectorAll('.wallet-icon img').length===14 && [...document.querySelectorAll('.wallet-icon img')].every(i=>i.naturalWidth>0)")
        assert p.evaluate("calls===0 && document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth")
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
        print(width,"14 icon fallbacks, cancellation, blocked origin and retry suppression passed",flush=True)
        p.close()
    b.close()
server.shutdown()
