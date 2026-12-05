'use strict';
const assert=require('node:assert/strict');
const http=require('node:http');
const {WebSocketServer}=require('ws');
const server=http.createServer();
const wss=new WebSocketServer({noServer:true});
let attempts=0, firstClosed=false, identity;
const frames=[0,0,0,0];
let stop=0;
const timer=setTimeout(()=>{throw Error('Manual reconnect fixture did not complete');},10000);
server.on('upgrade',(req,socket,head)=>{
 const attempt=++attempts;
 const q=new URL(req.url,'http://localhost').searchParams;
 assert.equal(q.get('cfgInput'),'receiver');
 assert.equal(q.get('channels'),'2');
 assert.equal(q.get('pluginKey'),'local-test-only');
 const capture=q.get('captureId');
 assert.ok(capture);
 if(attempt===1){
  identity=capture;
  socket.on('end',()=>{firstClosed=true;socket.destroy();});
  socket.on('close',()=>{firstClosed=true;});
  socket.resume();
  return; // Reconnect must break an unfinished upgrade.
 }
 assert.ok(firstClosed);
 assert.equal(identity,capture);
 assert.ok(attempt<=3);
 wss.handleUpgrade(req,socket,head,ws=>{
  ws.on('message',(data,binary)=>{
   if(binary){assert.equal(data.length,1920);frames[attempt]++;}
   else if(JSON.parse(data).type==='capture_stop') stop++;
  });
  ws.on('close',()=>{
   if(attempt!==3)return;
   assert.ok(frames[2]>=25&&frames[3]>=25);
   assert.equal(stop,1,'only the actual Pause sends Stop intent');
   clearTimeout(timer);wss.close();server.close();
   console.log('PASS reconnect during a stuck handshake and active stereo audio; preserved capture and Pause semantics');
  });
 });
});
server.listen(18806,'127.0.0.1');
