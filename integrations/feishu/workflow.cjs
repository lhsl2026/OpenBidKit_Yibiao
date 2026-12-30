const {key}=require('./store.cjs');
const {canGenerateDraft,canGenerateReviewedDraft}=require('./writing-policy.cjs');
const {resolveSelectedCompany,isAssessmentCompany}=require('./company-match-identity.cjs');
function validateInput(input){
  const h=input?.handoff,s=h?.snapshot;
  if(!input.companyId||h?.schemaVersion!=='1.0'||!h.task?.taskId||!h.task?.title||!s?.documentVersion||!s.reportId||!s.checksum||!Number.isFinite(Date.parse(s.generatedAt))||!Array.isArray(h.requirements)||!Array.isArray(h.warnings)||!Array.isArray(h.evidence))throw new Error('invalid_handoff');
  if(h.superseded||h.latestDocumentVersion!==s.documentVersion)throw new Error('stale_handoff');
}
function createWorkflow({store,assess,normalizeInput=input=>input,clock=Date.now,chatId,operatorIds=[]}){
  const normalize=input=>{
    input=normalizeInput(input);
    const previous=store.current(input.handoff.task.taskId,input.companyId),archive=previous?.input.reportArchive;
    if(!archive&&!input.reportArchive)return input;
    const snapshot=input.handoff.snapshot;
    // Archive metadata belongs to the local verified publication, not the watch payload.
    // Preserve it on unchanged polls, but never carry it onto a regenerated report.
    if(archive&&archive.reportId===snapshot.reportId&&typeof archive.reportVersion==='string'&&archive.reportVersion&&archive.reportVersion===snapshot.reportVersion&&String(archive.documentVersion)===String(snapshot.documentVersion)&&archive.checksum===snapshot.checksum&&input.sourceMessage?.status!=='edited_requires_review'){
      return {...input,reportUrl:previous.input.reportUrl,reportArchive:archive};
    }
    const next={...input};delete next.reportArchive;
    if(input.reportArchive||input.reportUrl===previous?.input.reportUrl)delete next.reportUrl;
    return next;
  };
  const assessed=input=>{
    const value=assess(input);
    if(input?.sourceMessage?.status!=='edited_requires_review')return value;
    return {...value,decision:'review',blockers:[...new Set([...(value.blockers??[]),'source_message_edited'])],actions:[...new Set([...(value.actions??[]),'review_edited_source_message'])]};
  };
  function revalidate(id){return store.transaction(()=>{
    const p=store.getProject(id);if(!p?.current)return p;
    const input=normalize(p.input),assessment=assessed(input);
    if(JSON.stringify(p.input)!==JSON.stringify(input)||JSON.stringify(p.assessment)!==JSON.stringify(assessment))return store.reassess(id,assessment,clock(),input);
    return p;
  });}
  return {
    revalidate,
    ingest(input){validateInput(input);input=normalize(input);return store.transaction(()=>{
      const h=input.handoff,s=h.snapshot,now=clock();const version=String(s.documentVersion);const id=key(h.task.taskId,input.companyId,version);
      let existing=store.getProject(id);const assessment=assessed(input);const prereadCard=/^om_[A-Za-z0-9_-]+$/.test(input.companyMatchCard?.sourceCardMessageId??'')?input.companyMatchCard.sourceCardMessageId:null;
      if(existing){if(!existing.current)throw new Error('stale_handoff');if(existing.checksum!==s.checksum)throw new Error('version_conflict');if(!existing.messageId&&prereadCard){store.bindMessage(existing.id,prereadCard);existing=store.getProject(existing.id);}if(JSON.stringify(existing.assessment)!==JSON.stringify(assessment)||JSON.stringify(existing.input)!==JSON.stringify(input))return store.reassess(id,assessment,now,input);return existing;}
      const current=store.current(h.task.taskId,input.companyId);
      if(current&&Date.parse(current.generatedAt)>=Date.parse(s.generatedAt))throw new Error('stale_handoff');
      if(current)store.supersede(current.id);
      const p={id,taskId:h.task.taskId,companyId:input.companyId,version,checksum:s.checksum,generatedAt:s.generatedAt,input,assessment,messageId:current?.messageId??prereadCard,created:now,revision:1};store.saveProject(p);return store.getProject(id);
    });},
    act(action){
      if(!chatId||action.chatId!==chatId||!operatorIds.includes(action.actorId))throw new Error('actor_not_allowed');
      // Persist revocations even when the requested action is rejected below.
      revalidate(action.projectId);
      return store.transaction(()=>{
      if(!chatId||action.chatId!==chatId||!operatorIds.includes(action.actorId))throw new Error('actor_not_allowed');
      if(!action.eventId||!['follow','defer','decline','write','continue','retry','page'].includes(action.action))throw new Error('invalid_action');
      const p=store.getProject(action.projectId);
      if(!p||!p.current||action.version!==p.version)throw new Error('stale_card');
       const selectedCompany=resolveSelectedCompany(p.input?.companyMatchCard);
       const selectedCompanyId=selectedCompany?.companyId??p.input?.companyMatchCard?.selectedCompanyId;
       if(action.action!=='page'&&(selectedCompany?!isAssessmentCompany(p,selectedCompany):selectedCompanyId&&selectedCompanyId!==p.companyId))throw new Error('company_assessment_mismatch');
      if(p.input?.sourceMessage?.status==='edited_requires_review'&&['follow','write','continue','retry'].includes(action.action))throw new Error('source_message_edited');
      if(!p.messageId||action.messageId!==p.messageId)throw new Error('message_mismatch');
      if(action.cardKey!==key(p.input,p.assessment))throw new Error('stale_card');
      const hash=key(action);const previous=store.getAction(action.eventId);if(previous){if(previous.hash!==hash)throw new Error('event_conflict');return previous.result;}
      let result;
      if(action.action==='page'){
        const pages=Math.max(1,Math.ceil(p.input.handoff.requirements.length/4));
        if(!Number.isInteger(action.page)||action.page<0||action.page>=pages)throw Error('page_invalid');
        store.set('cardPage:'+p.id,action.page);store.touchCard(p.id,clock());result={projectId:p.id,status:'view_updated'};
      }else if(['write','continue','retry'].includes(action.action)){
        if(p.humanDecision!=='follow')throw new Error('follow_required');
        const currentAssessment=assessed(p.input);
        if(JSON.stringify(p.assessment)!==JSON.stringify(currentAssessment))throw new Error('writing_not_ready');
        const actionTime=clock();
        if(!canGenerateDraft(p,actionTime))throw new Error('writing_not_ready');
        let jobId;
        if(action.action==='write'){
          let queuedProject=p;
          if(canGenerateReviewedDraft(p,actionTime)){
            const handoff=p.input.handoff,snapshot=handoff.snapshot;
            const reviewAuthorization={
              type:'reviewed_placeholder_draft',projectId:p.id,documentVersion:String(snapshot.documentVersion),reportId:snapshot.reportId,
              warningCodes:handoff.warnings.map(warning=>warning.code).sort(),confirmedAt:new Date(actionTime).toISOString(),actionEventId:action.eventId,
            };
            queuedProject={...p,input:{...p.input,reviewAuthorization}};
          }
          jobId=store.enqueueWriting(queuedProject,actionTime);
        }
        else{
          const job=store.listWriting().find(j=>j.project_id===p.id);if(!job)throw Error('writing_missing');jobId=job.id;
          if(action.action==='retry'){
            if(!['failed','not_ready','interrupted'].includes(job.status))throw Error('retry_not_allowed');
            store.resumeWriting(job,{...job.payload,modelAttempt:key('confirmed-model-retry',job.id,action.eventId)},clock());
          }else{
            const c=job.result?.confirmation;
            if(job.status!=='waiting_confirmation'||!c?.challenge||c.challenge!==action.challenge)throw Error('confirmation_stale');
            if(!store.get('confirmationPublished:'+c.challenge))throw Error('confirmation_document_pending');
            const confirmations={...job.payload.confirmations};let stage=job.stage;
            if(c.type==='outline_selection')confirmations.outlineSelection={challenge:c.challenge,taskId:c.taskId,selectedIds:c.selectedIds};
            else if(c.type==='outline'){confirmations.outlineApproval={challenge:c.challenge,approved:true};stage='content';}
            else if(c.type==='global_facts')confirmations.globalFacts={challenge:c.challenge,groups:c.groups};
            else if(c.type==='content_decision')confirmations.contentDecision={challenge:c.challenge,action:'retry_failed'};
            else throw Error('confirmation_requires_material');
            store.resumeWriting(job,{...job.payload,confirmations,...(c.type==='content_decision'?{modelAttempt:key('confirmed-model-retry',job.id,action.eventId)}:{})},clock(),stage);
          }
        }
        result={projectId:p.id,writingJobId:jobId,status:'queued'};store.touchCard(p.id,clock());
      }else{const updated=store.decide(p.id,action.action,action.actorId,clock());result={projectId:p.id,status:updated.humanDecision};}
      store.saveAction(action.eventId,hash,result,clock());return result;
    });}
  };
}
module.exports={createWorkflow,validateInput};
