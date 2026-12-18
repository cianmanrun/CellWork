"""New, app-specific Windows wallets only. No existing backup import. No network access."""
from pathlib import Path
import os, json, ctypes, secrets, hashlib
from ctypes import wintypes
from embit import bip39,bip32,script
from embit.networks import NETWORKS
from solders.keypair import Keypair

DOMAIN=b'cellwork/new-owner/v1'
BTC_PATH="m/86h/0h/0h/0/0"
SOL_PATH="m/44'/501'/0'/0'"
HOME=Path(os.environ.get("LOCALAPPDATA","."))/"CellWorkOwner"/"release-v1"
PATH=HOME/"wallets.cw"

class Blob(ctypes.Structure):
    _fields_=[('size',wintypes.DWORD),('ptr',ctypes.c_void_p)]

def protect(payload, seal):
    if os.name!="nt":raise OSError("Windows user protection required")
    def blob(x):return Blob(len(x),ctypes.cast(ctypes.c_char_p(x),ctypes.c_void_p))
    src,salt,out=blob(payload),blob(DOMAIN),Blob()
    api=ctypes.windll.crypt32
    action=api.CryptProtectData if seal else api.CryptUnprotectData
    if not action(ctypes.byref(src),None,ctypes.byref(salt),None,None,1,ctypes.byref(out)):
        raise OSError("This Windows profile cannot open this CellWork store")
    try:return ctypes.string_at(out.ptr,out.size)
    finally:
        ctypes.memset(out.ptr,0,out.size)
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(out.ptr))

def derive(entropy):
    if len(entropy)!=64:raise ValueError("Invalid wallet entropy")
    a,b=[bip39.mnemonic_from_bytes(x) for x in (entropy[:32],entropy[32:])]
    k=bip32.HDKey.from_seed(bip39.mnemonic_to_seed(a)).derive(BTC_PATH).key
    s=Keypair.from_seed_and_derivation_path(bip39.mnemonic_to_seed(b),SOL_PATH)
    return k,s
def public(entropy):
    k,s=derive(entropy)
    return dict(btc=script.p2tr(k.get_public_key()).address(NETWORKS['main']),sol=str(s.pubkey()))
def unlock():
    data=PATH.read_bytes()
    if not data.startswith(DOMAIN):raise ValueError("Unrecognized wallet")
    return protect(data[len(DOMAIN):],False)
def create():
    HOME.mkdir(parents=True,exist_ok=True)
    if not PATH.exists():
        if (HOME/"public.json").exists() or (HOME/"cw5-plan").exists():raise RuntimeError("Wallet missing. Restore your backup. Do not replace this account.")
        fresh=secrets.token_bytes(64)
        addresses=public(fresh)
        encrypted=DOMAIN+protect(fresh,True)
        if protect(encrypted[len(DOMAIN):],False)!=fresh:raise RuntimeError("Encryption verification failed")
        with PATH.open("xb") as f:
            f.write(encrypted);f.flush();os.fsync(f.fileno())
        if public(unlock())!=addresses:raise RuntimeError("Verification failed")
    value=unlock()
    recovered=b''.join(bip39.mnemonic_to_bytes(bip39.mnemonic_from_bytes(x)) for x in [value[:32],value[32:]])
    if recovered!=value or public(recovered)!=public(value):raise RuntimeError("Recovery check failed")
    data=public(value)
    f=HOME/"public.json"
    if f.exists() and json.loads(f.read_bytes())!=data:raise RuntimeError("Public addresses changed")
    if not f.exists():f.write_text(json.dumps(data,indent=2),encoding="ascii")
    return data

def app():
    import tkinter as tk
    from tkinter import messagebox
    addresses=create()
    root=tk.Tk();root.title("CellWork · Owner wallets");root.geometry("795x510");root.configure(bg="#0b0b0b")
    def line(text,fg="#ddd",size=11):
        tk.Label(root,text=text,bg="#0b0b0b",fg=fg,font=("Segoe UI",size),anchor="w",justify="left",wraplength=730).pack(fill="x",padx=26,pady=6)
    def backup(net):
        if not messagebox.askyesno("Private recovery backup","Only continue in private. Stop screen sharing. Never send the words to anyone. Write them on paper. Do not paste them into chat."):return
        offset=0 if net=="btc" else 32
        words=bip39.mnemonic_from_bytes(unlock()[offset:offset+32]).split()
        view=tk.Toplevel(root);view.title("Offline owner backup · "+net.upper())
        view.transient(root);view.grab_set()
        tk.Label(view,text="Do not share · No extra passphrase · Closes in 90 seconds",font=("Segoe UI",12)).pack(padx=22,pady=18)
        tk.Label(view,text="\n".join("   ".join(f"{j+1:02d}  {words[j]:12}" for j in range(i,i+3)) for i in range(0,24,3)),font=("Consolas",13),justify="left").pack(padx=16,pady=12)
        tk.Button(view,text="Hide now",command=view.destroy).pack(pady=12)
        view.after(90000,view.destroy)
    line("CellWork   /   New owner wallets", "#f7931a",18)
    line("Two independent recovery phrases. Back up each one offline before use. Never send recovery words to anyone, including support or chat.")
    for net,title,path in [('btc','Bitcoin mainnet · Taproot',BTC_PATH.replace('h',"'")),('sol','Solana mainnet',SOL_PATH)]:
        line(title+"    "+path,"#aaa")
        row=tk.Frame(root,bg="#0b0b0b");row.pack(fill="x",padx=26,pady=4)
        box=tk.Entry(row,font=("Consolas",11),readonlybackground="#141414",fg="#fff",relief="flat")
        box.insert(0,addresses[net]);box.config(state="readonly");box.pack(side="left",fill="x",expand=True,ipady=8)
        tk.Button(row,text="Private backup",command=lambda n=net:backup(n)).pack(side="right",padx=8)
    line("Encryption and address recovery checked on this Windows profile. Make your own offline backups before changing computers or resetting Windows.", "#aaa")
    line("No funds move when you open this window. Close it after recording both addresses.")
    root.mainloop()
if __name__=="__main__":app()
