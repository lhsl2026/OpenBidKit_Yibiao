// 行业线索只辅助编写语境；招标要求、评分项和用户确认的目录始终是权威。
const INDUSTRIES = [
  {
    code: 'it_information', name: 'IT/信息化',
    signals: ['软件开发', '系统集成', '信息化', '数据中心', '云计算', '网络安全', '数字平台'],
    guidance: '关注系统架构、接口衔接、数据治理、部署运维和验收方式。',
  },
  {
    code: 'construction', name: '建筑工程',
    signals: ['建筑施工', '施工组织', '市政工程', '土建工程', '桥梁施工', '道路工程', '装饰装修'],
    guidance: '关注施工组织、工序衔接、现场安全、质量控制和工期安排。',
  },
  {
    code: 'medical', name: '医疗健康',
    signals: ['医疗器械', '智慧医院', '临床诊断', '医疗设备', '医院采购', '检验科', '医疗服务'],
    guidance: '关注适用场景、设备或服务配置、安装培训、质量管理和维护响应。',
  },
  {
    code: 'education', name: '教育服务',
    signals: ['智慧校园', '教学设备', '教育信息化', '课程建设', '学校采购', '教师培训', '实验教学'],
    guidance: '关注教学场景、师生使用、培训安排、实施交付和后续支持。',
  },
  {
    code: 'manufacturing', name: '制造业',
    signals: ['智能制造', '生产线', '工业自动化', '设备制造', '制造工艺', '工业生产', '工厂改造'],
    guidance: '关注工艺流程、生产组织、设备配置、检验方法和交付保障。',
  },
  {
    code: 'logistics', name: '物流运输',
    signals: ['物流服务', '仓储配送', '冷链运输', '货运服务', '运输调度', '仓储管理', '配送网络'],
    guidance: '关注运力与仓储配置、调度流程、时效管理、安全保障和异常处置。',
  },
  {
    code: 'consulting', name: '咨询服务',
    signals: ['管理咨询', '审计服务', '法律服务', '咨询项目', '研究咨询', '评估咨询', '可行性研究'],
    guidance: '关注工作方法、团队分工、阶段成果、沟通机制和质量复核。',
  },
];

const GENERAL = {
  code: 'general',
  name: '通用项目',
  guidance: '按项目和评分要求描述实际交付内容、实施方法、质量保障和验收安排。',
};

function rankBidIndustries({ projectOverview = '', technicalRequirements = '' } = {}) {
  const overview = String(projectOverview || '').toLowerCase();
  const requirements = String(technicalRequirements || '').toLowerCase();
  return INDUSTRIES.map((industry) => {
    const matches = industry.signals.filter((signal) => overview.includes(signal) || requirements.includes(signal));
    const score = matches.reduce((total, signal) => total + (overview.includes(signal) ? 2 : 1), 0);
    return { industry, matches: matches.length, score };
  }).sort((left, right) => right.score - left.score);
}

function hasAmbiguousIndustryEvidence(input) {
  const [first, second] = rankBidIndustries(input);
  return Boolean(first?.matches >= 2 && second?.matches >= 2 && first.score - second.score < 2);
}

function inferBidIndustry(input = {}) {
  const ranked = rankBidIndustries(input);
  const first = ranked[0];
  const second = ranked[1];
  if (!first || first.matches < 2 || first.score < 3 || first.score - (second?.score || 0) < 2) {
    return GENERAL;
  }
  return {
    code: first.industry.code,
    name: first.industry.name,
    guidance: first.industry.guidance,
  };
}

function formatBidIndustryGuidance(industry = GENERAL) {
  return `行业参考（${industry.name}）：${industry.guidance}仅在招标文件、技术评分、已确认目录或原方案有依据时使用；不得据此新增章节、资质、参数、承诺或法规要求。`;
}

module.exports = { inferBidIndustry, hasAmbiguousIndustryEvidence, formatBidIndustryGuidance };
