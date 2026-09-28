const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { getWorkspaceDir, getGeneratedImagesDir, getImportedImagesDir } = require('../utils/paths.cjs');

function renderOutline(items, depth = 1) {
  return (items || []).map((item) => [
    `${'#'.repeat(Math.min(depth, 6))} ${item.title || '未命名章节'}`,
    String(item.content || '').trim(),
    renderOutline(item.children, depth + 1),
  ].filter(Boolean).join('\n\n')).join('\n\n');
}

function createBidArchiveStore({ app }) {
  const directory = path.join(getWorkspaceDir(app), 'bid-archives');

  function preserveAssets(markdown, id) {
    const targetDir = path.join(getGeneratedImagesDir(app), 'bid-archives', id);
    const copied = new Map();
    try {
      return markdown.replace(/yibiao-asset:\/\/(?:generated-images|imported-images)\/[^\s)"']+/g, (assetUrl) => {
        if (copied.has(assetUrl)) return copied.get(assetUrl);
        const url = new URL(assetUrl);
        const sourceRoot = url.hostname === 'imported-images' ? getImportedImagesDir(app) : getGeneratedImagesDir(app);
        const relativePath = decodeURIComponent(url.pathname.slice(1));
        const sourcePath = path.resolve(sourceRoot, relativePath);
        if (!sourcePath.startsWith(`${path.resolve(sourceRoot)}${path.sep}`) || !fs.existsSync(sourcePath)) {
          throw new Error(`存档图片不存在：${assetUrl}`);
        }
        fs.mkdirSync(targetDir, { recursive: true });
        const fileName = `${copied.size + 1}${path.extname(sourcePath)}`;
        fs.copyFileSync(sourcePath, path.join(targetDir, fileName));
        const archivedUrl = `yibiao-asset://generated-images/bid-archives/${id}/${encodeURIComponent(fileName)}`;
        copied.set(assetUrl, archivedUrl);
        return archivedUrl;
      });
    } catch (error) {
      fs.rmSync(targetDir, { recursive: true, force: true });
      throw error;
    }
  }

  function save(kind, projectName, markdown) {
    if (!markdown.trim()) return null;
    fs.mkdirSync(directory, { recursive: true });
    const id = randomUUID();
    const record = {
      id,
      kind,
      projectName: String(projectName || '未命名项目').trim() || '未命名项目',
      createdAt: new Date().toISOString(),
      markdown: preserveAssets(markdown, id),
    };
    try {
      fs.writeFileSync(path.join(directory, `${record.id}.json`), JSON.stringify(record), { encoding: 'utf8', flag: 'wx' });
    } catch (error) {
      fs.rmSync(path.join(getGeneratedImagesDir(app), 'bid-archives', id), { recursive: true, force: true });
      throw error;
    }
    return record;
  }

  return {
    archiveTechnicalPlan(state) {
      const outline = state?.outlineData?.outline || [];
      if (!outline.length || !outline.some(function hasContent(item) {
        return Boolean(String(item.content || '').trim()) || (item.children || []).some(hasContent);
      })) return null;
      const projectName = state.outlineData.project_name || state.tenderFile?.fileName || '技术标';
      return save('technical', projectName, renderOutline(outline));
    },
    archiveBusinessBid(state) {
      const sections = state?.draft?.sections || [];
      if (!sections.length) return null;
      const markdown = [
        ...sections.map((section) => `# ${section.title || '未命名章节'}\n\n${String(section.content || '').trim()}`),
        state.draft.pendingMarkdown ? `# 待补资料清单\n\n${state.draft.pendingMarkdown}` : '',
      ].filter(Boolean).join('\n\n');
      return save('business', state.projectName || '商务标', markdown);
    },
    list() {
      if (!fs.existsSync(directory)) return [];
      return fs.readdirSync(directory).filter((name) => /^[a-f0-9-]{36}\.json$/i.test(name)).flatMap((name) => {
        try {
          const { id, kind, projectName, createdAt } = JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
          return [{ id, kind, projectName, createdAt }];
        } catch {
          return [];
        }
      }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    get(id) {
      if (!/^[a-f0-9-]{36}$/i.test(String(id))) throw new Error('存档编号无效');
      return JSON.parse(fs.readFileSync(path.join(directory, `${id}.json`), 'utf8'));
    },
  };
}

module.exports = { createBidArchiveStore };
