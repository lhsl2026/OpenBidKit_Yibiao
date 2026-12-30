const {test}=require('node:test');const assert=require('node:assert/strict');
const {createStore}=require('../store.cjs');
const {createPrereadFeedback}=require('../preread-feedback.cjs');
const taskId='11111111-1111-4111-8111-111111111111';
const receipt={status:'processed',messageId:'om_today',projects:[{title:'实验中学',sourceMessageId:'om_today',deliveryTarget:{targetType:'chat',targetId:'oc_group'},officialUrl:'https://ggzy.guizhou.gov.cn/tradeInfo/detailHtml?metaId=123'}],results:[{status:'triggered',taskId,acquisition:{status:'waiting_upload',errorCode:'source_unavailable'}}]};
function setup(t){const store=createStore(':memory:');t.after(()=>store.close());let now=1000;const config={mode:'production',chatId:'oc_group',allowedChats:['oc_group'],companyId:'公司'};const make=extra=>createPrereadFeedback({store,config,clock:()=>now,...extra});return{store,make,advance:()=>now+=16*60000};}

test('an in-progress intake is visible before a task receipt returns and upgrades the same feedback card',async t=>{
 const {store,make}=setup(t);const f=make();
 const pending={...receipt,results:[{status:'processing',duplicate:true,eventId:'event_today'}]};
 f.queue(pending,{inboxId:'today'});await f.tick();
 let rows=store.listOutbox(Infinity);assert.equal(rows.length,1);const id=rows[0].id;
 assert.match(rows[0].payload,/项目接入处理中/);assert.match(rows[0].payload,/尚未返回正式结果/);
 assert.deepEqual(f.waitingCandidates(),[]);store.sent(id);store.set('outbox-message:'+id,'om_intake');
 make().queue({...receipt,results:[{...receipt.results[0],eventId:'event_today'}]},{inboxId:'today'});await make().tick();
 rows=store.listOutbox(Infinity);assert.equal(rows.length,1);assert.equal(rows[0].id,id);assert.match(rows[0].payload,/来源不可访问/);
 assert.equal(store.db.prepare('SELECT count(*) AS n FROM outbox').get().n,1);
});
test('a report URL does not conceal an active five-module review gate',async t=>{
 const {store,make}=setup(t);const h={task:{taskId,title:'实验中学'},snapshot:{documentVersion:1,reportId:'r',reportVersion:'r1',checksum:'c'.repeat(64),generatedAt:'2026-10-15T01:00:00Z'},requirements:[],warnings:[]};
 store.saveProject({id:'p',taskId,companyId:'公司',version:'1',checksum:'c'.repeat(64),generatedAt:h.snapshot.generatedAt,input:{handoff:h,reportUrl:'https://example.com/report'},assessment:{decision:'review',blockers:[],actions:[]},created:1,revision:1});
 store.set('preread-run-status:p',{engine:'five_module',runId:'11111111-1111-4111-8111-111111111111',currentModule:'preprocess',documentVersion:1,manualReviewReason:'sparse_page_requires_visual_review',manualReviewPages:[{pageNumber:125},{pageNumber:126}]});
 const f=make();f.queue(receipt);await f.tick();const payload=store.listOutbox(Infinity).find(r=>r.project_id===null).payload;
 assert.match(payload,/待人工复核/);assert.match(payload,/125、126/);assert.doesNotMatch(payload,/阶段：报告已生成/);
});
test('missing-source receipt queues an explanatory group card before any handoff exists and replay does not duplicate',async t=>{
 const {store,make}=setup(t);const f=make();f.queue(receipt,{inboxId:'today'});f.queue(receipt,{inboxId:'today'});await f.tick();
 const rows=store.listOutbox(Infinity);assert.equal(rows.length,1);const text=rows[0].payload;assert.match(text,/实验中学/);assert.match(text,/获取招标文件/);assert.match(text,/来源不可访问/);assert.match(text,/上传完整招标文件/);assert.doesNotMatch(text,/已完成预读/);
 store.sent(rows[0].id);await make().tick();assert.equal(store.listOutbox(Infinity).length,0);
});
test('recovery changes update the same outbox card and long no-progress states become actionable',async t=>{
 const {store,make,advance}=setup(t);let stage='download';const f=make({recovery:{list:()=>[{taskId,stage}]}});f.queue(receipt);await f.tick();const row=store.listOutbox(Infinity)[0];store.sent(row.id);
 stage='downloaded';await f.tick();assert.equal(store.listOutbox(Infinity)[0].id,row.id);assert.match(store.listOutbox(Infinity)[0].payload,/上传/);store.sent(row.id);
 advance();await f.tick();assert.match(store.listOutbox(Infinity)[0].payload,/超时/);assert.match(store.listOutbox(Infinity)[0].payload,/管理员/);
 store.sent(row.id);await make({recovery:{list:()=>[{taskId,stage}]}}).tick();assert.equal(store.listOutbox(Infinity).length,0);
});
test('foreign and private targets and edited sources cannot publish into the group',async t=>{
 const {store,make}=setup(t);const f=make();for(const targetType of ['chat','private'])f.queue({...receipt,projects:[{...receipt.projects[0],deliveryTarget:{targetType,targetId:'oc_other'}}]});await f.tick();assert.equal(store.listOutbox(Infinity).length,0);
 f.queue(receipt,{inboxId:'edited'});store.set('radar-inbox:edited','source');store.set('source',{status:'edited_requires_review'});await f.tick();assert.equal(store.listOutbox(Infinity).length,0);
});
test('the warning card is a usable reply-to upload target even if official recovery is unsupported',async t=>{
 const {store,make}=setup(t);const f=make();f.queue({...receipt,results:[{...receipt.results[0],acquisition:{...receipt.results[0].acquisition,actionId:'22222222-2222-4222-8222-222222222222'}}]},{inboxId:'today'});await f.tick();
 const row=store.listOutbox(Infinity)[0];store.set('outbox-message:'+row.id,'om_feedback');
 assert.deepEqual(f.waitingCandidates(),[{taskId,title:'实验中学',manualActionId:'22222222-2222-4222-8222-222222222222',statusCardMessageId:'om_feedback',sourceInboxId:'today'}]);
});
test('a downloaded file rejected by acquisition asks the administrator to fix access, not the member to upload again',async t=>{
 const {store,make,advance}=setup(t);const f=make({recovery:{list:()=>[{taskId,stage:'manual',sourcePath:'verified.pdf',error:'source_unavailable'}]}});
 f.queue(receipt);await f.tick();advance();await f.tick();const payload=store.listOutbox(Infinity)[0].payload;
 assert.match(payload,/完整文件已下载/);assert.match(payload,/管理员.*域名解析/);assert.match(payload,/不需要重复上传/);assert.doesNotMatch(payload,/正在按校验值核对/);
});
test('an unavailable run interface reports the service failure instead of claiming the engine is running',async t=>{
 const {store,make}=setup(t);const f=make({recovery:{list:()=>[{taskId,stage:'attached'}]},preread:{getTenderRun:async()=>{throw Error('network');}}});
 f.queue(receipt);await f.tick();const payload=store.listOutbox(Infinity)[0].payload;
 assert.match(payload,/预读服务访问失败/);assert.match(payload,/管理员.*服务健康/);assert.doesNotMatch(payload,/等待五模块结果/);
});
test('an attached document without an engine run does not imply the five-module engine has started',async t=>{
 const {store,make}=setup(t);const f=make({recovery:{list:()=>[{taskId,stage:'attached'}]},preread:{getTenderRun:async()=>({engine:'legacy'})}});
 f.queue(receipt);await f.tick();const payload=store.listOutbox(Infinity)[0].payload;
 assert.match(payload,/文件已接入/);assert.match(payload,/尚未取得五模块运行记录/);assert.doesNotMatch(payload,/等待五模块结果/);
});
test('a verified same-batch duplicate announcement shares progress without asking for a second upload',async t=>{
 const {store,make}=setup(t);const canonicalId='33333333-3333-4333-8333-333333333333';
 const f=make({recovery:{list:()=>[{taskId:canonicalId,stage:'attached'}]},preread:{getTenderRun:async()=>({engine:'legacy'})}});
 f.queue({...receipt,projects:[receipt.projects[0],{...receipt.projects[0],title:'同一项目另一公告'}],results:[{...receipt.results[0],acquisition:{...receipt.results[0].acquisition,actionId:'22222222-2222-4222-8222-222222222222'}},{...receipt.results[0],taskId:canonicalId}]});
 const row=store.db.prepare("SELECT key,value FROM settings WHERE key LIKE 'preread-feedback:%'").get();const state=JSON.parse(row.value);
 state.tasks[0].linkedTaskId=canonicalId;state.tasks[0].linkEvidence={officialSerial:'ZYB-20261009-000146-1'};store.set(row.key,state);
 await f.tick();const payload=store.listOutbox(Infinity)[0].payload;
 assert.match(payload,/同一项目公告/);assert.match(payload,/不重复生成报告/);assert.doesNotMatch(payload,/原获取链路返回来源不可访问/);
 assert.deepEqual(f.waitingCandidates(),[]);
});
test('sparse-page review reports the exact pages rather than claiming the engine is still running',async t=>{
 const {store,make}=setup(t);const f=make({recovery:{list:()=>[{taskId,stage:'attached'}]},preread:{getTenderRun:async()=>({engine:'five_module',runId:'44444444-4444-4444-8444-444444444444',currentModule:'preprocess',manualReviewReason:'sparse_page_requires_visual_review',manualReviewPages:[{pageNumber:1},{pageNumber:67},{pageNumber:98}]})}});
 f.queue(receipt);await f.tick();const payload=store.listOutbox(Infinity)[0].payload;
 assert.match(payload,/待人工复核/);assert.match(payload,/1、67、98/);assert.match(payload,/项目复核卡/);assert.doesNotMatch(payload,/等待五模块结果/);
});
test('a run gets one durable actionable status card before a handoff exists, then binds its delivered message',async t=>{
 const {store,make}=setup(t),runId='44444444-4444-4444-8444-444444444444';let bound;
 const f=make({recovery:{list:()=>[{taskId,stage:'attached'}]},renderStatusCard:({project,engineRun})=>({card:{schema:'2.0',header:{title:{tag:'plain_text',content:project.title}},body:{elements:[]}},idempotencyKey:engineRun.runId}),preread:{getTenderRun:async()=>({engine:'five_module',runId,documentVersion:1,currentModule:'preprocess',manualReviewReason:'sparse_page_requires_visual_review',manualReviewPages:[{pageNumber:1}]}),confirmTenderDeliveryCard:async(id,body)=>{assert.equal(id,runId);assert.deepEqual(body,{messageId:'om_review'});bound=body.messageId;return{deliveryStatusCardMessageId:bound};}}});
 f.queue(receipt);await f.tick();const rows=store.listOutbox(Infinity);assert.equal(rows.length,2);const review=rows.find(row=>JSON.parse(row.payload).header.title.content==='实验中学');assert.ok(review);store.sent(review.id);store.set('outbox-message:'+review.id,'om_review');await f.tick();assert.equal(bound,'om_review');assert.equal(store.db.prepare('SELECT count(*) AS n FROM outbox').get().n,2);
});
test('an already bound run does not acquire a second progress card',async t=>{
 const {store,make}=setup(t);const f=make({recovery:{list:()=>[{taskId,stage:'attached'}]},renderStatusCard:()=>{throw Error('must not create another card');},preread:{getTenderRun:async()=>({engine:'five_module',runId:'44444444-4444-4444-8444-444444444444',documentVersion:1,currentModule:'preprocess',deliveryStatusCardMessageId:'om_existing'})}});
 f.queue(receipt);await f.tick();assert.equal(store.listOutbox(Infinity).length,1);
});
