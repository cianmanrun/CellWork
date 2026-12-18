"""Run after building Pages with the production API origin. Intercept all remote API traffic."""
import json, tempfile, shutil, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlparse

class Silent(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

with tempfile.TemporaryDirectory() as d, sync_playwright() as pw:
    shutil.copytree('dist/public',d+'/CellWork')
    server=ThreadingHTTPServer(('127.0.0.1',0),lambda *a:Silent(*a,directory=d))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    root="http://127.0.0.1:%s/CellWork/"%server.server_port
    browser=pw.chromium.launch(channel='chrome')
    ca="So11111111111111111111111111111111111111112"
    for width in (1440,390):
        p=browser.new_page(viewport={'width':width,'height':860},permissions=['clipboard-read','clipboard-write'])
        calls=[]
        data={'ca':None,'revision':0}
        def serve(r):
            if urlparse(r.request.url).path!='/api/identity':
                return r.abort()
            calls.append(time.perf_counter())
            if not data:return r.abort()
            return r.fulfill(json=data,headers={'Access-Control-Allow-Origin':'*'})
        p.route("https://cellwork-colony.vercel.app/**",serve)
        p.goto(root+'methods/')
        p.wait_for_function("document.querySelector('.address code')?.textContent === 'TBA'")
        p.wait_for_timeout(180)
        assert calls
        start=time.perf_counter()
        data={'ca':ca,'revision':1}
        p.wait_for_function("a=>document.querySelector('.address button')?.textContent === a",arg=ca,timeout=2200)
        print('Publish',width,round(1000*(time.perf_counter()-start)),'ms',flush=True)
        p.click('.address button')
        assert p.evaluate("navigator.clipboard.readText()")==ca
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        data={'ca':None,'revision':0}
        p.wait_for_timeout(1100)
        expect(p.locator('.address button')).to_have_text(ca)
        data={}
        p.wait_for_timeout(1100)
        expect(p.locator('.address button')).to_have_text(ca)
        data={'ca':None,'revision':2}
        p.evaluate("window.dispatchEvent(new Event('online'))")
        expect(p.locator('.address code')).to_have_text('TBA')
        print('Clipboard, stale response, outage, reconnect and clear passed',width,flush=True)
        p.close()
    browser.close()
    server.shutdown()
