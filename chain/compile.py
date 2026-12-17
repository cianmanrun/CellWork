"""Package a call-free, relocation-free LLVM BPF text section as an sBPF v0 ELF."""
import os,struct,subprocess
from pathlib import Path
def build():
    Path('dist').mkdir(exist_ok=True)
    subprocess.run([os.getenv('ZIG','zig'),'cc','-target','bpfel-freestanding','-mcpu=v1','-O2','-g0','-fno-stack-protector','-c','chain/erase.c','-o','dist/erase.o'],check=True)
    obj=Path('dist/erase.o').read_bytes()
    def section(i):
        return struct.unpack_from('<IIQQQQIIQQ',obj,struct.unpack_from('<Q',obj,40)[0]+64*i)
    def content(s):
        return obj[s[4]:s[4]+s[5]]
    names=content(section(struct.unpack_from('<H',obj,62)[0]))
    sections={names[section(i)[0]:].split(b'\0')[0]:section(i) for i in range(struct.unpack_from('<H',obj,60)[0])}
    assert not any(n.startswith(b'.rel') and b'text' in n for n in sections)
    text=content(sections[b'.text'])
    assert len(text)>0 and len(text)%8==0
    start=0x1000
    shstr=b'\0.text\0.shstrtab\0'
    end=start+len(text)
    shoff=(end+len(shstr)+7)&~7
    hdr=struct.pack('<16sHHIQQQIHHHHHH',b'\x7fELF\x02\x01\x01',3,247,1,start,64,shoff,0,64,56,1,64,3,2)
    ph=struct.pack('<IIQQQQQQ',1,5,start,start,start,len(text),len(text),8)
    sh=bytes(64)+struct.pack('<IIQQQQIIQQ',1,1,6,start,start,len(text),0,0,8,0)+struct.pack('<IIQQQQIIQQ',7,3,0,0,end,len(shstr),0,0,1,0)
    Path('dist/erase.so').write_bytes(((hdr+ph).ljust(start,b'\0')+text+shstr).ljust(shoff,b'\0')+sh)
if __name__=='__main__': build()
