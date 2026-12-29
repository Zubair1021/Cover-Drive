// rel.mjs to from [shift]: the same stroke seen from the hips
import {readFileSync,writeFileSync} from 'node:fs'; const L=await import('./lib2.mjs'),dir=new URL('./'+(process.env.FD??'fits')+'/',import.meta.url),[to,from,sh]=[process.argv[2],process.argv[3],+(process.argv[4]??0)];
const rd=n=>JSON.parse(readFileSync(new URL(n+'.json',dir))),o=rd(to),s=rd(from),pel=(o,t)=>{const k=[[-.36,{...L.LIFT,...o.pre}],[-(o.down??.15),o.step],[0,o.hit],[o.t1??.13,o.thru],[o.t2??.27,o.end]],b=L.ctlBuf();new L.Clip(k,L.BASIS).sample(t,b);const a=L.at('pel');return [b[a],b[a+1],b[a+2]];};
const last=o.swing.arc.at(-1)[0],sl=s.swing.arc.at(-1)[0],map=t=>t<=0?-.36+(t+.36)/.36*(.36+sh):sh+t/last*(sl-sh);
for(const k of ['arc','hands','roll','front','rear']){const T=o.swing[k].map(r=>r[0]),first=o.swing[k][0];o.swing[k]=T.map((t,i)=>{if(!i)return first;const v=L.curve(s.swing[k],map(t));if(k==='hands'){const a=pel(s,map(t)),b=pel(o,t);return [t,...v.map((x,j)=>x-a[j]+b[j])];}return [t,...v];});}
writeFileSync(new URL(to+'.json',dir),JSON.stringify(o));
