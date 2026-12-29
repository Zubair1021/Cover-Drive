import {readFileSync,writeFileSync} from 'node:fs'; const dir=new URL('./'+(process.env.FD??'fits')+'/',import.meta.url),spec=JSON.parse(readFileSync(new URL('./spec.json',import.meta.url)));
const j=v=>Array.isArray(v)?'['+v.map(j).join(', ')+']':v&&typeof v==='object'?'{ '+Object.entries(v).map(([k,x])=>k+': '+j(x)).join(', ')+' }':typeof v==='string'?`'${v}'`:typeof v==='boolean'?String(v):String(+(+v).toFixed(3));
let t=`// Body positions and bat paths of the strokes, fitted with the joint angles measured on real batters (hips against shoulders, knees, elbows,
// head over the front foot) and photographs of the shots as the goal. lift, step, hit, thru, end: see actions.ts. Right-handers; left-handers are mirrored.
import type { Ctl } from './rig';
import type { Swing } from './swing';
type Key = Partial<Ctl>;
export interface Stroke { back?: boolean; /** weight goes back as the bat goes up */ pre: Key; /** front (or back) foot lands */ step: Key; /** contact */ hit: Key; thru: Key; end: Key; /** on the way back to a stand */ mid?: Key; down?: number; t1?: number; t2?: number; slow?: number; swing: Swing;
  /** way back to a relaxed stand: pose of the bat, bottom elbow, how long after the finish the top hand lets go, time to bring a raised bat down again with both hands first */ rest?: { drop?: 'hang' | 'stand' | 'low' | 'back'; er?: [number, number, number]; free?: number; via?: number } }
export const STROKES = {
`;for(const n of Object.keys(spec)){const o=JSON.parse(readFileSync(new URL(n+'.json',dir)));const {swing,...r}=o;t+=`  ${n}: {\n`+Object.entries(r).map(([k,v])=>`    ${k}: ${j(v)},\n`).join('')+`    swing: {\n`+Object.entries(swing).map(([k,v])=>`      ${k}: ${j(v)},\n`).join('')+`    },\n  },\n`;}
writeFileSync(new URL('../../src/players/strokes.ts', import.meta.url),t+'} satisfies Record<string, Stroke>;\n');
