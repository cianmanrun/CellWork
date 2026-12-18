"""Owner-operated CW5 release. No incoming RPC, generic signing API or saved consent."""
import base64
import hashlib
import json
import os
import threading
import time
from pathlib import Path

from embit import psbt, script
from solders.transaction import Transaction
import requests
import owner_keys as keys
import release as r
from release import check

PAYLOAD = "dcec802ce509eda67ad27b25449d562317f157f8d7e7b937ac20043733f47a46"
BACKUP = Path(__file__).resolve().parents[2] / "cw5-owner-release-1"
HOME = keys.HOME / "cw5-plan"
PHASES = ("buffer", "program", "state")
WAIT = {"Waiting for finality", "Waiting for finalized status", "Waiting for a Bitcoin block",
        "Awaiting independent chain evidence"}


def verified_plan():
    check(not (r.DIR/"RETIRED").exists(), "Retired release")
    addr = json.loads((keys.HOME/"public.json").read_bytes())
    config, plan = r.read("config.json"), r.read("plan.json")
    check(type(config.get("previous",3)) is int, "Invalid generation")
    config.setdefault("previous",3)
    for name in ("config.json", "plan.json", "commit.psbt"):
        check((r.DIR/name).read_bytes() == (BACKUP/name).read_bytes(), "Plan backup mismatch")
    check(all(config[k] == addr[k] for k in ("btc","sol")), "Wrong addresses")
    check(plan["content_sha256"] == PAYLOAD and plan["quote"]["sat_per_vbyte"] == 2,
          "Review model and fee")
    r.sol.artifact()
    raw = r.bitcoin.payload("cw5")
    r.btc.validate(plan, r.coin(config), raw)
    r.verify_witness(plan, raw)
    return config, plan


def funding_psbt(plan, coin, key):
    raw = r.bitcoin.payload("cw5")
    check(hashlib.sha256(raw).hexdigest() == PAYLOAD and plan["quote"]["sat_per_vbyte"] == 2,
          "Different release")
    tx, _ = r.btc.validate(plan, coin, raw)
    r.verify_witness(plan, raw)
    dest = script.p2tr(key.get_public_key())
    check(dest.data == script.address_to_scriptpubkey(coin[0]).data, "Wrong owner")
    packet = psbt.PSBT(tx)
    packet.inputs[0].witness_utxo = r.btc.tx.TransactionOutput(coin[3], dest)
    digest = tx.sighash_taproot(0, [dest], [coin[3]])
    signature = key.taproot_tweak().schnorr_sign(digest).serialize()
    packet.inputs[0].final_scriptwitness = script.Witness([signature])
    result = packet.to_base64()
    r.btc.finalize(plan, coin, raw, result)
    return result


def deploy_packet(call, payer, phase, record, guard, network=r.sol.GENESIS):
    # Build in memory from the pinned binary. Never accept a proposed wire from disk.
    check(phase == next((x for x in PHASES if x not in record), None), "Deployment order")
    check(type(record["reserved"]) is int and 0 <= record["reserved"] < 10000000, "Budget")
    packet = r.sol.build(call, str(payer.pubkey()), phase, record, network)
    check(0 <= packet["max_rent"] and packet["fee"] == 10000, "Unexpected fee")
    txn = Transaction.from_bytes(base64.b64decode(packet["packet"], validate=True))
    check(txn.message.account_keys[0] == payer.pubkey() and txn.verify_with_results() == [False, True],
          "Invalid co-signature")
    guard()
    txn.partial_sign([payer], txn.message.recent_blockhash)
    signed = base64.b64encode(bytes(txn)).decode()
    r.sol.verify(packet, signed)
    return packet, signed


def deployed(config):
    """A recorded deployment can resume sponsorship only. Never redeploy on restart."""
    record = r.read("record.json")
    if not (r.DIR/"chain.json").exists() and "state" not in record:
        return None
    check(all(k in record for k in (*PHASES, "init", "origin", "generation"))
          and "pending" not in record, "Incomplete deployment. Reconcile receipts first.")
    chain = r.read("chain.json")
    check(chain == dict(model="cw5", generation=config["previous"]+1,
          program=record["program"], state=record["state"], init=record["init"],
          origin=record["origin"], sponsor=config["sol"])
          and chain["generation"] == record["generation"], "Deployment mismatch")
    return chain


