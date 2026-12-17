import os,tempfile,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright,expect
with tempfile.TemporaryDirectory() as d:
    origin='http://127.0.0.1:4294'
    env={**os.environ,'DB':d+'/test.sqlite','PORT':'4294','HOST':'127.0.0.1','ORIGIN':origin,'STATIC_ROOT':'dist'}
    proc=subprocess.Popen(['node','server.js'],env=env)
    def write(k,v):
        subprocess.run(['node','tools/identity.js',k,v],check=True,env=env)
    try:
        for _ in range(60):
            if proc.poll() is not None:raise RuntimeError('server exited')
            try:
                with urllib.request.urlopen(origin+'/api/runs',timeout=1):break
            except OSError:time.sleep(.1)
        else:raise TimeoutError('server not ready')
        with sync_playwright() as pw:
            b=pw.chromium.launch(channel=os.getenv('CHROME_CHANNEL','chrome'))
            p=b.new_page(viewport={'width':360,'height':840},permissions=['clipboard-read','clipboard-write'])
            p.goto(origin+'/')
            expect(p.locator('.address code')).to_have_text('TBA')
            assert p.locator('a.repo').get_attribute('href')=='https://github.com/cianmanrun/CellWork'
            assert p.request.post(origin+'/api/identity',data={'ca':'x'}).status in (403,404)
            write('x','https://x.com/github')
            expect(p.locator('#xlink a')).to_have_attribute('href','https://x.com/github')
            test='11111111111111111111111111111111'
            write('ca',test)
            start=time.perf_counter()
            expect(p.locator('.address button')).to_have_text(test)
            print('fresh address delay ms',round((time.perf_counter()-start)*1000))
            p.click('.address button')
            assert p.evaluate('navigator.clipboard.readText()')==test
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
            write('ca','-');write('x','-')
            expect(p.locator('.address code')).to_have_text('TBA')
            expect(p.locator('#xlink a')).to_have_count(0)
            b.close()
    finally:
        proc.terminate();proc.wait()
