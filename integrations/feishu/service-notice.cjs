'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createLarkClient}=require('./lark.cjs');
function loadNoticeConfig(env=process.env){
 const mode=env.BID_DELIVERY_MODE??'disabled',list=value=>String(value??'').split(',').map(x=>x.trim()).filter(Boolean);
 const production=mode==='production';
 return{mode:production&&env.BID_PRODUCTION_CUTOVER!=='true'?'disabled':mode,chatId:production?env.BID_PRODUCTION_CHAT_ID:env.BID_CHAT_ID,allowedChats:list(production?env.BID_PRODUCTION_CHAT_IDS:env.BID_TEST_CHAT_IDS),forbiddenChats:list(env.BID_FORBIDDEN_CHAT_IDS),appId:env.LARK_APP_ID,appSecret:env.LARK_APP_SECRET,dataRoot:path.resolve(env.BID_DATA_ROOT??path.join(__dirname,'data')),host:'127.0.0.1',port:Number(env.BID_PORT??4381)};
}
function incidentCard(recovered){
 const block=(text,color)=>({tag:'column_set',flex_mode:'none',background_style:color,columns:[{tag:'column',width:'weighted',weight:1,padding:'8px',elements:[{tag:'markdown',content:text}]}]});
 return{schema:'2.0',config:{update_multi:true,width_mode:'default',enable_forward:false},header:{title:{tag:'plain_text',content:recovered?'预读服务已恢复':'预读服务异常 · 自动恢复中'},template:recovered?'green':'red'},body:{direction:'vertical',padding:'12px',vertical_spacing:'12px',elements:[
  block(recovered?'**服务已恢复**\n标讯接收、项目卡与回调服务已通过在线检查。':'**启动守护异常退出**\n新标讯接收和群卡片可能暂停；这不是招标文件解析完成。',recovered?'green-50':'red-50'),
  block(recovered?'后续：系统按原任务继续处理，请查看对应项目状态卡。\n服务恢复不代表预读报告已完成。':'处理：启动层每 60 秒安全重试，不删除文件、不重建任务。\n若持续失败，管理员需检查主机资源、进程身份核验和脱敏启动日志；群成员不用重复上传文件。','grey-50')
 ]}};
}
function createServiceNotice({config,client,isReady,clock=Date.now}){
 const allowed=()=>['test','production'].includes(config.mode)&&config.allowedChats?.includes(config.chatId)&&!config.forbiddenChats?.includes(config.chatId);
 const file=path.join(config.dataRoot,'service-incident.json');
 const connection=signal=>client??createLarkClient({appId:config.appId,appSecret:config.appSecret,signal});
 const ready=isReady??(async()=>{try{const r=await fetch(`http://${config.host==='0.0.0.0'?'127.0.0.1':config.host}:${config.port}/ready`,{signal:AbortSignal.timeout(5000),redirect:'error'});return r.ok&&(await r.json()).ready===true;}catch{return false;}});
 function load(){try{const value=JSON.parse(fs.readFileSync(file,'utf8'));if(value.target!==config.chatId)throw Error('notice_target_changed');return value;}catch(error){if(error.code==='ENOENT')return null;throw error;}}
 function save(state){fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.'+randomUUID();fs.writeFileSync(temp,JSON.stringify(state),{mode:0o600});fs.renameSync(temp,file);}
 let pending;
 function serial(action){if(pending)return pending;pending=action().finally(()=>{pending=null;});return pending;}
 return{
  failed:()=>serial(async()=>{
   if(!allowed())return;
   let state=load();
   if(!state||state.phase==='recovered'){state={target:config.chatId,incidentId:randomUUID(),phase:'failed',startedAt:clock(),messageId:null};save(state);}
   if(state.messageId)return;
   if(clock()-state.startedAt>=45*60000){save({...state,phase:'delivery_uncertain'});return;}
   const messageId=await connection().sendCard(config.chatId,incidentCard(false),state.incidentId);
   save({...state,messageId});
  }),
  recovered:({signal}={})=>serial(async()=>{
   if(!allowed())return;
   const state=load();if(!state||['recovered','delivery_uncertain'].includes(state.phase)||!await ready())return;
   if(!state.messageId&&clock()-state.startedAt>=45*60000){save({...state,phase:'delivery_uncertain'});return;}
   const lark=connection(signal);
   // First reconcile an uncertain alert send with its original UUID.
   const messageId=state.messageId??await lark.sendCard(config.chatId,incidentCard(false),state.incidentId);
   if(!state.messageId)save({...state,messageId});
   await lark.updateCard(messageId,incidentCard(true));
   save({...state,messageId,phase:'recovered',recoveredAt:clock()});
  })
 };
}
if(require.main===module){
 (async()=>{
  const config=loadNoticeConfig();
  const index=process.argv.indexOf('--data-root');if(index>=0){if(!process.argv[index+1])throw Error('data_root_missing');config.dataRoot=path.resolve(process.argv[index+1]);}
  const notice=createServiceNotice({config});
  if(!['failed','recovered'].includes(process.argv[2]))throw Error('notice_action_invalid');
  await notice[process.argv[2]]();
 })().catch(()=>{console.error('service_notice_failed');process.exitCode=1;});
}
module.exports={createServiceNotice,loadNoticeConfig};
