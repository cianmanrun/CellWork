"""Browser checks against a disposable local journal. No hosted writes."""
import json, os, subprocess, tempfile, time, uuid, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

url="http://127.0.0.1:4339"
def cut():
    g=json.load(urllib.request.urlopen(url+"/api/runs/1"))
    seq=len(g["events"])+1
    x,y=62+((seq-1)%5)*8,36+((seq-1)//5)*8
    data=dict(id=str(uuid.uuid4()),seq=seq,step=g["step"],x=x,y=y,size=8,generation=1)
    req=urllib.request.Request(url+"/api/stroke",data=json.dumps(data).encode(),headers={"Origin":url,"Content-Type":"application/json"})
    try: assert json.load(urllib.request.urlopen(req))["removed"]>0
    except Exception:
        print("Cut failed",data)
        raise
with tempfile.TemporaryDirectory() as d:
    env={**os.environ,"DB":d+"/test.sqlite","PORT":"4339","HOST":"127.0.0.1","SANDBOX":"1","STATIC_ROOT":"public"}
    subprocess.run(["node","--input-type=module","-e","import{create,database}from './ledger.js';const db=database();create(db,1,'cw3','sandbox',{tick:100});db.prepare('UPDATE generations SET started=?').run(Date.now()-45000);db.close();"],env=env,check=True)
    server=subprocess.Popen(["node","server.js"],env=env)
    try:
        time.sleep(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel=os.getenv("CHROME_CHANNEL","chrome"))
            p=browser.new_page(viewport={"width":1440,"height":1050})
            errors=[]
            p.on("pageerror",lambda e:errors.append(e.stack))
            p.goto(url+"/live")
            expect(p.locator(".wall-empty")).to_be_visible()
            for i in range(16):cut()
            cards=p.locator("#wall-grid article")
            expect(cards).to_have_count(16,timeout=14000)
            expect(p.locator(".play:disabled")).to_have_count(0)
            assert not p.is_visible("#wall-pages")
            cut()
            expect(cards.first).to_have_attribute("data-seq","17",timeout=13000)
            expect(cards.last).to_have_attribute("data-seq","2")
            expect(p.locator("#wall-page")).to_have_text("Page 1 / 2")
            expect(p.locator(".play:disabled")).to_have_count(0)
            assert "unavailable" not in p.inner_text("#wall-grid")
            Path("test-results").mkdir(exist_ok=True)
            p.screenshot(path="test-results/wall-sandbox.png")
            p.click("#wall-next")
            expect(cards).to_have_count(1)
            expect(cards.first).to_have_attribute("data-seq","1")
            cut()
            expect(p.locator("#pending")).to_be_visible(timeout=12000)
            expect(cards.first).to_have_attribute("data-seq","1")
            p.click("#pending")
            expect(cards.first).to_have_attribute("data-seq","18")
            first=cards.first
            expect(first.locator("input")).to_be_enabled()
            first.locator("input").evaluate("(input)=>{input.value=1;input.dispatchEvent(new Event('input'))}")
            expect(first.locator(".phase")).to_have_text("Erased")
            expect(p.locator("#follow")).to_have_text("Show latest")
            p.context.set_offline(True)
            expect(p.locator("#wall-status")).to_contain_text("Disconnected",timeout=12000)
            cut()
            p.context.set_offline(False)
            expect(p.locator("#pending")).to_be_visible(timeout=12000)
            expect(first).to_have_attribute("data-seq","18")
            p.click("#pending")
            expect(first).to_have_attribute("data-seq","19")
            expect(first.locator(".play")).to_be_enabled()
            for width,cols in [(1440,4),(820,2),(390,1),(320,1)]:
                p.set_viewport_size({"width":width,"height":900})
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
                assert p.evaluate("new Set(Array.from(document.querySelectorAll('nav a'),a=>a.offsetTop)).size===1"),width
                assert p.locator("nav a").evaluate_all("""links=>links.every(a=>{
                    const range=document.createRange();
                    range.selectNodeContents(a);
                    return range.getClientRects().length===1 && a.getBoundingClientRect().right<=innerWidth;
                })"""),width
                assert p.locator("#wall-grid").evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length")==cols
                expect(cards).to_have_count(4*cols)
                assert cards.evaluate_all("cards=>new Set(cards.map(c=>c.offsetTop)).size") == 4
                expect(p.locator('#wall-page')).to_have_text(f"Page 1 / {(19+4*cols-1)//(4*cols)}")
                p.click("#wall-next")
                expect(cards.first).to_have_attribute("data-seq",str(19-4*cols))
                p.click("#wall-prev")
                expect(cards.first).to_have_attribute("data-seq","19")
                if width==390:p.screenshot(path="test-results/wall-mobile.png")
            first.get_by_text("Full replay").click()
            p.wait_for_url("**/generations/1/replay?step=*&event=19")
            expect(p.locator('nav [aria-current]')).to_have_text('Replays')
            p.go_back()
            expect(p.locator(".play").first).to_be_enabled(timeout=12000)
            cards.first.get_by_text("Verify").click()
            p.wait_for_url("**/verify?id=1&event=19")
            assert not errors,errors
            print("PASS 19 real sandbox cuts, ordering, pagination, freeze, scrub, reconnect, 4 widths, replay and Verify")
            browser.close()
    finally:
        server.terminate()
        server.wait()
