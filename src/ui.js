import { STATE_NAME_FIELDS } from './constants.js';
const NUM_FIELDS=[['baseAhegaoBps','阿黑颜基础概率(‱)'],['maxAhegaoBps','阿黑颜概率封顶(‱)'],['holdBonusBps','每轮放置/寸止加成(‱)'],['orgasmBonusBps','每次累计高潮加成(‱)'],['squirtBonusBps','每次累计潮吹加成(‱)'],['perCharacterAhegaoMax','每角色每大轮次数上限'],['orgasmsToSquirt','触发潮吹所需高潮次数'],['squirtsToIncontinence','触发失禁所需潮吹次数'],['threshold','单次高潮触发阈值'],['aphrodisiacMultiplier','媚药倍率(100=1倍)'],['wombTattooMultiplier','淫纹倍率(100=1倍)'],['rewardOrgasm','高潮熟练奖励'],['rewardSquirt','潮吹熟练奖励'],['rewardIncontinence','失禁熟练奖励']];
export function createSettingsPanel({context,namespace,onChange}){
 const doc=context.document||globalThis.document; if(!doc?.body)return null;
 const old=doc.getElementById('tw-dse-settings'); if(old)old.remove();
 const box=doc.createElement('details');box.id='tw-dse-settings';box.style='position:fixed;right:12px;bottom:12px;z-index:9999;background:#1f2430;color:#eee;padding:8px;border-radius:8px;max-height:80vh;overflow:auto;font-size:12px';
 const sum=doc.createElement('summary');sum.textContent='情欲递进数值引擎 · 设置';box.appendChild(sum);
 const rows=[];const add=(label,key,type='number')=>{const l=doc.createElement('label');l.style='display:block;margin:4px 0';l.textContent=label+' ';const i=doc.createElement('input');i.dataset.key=key;i.type=type;i.value=namespace.config.labels?.[key]??namespace.config[key];i.style='margin-left:6px';l.appendChild(i);box.appendChild(l);rows.push(i);};
 for(const [id,label] of STATE_NAME_FIELDS)add(label,id,'text');add('随机种子','seed','text');for(const [k,l] of NUM_FIELDS)add(l,k);
 const save=doc.createElement('button');save.textContent='保存并刷新变量';save.type='button';box.appendChild(save);
 const reset=doc.createElement('button');reset.textContent='恢复默认';reset.type='button';box.appendChild(reset);
 save.onclick=()=>{const c={...namespace.config,labels:{...namespace.config.labels}};for(const i of rows){if(i.type==='number'){const n=Number(i.value);if(!Number.isSafeInteger(n)){i.style.border='2px solid red';return;}c[i.dataset.key]=n;}else if(STATE_NAME_FIELDS.some(x=>x[0]===i.dataset.key))c.labels[i.dataset.key]=i.value;else c[i.dataset.key]=i.value;}onChange(c);};
 reset.onclick=()=>{onChange({});};
 doc.body.appendChild(box);return{refresh(){},destroy(){box.remove();}};
}
