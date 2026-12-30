const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scoreQualification } = require('../qualification-score.cjs');
const { buildCard } = require('../card.cjs');

const counts = (confirmed, pending = 0, gaps = 0, notApplicable = 0) => ({
  profileEvidenceSatisfied: confirmed, humanConfirmedCurrent: 0, humanConfirmedReused: 0,
  pendingReview: pending, gaps, notApplicable,
});
function project({ summary = counts(2), qualificationCount = 2, selectedCompanyId = 'company-a', auditCompanyId = 'company-a', profileVersion = 'v1', auditProfileVersion = 'v1', status = 'ready', deadline = '2099-01-01T10:00:00+08:00' } = {}) {
  const taskId = 'task-1', runId = '11111111-1111-4111-8111-111111111111';
  return {
    id: 'project-1', taskId, companyId: 'company-a', version: '3', checksum: 'a'.repeat(64), messageId: 'om_card', humanDecision: null,
    input: {
      deadline,
      handoff: { task: { taskId, title: '安防项目' }, snapshot: { documentVersion: '3', reportId: 'current-report' }, status, superseded: false, requirements: [], warnings: [],
        companyMatch: { companyId: auditCompanyId, companyName: '甲公司', profileVersion: auditProfileVersion, syncStatus: 'synced', qualificationCount, counts: summary } },
      companyMatchCard: { taskId, runId, documentVersion: 3, sourceCardMessageId: 'om_card', selectedCompanyId, selectedCompanyProfileVersion: profileVersion,
        companies: [{ companyId: 'company-a', companyName: '甲公司', profileVersion: 'v1', enabled: true }, { companyId: 'company-b', companyName: '乙公司', profileVersion: 'v2', enabled: true }] },
    },
    assessment: { decision: 'review', blockers: [], items: [], actions: [] },
  };
}

test('all applicable qualifications verified gives 100 and a qualification-only follow recommendation', () => {
  assert.deepEqual(scoreQualification(project(), Date.parse('2026-09-26T00:00:00Z')), {
    score: 100, confirmed: 2, pending: 0, gaps: 0, applicable: 2,
    verdict: 'follow', label: '资格角度建议继续跟进', detail: '报价、商务收益与最终投标决定仍需人工确认',
  });
});
test('a legal-name alias retains hard qualification failures and does not disable the same company card',()=>{
 const p=project();p.companyId='甲公司';p.assessment={decision:'reject',items:[{status:'not_satisfied'}],blockers:[],actions:[]};
 assert.equal(scoreQualification(p).verdict,'reject');
 const card=JSON.stringify(buildCard(p));assert.doesNotMatch(card,/当前公司尚未独立判标|当前公司尚未完成独立审查/);
});
test('project card keeps personnel evidence in the report rather than the card',()=>{
 const p=project();p.input.personnelScore={taskId:'task-1',reportId:'current-report',companyId:'company-a',profileVersion:'v1',documentVersion:3,maximumScore:8,candidateScore:3,confirmedScore:0,items:[{id:'person-1',criterion:'项目负责人',maximumScore:3,candidateScore:3,confirmedScore:0,requiredCertificates:['信息系统项目管理师'],requiredMaterials:'证书及社保证明',page:53,status:'certificate_lead'},{id:'person-2',criterion:'技术负责人',maximumScore:3,candidateScore:0,confirmedScore:0,requiredCertificates:['ITSS服务工程师'],requiredMaterials:'证书及社保证明',page:53,status:'no_certificate_lead'}]};
 const card=JSON.stringify(buildCard(p,null,0,{now:Date.parse('2026-09-26T00:00:00Z')}));
 assert.match(card,/跟进建议/);assert.doesNotMatch(card,/信息系统项目管理师|ITSS服务工程师|第53页|有效证书匹配|张三|证书编号|本地路径/);
});

