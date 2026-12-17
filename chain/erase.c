// Solana loader v0 ABI. Two nonduplicate accounts: program state, system signer.
typedef unsigned long long U;
typedef unsigned char B;
#define WORD(p) (*(U *)(p))
U entrypoint(B *p) {
 if(WORD(p)!=2 || p[8]!=255 || !p[10] || WORD(p+88)!=16) return 1;
 B *actor=p+10360;
 if(actor[0]!=255 || !actor[1] || WORD(actor+80)!=0) return 2;
 if(WORD(p+20696)!=24) return 3;
 B *ix=p+20704;
 U gen=WORD(ix),seq=WORD(ix+8);
 if(!gen || gen>9007199254740991ULL || seq>100000 || (WORD(ix+16)>>24))return 4;
 if(!WORD(p+96)){
   if(!p[9] || seq || WORD(ix+16))return 5;
   WORD(p+96)=gen;return 0;
 }
 if(gen!=WORD(p+96) || seq!=WORD(p+104)+1) return 6;
 U side=ix[18];
 if((side!=4 && side!=8 && side!=16)||ix[16]+side>160||ix[17]+side>96)return 7;
 WORD(p+104)=seq;
 return 0;
}