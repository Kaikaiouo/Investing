import {codes,stock} from './stock.mjs'; let cut=[],jump=[],n=0;
for(const c of codes){ const S=stock(c); if(!S) {console.log('空',c);continue;} n++; if(S.cut) cut.push(c+' '+S.cut); let k=0,ex=''; for(let i=1;i<S.d.length;i++){ const m=(S.d[i]<'2015-06-01'?.07:.1)+.025, r=S.c[i]/S.c[i-1]-1; if(Math.abs(r)>m){k++; if(!ex) ex=S.d[i]+' '+(r*100).toFixed(1)+'%';} } if(k) jump.push(c+':'+k+'次 '+ex); }
console.log(n,'檔；截掉前段的',cut.length,cut.slice(0,12)); console.log('仍有超過漲跌幅的',jump.length,jump.slice(0,20));
