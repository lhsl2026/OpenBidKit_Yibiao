const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createIndustryGuideService } = require('./industryGuideService.cjs');

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '联智标-行业指南-'));
  return Promise.resolve().then(() => fn(dir)).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

const tender = {
  projectOverview: '城市园林绿化养护项目，负责公园苗木修剪、绿地养护与病虫害巡查。',
  technicalRequirements: '技术评分关注园林绿化作业安排、苗木修剪方法和病虫害巡查记录。',
};

function aiReturning(proposal) {
  let calls = 0;
  return {
    get calls() { return calls; },
    async collectJsonResponse() { calls += 1; return proposal; },
  };
}

test('新行业从招标证据建指南，重启后自动复用', async () => withTempDir(async (baseDir) => {
  const aiService = aiReturning({
    industry_name: '园林绿化养护',
    match_terms: ['园林绿化', '苗木修剪', '病虫害巡查'],
    writing_focus: ['养护作业计划与现场分工', '苗木修剪与病虫害巡查的实施方法'],
    evidence: ['园林绿化养护项目', '技术评分关注园林绿化作业安排'],
  });
  const first = await createIndustryGuideService({ baseDir }).resolveGuidance({ ...tender, aiService });
  assert.equal(first.action, 'created');
  assert.match(first.guidance, /园林绿化养护/);
  assert.equal(aiService.calls, 1);
  const persisted = JSON.parse(fs.readFileSync(path.join(baseDir, 'guides.json'), 'utf8'));
  assert.equal(persisted.guides.length, 1);
  assert.equal(persisted.guides[0].revision, 1);

  const second = await createIndustryGuideService({ baseDir }).resolveGuidance({ ...tender, aiService });
  assert.equal(second.action, 'reused');
  assert.equal(aiService.calls, 1);
}));

test('证据不在招标材料中的新行业提案不落盘', async () => withTempDir(async (baseDir) => {
  const aiService = aiReturning({
    industry_name: '园林绿化养护',
    match_terms: ['园林绿化', '苗木修剪'],
    writing_focus: ['养护作业计划与现场分工', '苗木修剪与病虫害巡查的实施方法'],
    evidence: ['不存在的法规要求'],
  });
  const result = await createIndustryGuideService({ baseDir }).resolveGuidance({ ...tender, aiService });
  assert.equal(result.action, 'fallback');
  assert.equal(fs.existsSync(path.join(baseDir, 'guides.json')), false);
}));

test('成功生成结果可更新已知行业指南，同一结果不会重复学习', async () => withTempDir(async (baseDir) => {
  const service = createIndustryGuideService({ baseDir });
  const input = {
    projectOverview: '医院医疗器械采购，包含临床诊断设备安装。',
    technicalRequirements: '技术评分关注医疗设备安装调试与临床诊断培训。',
    sectionTitles: ['设备安装方案', '调试与验收', '临床培训安排'],
  };
  const aiService = aiReturning({
    industry_name: '医疗健康',
    match_terms: ['医疗器械', '临床诊断', '医疗设备'],
    writing_focus: ['设备安装调试与验收衔接', '使用培训与维护响应安排'],
    evidence: ['医疗器械采购', '医疗设备安装调试'],
  });
  const first = await service.recordOutcome({ ...input, aiService });
  assert.equal(first.updated, true);
  assert.equal(first.revision, 1);
  const second = await service.recordOutcome({ ...input, aiService });
  assert.equal(second.updated, false);
  assert.equal(aiService.calls, 1);
  const reused = await service.resolveGuidance({ ...input, aiService });
  assert.equal(reused.action, 'reused');
  assert.match(reused.guidance, /使用培训与维护响应安排/);
}));

test('混合材料与模型不可用时回退，不阻断写标', async () => withTempDir(async (baseDir) => {
  const service = createIndustryGuideService({ baseDir });
  const result = await service.resolveGuidance({
    projectOverview: '智慧校园软件开发与教学设备采购，同时包含建筑施工和市政工程。',
    technicalRequirements: '',
    aiService: { async collectJsonResponse() { throw new Error('model unavailable'); } },
  });
  assert.equal(result.action, 'fallback');
  assert.match(result.guidance, /通用项目/);
}));

test('单节重试和已取消任务不创建行业指南', async () => withTempDir(async (baseDir) => {
  const aiService = aiReturning({
    industry_name: '园林绿化养护',
    match_terms: ['园林绿化', '苗木修剪'],
    writing_focus: ['现场养护作业安排', '苗木修剪实施方法'],
    evidence: ['园林绿化养护项目'],
  });
  const service = createIndustryGuideService({ baseDir });
  assert.equal((await service.resolveGuidance({ ...tender, aiService, createIfMissing: false })).action, 'fallback');
  assert.equal((await service.resolveGuidance({ ...tender, aiService, signal: { aborted: true } })).action, 'fallback');
  assert.equal(aiService.calls, 0);
  assert.equal(fs.existsSync(path.join(baseDir, 'guides.json')), false);
}));

test('多个行业证据接近时不创建或套用单行业指南', async () => withTempDir(async (baseDir) => {
  const aiService = aiReturning({
    industry_name: '混合行业',
    match_terms: ['智慧校园', '教学设备'],
    writing_focus: ['教学交付安排', '设备验收方法'],
    evidence: ['智慧校园软件开发'],
  });
  const result = await createIndustryGuideService({ baseDir }).resolveGuidance({
    projectOverview: '智慧校园软件开发与教学设备采购，同时包含建筑施工和市政工程。',
    technicalRequirements: '',
    aiService,
  });
  assert.equal(result.action, 'fallback');
  assert.equal(aiService.calls, 0);
}));
