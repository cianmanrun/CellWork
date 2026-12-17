"""A real second origin for the Pages artifact, with a loopback-only sandbox API."""
import os, shutil, tempfile, threading, subprocess, time, urllib.request
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as d:
    base=Path(d,'CellWork')
    shutil.copytree('dist/public',base)
    service='http://127.0.0.1:4296'
    for html in base.rglob('*.html'):
        content=html.read_text(encoding='utf8')
        assert 'data-pages' in content
        html.write_text(content.replace('name="cellwork-service" content=""','name="cellwork-service" content="'+service+'"'),encoding='utf8')
    frontend=ThreadingHTTPServer(('127.0.0.1',0),lambda *args:SimpleHTTPRequestHandler(*args,directory=d))
    threading.Thread(target=frontend.serve_forever,daemon=True).start()
    client='http://127.0.0.1:'+str(frontend.server_port)
    root=client+'/CellWork/'
    proc=subprocess.Popen(['node','server.js'],env={**os.environ,'DB':d+'/test.sqlite','SANDBOX':'1','HOST':'127.0.0.1','PORT':'4296','ORIGIN':service,'CLIENT_ORIGIN':client})
    try:
        for _ in range(50):
            try:
                with urllib.request.urlopen(service+'/api/health',timeout=1):break
            except OSError:time.sleep(.1)
        else:raise TimeoutError('server not ready')
        with sync_playwright() as pw:
            b=pw.chromium.launch(channel=os.getenv('CHROME_CHANNEL','chrome'))
            p=b.new_page()
            errs=[]
            p.on('pageerror',lambda e:errs.append(str(e)))
            p.on('response',lambda r:errs.append((r.url,r.status)) if r.status>=400 else None)
            p.goto(root+'shared/')
            expect(p.locator('#grid')).to_be_visible()
            p.wait_for_timeout(5300)
            p.click('#grid')
            p.click('#erase')
            expect(p.locator('#damage')).to_have_text('1')
            p.goto(root+'generations/')
            p.click('#records h3 a')
            expect(p.locator('#start')).to_be_visible()
            assert p.url==root+'generations/?run=1',p.url
            p.click('#start')
            expect(p.locator('#delta')).to_contain_text('No omission')
            p.reload()
            expect(p.locator('#delta')).to_contain_text('No omission')
            assert p.url.startswith(root+'replay/?run=1&'),p.url
            p.goto(root+'verify/?id=1')
            p.click('#check')
            expect(p.locator('#result')).to_contain_text('match this record')
            assert p.url.startswith(root+'verify/'),p.url
            assert not errs,errs
            b.close()
            print('Pages + cross-origin API, edit, record, replay refresh, verification PASS')
    finally:
        proc.terminate();proc.wait()
        frontend.shutdown();frontend.server_close()
