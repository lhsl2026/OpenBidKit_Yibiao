const test = require('node:test');
const assert = require('node:assert/strict');

const { __industryPromptBuilders } = require('./contentGenerationTask.cjs');

const guidance = '行业参考（医疗健康）：关注安装培训。仅在招标文件有依据时使用。';
const chapter = { id: '1.1', title: '设备实施', description: '按评分要求说明实施。' };
const wordControl = { minimumWords: 0, maximumWords: 0, sectionWords: 0, strictSectionWords: false };

test('正文编排和普通正文生成接收行业参考，但不允许编造承诺', () => {
  const planning = __industryPromptBuilders.buildChapterContentPlanMessages({
    chapter, projectOverview: '医院采购', tableRequirement: 'none', knowledgeItems: [], industryGuidance: guidance,
  });
  const generation = __industryPromptBuilders.buildChapterContentMessages({
    chapter, projectOverview: '医院采购', wordControl, industryGuidance: guidance,
  });
  assert.match(JSON.stringify(planning), /行业参考（医疗健康）/);
  assert.match(JSON.stringify(generation), /行业参考（医疗健康）/);
  assert.match(JSON.stringify(generation), /未提供时不要主动编造/);
});

test('已有方案扩写保留原方案优先且 Agent 文件获得行业参考', () => {
  const restored = __industryPromptBuilders.buildRestoredChapterContentMessages({
    chapter, projectOverview: '医院采购', restoredContent: '已验证设备参数', wordControl, industryGuidance: guidance,
  });
  const files = __industryPromptBuilders.buildAgentRestoredChapterContentFiles({
    chapter, projectOverview: '医院采购', restoredContent: '已验证设备参数', wordControl, industryGuidance: guidance,
  });
  assert.match(JSON.stringify(restored), /首要遵从正文底稿/);
  assert.match(JSON.stringify(restored), /行业参考（医疗健康）/);
  assert.match(files.find((file) => file.path === 'chapter-context.md').content, /行业参考（医疗健康）/);
  assert.match(__industryPromptBuilders.buildAgentRestoredChapterContentPrompt(), /行业参考/);
});
