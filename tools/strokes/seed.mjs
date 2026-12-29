// seed.mjs to:from ... : start a stroke from the fitted path of a related one, keeping its own blade at the ball
import {readFileSync,writeFileSync} from 'node:fs'; const L=await import('./lib2.mjs'),dir=new URL('./'+(process.env.FD??'fits')+'/',import.meta.url),spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url)));
for(const a of process.argv.slice(2)){const [to,from,shift]=a.split(':'),o=JSON.parse(readFileSync(new URL(to+'.json',dir))),s=JSON.parse(readFileSync(new URL(from+'.json',dir))).swing,own=spec[to].swing,last=own.arc.at(-1)[0],sl=s.arc.at(-1)[0],sh=+(shift??0);
 const map=t=>t<=0?-.36+(t+.36)/.36*(.36+sh):sh+t/last*(sl-sh);const T=own.arc.map(r=>r[0]),W={};if(own.flat)W.flat=own.flat;
 for(const k of ['arc','hands','roll','front','rear']){const c0=L.curve(s[k],map(0)),w0=L.curve(own[k],0),keep=k==='arc'||k==='roll'||k==='hands';W[k]=T.map(t=>{const v=L.curve(s[k],map(t)),g=keep?(t<=0?Math.max(0,1+t/.2):Math.max(.0,1-t/.35)):0;const u=g*g*(3-2*g);return [t,...v.map((x,i)=>{let d=w0[i]-c0[i];if(k!=='hands'){d=((d+540)%360)-180;}return x+d*u;})];});}
 o.swing=W;writeFileSync(new URL(to+'.json',dir),JSON.stringify(o));}
