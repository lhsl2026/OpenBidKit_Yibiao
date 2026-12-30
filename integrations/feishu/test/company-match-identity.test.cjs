const {test}=require('node:test');const assert=require('node:assert/strict');
const {isAssessmentCompany}=require('../company-match-identity.cjs');
test('a verified current company profile reconciles its internal ID and exact legal name',()=>{
 const selected={companyId:'example-company',companyName:'示例科技有限公司',profileVersion:'sha256:current'};
 const project={companyId:'示例科技有限公司',input:{handoff:{companyMatch:{syncStatus:'synced',companyId:'example-company',companyName:'示例科技有限公司',profileVersion:'sha256:current'}}}};
 assert.equal(isAssessmentCompany(project,selected),true);
 assert.equal(isAssessmentCompany({...project,companyId:'其他有限公司'},selected),false);
 for(const patch of [{companyId:'other'},{companyName:'其他有限公司'},{profileVersion:'old'},{syncStatus:'pending'}]){
  const changed=structuredClone(project);Object.assign(changed.input.handoff.companyMatch,patch);
  assert.equal(isAssessmentCompany(changed,selected),false);
 }
 assert.equal(isAssessmentCompany({companyId:'example-company'},selected),true);
 assert.equal(isAssessmentCompany(project,null),false);
});
