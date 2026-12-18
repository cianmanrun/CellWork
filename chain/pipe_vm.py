"""Test only. Run LiteSVM over stdin with no network access."""
import base64,json,sys
from pathlib import Path
from solders.litesvm import LiteSVM
from solders.keypair import Keypair
from solders.pubkey import Pubkey
from solders.transaction import Transaction
from solders.transaction_metadata import FailedTransactionMetadata
from initialize import initialize
vm=LiteSVM()
payer=Keypair()
pid=Pubkey.new_unique()
vm.add_program(pid,Path('dist/erase.so').read_bytes())
vm.airdrop(payer.pubkey(),100000000)
state,tx=initialize(payer.pubkey(),pid,1,vm.latest_blockhash(),2000000)
tx.partial_sign([payer],vm.latest_blockhash())
assert not isinstance(vm.send_transaction(tx),FailedTransactionMetadata)
def status():
    return dict(program=str(pid),state=str(state),blockhash=str(vm.latest_blockhash()),data=base64.b64encode(vm.get_account(state).data).decode())
print(json.dumps(status()),flush=True)
for line in sys.stdin:
    tx=Transaction.from_bytes(base64.b64decode(line.strip()))
    tx.verify()
    vm.airdrop(tx.message.account_keys[0],10000000)
    start=vm.get_balance(tx.message.account_keys[0])
    result=vm.send_transaction(tx)
    if isinstance(result,FailedTransactionMetadata):
        print(json.dumps(dict(error=str(result.err()))),flush=True)
    else:
        print(json.dumps(dict(**status(),fee=start-vm.get_balance(tx.message.account_keys[0]),actorBalance=vm.get_balance(tx.message.account_keys[1]) or 0,tx=json.loads(tx.to_json()),signature=str(tx.signatures[0]))),flush=True)
