const fs=require('node:fs/promises');
const path=require('node:path');
const {performance}=require('node:perf_hooks');

exports.recordPlaytime=(context,clock=()=>performance.now(),interval=30000)=>{
 if(!context?.directory||!/^[a-f0-9-]{36}$/.test(context.id||''))return async()=>{};
 const start=clock(),record={id:context.id,userId:context.userId||null,minecraftAccountId:context.minecraftAccountId||null,instanceId:context.instanceId||null,minecraftVersion:context.minecraftVersion||'',startedAt:Date.now(),updatedAt:Date.now(),seconds:0,finished:false};
 let tail=Promise.resolve(),closed=false;
 const persist=()=>{const snapshot=JSON.stringify(record);tail=tail.catch(()=>{}).then(async()=>{await fs.mkdir(context.directory,{recursive:true});const file=path.join(context.directory,record.id+'.json');for(const target of [context.directory,file,file+'.tmp']){const stat=await fs.lstat(target).catch(e=>{if(e.code!=='ENOENT')throw e;return null;});if(stat?.isSymbolicLink())throw Error('Unsafe playtime path');}await fs.writeFile(file+'.tmp',snapshot,{mode:0o600});await fs.rename(file+'.tmp',file);}).catch(()=>{});return tail;};
 let sampling=Promise.resolve(),disabled=false;
 const sample=()=>{const seconds=Math.floor((clock()-start)/1000);sampling=sampling.catch(()=>{}).then(async()=>{
  if(disabled)return;
  if(context.settingsFile){try{const preferences=JSON.parse(await fs.readFile(context.settingsFile,'utf8'));if(preferences.trackPlaytime===false){disabled=true;clearInterval(timer);record.seconds=Math.max(record.seconds,Math.min(seconds,Math.max(0,Math.floor(((preferences.playtimeDisabledAt||Date.now())-record.startedAt)/1000))));record.finished=true;record.updatedAt=Date.now();return persist();}}catch(error){if(error.code!=='ENOENT'){disabled=true;clearInterval(timer);record.finished=true;return persist();}}}
  record.seconds=Math.min(31536000,Math.max(record.seconds,seconds));record.updatedAt=Date.now();return persist();});return sampling;};
 void sample();const timer=setInterval(()=>{if(!closed)void sample();},interval);timer.unref();
 return async()=>{if(closed)return tail;closed=true;clearInterval(timer);record.finished=true;return sample();};
};
