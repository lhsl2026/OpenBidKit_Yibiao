const {resolveSelectedCompany,isAssessmentCompany}=require('./company-match-identity.cjs');
const number = value => Number.isInteger(value) && value >= 0 ? value : null;

function scoreQualification(project, now = Date.now()) {
  const input = project?.input, handoff = input?.handoff, state = input?.companyMatchCard, audit = handoff?.companyMatch;
  const unscored = { score: null, confirmed: 0, pending: 0, gaps: 0, applicable: 0, verdict: 'unscored', label: '待核验，暂不评分', detail: '请选择公司并等待当前档案与资格条款完整同步' };
  const selected = resolveSelectedCompany(state);
  if (!selected || !state?.taskId || state.taskId !== handoff?.task?.taskId || String(state.documentVersion) !== String(handoff?.snapshot?.documentVersion) ||
      audit?.syncStatus !== 'synced' || audit.companyId !== selected.companyId || audit.profileVersion !== selected.profileVersion ||
      (state.selectedCompanyProfileVersion && state.selectedCompanyProfileVersion !== selected.profileVersion)) return unscored;

  const counts = audit.counts ?? {};
  const parts = ['profileEvidenceSatisfied', 'humanConfirmedCurrent', 'humanConfirmedReused', 'pendingReview', 'gaps', 'notApplicable'].map(key => number(counts[key]));
  const total = number(audit.qualificationCount);
  if (total === null || parts.some(value => value === null) || parts.reduce((sum, value) => sum + value, 0) !== total) return unscored;
  const [profile, current, reused, pending, gaps, notApplicable] = parts;
  const confirmed = profile + current + reused, applicable = total - notApplicable;
  if (applicable <= 0) return unscored;
  const base = { score: Math.round(100 * confirmed / applicable), confirmed, pending, gaps, applicable };
  const deadline = Date.parse(input?.deadline);
  if (Number.isFinite(deadline) && Number.isFinite(now) && now > deadline) return { ...base, verdict: 'reject', label: '已过截止时间，不建议投', detail: '资格分仅反映已核验证据，不改变截止时间判断' };
  if (handoff?.status !== 'ready' || handoff?.superseded || (handoff?.latestDocumentVersion && String(handoff.latestDocumentVersion) !== String(handoff.snapshot?.documentVersion)) || handoff?.warnings?.some(warning => warning?.blocked) || !Number.isFinite(deadline)) return { ...base, verdict: 'verify', label: '文件或截止时间待核验，暂不判定可投', detail: '请先完成招标文件与时间复核' };
  const sameCompanyAssessment = isAssessmentCompany(project, selected) ? project.assessment : null;
  if (sameCompanyAssessment?.items?.some(item => item?.status === 'not_satisfied')) return { ...base, verdict: 'reject', label: '资格审查明确不满足，不建议投', detail: '如能补齐材料，须重新核验并生成新判断' };
  if (gaps > 0) return { ...base, verdict: 'gap', label: '资格有明确缺口，暂缓跟进', detail: '先核实能否补齐；确认不可补救后再决定不投' };
  if (sameCompanyAssessment?.decision === 'review' && sameCompanyAssessment.blockers?.length) return { ...base, verdict: 'verify', label: '资格审查仍有待核验项', detail: '先处理原规则审查阻塞，再决定是否投标' };
  if (pending > 0) return { ...base, verdict: 'verify', label: '继续核验，暂不判定可投', detail: '待核验条款不计为已满足' };
  return { ...base, verdict: 'follow', label: '资格角度建议继续跟进', detail: '报价、商务收益与最终投标决定仍需人工确认' };
}

module.exports = { scoreQualification };