def run(reviewed, stop, log, sponsor, resume=None, across=False, research=False):
    deadline = time.monotonic() + 6 * 3600

    def guard():
        check(not stop.is_set() and time.monotonic() < deadline, "Session stopped or expired")
        check(verified_plan() == reviewed, "Reviewed plan changed")

    def wait_for(action, pause):
        while True:
            guard()
            try:
                return r.operate(action, {})
            except ValueError as e:
                if str(e) not in WAIT: raise
            except requests.RequestException:
                log("Connection interrupted. Retrying read only.")
            stop.wait(pause)

    guard()
    c, p = reviewed
    check(deployed(c) == resume, "Deployment changed. Reopen and review.")
    if resume is not None:
        check(sponsor, "Sponsorship consent required")
    btc, payer = keys.derive(keys.unlock())
    check(str(payer.pubkey()) == c["sol"] and script.p2tr(btc.get_public_key()).address(
        keys.NETWORKS["main"]) == c["btc"], "Wallet mismatch")
    if resume is not None:
        del btc
        guard()
        from local_sponsor import serve
        if not across: log("Resuming original erase fees only. No deployment or inscription.")
        return serve(payer, resume, r.DIR, stop, log, across, research)
    if not (r.DIR/"signed-btc.json").exists():
        log("Checking confirmed input at two Bitcoin nodes...")
        r.check_input(c)
        guard()
        r.operate("bitcoin-check", {"signed":funding_psbt(p, r.coin(c), btc)})
    del btc
    guard()
    log("Submitting fixed Bitcoin commit and reveal. Keep this window open.")
    for attempt in range(8):
        guard()
        try:
            r.operate("bitcoin-send", {"confirm":p["commit"]})
            break
        except (requests.RequestException, ValueError) as exc:
            if type(exc) is ValueError and str(exc) not in {
                "No relay confirmation. Retry the same signed plan only.",
                "Cannot reconcile submission","Awaiting independent chain evidence"}: raise
            if attempt == 7: raise
            log("Relay interrupted. Checking the same transaction IDs on the other service.")
            r.APIS.reverse()
            stop.wait(12)
    log("Waiting for a Bitcoin block and two matching witnesses. Reveal: " + p["expected_id"][:-2])
    wait_for("bitcoin-read", 30)
    log("Bitcoin confirmed. CW5 content verified byte for byte.")
    for phase in PHASES:
        guard()
        record = r.read("record.json")
        if phase in record: continue
        if "pending" not in record:
            if phase == "state":
                live = r.get("https://cellwork-colony.vercel.app/api/runs").json()[0]
                check(live["network"] == "community" and live["model"] == "cw5" and
                      live["id"] == c["previous"], "Community generation changed")
                record["generation"] = live["id"] + 1
                r.write("record.json", record)
            log("Verifying and simulating Solana " + phase)
            packet, signed = deploy_packet(r.rpc, payer, phase, record, guard)
            r.write("packet.json", packet)
            guard()
            check(r.read("record.json") == record, "Concurrent release detected")
            try:
                log(r.operate("solana-send", {"signed":signed,"confirm":packet["account"]})["message"])
            except requests.RequestException:
                if not r.read("record.json").get("pending"): raise
                log("Checking submitted signature after RPC interruption.")
        log("Checking Solana finality for " + phase)
        result = wait_for("solana-read", 5)
        log(result["message"])
        check(phase in r.read("record.json"), "Check the last transaction before retrying")
    log("Deployment finalized. Hosted activation is separate.")
    if sponsor:
        from local_sponsor import serve
        serve(payer, r.read("chain.json"), r.DIR, stop, log)


