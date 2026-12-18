"""Single UTXO, owner-returning inscription. Funding signatures stay in a wallet."""
import json, hashlib, os
from pathlib import Path
from embit import ec, hashes, script, transaction as tx, psbt
from embit.networks import NETWORKS
from bitcoin import envelope, extract, budget


def lock_and_control(internal, code):
    leaf=hashes.tagged_hash('TapLeaf',b'\xc0'+code.serialize())
    pt=ec.secp256k1.ec_pubkey_parse(b'\x02'+internal)
    point=ec.secp256k1.ec_pubkey_serialize(ec.secp256k1.ec_pubkey_add(pt,hashes.tagged_hash('TapTweak',internal+leaf)))
    return script.Script(b'\x51\x20'+point[1:]),bytes([192+(point[0]&1)])+internal


def prepare(addr,txid,vout,amount,content,rate=2,network='main'):
    dest=script.address_to_scriptpubkey(addr)
    if dest.address(NETWORKS[network])!=addr or dest.data[:2]!=b'\x51\x20' or len(dest.data)!=34:raise ValueError('Expected native Taproot address')
    if not all(type(x) is int for x in [vout,amount,rate]) or len(bytes.fromhex(txid))!=32 or not 0<=vout<2**32:raise ValueError('Invalid coin')
    b=budget(content,rate,10000)
    if b['fees_sat']>15000 or amount<b['min_input_with_change_sat']:raise ValueError('Fee ceiling or balance')
    # An ephemeral leaf authorization is created BEFORE requesting any owner signature.
    # The pre-signed reveal is bound to one exact unsigned commit txid and destination.
    leaf_key=ec.PrivateKey(os.urandom(32))
    code=script.Script(envelope(leaf_key,content))
    lock,control=lock_and_control(dest.data[2:],code)
    locked=10000+rate*b['reveal_vbytes']
    change=amount-locked-rate*b['commit_vbytes']
    commit=tx.Transaction(vin=[tx.TransactionInput(bytes.fromhex(txid),vout)],vout=[tx.TransactionOutput(locked,lock),tx.TransactionOutput(change,dest)])
    packet=psbt.PSBT(commit)
    packet.inputs[0].witness_utxo=tx.TransactionOutput(amount,dest)
    reveal=tx.Transaction(vin=[tx.TransactionInput(commit.txid(),0)],vout=[tx.TransactionOutput(10000,dest)])
    msg=reveal.sighash_taproot(0,[lock],[locked],ext_flag=1,script=code)
    sig=leaf_key.schnorr_sign(msg).serialize()
    reveal.vin[0].witness=script.Witness([sig,code.data,control])
    return dict(format='cellwork/inscription-plan/1',owner=addr,network=network,source=txid,vout=vout,input_sat=amount,change_sat=change,
                content_sha256=hashlib.sha256(content).hexdigest(),quote=b,commit=commit.txid().hex(),
                psbt=packet.to_base64(),reveal=reveal.serialize().hex(),expected_id=reveal.txid().hex()+'i0')


def validate(plan,coin,content):
    addr,txid,vout,amount,network=coin
    dest=script.address_to_scriptpubkey(addr)
    if (dest.address(NETWORKS[network])!=addr or dest.data[:2]!=b'\x51\x20' or
        (plan['owner'],plan['source'],plan['vout'],plan['input_sat'],plan['network'])!=coin or plan['content_sha256']!=hashlib.sha256(content).hexdigest()):
        raise ValueError('Owner or payload mismatch')
    b=budget(content,plan['quote']['sat_per_vbyte'],10000)
    if b!=plan['quote'] or b['fees_sat']>15000 or amount<b['min_input_with_change_sat']:raise ValueError('Fee policy')
    packet=psbt.PSBT.from_base64(plan['psbt'])
    commit=packet.tx
    reveal=tx.Transaction.parse(bytes.fromhex(plan['reveal']))
    utxo=packet.inputs[0].witness_utxo
    sig,raw,check=reveal.vin[0].witness.items
    if extract(raw)!=content or len(sig)!=64 or raw[0]!=32:raise ValueError('Envelope')
    code=script.Script(raw)
    lock,control=lock_and_control(dest.data[2:],code)
    rate=b['sat_per_vbyte'];locked=10000+rate*b['reveal_vbytes']
    change=amount-b['fees_sat']-10000
    exact=tx.Transaction(vin=[tx.TransactionInput(bytes.fromhex(txid),vout)],vout=[tx.TransactionOutput(locked,lock),tx.TransactionOutput(change,dest)])
    expected=tx.Transaction(vin=[tx.TransactionInput(exact.txid(),0)],vout=[tx.TransactionOutput(10000,dest)])
    if (exact.serialize()!=commit.serialize() or commit.txid().hex()!=plan['commit'] or expected.txid()!=reveal.txid() or
        plan['expected_id']!=reveal.txid().hex()+'i0' or check!=control or utxo.value!=amount or utxo.script_pubkey.data!=dest.data or plan['change_sat']!=change):raise ValueError('Altered transaction')
    key=ec.PublicKey.from_xonly(raw[1:33])
    if not key.schnorr_verify(ec.SchnorrSig.parse(sig),reveal.sighash_taproot(0,[lock],[locked],ext_flag=1,script=code)):raise ValueError('Reveal signature')
    return commit,reveal


def finalize(plan,coin,content,signed):
    commit,reveal=validate(plan,coin,content)
    packet=psbt.PSBT.from_base64(signed)
    if packet.tx.serialize()!=commit.serialize():raise ValueError('Wallet changed transaction')
    inp=packet.inputs[0]
    items=inp.final_scriptwitness.items if inp.final_scriptwitness else [inp.unknown.get(b'\x13',b'')]
    if len(items)!=1 or len(items[0])!=64:raise ValueError('Expected a single default Taproot signature')
    dest=script.address_to_scriptpubkey(coin[0])
    if not ec.PublicKey.from_xonly(dest.data[2:]).schnorr_verify(ec.SchnorrSig.parse(items[0]),commit.sighash_taproot(0,[dest],[coin[3]])):raise ValueError('Invalid owner signature')
    commit.vin[0].witness=script.Witness(items)
    return commit.serialize().hex(),reveal.serialize().hex()
