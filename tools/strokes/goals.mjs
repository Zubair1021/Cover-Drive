// What a real batter looks like in each stroke. pel/tho: heading of hips and shoulders (90 side-on, 0 chest to the bowler); knees and elbows are joint angles;
// fwd/off: lean of the trunk to the bowler / to the off side; hz, hx: head relative to the front ankle.
// Sources: McErlain-Naylor 2021 (X-factor 18-25, lead elbow 121>151, rear 56>126, knee 142, base .81), Stuelcken 2005, photographs of drives, pulls, sweeps, defence.
const F=(o)=>o;
export const BODY={
 defend:{step:{pel:78,tho:90,lkn:130,rkn:132,fwd:14,off:24,hz:-0.2,hx:-0.13},hit:{pel:68,tho:70,lkn:108,rkn:140,fwd:27,off:23,hz:0.05,hx:-0.11},thru:{pel:68,tho:69,lkn:107,rkn:140,fwd:27,off:23,hz:0.06,hx:-0.11},end:{pel:67,tho:69,lkn:108,rkn:140,fwd:25,off:22,hz:0.05,hx:-0.1}},
 straight:{step:{pel:72,tho:92,lkn:135,rkn:132,fwd:11,off:25,hz:-0.24,hx:-0.13},hit:{pel:58,tho:62,lkn:122,rkn:148,fwd:22,off:23,hz:0.02,hx:-0.12},thru:{pel:50,tho:48,lkn:124,rkn:152,fwd:18,off:16,hz:0.04,hx:-0.09},end:{pel:40,tho:26,lkn:130,rkn:152,fwd:10,off:8,hz:0,hx:-0.03}},
 cover:{step:{pel:78,tho:98,lkn:135,rkn:132,fwd:10,off:26,hz:-0.24,hx:-0.13},hit:{pel:66,tho:72,lkn:122,rkn:148,fwd:20,off:24,hz:0,hx:-0.14},thru:{pel:58,tho:58,lkn:124,rkn:152,fwd:17,off:19,hz:0.03,hx:-0.11},end:{pel:48,tho:36,lkn:130,rkn:152,fwd:10,off:10,hz:0,hx:-0.04}},
 square:{step:{pel:84,tho:104,lkn:135,rkn:134,fwd:7,off:27,hz:-0.24,hx:-0.12},hit:{pel:78,tho:90,lkn:122,rkn:148,fwd:15,off:31,hz:-0.04,hx:-0.17},thru:{pel:68,tho:68,lkn:124,rkn:152,fwd:12,off:24,hz:-0.01,hx:-0.13},end:{pel:60,tho:48,lkn:130,rkn:152,fwd:7,off:14,hz:-0.02,hx:-0.06}},
 flick:{step:{pel:66,tho:84,lkn:138,rkn:134,fwd:12,off:23,hz:-0.2,hx:-0.13},hit:{pel:50,tho:54,lkn:128,rkn:146,fwd:20,off:18,hz:0,hx:-0.11},thru:{pel:34,tho:22,lkn:130,rkn:148,fwd:15,off:9,hz:0.03,hx:-0.06},end:{pel:20,tho:0,lkn:138,rkn:148,fwd:8,off:3,hz:0,hx:0}},
 glance:{step:{pel:72,tho:84,lkn:138,rkn:138,fwd:12,off:25,hz:-0.18,hx:-0.15},hit:{pel:62,tho:62,lkn:130,rkn:146,fwd:19,off:23,hz:-0.01,hx:-0.14},thru:{pel:54,tho:44,lkn:130,rkn:146,fwd:18,off:18,hz:0,hx:-0.11},end:{pel:46,tho:32,lkn:134,rkn:146,fwd:14,off:13,hz:0,hx:-0.08}},
 loft:{step:{pel:70,tho:94,lkn:145,rkn:128,fwd:4,off:22,hz:-0.32,hx:-0.11},hit:{pel:52,tho:54,lkn:140,rkn:138,fwd:9,off:17,hz:-0.14,hx:-0.09},thru:{pel:30,tho:10,lkn:150,rkn:142,fwd:0,off:5,hz:-0.15,hx:-0.02},end:{pel:14,tho:-16,lkn:156,rkn:146,fwd:-8,off:-2,hz:-0.18,hx:0.03}},
 slog:{step:{pel:64,tho:88,lkn:142,rkn:122,fwd:4,off:23,hz:-0.3,hx:-0.22},hit:{pel:36,tho:34,lkn:142,rkn:128,fwd:9,off:19,hz:-0.15,hx:-0.2},thru:{pel:12,tho:-12,lkn:150,rkn:134,fwd:0,off:7,hz:-0.16,hx:-0.12},end:{pel:-4,tho:-34,lkn:154,rkn:140,fwd:-8,off:0,hz:-0.18,hx:-0.07}},
 pull:{step:{pel:60,tho:86,rkn:118,fwd:0,off:12,hz:-.42},hit:{pel:22,tho:18,lkn:158,rkn:128,fwd:5,off:10,hz:-.20},thru:{pel:-4,tho:-28,lkn:160,rkn:136,fwd:3,off:2,hz:-.14},end:{pel:-14,tho:-42,lkn:160,rkn:142,fwd:0,off:-2,hz:-.12}},
 cut:{step:{pel:94,tho:112,rkn:116,fwd:-8,off:22},hit:{pel:94,tho:96,lkn:150,rkn:116,fwd:-4,off:21},thru:{pel:84,tho:66,lkn:152,rkn:120,fwd:0,off:20},end:{pel:72,tho:38,lkn:154,rkn:128,fwd:2,off:8}},
 upper:{step:{pel:90,tho:104,rkn:122,fwd:-12,off:10},hit:{pel:88,tho:90,lkn:158,rkn:124,fwd:-16,off:3},thru:{pel:86,tho:80,lkn:160,rkn:126,fwd:-18,off:-2},end:{pel:82,tho:72,lkn:160,rkn:130,fwd:-14,off:-3}},
 backdefend:{step:{pel:78,tho:90,rkn:140,fwd:-2,off:18},hit:{pel:72,tho:74,lkn:158,rkn:154,fwd:7,off:20},thru:{pel:72,tho:73,lkn:158,rkn:154,fwd:7,off:20},end:{pel:71,tho:72,lkn:156,rkn:152,fwd:7,off:23}},
 leave:{step:{pel:78,tho:92,lkn:136,rkn:140,fwd:8,off:20,hz:-.18},hit:{pel:74,tho:84,lkn:128,rkn:146,fwd:14,off:20,hz:-.08},thru:{pel:74,tho:86,lkn:128,rkn:146,fwd:14,off:20,hz:-.08},end:{pel:74,tho:86,lkn:130,rkn:146,fwd:12,off:18,hz:-.09}},
 sweep:{step:{pel:58,tho:80,fwd:18,off:20,hz:-.22},hit:{pel:36,tho:32,fwd:24,off:14,hz:-.08},thru:{pel:20,tho:-4,fwd:16,off:4,hz:-.10},end:{pel:12,tho:-18,fwd:9,off:0,hz:-.14}},
 halfsweep:{step:{pel:58,tho:76,fwd:18,off:20,hz:-.20},hit:{pel:42,tho:38,fwd:24,off:14,hz:-.08},thru:{pel:30,tho:12,fwd:18,off:8,hz:-.08},end:{pel:24,tho:0,fwd:12,off:4,hz:-.12}},
 reverse:{step:{pel:36,tho:22,fwd:18,off:10,hz:-.20},hit:{pel:44,tho:46,fwd:24,off:12,hz:-.08},thru:{pel:54,tho:70,fwd:20,off:16,hz:-.10},end:{pel:60,tho:82,fwd:14,off:16,hz:-.14}},
 scoop:{step:{pel:56,tho:58,fwd:22,off:18,hz:-.12},hit:{pel:44,tho:42,fwd:24,off:14,hz:-.06},thru:{pel:40,tho:34,fwd:12,off:10,hz:-.14},end:{pel:36,tho:28,fwd:4,off:6,hz:-.18}},
};
export const NOLEGS=new Set(['sweep','halfsweep','reverse','scoop']); // one knee on the turf: the hips stay where they are
// elbows [time, front, rear]; y: height of the hands at the finish; path keeps wanted hand places
const drive=[[-.2,126,60],[-.1,130,84],[0,146,138],[.06,156,150],[.14,152,142],[.28,134,114]], big=[[-.2,124,56],[-.1,136,80],[0,157,142],[.05,162,154],[.14,156,146],[.28,142,128]];
export const ARMS={straight:drive,cover:drive,square:drive,flick:[[-.2,124,60],[-.1,130,82],[0,146,138],[.06,154,150],[.14,140,134],[.28,112,106]],loft:big,slog:[[-.2,124,56],[-.1,136,80],[0,157,142],[.05,162,154],[.14,148,138],[.28,112,104]],
 defend:[[-.2,120,62],[-.1,112,90],[0,112,122],[.14,112,122],[.27,112,122]],backdefend:[[-.2,110,62],[-.1,104,88],[0,104,112],[.14,104,112],[.27,104,112]],leave:[[-.2,115,60],[0,105,70],[.27,100,72]],
 glance:[[-.2,122,65],[-.1,122,90],[0,124,122],[.14,130,126],[.27,126,122]],pull:[[-.2,114,56],[-.1,130,86],[0,163,156],[.05,160,158],[.14,134,138],[.3,96,100]],cut:[[-.2,122,56],[-.1,144,92],[0,167,160],[.05,167,162],[.14,146,142],[.3,100,98]],
 upper:[[-.2,120,58],[-.1,136,86],[0,160,148],[.1,154,146],[.3,130,118]],sweep:[[-.2,118,60],[-.1,135,84],[0,152,142],[.05,148,144],[.14,108,118],[.3,80,92]],halfsweep:[[-.2,118,62],[-.1,130,86],[0,142,134],[.1,124,124],[.26,92,100]],
 reverse:[[-.2,92,86],[-.1,110,98],[0,128,122],[.05,128,120],[.14,122,108],[.3,104,84]],scoop:[[-.2,130,100],[-.1,128,112],[0,132,120],[.1,116,108],[.3,92,90]]};
