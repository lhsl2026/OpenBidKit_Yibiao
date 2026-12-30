const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const modulePath=path.resolve(__dirname,'../service-notice.cjs');
const create=fs.existsSync(modulePath)?require(modulePath).createServiceNotice:()=>({failed:async()=>{},recovered:async()=>{}});
function fixture(t,overrides={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'bid-notice-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const config={dataRoot:root,mode:'production',chatId:'oc_prod',allowedChats:['oc_prod'],forbiddenChats:[],...overrides};
 const sent=[],updated=[];let healthy=false,fail=false,now=1000;
 const client={sendCard:async(chat,card,uuid)=>{sent.push({chat,card,uuid});if(fail)throw Error('uncertain_network');return 'om_notice';},updateCard:async(id,card)=>{updated.push({id,card});}};
 const options={config,client,isReady:async()=>healthy,clock:()=>now};
 return{options,sent,updated,open:()=>create(options),healthy:()=>{healthy=true;},fail:value=>{fail=value;},advance:()=>now+=46*60000};
}
test('outage feedback survives notifier restart, deduplicates and updates the same card only after readiness',async t=>{
 const f=fixture(t);await f.open().failed();await f.open().failed();
 assert.equal(f.sent.length,1);assert.equal(f.sent[0].chat,'oc_prod');
 assert.match(JSON.stringify(f.sent[0].card),/启动守护异常退出/);
 await f.open().recovered();assert.equal(f.updated.length,0);
 f.healthy();await f.open().recovered();await f.open().recovered();
 assert.equal(f.updated.length,1);assert.equal(f.updated[0].id,'om_notice');
 assert.match(JSON.stringify(f.updated[0].card),/服务已恢复/);
 assert.match(JSON.stringify(f.updated[0].card),/不代表预读报告已完成/);
});
test('uncertain alert sends reuse a durable idempotency key and normal healthy starts stay quiet',async t=>{
 const f=fixture(t);f.healthy();await f.open().recovered();assert.equal(f.sent.length,0);
 f.fail(true);await assert.rejects(f.open().failed());f.fail(false);await f.open().failed();
 assert.equal(f.sent.length,2);assert.equal(f.sent[0].uuid,f.sent[1].uuid);
});
test('disabled, forbidden and unapproved groups never get service notices',async t=>{
 for(const config of [{mode:'disabled'},{allowedChats:[]},{forbiddenChats:['oc_prod']}]){
  const f=fixture(t,config);await f.open().failed();f.healthy();await f.open().recovered();assert.equal(f.sent.length,0);assert.equal(f.updated.length,0);
 }
});
test('an uncertain create is not retried beyond the safe platform deduplication window',async t=>{
 const f=fixture(t);f.fail(true);await assert.rejects(f.open().failed());f.advance();f.fail(false);await f.open().failed();f.healthy();await f.open().recovered();
 assert.equal(f.sent.length,1);assert.equal(f.updated.length,0);
});
test('notification configuration remains available when unrelated model or archive configuration is broken',()=>{
 const {loadNoticeConfig}=require(modulePath);
 const config=loadNoticeConfig({BID_DELIVERY_MODE:'production',BID_PRODUCTION_CUTOVER:'true',BID_PRODUCTION_CHAT_ID:'oc_prod',BID_PRODUCTION_CHAT_IDS:'oc_prod',LARK_APP_ID:'original-app',LARK_APP_SECRET:'not-printed',BID_MODEL_BACKEND:'invalid',BID_REPORT_ARCHIVE_ENABLED:'true'});
 assert.equal(config.mode,'production');assert.equal(config.chatId,'oc_prod');assert.deepEqual(config.allowedChats,['oc_prod']);assert.equal(config.appId,'original-app');
 assert.equal(loadNoticeConfig({BID_DELIVERY_MODE:'production'}).mode,'disabled');
});
