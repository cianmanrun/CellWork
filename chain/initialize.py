"""Offline construction. Does not submit or read an operator's secret."""
import argparse,base64,struct
from solders.keypair import Keypair
from solders.hash import Hash
from solders.pubkey import Pubkey
from solders.transaction import Transaction
from solders.message import Message
from solders.instruction import Instruction,AccountMeta
from solders.system_program import create_account,CreateAccountParams
def initialize(payer,program,generation,blockhash,rent):
    state=Keypair()
    create=create_account(CreateAccountParams(from_pubkey=payer,to_pubkey=state.pubkey(),space=16,owner=program,lamports=rent))
    start=Instruction(program,struct.pack('<QQQ',generation,0,0),[AccountMeta(state.pubkey(),True,True),AccountMeta(payer,True,True)])
    tx=Transaction.new_unsigned(Message.new_with_blockhash([create,start],payer,blockhash))
    tx.partial_sign([state],blockhash)
    return state.pubkey(),tx
if __name__=='__main__':
    p=argparse.ArgumentParser()
    for name in ['payer','program','generation','blockhash','rent']:p.add_argument(name)
    a=p.parse_args()
    state,tx=initialize(Pubkey.from_string(a.payer),Pubkey.from_string(a.program),int(a.generation),Hash.from_string(a.blockhash),int(a.rent))
    print('state',state)
    print('payer signature required',base64.b64encode(bytes(tx)).decode())
