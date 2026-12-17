"""Compile, load and execute the same bytecode in a local Solana VM."""
from pathlib import Path
import subprocess,os,struct,sys,json,base64
from solders.litesvm import LiteSVM
from solders.keypair import Keypair
from solders.transaction import Transaction
from solders.account import Account
from solders.instruction import AccountMeta, Instruction
from solders.transaction_metadata import FailedTransactionMetadata
from solders.system_program import create_account,CreateAccountParams
def test():
    code=Path('dist/erase.so').read_bytes()
    vm=LiteSVM()
    payer,state,program=[Keypair() for _ in range(3)]
    pid=program.pubkey()
    vm.add_program(pid,code)
    vm.airdrop(payer.pubkey(),1_000_000_000)
    def send(gen,seq,x,y,z,init=False):
        data=struct.pack('<QQBBB5x',gen,seq,x,y,z)
        ix=Instruction(pid,data,[AccountMeta(state.pubkey(),init,True),AccountMeta(payer.pubkey(),True,True)])
        instructions=[ix]
        if init: instructions.insert(0,create_account(CreateAccountParams(from_pubkey=payer.pubkey(),to_pubkey=state.pubkey(),space=16,owner=pid,lamports=2_000_000)))
        tx=Transaction.new_signed_with_payer(instructions,payer.pubkey(),[payer,state] if init else [payer],vm.latest_blockhash())
        res=vm.send_transaction(tx)
        if isinstance(res,FailedTransactionMetadata):
            print('rejected',res.err())
            return False
        return True
    assert send(1,0,0,0,0,True)
    assert send(1,1,80,42,8)
    assert not send(1,1,81,42,8)
    assert not send(2,2,55,55,8)
    assert not send(1,2,159,90,16)
    assert send(1,2,50,45,4)
    assert struct.unpack('<QQ',vm.get_account(state.pubkey()).data)==(1,2)
    print('LiteSVM OK',len(code))
if __name__=='__main__': test()
