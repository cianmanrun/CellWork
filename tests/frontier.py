"""Rebuild a temporary CW5 generation, exercise all held-out cuts and inspect the surface."""
from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import tempfile,subprocess,os,time
path=Path("test-results")
path.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as d:
    env={**os.environ,"DB":d+"/test.sqlite","PORT":"4337","HOST":"127.0.0.1","SANDBOX":"1","STATIC_ROOT":"public"}
    subprocess.run(["node","--input-type=module","-e","import{create,database}from './ledger.js';const db=database();create(db,1,'cw5','sandbox',{tick:100});db.prepare('UPDATE generations SET started=?').run(Date.now()-35000);db.close();"],env=env,check=True)
    server=subprocess.Popen(["node","server.js"],env=env)
    root="http://127.0.0.1:4337"
    try:
        time.sleep(.8)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel=os.getenv("CHROME_CHANNEL","chrome"))
            for w in [1440,390]:
                p=browser.new_page(viewport={"width":w,"height":960})
                errors=[]
                p.on("pageerror",lambda e:errors.append(e.stack))
                p.goto(root+"/training")
                expect(p.locator("#fit-step")).to_be_enabled(timeout=20000)
                p.screenshot(path=path/("training-"+str(w)+".png"),full_page=True)
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
                p.locator("#epoch").press("Home")
                expect(p.locator("#epoch-value")).to_contain_text("Epoch 1 ")
                for i in [0,1,2,3]:
                    p.select_option("#test-cut",str(i))
                    expect(p.locator("#fit-step")).to_be_enabled(timeout=20000)
                    p.locator("#fit-step").press("End")
                    expect(p.locator("#fit-result")).to_contain_text("100 after")
                    print(w,i,p.inner_text("#fit-status-cw5"),flush=True)
                with p.expect_download() as dl:p.click("#report-save")
                assert dl.value.suggested_filename=="cw5-training.json"
                p.goto(root+"/shared")
                expect(p.locator("#live")).not_to_have_text("0")
                expect(p.locator(".record")).to_contain_text("CW1",timeout=20000)
                for i in [4,5,0]:
                    p.locator(".layers button").nth(i).click()
                    assert p.inner_text("#field-note")!="undefined"
                assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
                p.locator("#grid").click(position={"x":p.locator("#grid").bounding_box()["width"]*.63,"y":p.locator("#grid").bounding_box()["height"]*.5})
                p.click("#erase")
                expect(p.locator("#damage")).to_have_text(str(1 if w==1440 else 2),timeout=16000)
                p.wait_for_timeout(2000)
                p.screenshot(path=path/("cw5-"+str(w)+".png"))
                assert not errors,errors
                p.close()
            browser.close()
    finally:
        server.terminate();server.wait()
