import { AREA_LABELS, DEFAULTS, NAMESPACE, STATE_LABELS, STATE_NAME_FIELDS } from './constants.js';
const INT={threshold:[1,1000000000],orgasmsToSquirt:[1,1000],squirtsToIncontinence:[1,1000],baseAhegaoBps:[0,10000],maxAhegaoBps:[0,10000],holdBonusBps:[0,10000],orgasmBonusBps:[0,10000],squirtBonusBps:[0,10000],perCharacterAhegaoMax:[0,20],capCombat:[0,1000000000],capWeak:[0,1000000000],capBuff:[0,1000000000],capTotal:[0,1000000000],buff5Body:[0,100000],rewardOrgasm:[0,100000],rewardSquirt:[0,100000],rewardIncontinence:[0,100000],aphrodisiacMultiplier:[100,100000],wombTattooMultiplier:[100,100000]};
export function defaultConfig(){return {...DEFAULTS,labels:{...STATE_LABELS}};}
export function normalizeConfig(raw){
 const out=defaultConfig(), src=raw&&typeof raw==='object'?raw:{};
 for(const k of Object.keys(INT)){const v=src[k];if(Number.isSafeInteger(v)&&v>=INT[k][0]&&v<=INT[k][1])out[k]=v;}
 if(out.maxAhegaoBps<out.baseAhegaoBps)out.maxAhegaoBps=Math.min(10000,out.baseAhegaoBps);
 if(typeof src.seed==='string'&&src.seed.trim()&&src.seed.length<=128)out.seed=src.seed.trim();
 for(const [id] of STATE_NAME_FIELDS){const v=src.labels?.[id];if(typeof v==='string'&&v.trim()&&v.length<=40)out.labels[id]=v.trim();}
 return out;
}
export function ensureNamespace(context){
 if(!context.extensionSettings||typeof context.extensionSettings!=='object')context.extensionSettings={};
 const raw=context.extensionSettings[NAMESPACE]||{}, change=raw.config!==undefined||raw.battle_count!==undefined;
 const ns={...raw,namespace:NAMESPACE,config:normalizeConfig(raw.config||raw),battle_count:Number.isSafeInteger(raw.battle_count)&&raw.battle_count>=0?raw.battle_count:0};
 context.extensionSettings[NAMESPACE]=ns;return ns;
}
export {AREA_LABELS,NAMESPACE};