test('valid certificates do not make the decision card claim a final score',()=>{
 const p=project();p.input.personnelScore={taskId:'task-1',reportId:'current-report',companyId:'company-a',profileVersion:'v1',documentVersion:3,maximumScore:3,candidateScore:3,confirmedScore:0,items:[{id:'person-1',criterion:'项目负责人',maximumScore:3,candidateScore:3,confirmedScore:0,requiredCertificates:['信息系统项目管理师'],requiredMaterials:'证书及社保证明',page:53,status:'certificate_lead'}]};
 const card=JSON.stringify(buildCard(p,null,0,{now:Date.parse('2026-09-26T00:00:00Z')}));
 assert.doesNotMatch(card,/已录入有效证书匹配|已核验证实 0 分|最终得分 3 分/);
});

test('an old report without a qualification audit distinguishes loaded company records from project matching',()=>{
 const p=project();delete p.input.handoff.companyMatch;
 const card=JSON.stringify(buildCard(p,null,0,{now:Date.parse('2026-09-26T00:00:00Z')}));
 assert.match(card,/暂缓/);
 assert.doesNotMatch(card,/同步状态：待核验/);
});

test('project card excludes personnel points from a previous report version',()=>{
 const p=project();p.input.handoff.snapshot.reportId='current-report';
 p.input.personnelScore={taskId:'task-1',reportId:'old-report',companyId:'company-a',profileVersion:'v1',documentVersion:3,maximumScore:8,candidateScore:8,confirmedScore:0,items:[]};
 const card=JSON.stringify(buildCard(p,null,0,{now:Date.parse('2026-09-26T00:00:00Z')}));
 assert.doesNotMatch(card,/人员线索 8\/8 分|有效证书匹配 8\/8 分/);
});
test('personnel API failure is distinguishable from a score that has not been generated',()=>{
 const p=project();p.input.personnelScoreError={code:'unauthorized'};
 const card=JSON.stringify(buildCard(p,null,0,{now:Date.parse('2026-09-26T00:00:00Z')}));
 assert.doesNotMatch(card,/人员评分同步失败：认证失败|人员评分尚未同步/);
});

test('unverified qualification cannot produce a positive follow-up recommendation from personnel leads',()=>{
 const p=project({summary:counts(1,1),qualificationCount:2});p.input.handoff.snapshot.reportId='current-report';
 p.input.personnelScore={taskId:'task-1',reportId:'current-report',companyId:'company-a',profileVersion:'v1',documentVersion:3,maximumScore:8,candidateScore:8,confirmedScore:0,items:[]};
 const card=JSON.stringify(buildCard(p,null,0,{now:Date.parse('2026-09-26T00:00:00Z')}));
 assert.doesNotMatch(card,/有效证书匹配 8\/8 分|跟进建议：建议继续跟进/);
});

test('pending conditions receive no points and prevent a can-bid conclusion', () => {
  const result = scoreQualification(project({ summary: counts(4, 1), qualificationCount: 5 }), Date.parse('2026-09-26T00:00:00Z'));
  assert.equal(result.score, 80);
  assert.equal(result.verdict, 'verify');
  assert.match(result.label, /继续核验/);
});

test('a confirmed gap takes precedence over a high preparation score', () => {
  const result = scoreQualification(project({ summary: counts(9, 0, 1), qualificationCount: 10 }), Date.parse('2026-09-26T00:00:00Z'));
  assert.equal(result.score, 90);
  assert.equal(result.verdict, 'gap');
  assert.match(result.label, /暂缓/);
});

test('not-applicable conditions are excluded from the denominator', () => {
  const result = scoreQualification(project({ summary: counts(2, 0, 0, 2), qualificationCount: 4 }), Date.parse('2026-09-26T00:00:00Z'));
  assert.equal(result.score, 100);
  assert.equal(result.applicable, 2);
});

test('expired deadline overrides even a perfect qualification score', () => {
  const result = scoreQualification(project({ deadline: '2026-09-25T10:00:00+08:00' }), Date.parse('2026-09-26T00:00:00Z'));
  assert.equal(result.verdict, 'reject');
  assert.match(result.label, /不建议投/);
});