def app():
    import tkinter as tk
    from tkinter import messagebox
    import queue, msvcrt
    r.DIR = HOME
    with (HOME/"session.lock").open("a+b") as lock:
        lock.seek(0)
        try: msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            messagebox.showerror("CellWork", "Another release window is already open.")
            return
        root = tk.Tk()
        root.title("CellWork   /   Mainnet release")
        root.geometry("855x735")
        root.configure(bg="#101010")
        try:
            reviewed = verified_plan()
            c,p = reviewed
            resume = deployed(c)
        except Exception as exc:
            messagebox.showerror("Release blocked",str(exc)[:160])
            root.destroy()
            return
        out = queue.Queue()
        stop = threading.Event()
        active = False
        def label(text, size=11, color="#eee"):
            tk.Label(root, text=text, fg=color, bg="#101010", font=("Segoe UI",size),
                     anchor="w",justify="left",wraplength=780).pack(fill="x",padx=24,pady=4)
        if resume:
            label("CellWork    /    Mainnet operations",19,"#f7931a")
            label("Solana mainnet    /    Fee payer\n"+resume["sponsor"])
            label("Program    "+resume["program"]+"\nOriginal state    "+resume["state"],10,"#bbb")
            label("0.00001 SOL per verified cut. The 0.15 SOL cumulative cap includes prior sessions. "
                  "No new programs, external transfers or Bitcoin inscriptions. Closing this session stops signing.")
        else:
            label("CellWork    /    CW5    /    Mainnet",19,"#f7931a")
            label(f"Bitcoin     {c['btc']}\nSolana      {c['sol']}")
            label(f"One inscription   ·   {c['sats']:,} sat input   ·   {p['quote']['fees_sat']:,} sat miner fee\n"
                  f"Your wallet retains 10,000 sat with CW5 and {p['change_sat']:,} sat as change.")
            label("Payload SHA-256    "+PAYLOAD+"\nProgram SHA-256    "+r.sol.IMAGE,9,"#aaa")
            label(f"Solana generation {c['previous']+1}   ·   Program and state deployment up to 0.01 SOL.\n"
                  "Six hours to complete deployment. No recurring inscriptions or transfers to other wallets.")
        enabled = tk.BooleanVar(value=True)
        confirmed = tk.BooleanVar(value=False)
        def option(var, text):
            b = tk.Checkbutton(root,text=text,variable=var,bg="#101010",fg="#f5f5f5",
                selectcolor="#333",activebackground="#111",activeforeground="white",font=("Segoe UI",11))
            b.pack(anchor="w",padx=24,pady=3)
            return b
        fees = option(enabled,"Sponsor verified cuts while open (0.15 SOL total across all runs and sessions).")
        across = tk.BooleanVar(value=False)
        research = tk.BooleanVar(value=False)
        extra = []
        if resume:
            extra.append(option(across,"Continue across generations. Create a fresh CW1 state after extinction (0.02 SOL total)."))
            extra.append(option(research,"Allow labeled CellWork research cuts on new states (15 min apart, max 24/day, inside fee limit)."))
            label("One approval covers all generations while this session stays open. Each state costs at most 0.00121 SOL. Stop at either budget or 0.01 SOL reserve.",10,"#bbb")
        ack = option(confirmed,"I reviewed the fee payer and authorize this session." if resume else "I backed up both wallets and verified this input holds no inscriptions or other assets.")
        area = tk.Text(root,height=8,bg="black",fg="#ddd",wrap="word",font=("Consolas",10),state="disabled")
        area.pack(fill="both",expand=True,padx=24,pady=8)
        def log(text):
            area.config(state="normal")
            area.insert("end", time.strftime("%H:%M:%S")+"  "+text+"\n")
            area.see("end")
            area.config(state="disabled")
        def work(sponsor,repeat,study):
            try: run(reviewed,stop,out.put,sponsor,resume,repeat,study)
            except Exception as exc:
                detail = str(exc)[:150] if type(exc) is ValueError else type(exc).__name__
                out.put("Paused: "+detail+". Check receipts before resuming.")
            finally: out.put(None)
        def tick():
            nonlocal active
            while not out.empty():
                msg = out.get()
                if msg is None:
                    active = False
                    for w in (start,fees,ack,*extra):w.config(state="normal")
                    confirmed.set(False)
                else: log(msg)
            root.after(250,tick)
        def approve():
            nonlocal active
            if active: return
            if not confirmed.get() or (resume and not enabled.get()) or (research.get() and not across.get()):
                messagebox.showwarning("Review first","Review the authorization checkboxes before approval.")
                return
            active=True
            stop.clear()
            for w in (start,fees,ack,*extra):w.config(state="disabled")
            threading.Thread(target=work,args=(enabled.get(),across.get(),research.get()),daemon=True).start()
        def cancel():
            if active:
                stop.set()
                log("Stop requested. Submitted transactions cannot be reversed. Wait for current network calls.")
            else:root.destroy()
        bar=tk.Frame(root,bg="#101010")
        bar.pack(fill="x",padx=24,pady=14)
        start=tk.Button(bar,text="Approve selected operations" if resume else "Approve & publish on mainnet",bg="#f7931a",fg="black",
            command=approve,font=("Segoe UI",12),padx=14,pady=6)
        start.pack(side="left")
        tk.Button(bar,text="Stop / close",command=cancel,font=("Segoe UI",12),padx=14,pady=6).pack(side="right")
        root.protocol("WM_DELETE_WINDOW",cancel)
        log("Ready for owner approval. Opening this window does not sign or spend.")
        if not resume: log("Funding outpoint: "+c["txid"]+":"+str(c["vout"]))
        tick()
        root.mainloop()

if __name__ == "__main__":
    app()
