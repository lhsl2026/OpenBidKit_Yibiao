'use strict';
const {key}=require('./store.cjs');
const {isSourceInboxActive}=require('./receipt.cjs');
const safe=value=>String(value??'').slice(0,220).replace(/[&<>*_[\]()`#~]/g,c=>`&#${c.charCodeAt(0)};`);
const reasons={source_unavailable:'原获取链路返回来源不可访问',download_failed:'原获取链路下载失败',complete_tender_document_missing:'尚未取得完整招标文件',document_download_failed:'官方下载尝试失败',document_provider_manual:'官方下载未取得可确认的完整文件',document_upload_unknown:'文件上传结果不确定，不能盲目重复上传',document_attach_unknown:'文件接入结果不确定，正在按校验值核对',document_sign_failed:'文件访问地址暂未生成',document_local_invalid:'本地文件校验不通过',document_source_edited:'原标讯发生编辑，任务需重新核对'};
function card(state,items){
 const elements=items.map(item=>({tag:'column_set',flex_mode:'none',background_style:'grey-50',columns:[{tag:'column',width:'weighted',weight:1,padding:'8px',elements:[{tag:'markdown',content:`**${safe(item.title)}**\n阶段：${safe(item.stage)}\n原因：${safe(item.reason)}\n下一步：${safe(item.action)}${item.reportUrl?`\n[查看报告](${item.reportUrl})`:''}` }]}]}));
 elements.push({tag:'markdown',content:'**异常反馈，不是正式预读报告。**\n需要补件时，可直接在本群上传完整招标文件；有多个待补项目时，请回复对应项目卡上传。'});
 return {schema:'2.0',config:{update_multi:true,width_mode:'default',enable_forward:false},header:{title:{tag:'plain_text',content:'重点项目预读 · 进度与异常'},template:items.some(i=>i.stalled)?'red':'orange'},body:{direction:'vertical',vertical_spacing:'12px',padding:'12px',elements}};
}
function createPrereadFeedback({store,config,recovery,preread,renderStatusCard,clock=Date.now,assertOwnership=()=>{}}){
 const prefix='preread-feedback:';
 const allowed=()=>['test','production'].includes(config.mode)&&config.allowedChats?.includes(config.chatId)&&!config.forbiddenChats?.includes(config.chatId);
 const linkedTask=(state,task)=>typeof task.linkEvidence?.officialSerial==='string'&&task.linkEvidence.officialSerial.trim()?state.tasks.find(t=>t.taskId===task.linkedTaskId&&t.taskId!==task.taskId&&!t.linkedTaskId):undefined;
 function queue(receipt,meta={}){
  if(!allowed())return;
  const selection=receipt?.status==='selection_processed'?receipt.selection:null;
  const projects=selection?.selectedProjects??receipt?.projects,results=selection?.results??receipt?.results;
  if(!Array.isArray(projects)||projects.length!==results?.length)return;
  const tasks=results.flatMap((r,i)=>{
   const p=projects[i],target=p?.deliveryTarget;
   const pending=r?.status==='processing'&&typeof r.eventId==='string'&&Boolean(meta.sourceInboxId??meta.inboxId);
   if((r?.status!=='triggered'||!r.taskId)&&!pending||!p?.title||target&&(target.targetType!=='chat'||target.targetId!==config.chatId))return[];
   return [{taskId:r.taskId??null,eventId:r.eventId??null,pending,title:p.title,manualActionId:r.acquisition?.actionId??null,errorCode:r.acquisition?.errorCode??null,acquisitionStatus:r.acquisition?.status??null}];
  });
  for(let offset=0;offset<tasks.length;offset+=3){
   const part=tasks.slice(offset,offset+3),sourceInboxId=meta.sourceInboxId??meta.inboxId??null;
   const existing=sourceInboxId?store.db.prepare("SELECT value FROM settings WHERE key LIKE 'preread-feedback:%'").all().map(row=>JSON.parse(row.value)).find(s=>s.sourceInboxId===sourceInboxId&&s.targetChatId===config.chatId&&s.tasks.some(t=>part.some(p=>p.eventId&&t.eventId===p.eventId||p.taskId&&t.taskId===p.taskId))):null;
   if(existing){
    existing.tasks=existing.tasks.map(t=>{const next=part.find(p=>p.eventId&&t.eventId===p.eventId||p.taskId&&t.taskId===p.taskId);return next&&(!next.pending||!t.taskId)?{...t,...next}:t;});
    for(const t of part)if(!existing.tasks.some(p=>t.eventId&&p.eventId===t.eventId||t.taskId&&p.taskId===t.taskId))existing.tasks.push(t);
    store.set(prefix+existing.id,existing);continue;
   }
   const id=key('preread-feedback',config.chatId,part.map(t=>t.taskId??t.eventId));
   if(store.get(prefix+id))continue;
   store.set(prefix+id,{id,targetChatId:config.chatId,sourceInboxId:meta.sourceInboxId??meta.inboxId??null,tasks:part,createdAt:clock(),progress:{}});
  }
 }
 async function tick(){
  if(!allowed())return;
  for(const row of store.db.prepare("SELECT value FROM settings WHERE key LIKE 'preread-feedback:%'").all()){
   assertOwnership();const state=JSON.parse(row.value);
   if(state.targetChatId!==config.chatId||state.sourceInboxId&&!isSourceInboxActive(store,state.sourceInboxId)){
    for(const id of [state.id,...(state.statusCardIds??[])])store.db.prepare('UPDATE outbox SET delivered=1 WHERE id=? AND delivered=0').run(id);continue;
   }
   const jobs=recovery?.list?.()??[],items=[];let finished=true;
   for(const task of state.tasks){
    if(!task.taskId&&task.pending){
     finished=false;const old=state.progress[task.eventId],progress=old??{since:clock()};state.progress[task.eventId]=progress;
     const stalled=clock()-progress.since>=15*60000;
     items.push({...task,stage:stalled?'项目接入超时待排查':'项目接入处理中',reason:'预读服务已接收项目，正在获取或解析文件；尚未返回正式结果',action:stalled?'管理员检查原任务的文件解析与模型调用记录；先核对结果，不重复建任务':'系统持续核对原任务结果，群成员无需重复提交或上传',stalled});continue;
    }
    const linked=linkedTask(state,task),effectiveTaskId=linked?.taskId??task.taskId;
    const project=store.current(effectiveTaskId,config.companyId),job=jobs.find(j=>j.taskId===effectiveTaskId);
    let run=project?store.get('preread-run-status:'+project.id):undefined,runUnavailable=false;
    if(!project&&job?.stage==='attached'&&preread?.getTenderRun){try{run=await preread.getTenderRun(effectiveTaskId);}catch{runUnavailable=true;}}
    assertOwnership();
    if(!project&&!linked&&renderStatusCard&&run?.engine==='five_module'&&typeof run.runId==='string'&&/^[0-9a-f-]{36}$/i.test(run.runId)&&Number.isInteger(run.documentVersion)&&run.documentVersion>0){
     const statusId=key('preread-status-card',config.chatId,run.runId),messageId=store.get('outbox-message:'+statusId);
     if(!run.deliveryStatusCardMessageId||run.deliveryStatusCardMessageId===messageId){
      const rendered=renderStatusCard({project:{title:task.title},engineRun:run,idempotencyKey:statusId}),payload=JSON.stringify(rendered.card);
      store.db.prepare('INSERT OR IGNORE INTO outbox(id,project_id,revision,payload) VALUES(?,NULL,0,?)').run(statusId,payload);
      store.db.prepare('UPDATE outbox SET payload=?,delivered=0,next_at=0,last_error=NULL WHERE id=? AND payload<>?').run(payload,statusId,payload);
      state.statusCardIds=[...new Set([...(state.statusCardIds??[]),statusId])];
      if(messageId&&!run.deliveryStatusCardMessageId&&preread.confirmTenderDeliveryCard){
       try{await preread.confirmTenderDeliveryCard(run.runId,{messageId});assertOwnership();}catch{assertOwnership();}
      }
     }
    }
    let stage='获取招标文件',reason=reasons[task.errorCode]??'尚未取得可预读的完整文件',action='请上传完整招标文件；管理员核对官方附件与下载链路';
    if(job){
     const stages={download:'获取招标文件',downloading:'获取招标文件',downloaded:'文件上传',uploading:'文件上传',uploaded:'文件接入',attaching:'文件接入',reconciling:'文件接入核对',attached:'拆解预读',monitoring:'等待完整招标文件',manual:'人工处理'};
     stage=stages[job.stage]??stage;
     reason=reasons[job.error]??(job.stage==='manual'?'自动恢复需人工处理':job.stage==='monitoring'?'当前只有公告附件，不是完整招标文件':'已启动官方下载恢复');
     action=job.stage==='manual'?'管理员核对失败阶段与文件状态；必要时在本群上传完整文件':job.stage==='monitoring'?'继续监测官方附件；也可直接在本群上传完整文件':'系统正在恢复，暂不需要重复上传';
     if(job.stage==='manual'&&job.sourcePath&&job.error==='source_unavailable'){
      reason='完整文件已下载，但接入服务拒绝文件访问地址';
      action='管理员核对域名解析与文件访问安全检查，修复后复用已下载文件；群成员不需要重复上传';
     }
     if(job.error==='document_runtime_unavailable'||runUnavailable){
      stage='预读服务检查';reason='预读服务访问失败，当前不能确认解析进度';
      action='管理员检查运行服务健康与接口连通，恢复后按文件校验值核对并从断点继续；群成员不需要重复上传';
     }
     if(run?.engine==='five_module'&&run.runId){stage=run.currentModule?`五模块：${run.currentModule}`:stage;reason=run.status==='needs_manual'?'存在必须人工复核的内容':'已接入完整文件，等待五模块结果';}
     else if(run?.engine==='legacy'){stage='文件已接入';reason='尚未取得五模块运行记录，不能确认拆解进度';action='管理员核对文件解析、事实提取与五模块启动记录；群成员不需要重复上传';}
     if(run?.engine==='five_module'&&run.manualReviewReason){
      stage='待人工复核';
      const pages=(run.manualReviewPages??[]).map(p=>p.pageNumber).filter(p=>Number.isInteger(p)&&p>0).slice(0,20).join('、');
      reason=run.manualReviewReason==='sparse_page_requires_visual_review'?`防漏页检查要求复核 PDF 第 ${pages||'待确认'} 页，文字较少或为图片页`: `需要人工处理：${run.manualReviewReason}`;
      action='请在本群对应项目复核卡对照源文件检查；确认无遗漏后继续，不需要重新上传';
     }
    }
    if(project){stage=project.input?.reportUrl?'报告已生成':'报告归档';reason=project.input?.reportUrl?'报告入口已生成，资格与材料仍以报告结论为准':'预读快照已取得，正在确认报告与卡片投递';action=project.input?.reportUrl?'查看正式项目卡与报告':'管理员核对报告归档与消息投递状态';}
    if(project&&run?.manualReviewReason&&String(run.documentVersion)===String(project.version)){
     const pages=(run.manualReviewPages??[]).map(p=>p.pageNumber).filter(p=>Number.isInteger(p)&&p>0).join('、');
     stage='待人工复核';reason=`五模块尚未完成：${run.manualReviewReason==='sparse_page_requires_visual_review'?`PDF 第 ${pages||'待确认'} 页需要视觉复核`:run.manualReviewReason}`;action='请在原项目卡查看复核入口；现有报告为阶段性报告，不能作为完整交接';finished=false;
    }
    if(linked){stage=`同一项目公告：${stage}`;reason=`已按官方项目序列号关联另一公告；${reason}`;action='共用已取得的招标文件与处理结果，不重复生成报告；无需再次上传';}
    if(!project?.input?.reportUrl)finished=false;
    const signature=JSON.stringify([stage,reason,action]),old=state.progress[task.taskId];
    const progress=old?.signature===signature?old:{signature,since:clock()};state.progress[task.taskId]=progress;
    const stalled=!project?.input?.reportUrl&&job?.stage!=='manual'&&!run?.manualReviewReason&&clock()-progress.since>=15*60000;
    if(stalled){reason+='；该阶段超过15分钟未见进展（不代表已确定卡死）';action='管理员检查下载恢复、解析运行记录或报告投递；先核对已执行结果，再从断点恢复';stage+='（超时待排查）';}
    items.push({...task,stage,reason,action,stalled,reportUrl:project?.input?.reportUrl});
   }
   const payload=JSON.stringify(card(state,items));
   // A successful batch with no previous warning needs no extra card.
   if(!finished||store.get('outbox-message:'+state.id)||store.db.prepare('SELECT id FROM outbox WHERE id=?').get(state.id)){
    store.db.prepare('INSERT OR IGNORE INTO outbox(id,project_id,revision,payload) VALUES(?,NULL,0,?)').run(state.id,payload);
    store.db.prepare('UPDATE outbox SET payload=?,delivered=0,next_at=0,last_error=NULL WHERE id=? AND payload<>?').run(payload,state.id,payload);
   }
   store.set(prefix+state.id,state);
  }
 }
 function waitingCandidates(){
  if(!allowed())return[];
  return store.db.prepare("SELECT value FROM settings WHERE key LIKE 'preread-feedback:%'").all().flatMap(row=>{
   const state=JSON.parse(row.value);if(state.targetChatId!==config.chatId||state.sourceInboxId&&!isSourceInboxActive(store,state.sourceInboxId))return[];
   return state.tasks.filter(t=>!linkedTask(state,t)&&t.manualActionId&&!store.current(t.taskId,config.companyId)&&!(recovery?.list?.()??[]).some(j=>j.taskId===t.taskId&&j.stage==='attached')).map(t=>({taskId:t.taskId,title:t.title,manualActionId:t.manualActionId,statusCardMessageId:store.get('outbox-message:'+state.id)??null,sourceInboxId:state.sourceInboxId}));
  });
 }
 return {queue,tick,waitingCandidates};
}
module.exports={createPrereadFeedback};
