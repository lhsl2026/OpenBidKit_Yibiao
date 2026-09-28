const {test}=require('node:test');const assert=require('node:assert/strict');
const {createPrereadClient,pollWatches}=require('../preread.cjs');const {createStore}=require('../store.cjs');
test('handoff uses observed contract, bearer and rejects redirect',async()=>{let call;const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',fetchImpl:async(u,o)=>{call={u,o};return Response.json({schemaVersion:'1.0'});}});await c.getHandoff('task/id');assert.ok(call.u.endsWith('/api/preread/tasks/task%2Fid/handoff'));assert.equal(call.o.headers.authorization,'Bearer key');assert.equal(call.o.redirect,'error');});
test('five-module delivery status uses the protected task run endpoint',async()=>{let call;const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',relayAuthorization:'Bearer relay',fetchImpl:async(u,o)=>{call={u,o};return Response.json({engine:'five_module',runId:'run-1',deliveryStatus:'delivered'});}});const result=await c.getTenderRun('task/id');assert.equal(result.runId,'run-1');assert.ok(call.u.endsWith('/openapi/preread/tasks/task%2Fid/tender-run'));assert.equal(call.o.headers.authorization,'Bearer relay');assert.equal(call.o.method,'GET');});
test('personnel score preview is fetched for the selected company through the protected relay',async()=>{let call;const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',relayAuthorization:'Bearer relay',fetchImpl:async(u,o)=>{call={u,o};return Response.json({taskId:'task/id',companyId:'company/id',maximumScore:8});}});const result=await c.getPersonnelScore('task/id','company/id');assert.equal(result.maximumScore,8);assert.ok(call.u.endsWith('/openapi/preread/tasks/task%2Fid/personnel-score/company%2Fid'));assert.equal(call.o.headers.authorization,'Bearer relay');assert.equal(call.o.method,'GET');});
test('unified OpenBid card binding uses the protected tender run endpoint',async()=>{let call;const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',relayAuthorization:'Bearer relay',fetchImpl:async(u,o)=>{call={u,o};return Response.json({runId:'run/id',deliveryStatusCardMessageId:'om_card'});}});await c.confirmTenderDeliveryCard('run/id',{messageId:'om_card'});assert.ok(call.u.endsWith('/openapi/preread/tender-runs/run%2Fid/delivery-card/confirm'));assert.equal(call.o.headers.authorization,'Bearer relay');assert.equal(call.o.method,'POST');assert.deepEqual(JSON.parse(call.o.body),{messageId:'om_card'});});
test('source document download uses handoff authorization and preserves binary bytes',async()=>{let call;const bytes=Buffer.from('%PDF-1.7\nsource\n%%EOF');const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',fetchImpl:async(u,o)=>{call={u,o};return new Response(bytes,{headers:{'content-type':'application/pdf','x-preread-document-sha256':'a'.repeat(64)}});}});const result=await c.getSourceDocument('task/id','v1');assert.ok(call.u.endsWith('/api/preread/tasks/task%2Fid/source-document?documentVersion=v1'));assert.equal(call.o.headers.authorization,'Bearer key');assert.deepEqual(result.bytes,bytes);assert.equal(result.sha256,'a'.repeat(64));});
test('company profiles use the protected relay import endpoint',async()=>{let call;const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',relayAuthorization:'Bearer relay',fetchImpl:async(u,o)=>{call={u,o};return Response.json({status:'company_profiles_imported',companyCount:1,defaultCompanyId:'隆创信息有限公司'});}});const body={version:1,defaultCompanyId:'隆创信息有限公司',companies:[]};await c.replaceCompanyProfiles(body);assert.ok(call.u.endsWith('/openapi/preread/company-profiles/import'));assert.equal(call.o.headers.authorization,'Bearer relay');assert.deepEqual(JSON.parse(call.o.body),body);});
test('company profile sources use the protected source-aware import endpoint',async()=>{let call;const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',relayAuthorization:'Bearer relay',fetchImpl:async(u,o)=>{call={u,o};return Response.json({status:'company_profile_source_imported',sourceType:'bid_vault',sourceVersion:'v1',companyCount:2,sourceCompanyCount:1});}});const body={sourceType:'bid_vault',sourceVersion:'v1',syncedAt:'2026-09-23T03:00:00.000Z',collection:{version:1,defaultCompanyId:'隆创信息有限公司',companies:[]}};await c.importCompanyProfileSource(body);assert.ok(call.u.endsWith('/openapi/preread/company-profile-sources/import'));assert.equal(call.o.headers.authorization,'Bearer relay');assert.deepEqual(JSON.parse(call.o.body),body);});
test('company match card state uses the protected task endpoint',async()=>{let call;const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',relayAuthorization:'Bearer relay',fetchImpl:async(u,o)=>{call={u,o};return Response.json({taskId:'task/id',companies:[]});}});await c.getCompanyMatchCard('task/id');assert.ok(call.u.endsWith('/openapi/preread/tasks/task%2Fid/company-match-card'));assert.equal(call.o.headers.authorization,'Bearer relay');assert.equal(call.o.method,'GET');});
test('unified card delivery status and confirmation use protected exact-identity endpoints',async()=>{
 const calls=[];const c=createPrereadClient({baseUrl:'http://127.0.0.1:1234',apiKey:'key',relayAuthorization:'Bearer relay',fetchImpl:async(u,o)=>{calls.push({u,o});return Response.json(calls.length===1?{status:'pending_delivery',delivery:{id:'outbox'}}:{status:'sent',updated:true});}});
 const statusBody={reportId:'report',targetType:'chat',targetId:'oc_test'};
 const confirmBody={outboxId:'outbox',reportId:'report',taskId:'task',runId:'run',messageId:'om_card',targetType:'chat',targetId:'oc_test'};
 await c.getDeliveryStatus(statusBody);await c.confirmUnifiedCardDelivered(confirmBody);
 assert.ok(calls[0].u.endsWith('/openapi/preread/delivery-outbox/status'));assert.deepEqual(JSON.parse(calls[0].o.body),statusBody);
 assert.ok(calls[1].u.endsWith('/openapi/preread/delivery-outbox/unified-card-delivered'));assert.deepEqual(JSON.parse(calls[1].o.body),confirmBody);
 assert.ok(calls.every(call=>call.o.headers.authorization==='Bearer relay'));
});
test('group file uses the protected preread ingress',async()=>{
 let call;const client=createPrereadClient({baseUrl:'http://127.0.0.1:3101',apiKey:'handoff',relayAuthorization:'Bearer relay',fetchImpl:async(url,options)=>{call={url,options};return Response.json({status:'processed',results:[]},{status:201});}});
 const body={eventId:'openbidkit-group-file-job',chatId:'chat',messageId:'message',createTime:'1785190080000',senderId:'sender',candidate:{url:'https://files.example/tender.pdf',fileName:'招标文件.pdf'}};
 assert.deepEqual(await client.receiveGroupFile(body),{status:'processed',results:[]});assert.ok(call.url.endsWith('/openapi/preread/events/lark-group-file'));assert.equal(call.options.headers.authorization,'Bearer relay');assert.deepEqual(JSON.parse(call.options.body),body);
});
test('group file ingress omits the local checksum not accepted by the preread API',async()=>{
 let call;const client=createPrereadClient({baseUrl:'http://127.0.0.1:3101',apiKey:'handoff',relayAuthorization:'Bearer relay',fetchImpl:async(url,options)=>{call={url,options};return Response.json({status:'processed',results:[]},{status:201});}});
 await client.receiveGroupFile({eventId:'openbidkit-group-file-job',chatId:'oc_group',messageId:'om_file',createTime:'1785190080000',senderId:'ou_sender',candidate:{url:'https://files.example/tender.pdf',fileName:'招标文件.pdf',sha256:'a'.repeat(64)}});
 assert.deepEqual(JSON.parse(call.options.body).candidate,{url:'https://files.example/tender.pdf',fileName:'招标文件.pdf'});
});
test('manual document attachment escapes task id and preserves the candidate',async()=>{
 let call;const client=createPrereadClient({baseUrl:'http://127.0.0.1:3101',apiKey:'handoff',relayAuthorization:'Bearer relay',fetchImpl:async(url,options)=>{call={url,options};return Response.json({acquisition:{status:'acquired',documentId:'document',documentVersion:1}});}});
 const body={chatId:'chat',manualActionId:'action',actorId:'sender',candidate:{url:'https://files.example/tender.docx',fileName:'招标文件.docx',officialCategory:'tender_document'}};
 await client.attachManualDocument('task/id',body);assert.ok(call.url.endsWith('/openapi/preread/tasks/task%2Fid/manual-documents'));assert.deepEqual(JSON.parse(call.options.body),body);
});
test('manual document reconciliation is a protected read keyed by task and sha',async()=>{
 let call;const client=createPrereadClient({baseUrl:'http://127.0.0.1:3101',apiKey:'handoff',relayAuthorization:'Bearer relay',fetchImpl:async(url,options)=>{call={url,options};return Response.json({status:'attached',documentId:'document',documentVersion:2,parseStatus:'parsing'});}});
 const result=await client.reconcileManualDocument('task/id','a'.repeat(64));assert.equal(result.status,'attached');assert.ok(call.url.endsWith('/openapi/preread/tasks/task%2Fid/manual-documents/'+('a'.repeat(64))));assert.equal(call.options.method,'GET');assert.equal(call.options.headers.authorization,'Bearer relay');assert.equal(call.options.body,undefined);
});
test('pending handoff stays on persistent watch, errors do not drop it',async()=>{const store=createStore(':memory:');store.watch('t',{companyId:'c'});let calls=0;await pollWatches({store,client:{getHandoff:async()=>{throw Error('not yet');}},workflow:{ingest:()=>{calls++;}},clock:()=>0});assert.equal(calls,0);assert.equal(store.listWatches(60001).length,1);assert.equal(store.listWatches(1).length,0);store.close();});

test('watch attempts count consecutive failures, back off, and reset after a successful poll',()=>{const store=createStore(':memory:');store.watch('t',{companyId:'c'});store.deferWatch('t',0,'handoff_unavailable');let row=store.getWatch('t');assert.equal(row.attempts,1);assert.equal(row.next_at,60000);store.deferWatch('t',60000,'handoff_unavailable');row=store.getWatch('t');assert.equal(row.attempts,2);assert.equal(row.next_at,180000);store.deferWatch('t',180000);row=store.getWatch('t');assert.equal(row.attempts,0);assert.equal(row.last_error,null);assert.equal(row.next_at,240000);store.close();});

test('persistent handoff failures keep a bounded operational counter',()=>{const store=createStore(':memory:');store.watch('t',{companyId:'c'});for(let attempt=0;attempt<40;attempt++)store.deferWatch('t',attempt*900000,'handoff_unavailable');assert.equal(store.getWatch('t').attempts,16);store.close();});

test('real preread parser receives text lines instead of the Feishu JSON envelope',async()=>{
 let received;const c=createPrereadClient({baseUrl:'http://localhost',apiKey:'k',relayAuthorization:'Bearer relay',fetchImpl:async(_,o)=>{received=JSON.parse(o.body);return{ok:true,json:async()=>({status:'ignored'})};}});
 await c.receiveRadar({messageType:'text',content:JSON.stringify({text:'今日优先看：\n1. 重点关注｜90分｜项目'})});
 assert.equal(received.content,'今日优先看：\n1. 重点关注｜90分｜项目');
});

test('plain radar text is unchanged at the preread boundary',async()=>{
 let received;const c=createPrereadClient({baseUrl:'http://localhost',apiKey:'k',relayAuthorization:'Bearer relay',fetchImpl:async(_,o)=>{received=JSON.parse(o.body);return{ok:true,json:async()=>({status:'ignored'})};}});
 await c.receiveRadar({messageType:'text',content:'今日优先看：\n1. 重点关注｜90分｜项目'});
 assert.equal(received.content,'今日优先看：\n1. 重点关注｜90分｜项目');
});

test('post radar content preserves paragraph numbers and official links',async()=>{
 let received;const c=createPrereadClient({baseUrl:'http://localhost',apiKey:'k',relayAuthorization:'Bearer relay',fetchImpl:async(_,o)=>{received=JSON.parse(o.body);return{ok:true,json:async()=>({status:'ignored'})};}});
 const content={zh_cn:{title:'今日优先看：',content:[[{tag:'text',text:'1. 重点关注｜90分｜项目｜'},{tag:'a',text:'官方公告',href:'https://official.example/tender'}],[{tag:'text',text:'2. 应该关注｜80分｜项目｜'},{tag:'a',text:'https://official.example/second',href:'https://official.example/second'}]]}};
 await c.receiveRadar({messageType:'post',content:JSON.stringify(content)});
 assert.equal(received.content,'今日优先看：\n1. 重点关注｜90分｜项目｜官方公告 https://official.example/tender\n2. 应该关注｜80分｜项目｜https://official.example/second');
});

test('direct post content is accepted and unsupported JSON is rejected without a request',async()=>{
 const calls=[];const c=createPrereadClient({baseUrl:'http://localhost',apiKey:'k',relayAuthorization:'Bearer relay',fetchImpl:async(_,o)=>{calls.push(JSON.parse(o.body));return{ok:true,json:async()=>({status:'ignored'})};}});
 await c.receiveRadar({messageType:'post',content:{title:'日报',content:[[{tag:'text',text:'1. 重点关注｜90分｜项目'}]]}});
 assert.equal(calls[0].content,'日报\n1. 重点关注｜90分｜项目');
 assert.throws(()=>c.receiveRadar({messageType:'post',content:JSON.stringify({en_us:{title:'one',content:[]},ja_jp:{title:'two',content:[]}})}),/unsupported/);
 assert.throws(()=>c.receiveRadar({messageType:'text',content:JSON.stringify({text:'日报',extra:true})}),/unsupported/);
 assert.equal(calls.length,1);
});
