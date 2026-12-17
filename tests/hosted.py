"""Browser smoke test. Only --cut explicitly submits one public, off-chain flank cut."""
import sys,os,json,time,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect

root='https://cianmanrun.github.io/CellWork/'
out=Path('test-results/colony')
out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel=os.getenv("CHROME_CHANNEL","chrome"))
    errors=[]
    def visit(width,height):
        p=b.new_page(viewport=dict(width=width,height=height),has_touch=width<500,color_scheme='light')
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('requestfailed',lambda r:print('request failed',r.url[:90],r.failure))
        p.on('response',lambda r:print(r.status,r.url[:100]) if r.status>399 or r.request.method=='POST' else None)
        p.goto(root,wait_until="domcontentloaded",timeout=50000)
        try:expect(p.locator('#sync')).to_contain_text('Synced',timeout=30000)
        except Exception:
            print(p.inner_text('main')[:420],errors)
            raise
        p.wait_for_timeout(500)
        assert p.locator('#badge').inner_text()=='Shared live · Off-chain'
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert 'building a public experiment.' in p.inner_text('.mission')
        assert 'heart' not in p.inner_text('.opening').lower()
        assert not p.locator('.origin-link').count()
        assert 'CW3' in p.inner_text('.record')
        assert not p.locator('.context a[href*="?local"]').count()
        print(width,p.inner_text('#position'),p.inner_text('#live'),p.inner_text('#damage'))
        return p
    a=visit(1440,1020)
    m=visit(390,920)
    a.screenshot(path=out/'desktop.png')
    m.screenshot(path=out/'mobile.png')
    a.screenshot(path=out/'full.png',full_page=True)
    if '--cut' in sys.argv:
        n=int(a.inner_text('#damage'))
        m.context.set_offline(True)
        expect(m.locator('#sync')).to_contain_text('Sync paused',timeout=20000)
        a.click('.segments button:last-child')
        assert a.inner_text('#erase')=='Erase for all'
        a.click('#erase')
        try:expect(a.locator('#damage')).to_have_text(str(n+1),timeout=17000)
        except Exception:
            print(a.inner_text('.instruction'),errors)
            raise
        print(a.inner_text('#wound'),a.inner_text('#feedback'))
        a.screenshot(path=out/'shared-cut.png')
        m.context.set_offline(False)
        expect(m.locator('#damage')).to_have_text(str(n+1),timeout=18000)
        m.reload()
        expect(m.locator('#damage')).to_have_text(str(n+1),timeout=18000)
        print('cross-device reconnect and reload PASS')
    if int(a.inner_text('#damage')):
        expect(a.locator('#wound')).to_be_visible()
        expect(m.locator('#wound')).to_be_visible()
        with a.expect_download() as d:a.click('#download')
        d.value.save_as(out/'record.json')
        record=json.loads((out/'record.json').read_bytes())
        subprocess.run(['node','tools/verify.js',str(out/'record.json')],check=True)
        print('last cut',record['events'][-1])
        m.goto(root+'verify/?id='+str(record['id']))
        m.click('#check')
        expect(m.locator('#result')).to_contain_text('match this record',timeout=60000)
        a.locator('#wound-replay').click()
        expect(a.locator('#delta')).to_contain_text('#',timeout=60000)
        print('independent verification and replay PASS')
    assert not errors,errors
    b.close()
