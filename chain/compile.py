"""Package a call-free, relocation-free LLVM BPF text section as an sBPF v3 ELF."""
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
    # SIMD-0189. No data or dynamic relocations. The only segment
    # starts immediately after the program header and is executable only.
    # No calls or indirect jumps are supported by this minimal packager.
    if any(text[i] in (0x85, 0x8d) for i in range(0,len(text),8)):
        raise ValueError("unexpected function call")
    start = 1 << 32
    hdr=struct.pack('<16sHHIQQQIHHHHHH',bytes.fromhex("7f454c46020101"),3,247,1,start,64,0,3,64,56,1,0,0,0)
    ph=struct.pack('<IIQQQQQQ',1,1,len(hdr)+56,start,start,len(text),len(text),8)
    Path('dist/erase.so').write_bytes(hdr+ph+text)
if __name__=='__main__': build()
