"""Restart safety tests. No live owner files, keys, network calls or transactions."""
from pathlib import Path
from unittest.mock import patch
import json
import sys
import tempfile
import threading

sys.path.insert(0, "chain")
import session
from solders.keypair import Keypair
from embit import ec, script

with tempfile.TemporaryDirectory() as root, patch.object(session.r, "DIR", Path(root)):
    btc, payer = ec.PrivateKey(bytes([2])*32), Keypair()
    actor = str(payer.pubkey())
    config = dict(previous=3, sol=actor, btc=script.p2tr(btc.get_public_key()).address(
        session.keys.NETWORKS["main"]))
    plan = (config, {})
    write = lambda path, value: (Path(root)/path).write_text(json.dumps(value))
    write("record.json", {})
    assert session.deployed(config) is None
    chain = dict(state="state", program="program", origin=21, generation=4,
                 init="init", model="cw5", sponsor=actor)
    write("chain.json", chain)
    for invalid in [{}, dict(chain, buffer="b", pending="unknown"),
                    dict(chain, buffer="b", state="other")]:
        write("record.json", invalid)
        try:
            session.deployed(config)
            raise AssertionError("accepted inconsistent release")
        except ValueError:
            pass
    write("record.json", dict(chain,buffer="b"))
    assert session.deployed(config) == chain
    with patch.object(session,"verified_plan",return_value=plan), \
         patch.object(session.keys,"unlock",return_value=None) as unlock, \
         patch.object(session.keys,"derive",return_value=(btc,payer)), \
         patch.object(session.r,"operate",side_effect=AssertionError("deployment")) as publish, \
         patch("local_sponsor.serve") as serve:
        for consent, reviewed in [(False,chain), (True,None)]:
            try:
                session.run(plan,threading.Event(),print,consent,reviewed)
                raise AssertionError("missing consent")
            except ValueError:
                pass
        unlock.assert_not_called()
        session.run(plan,threading.Event(),print,True,chain)
        serve.assert_called_once()
        publish.assert_not_called()
print("Resume only, consent and mismatched records PASS")