test('wrong company, profile version, document version or inconsistent counts are unscored', () => {
  const cases = [
    project({ selectedCompanyId: 'company-b' }),
    project({ auditProfileVersion: 'old' }),
    project({ summary: counts(1), qualificationCount: 2 }),
    project({ qualificationCount: 0, summary: counts(0) }),
  ];
  cases.push(project());
  cases.at(-1).input.companyMatchCard.documentVersion = 2;
  const staleSingleSelection = project({ selectedCompanyId: 'company-b' });
  staleSingleSelection.input.companyMatchCard.companies = staleSingleSelection.input.companyMatchCard.companies.slice(0, 1);
  cases.push(staleSingleSelection);
  for (const item of cases) {
    const result = scoreQualification(item, Date.parse('2026-09-26T00:00:00Z'));
    assert.equal(result.score, null);
    assert.equal(result.verdict, 'unscored');
  }
});

test('unfinished preread cannot produce a positive bid recommendation', () => {
  const result = scoreQualification(project({ status: 'needs_manual' }), Date.parse('2026-09-26T00:00:00Z'));
  assert.equal(result.score, 100);
  assert.equal(result.verdict, 'verify');
});

test('a same-company hard rejection overrides a perfect match score', () => {
  const p = project();
  p.companyId = 'company-a';
  p.assessment = { decision: 'reject', blockers: ['q-1:certificate_expired'], items: [{ requirementId: 'q-1', status: 'not_satisfied', reasons: ['certificate_expired'] }] };
  const result = scoreQualification(p, Date.parse('2026-09-26T00:00:00Z'));
  assert.equal(result.score, 100);
  assert.equal(result.verdict, 'reject');
});

test('a same-company unresolved rule blocks a positive recommendation', () => {
  const p = project();
  p.companyId = 'company-a';
  p.assessment = { decision: 'review', blockers: ['structured_rule_missing'], items: [] };
  assert.equal(scoreQualification(p, Date.parse('2026-09-26T00:00:00Z')).verdict, 'verify');
});

test('project card keeps unverified qualification preparation secondary to the employee decision', () => {
  const p = project({ summary: counts(4, 1), qualificationCount: 5 });
  const card = buildCard(p, null, 0, { now: Date.parse('2026-09-26T00:00:00Z') });
  const first = JSON.stringify(card.body.elements[0]);
  assert.doesNotMatch(first, /甲公司/);
  assert.doesNotMatch(first, /资质准备度：80\/100/);
  assert.match(first, /跟进建议/);
  assert.match(JSON.stringify(card), /等待员工判断/);
  assert.doesNotMatch(first, /已核验满足/);
});

test('an old assessment for another company cannot turn the selected-company card green', () => {
  const p = project({ selectedCompanyId: 'company-b' });
  p.assessment.decision = 'follow';
  const card = buildCard(p, null, 0, { now: Date.parse('2026-09-26T00:00:00Z') });
  assert.equal(card.header.template, 'blue');
  assert.doesNotMatch(JSON.stringify(card.body.elements[0]), /人员评分待同步/);
  assert.doesNotMatch(JSON.stringify(card.body.elements[0]), /原规则审查：建议投/);
  assert.doesNotMatch(JSON.stringify(card), /资格匹配 2\/2/);
});

test('selected company card never presents another company rejection or actions as its own', () => {
  const p = project({ selectedCompanyId: 'company-b', auditCompanyId: 'company-b', auditProfileVersion: 'v2', profileVersion: 'v2' });
  p.companyId = 'company-a';
  p.input.handoff.requirements = [{ id: 'q-1', key: '企业资质', value: '必须持证', category: 'qualification' }];
  p.assessment = { decision: 'reject', blockers: [], items: [{ requirementId: 'q-1', status: 'not_satisfied', reasons: ['certificate_missing'] }], actions: [] };
  const card = buildCard(p, null, 0, { now: Date.parse('2026-09-26T00:00:00Z') });
  const visible = JSON.stringify(card);
  assert.doesNotMatch(visible, /匹配公司：乙公司/);
  assert.doesNotMatch(visible, /判标主体：company-a|原规则审查：不建议投/);
  assert.match(visible, /当前公司尚未独立判标/);
  assert.equal(card.body.elements.at(-2).columns[0].elements[1].disabled, true);
  assert.equal(card.body.elements.at(-1).columns[0].elements.find(item => item.text?.content?.includes('初稿'))?.disabled, true);
});
