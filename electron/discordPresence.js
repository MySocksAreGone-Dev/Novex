
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
let socket,ready=false,retry,updateTimer,generation=0,preferences={},instance='',lastSent='';
export function discordFrame(op,value){const payload=Buffer.from(JSON.stringify(value)),head=Buffer.alloc(8);head.writeUInt32LE(op,0);head.writeUInt32LE(payload.length,4);return Buffer.concat([head,payload]);}
export function discordActivity(name){return {details:name?`Playing ${String(name).replace(/[\x00-\x1f]/g,'').slice(0,90)}`:'Browsing Novex',state:'Novex Client'};}
export function discordPaths(platform=process.platform,env=process.env){
 if(platform==='win32')return Array.from({length:10},(_,i)=>`\\\\?\\pipe\\discord-ipc-${i}`);
 const roots=[env.XDG_RUNTIME_DIR,env.XDG_RUNTIME_DIR&&path.join(env.XDG_RUNTIME_DIR,'app/com.discordapp.Discord'),env.XDG_RUNTIME_DIR&&path.join(env.XDG_RUNTIME_DIR,'snap.discord'),os.tmpdir()].filter(Boolean);
 return [...new Set(roots)].flatMap(root=>Array.from({length:10},(_,i)=>path.join(root,`discord-ipc-${i}`)));
}
function send(op,value){if(socket&&!socket.destroyed)socket.write(discordFrame(op,value));}
function publish(){if(!ready)return;const activity=discordActivity(instance),key=JSON.stringify(activity);if(key===lastSent)return;lastSent=key;send(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity},nonce:randomUUID()});}
export function setDiscordInstance(name=''){instance=name;clearTimeout(updateTimer);updateTimer=setTimeout(publish,1500);updateTimer.unref();}
export function stopDiscord(){generation++;clearTimeout(retry);clearTimeout(updateTimer);if(ready)send(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity:null},nonce:randomUUID()});ready=false;socket?.end();socket?.destroy();socket=undefined;lastSent='';}
export function configureDiscord(value){stopDiscord();preferences=value;if(value.discordEnabled!==true||!/^\d{17,20}$/.test(value.discordApplicationId||''))return;const ticket=generation;void connect(ticket);}
async function connect(ticket){
 for(const endpoint of discordPaths()){
  if(ticket!==generation)return;
  const candidate=await new Promise(resolve=>{const candidate=net.createConnection(endpoint);const timer=setTimeout(()=>{candidate.destroy();resolve(null);},500);timer.unref();candidate.once('error',()=>{clearTimeout(timer);candidate.destroy();resolve(null);});candidate.once('connect',()=>{clearTimeout(timer);resolve(candidate);});});
  if(!candidate)continue;if(ticket!==generation){candidate.destroy();return;}socket=candidate;let buffer=Buffer.alloc(0);const handshake=setTimeout(()=>candidate.destroy(),5000);handshake.unref();
  candidate.on('data',chunk=>{if(ticket!==generation)return;try{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>1048576)throw Error('Large IPC frame');while(buffer.length>=8){const op=buffer.readUInt32LE(0),length=buffer.readUInt32LE(4);if(length>1048568)throw Error('Large IPC frame');if(buffer.length<length+8)break;const value=JSON.parse(buffer.subarray(8,8+length).toString());buffer=buffer.subarray(8+length);if(op===3)send(4,value);else if(op===2)candidate.destroy();else if(op===1&&value.evt==='READY'){clearTimeout(handshake);ready=true;publish();}}}catch{candidate.destroy();}});
  candidate.once('close',()=>{clearTimeout(handshake);if(ticket!==generation)return;ready=false;socket=undefined;lastSent='';retry=setTimeout(()=>void connect(ticket),60000);retry.unref();});
  send(0,{v:1,client_id:preferences.discordApplicationId});return;
 }
 if(ticket===generation){retry=setTimeout(()=>void connect(ticket),60000);retry.unref();}
}