/** blade over the ball: angle, heading, roll at contact are fixed by the stroke; here only the ones that change */
export const FINISH={glance:[-.10,1.04,.72],backdefend:[-.24,1.12,.24],straight:[-.22,1.46,.68],cover:[-.36,1.42,.60],square:[-.46,1.36,.48],flick:[.06,1.38,.62],loft:[-.04,1.62,.54],slog:[.20,1.60,.34],pull:[.24,1.46,.22],cut:[-.16,1.40,.24],upper:[-.24,1.52,-.04],sweep:[.20,1.18,.52],halfsweep:[.10,1.12,.62],reverse:[-.44,1.16,.40],scoop:[-.18,1.16,.58]};
export const TOP={straight:[-.24,1.18,-.30],cover:[-.24,1.18,-.30],square:[-.24,1.16,-.30],flick:[-.24,1.16,-.28],loft:[-.20,1.30,-.36],slog:[-.22,1.30,-.38],pull:[-.26,1.28,-.42],cut:[-.24,1.26,-.48],upper:[-.24,1.30,-.44],sweep:[-.26,1.10,-.22],defend:[-.26,1.10,-.26],backdefend:[-.24,1.22,-.36],glance:[-.26,1.08,-.24],halfsweep:[-.28,1.06,-.20]};

// where the arms are at the ball in a front-foot stroke. Seen from the bowler: the front elbow comes at you, high, with the forearm hanging from it to the
// hands; the rear elbow is lower, bent beside the ribs; the hands are under the eyes. The number scales it (0 = free)
export const FRONTFOOT={straight:1,cover:1,square:.8,defend:1.7,flick:.8,glance:.8,loft:.7,slog:.4,leave:0,backdefend:1.2};
/** heading of the shot, degrees to the off side: the bat follows the ball */
export const LINE={straight:2,cover:38,square:66,loft:0,flick:-38,slog:-42};
