'use strict';
const assert=require('node:assert/strict'), path=require('node:path');
const root=process.env.ST_SERVER_ROOT;
if(!root) throw Error('Set ST_SERVER_ROOT to the StreamTranslate checkout with the paired pause registry');
const {WebSocketServer}=require(path.join(root,'node_modules/ws'));
const {createObsOwnerPause}=require(path.join(root,'lib/obs-owner-pause'));
const registry=createObsOwnerPause(), running=[], packetCounts=[0,0], resumedFrames=[0,0];
const wss=new WebSocketServer({host:'127.0.0.1',port:18797});
let phase='live', parked=0, proof=false;
function maybePause(){
 if(phase!=='live'||packetCounts.some(n=>n<40))return;
 assert.ok(registry.pause('fixture',running.map(x=>x.identity)));
 phase='paused';
 for(const {ws} of running)ws.close(4001,'obs_paused_by_owner');
}
wss.on('connection',(ws,request)=>{
 const u=new URL(request.url,'http://localhost'), q=u.searchParams, speaker=q.get('speaker')==='1'?1:0;
 assert.equal(q.get('obsResume'),'1');
 const identity={filter:q.get('tabId'),capture:q.get('captureId'),keyHash:'fixture-key-only'};
 if(q.get('obsPark')==='1'){
  assert.equal(phase,'paused');assert.ok(registry.park('fixture',identity,ws));
  ws.on('message',()=>{throw Error('parked filter sent data');});
  if(++parked===2){
    assert.equal(registry.status('fixture').canResume,true);
    const ticket=registry.ticket('fixture');
    setTimeout(()=>{phase='resumed';assert.ok(registry.resume('fixture','fixture-key-only',ticket));},1200);
  }
  return;
 }
 assert.notEqual(phase,'paused','no filter reconnects to the audio path before Resume');
 running[speaker]={ws,identity};
 ws.on('message',(_data,binary)=>{
  if(!binary)return;
  if(phase==='live'){packetCounts[speaker]++;maybePause();}
  else if(phase==='resumed'){
   resumedFrames[speaker]++;
   if(!proof&&resumedFrames.every(n=>n>=50)){proof=true;console.log('PASS both filters delivered 50+ fresh frames after Resume, no frames while parked');}
  }
 });
});
setTimeout(()=>{assert.ok(proof);for(const ws of wss.clients)ws.terminate();wss.close();},13500);
