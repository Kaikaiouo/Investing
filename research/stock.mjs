// 把下載的歷史接到網站自己的 make()，研究和網頁用同一套程式
import fs from 'node:fs';
import { make } from '../history.js';
export const R=new URL('.',import.meta.url).pathname; const D=R+'../data/';
export const E=JSON.parse(fs.readFileSync(D+'env.json')), A=JSON.parse(fs.readFileSync(D+'adjust.json')), U=JSON.parse(fs.readFileSync(R+'universe.json'));
const iso=n=>`${String(n).slice(0,4)}-${String(n).slice(4,6)}-${String(n).slice(6)}`;
export const codes=fs.readdirSync(R+'bin').map(f=>f.slice(0,-4)).sort();
export function stock(code){ const b=fs.readFileSync(R+'bin/'+code+'.bin'), m=new Float64Array(b.buffer,b.byteOffset,b.length/8), px=[], fl=[]; for(let i=0;i<m.length;i+=8){ if(m[i]<20080101) continue; const d=iso(m[i]); px.push({date:d,open:m[i+1],max:m[i+2],min:m[i+3],close:m[i+4],Trading_Volume:m[i+5]*1000}); if(m[i+6]===m[i+6]){ fl.push({date:d,name:'Foreign_Investor',buy:m[i+6]*1000,sell:0},{date:d,name:'Investment_Trust',buy:m[i+7]*1000,sell:0}); } }
  return make({code,etf:code.startsWith('00')},px,fl,E,A[code]); }
export const years={}; for(const y in U) for(const [c] of U[y].top) (years[c]=years[c]||new Set()).add(+y);
