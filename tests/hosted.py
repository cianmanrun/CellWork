"""Read-only smoke test of the published CellWork mainnet UI."""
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
        try:expect(p.locator('#sync')).to_contain_text('Synchronized',timeout=30000)
        except Exception:
            print(p.inner_text('main')[:420],errors)
            raise
        p.wait_for_timeout(500)
        assert p.locator('#badge').inner_text()=='Bitcoin block 980,626 · Solana mainnet'
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert 'inscribed a self-healing neural network' in p.inner_text('.mission')
        assert 'heart' not in p.inner_text('.opening').lower()
        assert not p.locator('.origin-link').count()
        assert 'CW1' in p.inner_text('.record')
        assert '0 SOL' in p.inner_text('#fig')
        assert p.get_by_role('link', name='Verify Bitcoin inscription',exact=True).get_attribute('href')=='/CellWork/verify/?model=cw5'
        assert not p.locator('.context a[href*="?local"]').count()
        print(width,p.inner_text('#position'),p.inner_text('#live'),p.inner_text('#damage'))
        return p
    a=visit(1440,1020)
    m=visit(390,920)
    a.screenshot(path=out/'desktop.png')
    m.screenshot(path=out/'mobile.png')
    a.screenshot(path=out/'full.png',full_page=True)
    for client in [a,m]:
        for path in ('verify/?model=cw5','live/','models/','generations/','methods/','training/','privacy/'):
            client.goto(root+path,wait_until="domcontentloaded",timeout=45000)
            expect(client.locator("main")).not_to_contain_text("Loading experiment",timeout=25000)
            if path.startswith("verify"):expect(client.locator("#read-witness")).to_be_visible(timeout=20000)
            if path.startswith("live"):expect(client.locator("#wall-status")).to_contain_text("Solana mainnet",timeout=25000)
            if path.startswith("models"):
                expect(client.locator("#specimen-cw5")).to_be_visible(timeout=20000)
                caption=client.locator(".model-row figcaption").first
                expect(caption).to_contain_text("Live · Step",timeout=25000)
                first=caption.inner_text()
                expect(caption).not_to_have_text(first,timeout=16000)
                assert "Active generation" not in client.inner_text(".model-row")
            if path.startswith("generations"):expect(client.locator("#records")).to_contain_text("Solana mainnet",timeout=25000)
            if path.startswith("training"):expect(client.locator("#epoch")).to_be_visible(timeout=25000)
            if path.startswith("methods"):expect(client.locator("#lab")).to_be_visible(timeout=25000)
            if path.startswith("privacy"):expect(client.locator("h1")).to_have_text("Privacy")
            visible=client.inner_text("main")
            assert "CW5" not in visible and "experiment is paused" not in visible,path
            if path.startswith(("models","training","verify","generations")):assert "CW1" in visible,path
            client.screenshot(path=out/f"{path.split('/')[0]}-{client.viewport_size['width']}.png")
            assert not any(t in visible.lower() for t in ["test network","devnet","mainnet-beta","sandbox","not inscribed","the proposed bitcoin"]),path
            assert client.evaluate("document.documentElement.scrollWidth<=innerWidth"),path
            print(client.viewport_size["width"],path,"PASS",flush=True)
    assert not errors,errors
    b.close()
