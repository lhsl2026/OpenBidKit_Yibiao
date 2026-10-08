const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { getIndustryGuidesDir } = require('../utils/paths.cjs');
const { inferBidIndustry, hasAmbiguousIndustryEvidence, formatBidIndustryGuidance } = require('./bidIndustryGuidance.cjs');

const STORE_VERSION = 1;
const MAX_SOURCE_CHARS = 6000;
const MAX_SECTION_TITLES = 80;

function uniqueStrings(values, maxCount, maxLength) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map((value) => String(value || '').trim().replace(/\s+/g, ' '))
    .filter((value) => value.length >= 2 && value.length <= maxLength))].slice(0, maxCount);
}

function sourceText({ projectOverview, technicalRequirements }) {
  return `${String(projectOverview || '').slice(0, MAX_SOURCE_CHARS)}\n${String(technicalRequirements || '').slice(0, MAX_SOURCE_CHARS)}`.trim();
}

function sourceHash(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function normalizeProposal(value, source, expectedName) {
  const name = String(expectedName || value?.industry_name || '').trim();
  const terms = uniqueStrings(value?.match_terms, 8, 24).filter((term) => source.includes(term));
  const focus = uniqueStrings(value?.writing_focus, 5, 90);
  const evidence = uniqueStrings(value?.evidence, 3, 90).filter((item) => item.length >= 4 && source.includes(item));
  if (!name || name.length > 30 || /[\r\n<>]/.test(name) || /^(通用|其他|未知)/.test(name)
    || terms.length < 2 || focus.length < 2 || evidence.length < 1) {
    throw new Error('行业指南缺少可核对的行业线索或材料证据');
  }
  return { name, terms, focus, evidence };
}

function guideGuidance(guide) {
  return formatBidIndustryGuidance({
    name: guide.name,
    guidance: `关注${guide.focus.join('、')}。`,
  });
}

function matchCustomGuide(guides, source) {
  const ranked = guides.filter((guide) => guide.id.startsWith('custom-')).map((guide) => ({
    guide,
    score: guide.terms.filter((term) => source.includes(term)).length,
  })).sort((a, b) => b.score - a.score);
  if (!ranked[0] || ranked[0].score < 2 || ranked[0].score === ranked[1]?.score) return null;
  return ranked[0].guide;
}

function createIndustryGuideService({ app, baseDir = app ? getIndustryGuidesDir(app) : '' }) {
  if (!baseDir) throw new Error('行业指南目录未配置');
  const filePath = path.join(baseDir, 'guides.json');
  let pendingWrite = Promise.resolve();

  function readStore() {
    if (!fs.existsSync(filePath)) return { version: STORE_VERSION, guides: [] };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed?.version !== STORE_VERSION || !Array.isArray(parsed.guides)) {
      throw new Error('行业指南文件版本无效');
    }
    return parsed;
  }

  function writeStore(store) {
    fs.mkdirSync(baseDir, { recursive: true });
    const tempPath = path.join(baseDir, `guides-${crypto.randomUUID()}.tmp`);
    try {
      fs.writeFileSync(tempPath, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
      fs.renameSync(tempPath, filePath);
    } finally {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    }
  }

  function enqueueWrite(action) {
    const run = pendingWrite.then(action, action);
    pendingWrite = run.catch(() => {});
    return run;
  }

  function findGuide(store, industry, source) {
    if (industry.code !== 'general') {
      return store.guides.find((guide) => guide.id === industry.code) || null;
    }
    return matchCustomGuide(store.guides, source);
  }

  async function propose({ aiService, source, sectionTitles = [], existingGuide, signal }) {
    const titles = uniqueStrings(sectionTitles, MAX_SECTION_TITLES, 100);
    const proposal = await aiService.collectJsonResponse({
      messages: [
        {
          role: 'system',
          content: `你负责从招标材料中提炼跨项目可复用的行业写作指南。只返回 JSON：{"industry_name":"","match_terms":[],"writing_focus":[],"evidence":[]}。
match_terms 必须是材料中原样出现的 2-8 个行业识别词；writing_focus 写 2-5 条不含项目名称、客户、资质、数字参数或法规断言的通用编写关注点；evidence 给出 1-3 段材料原文，证明行业判断。不得凭空补充外部规范。已成功生成的小节标题仅用于总结可复用的写作结构，不能当作事实证据。`,
        },
        { role: 'user', content: `现有行业：${existingGuide?.name || '待判断'}\n项目材料：\n${source}\n\n已成功生成的小节标题：\n${titles.join('\n') || '无'}` },
      ],
      signal,
      logTitle: '行业指南自我进化',
      progressLabel: '提炼行业指南',
      failureMessage: '行业指南缺少有效材料证据',
      max_retries: 0,
    });
    return normalizeProposal(proposal, source, existingGuide?.name);
  }

  async function resolveGuidance({ projectOverview, technicalRequirements, aiService, signal, createIfMissing = true } = {}) {
    const source = sourceText({ projectOverview, technicalRequirements });
    const industry = inferBidIndustry({ projectOverview, technicalRequirements });
    const fallback = {
      action: industry.code === 'general' ? 'fallback' : 'builtin',
      code: industry.code,
      name: industry.name,
      guideId: null,
      guidance: formatBidIndustryGuidance(industry),
    };
    try {
      if (industry.code === 'general' && hasAmbiguousIndustryEvidence({ projectOverview, technicalRequirements })) return fallback;
      const guide = findGuide(readStore(), industry, source);
      if (guide) return { action: 'reused', code: guide.id, name: guide.name, guideId: guide.id, guidance: guideGuidance(guide) };
      if (!createIfMissing || signal?.aborted || industry.code !== 'general' || source.length < 40 || !aiService?.collectJsonResponse) return fallback;
      const proposal = await propose({ aiService, source, signal });
      if (signal?.aborted) return fallback;
      const id = `custom-${sourceHash(proposal.name).slice(0, 12)}`;
      const result = await enqueueWrite(() => {
        if (signal?.aborted) return null;
        const store = readStore();
        const existing = store.guides.find((item) => item.id === id);
        if (existing) return { guide: existing, action: 'reused' };
        const now = new Date().toISOString();
        const guide = {
          id, name: proposal.name, terms: proposal.terms, focus: proposal.focus,
          evidence: proposal.evidence, source_hashes: [sourceHash(source)],
          revision: 1, created_at: now, updated_at: now,
        };
        store.guides.push(guide);
        writeStore(store);
        return { guide, action: 'created' };
      });
      if (!result) return fallback;
      return { action: result.action, code: id, name: result.guide.name, guideId: id, guidance: guideGuidance(result.guide) };
    } catch {
      return fallback;
    }
  }

  async function recordOutcome({ projectOverview, technicalRequirements, sectionTitles, aiService, signal } = {}) {
    const source = sourceText({ projectOverview, technicalRequirements });
    const titles = uniqueStrings(sectionTitles, MAX_SECTION_TITLES, 100);
    if (signal?.aborted || source.length < 40 || titles.length < 2 || !aiService?.collectJsonResponse) return { updated: false };
    const industry = inferBidIndustry({ projectOverview, technicalRequirements });
    try {
      const store = readStore();
      const existing = findGuide(store, industry, source);
      if (!existing && industry.code === 'general') return { updated: false };
      const id = existing?.id || industry.code;
      const fingerprint = sourceHash(`${source}\n${titles.join('\n')}`);
      if (existing?.source_hashes?.includes(fingerprint)) return { updated: false };
      const proposal = await propose({ aiService, source, sectionTitles: titles, existingGuide: existing || industry, signal });
      if (signal?.aborted) return { updated: false };
      return enqueueWrite(() => {
        if (signal?.aborted) return { updated: false };
        const currentStore = readStore();
        const current = currentStore.guides.find((guide) => guide.id === id);
        if (current?.source_hashes?.includes(fingerprint)) return { updated: false };
        const now = new Date().toISOString();
        const guide = {
          id,
          name: current?.name || industry.name,
          terms: uniqueStrings([...(current?.terms || []), ...proposal.terms], 8, 24),
          focus: proposal.focus,
          evidence: proposal.evidence,
          source_hashes: [...(current?.source_hashes || []), fingerprint].slice(-20),
          revision: (current?.revision || 0) + 1,
          created_at: current?.created_at || now,
          updated_at: now,
        };
        if (current) currentStore.guides[currentStore.guides.indexOf(current)] = guide;
        else currentStore.guides.push(guide);
        writeStore(currentStore);
        return { updated: true, guideId: id, revision: guide.revision };
      });
    } catch {
      return { updated: false };
    }
  }

  return { resolveGuidance, recordOutcome, listGuides: () => readStore().guides };
}

module.exports = { createIndustryGuideService };
