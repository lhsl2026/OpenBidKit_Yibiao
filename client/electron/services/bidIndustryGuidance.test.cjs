const test = require('node:test');
const assert = require('node:assert/strict');

const { inferBidIndustry, formatBidIndustryGuidance } = require('./bidIndustryGuidance.cjs');

test('从项目概述中的多个明确线索识别行业', () => {
  const result = inferBidIndustry({
    projectOverview: '某市智慧医院医疗器械采购，含临床诊断设备与院内安装。',
    technicalRequirements: '技术评分关注设备供货和售后。',
  });
  assert.equal(result.code, 'medical');
  assert.equal(result.name, '医疗健康');
  assert.match(result.guidance, /质量管理/);
  assert.match(formatBidIndustryGuidance(result), /仅在招标文件/);
});

test('混合行业证据保持通用，避免强行套模板', () => {
  const result = inferBidIndustry({
    projectOverview: '智慧校园软件开发与教学设备采购，同时包含建筑施工和市政工程。',
  });
  assert.equal(result.code, 'general');
});

test('单个通用词和空材料不能决定行业', () => {
  assert.equal(inferBidIndustry({ projectOverview: '设备工程管理服务。' }).code, 'general');
  assert.equal(inferBidIndustry({}).code, 'general');
});

test('技术评分可辅助项目概述中的行业判断', () => {
  const result = inferBidIndustry({
    projectOverview: '物流服务项目。',
    technicalRequirements: '评分重点为仓储配送和冷链运输。',
  });
  assert.equal(result.code, 'logistics');
});
