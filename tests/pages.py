"""Exercise direct and in-page navigation on a GitHub Pages project path."""
import os, sys, tempfile, shutil, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright, expect

def check(root):
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel=os.getenv('CHROME_CHANNEL','chrome'))
        p=b.new_page(color_scheme="light")
        errs=[]
        p.on('pageerror',lambda e:errs.append(str(e)))
        p.on('response',lambda r: errs.append((r.url,r.status)) if r.status>=400 else None)
        p.goto(root,timeout=45000)
        expect(p.locator('#grid')).to_be_visible(timeout=15000)
        p.wait_for_timeout(2300)
        p.click('#grid')
        p.click('#erase')
        p.click('#events a')
        expect(p.locator('#delta')).to_contain_text('#1')
        assert p.url.startswith(root+'replay/?')
        p.reload()
        expect(p.locator('#delta')).to_contain_text('#1')
        expect(p.locator('nav [aria-current]')).to_have_text('Replays')
        expect(p.locator('nav a')).to_have_text(['Experiment', 'Replays', 'Generations', 'How it works', 'Verify', 'Models'])
        p.click('nav a[href*="/live/"]')
        expect(p.locator('h1')).to_have_text('Cut replays')
        expect(p.locator('#wall-status')).to_contain_text('No public journal')
        p.click('nav a[href*=generations]')
        p.click('#compare')
        expect(p.locator('#rightgrid')).to_be_visible()
        p.click('nav a[href*=methods]')
        expect(p.locator('h1')).to_have_text('How it works')
        p.click('#grow')
        p.click('nav a[href*=verify]')
        expect(p.locator('#lookup')).to_be_hidden()
        expect(p.locator('#evidence')).to_contain_text('CW1')
        p.click('footer a[href$="/privacy/"]')
        expect(p.locator('h1')).to_have_text('Privacy')
        p.click('.brand')
        expect(p.locator('.address')).to_contain_text('TBA')
        expect(p.locator('#grid')).to_be_visible()
        print(root,'PASS',p.title(),errs)
        assert not errs
        b.close()

if __name__=='__main__':
    if len(sys.argv)>1:
        check(sys.argv[1])
    else:
        with tempfile.TemporaryDirectory() as d:
            shutil.copytree('dist/public',d+'/CellWork')
            server=ThreadingHTTPServer(('127.0.0.1',0),lambda *args:SimpleHTTPRequestHandler(*args,directory=d))
            threading.Thread(target=server.serve_forever,daemon=True).start()
            try:check('http://127.0.0.1:'+str(server.server_port)+'/CellWork/')
            finally:server.shutdown();server.server_close()
