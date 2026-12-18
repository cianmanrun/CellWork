"""Build tightly scoped deployment requests. Never opens the payer's key."""
import base64,struct,hashlib,json,subprocess
from pathlib import Path
from solders import sysvar
from solders.pubkey import Pubkey
from solders.message import Message
from solders.transaction import Transaction
from solders.hash import Hash
from solders.keypair import Keypair
from solders.instruction import AccountMeta,Instruction
from solders.system_program import create_account,CreateAccountParams,ID as SYSTEM
from initialize import initialize
LOADER=Pubkey.from_string("BPFLoaderUpgradeab1e11111111111111111111111")
IMAGE="30460abda7724e5f2393a7949186372319c7573cd40921e96c109a904171789d"
GENESIS="5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"
def artifact():
    code=Path("dist/erase.so").read_bytes()
    if len(code)!=640 or hashlib.sha256(code).hexdigest()!=IMAGE:raise ValueError("Program image mismatch")
    return code

def account(call,address,executable=False):
    a=call("getAccountInfo",str(address),{"commitment":"finalized","encoding":"base64"})["value"]
    if not a or a["owner"]!=str(LOADER) or a["executable"]!=executable:raise ValueError("Invalid loader account")
    return base64.b64decode(a["data"][0])

def program_info(call,key,payer):
    key=Pubkey.from_string(key)
    stub=account(call,key,True)
    if len(stub)!=36 or stub[:4]!=struct.pack("<I",2):raise ValueError("Not a program")
    pda=Pubkey.find_program_address([bytes(key)],LOADER)[0]
    if stub[4:]!=bytes(pda):raise ValueError("Incorrect metadata account")
    data=account(call,pda)
    if data[:4]!=struct.pack("<I",3) or data[12:45]!=b"\x01"+bytes(payer) or data[45:]!=artifact():raise ValueError("Program or authority mismatch")
    return int.from_bytes(data[4:12],"little")

def build(call,address,phase,record,network=GENESIS):
    if call("getGenesisHash")!=network:raise ValueError("Wrong network")
    code=artifact()
    payer=Pubkey.from_string(address)
    latest=call("getLatestBlockhash",{"commitment":"confirmed"})["value"]
    block=Hash.from_string(latest["blockhash"])
    def rent(space):return call("getMinimumBalanceForRentExemption",space)
    meta=lambda key,sign=False,write=False:AccountMeta(key,sign,write)
    def make(key,space,cost):
        return create_account(CreateAccountParams(from_pubkey=payer,to_pubkey=key,space=space,lamports=cost,owner=LOADER))
    extra=Keypair()
    address_new=extra.pubkey()
    if phase=='buffer':
        cost=rent(37+len(code))
        init=Instruction(LOADER,struct.pack("<I",0),[meta(address_new,False,True),meta(payer)])
        write=Instruction(LOADER,struct.pack("<IIQ",1,0,len(code))+code,[meta(address_new,False,True),meta(payer,True)])
        ops=[make(address_new,37+len(code),cost),init,write]
    elif phase=='program':
        buf=Pubkey.from_string(record["buffer"])
        if account(call,buf)!=struct.pack("<IB",1,1)+bytes(payer)+code:raise ValueError("Buffer mismatch")
        pda=Pubkey.find_program_address([bytes(address_new)],LOADER)[0]
        # The loader drains the buffer into the payer before funding ProgramData.
        # Count the same rent once. Never claim a refund larger than the original reservation.
        refunded=min(rent(37+len(code)),call("getBalance",str(buf),{"commitment":"finalized"})["value"],record.get("reserved",0))
        cost=rent(36)+rent(45+len(code))-refunded
        deploy=Instruction(LOADER,struct.pack("<IQ",2,len(code)),[
            meta(payer,True,True),meta(pda,False,True),meta(address_new,False,True),meta(buf,False,True),
            meta(sysvar.RENT),meta(sysvar.CLOCK),meta(SYSTEM),meta(payer,True)])
        ops=[make(address_new,36,rent(36)),deploy]
    elif phase=='state':
        program_info(call,record["program"],payer)
        generation=record["generation"]
        cluster="mainnet-beta" if network==GENESIS else "local"
        memo=subprocess.check_output(["node","tools/commitment.js","cw5",str(generation),cluster],text=True).strip()
        if cluster=="mainnet-beta" and ('uninscribed' in memo or record["inscription"]!=memo.split(":")[-2]):raise ValueError("Inscription mismatch")
        cost=rent(16)
        address_new,txn=initialize(payer,Pubkey.from_string(record["program"]),generation,block,cost,memo)
    else:raise ValueError("Unknown phase")
    if phase!="state":
        txn=Transaction.new_unsigned(Message.new_with_blockhash(ops,payer,block))
        txn.partial_sign([extra],block)
    b64=lambda raw:base64.b64encode(bytes(raw)).decode()
    fee=call("getFeeForMessage",b64(txn.message),{"commitment":"confirmed"})["value"]
    if fee!=10000 or len(bytes(txn))>1232 or cost+fee+record.get("reserved",0)>10000000:raise ValueError("Deployment budget or size")
    if call("getBalance",address,{"commitment":"confirmed"})["value"]<cost+fee+10000000:raise ValueError("Insufficient deployment reserve")
    sim=call("simulateTransaction",b64(txn),{"encoding":"base64","sigVerify":False,"commitment":"confirmed"})["value"]
    if sim["err"] is not None:raise ValueError("Simulation rejected "+str(sim['err']))
    return dict(phase=phase,account=str(address_new),payer=address,fee=fee,max_rent=cost,expires=latest["lastValidBlockHeight"],packet=b64(txn),image=IMAGE)

def verify(packet,signed):
    raw=base64.b64decode(signed,validate=True)
    original=Transaction.from_bytes(base64.b64decode(packet["packet"]))
    tx=Transaction.from_bytes(raw)
    if bytes(tx)!=raw or tx.message_data()!=original.message_data() or tx.signatures[1:]!=original.signatures[1:]:raise ValueError("Wallet modified reviewed transaction")
    tx.verify()
    return str(tx.signatures[0])
