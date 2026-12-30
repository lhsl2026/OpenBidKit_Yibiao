function resolveSelectedCompany(state) {
  const companies = Array.isArray(state?.companies)
    ? state.companies.filter(company => company?.enabled !== false && company.companyId && company.companyName && company.profileVersion)
    : [];
  return companies.find(company => company.companyId === state.selectedCompanyId)
    ?? (state?.selectedCompanyId == null && companies.length === 1 ? companies[0] : null);
}

function isAssessmentCompany(project, company) {
  if (!company || !project?.companyId) return false;
  if (project.companyId === company.companyId) return true;
  const audit = project.input?.handoff?.companyMatch;
  return project.companyId === company.companyName && audit?.syncStatus === 'synced'
    && audit.companyId === company.companyId && audit.companyName === company.companyName
    && audit.profileVersion === company.profileVersion;
}

function isCurrentPersonnelScore(score, handoff, state, company) {
  return Boolean(score && company && score.taskId === handoff?.task?.taskId
    && state?.taskId === handoff?.task?.taskId && score.reportId && score.reportId === handoff?.snapshot?.reportId
    && score.companyId === company.companyId && score.profileVersion === company.profileVersion
    && String(score.documentVersion) === String(handoff?.snapshot?.documentVersion)
    && String(state.documentVersion) === String(handoff?.snapshot?.documentVersion));
}

function personnelScoreFailure(error) {
  if (error?.status === 401 || error?.status === 403) return { code: 'unauthorized' };
  if (error?.status === 404) return { code: 'not_ready' };
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return { code: 'timeout' };
  return { code: 'unavailable' };
}

module.exports = { resolveSelectedCompany, isAssessmentCompany, isCurrentPersonnelScore, personnelScoreFailure };
