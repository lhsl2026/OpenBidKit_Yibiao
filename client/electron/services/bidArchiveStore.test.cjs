const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createBidArchiveStore } = require('./bidArchiveStore.cjs');

test('starting another bid can retain two finished technical plans with the same project name', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bid-archives-'));
  try {
    const store = createBidArchiveStore({ app: { getPath: () => root } });
    const state = (content) => ({
      outlineData: { project_name: '测试项目', outline: [{ title: '实施方案', content, children: [] }] },
    });
    const first = store.archiveTechnicalPlan(state('第一版正文'));
    const second = store.archiveTechnicalPlan(state('第二版正文'));

    assert.notEqual(first.id, second.id);
    assert.equal(store.list().length, 2);
    assert.match(store.get(first.id).markdown, /第一版正文/);
    assert.doesNotMatch(store.get(first.id).markdown, /第二版正文/);
    assert.match(store.get(second.id).markdown, /第二版正文/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('business bid archive keeps generated sections and pending items for later review', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bid-archives-'));
  try {
    const store = createBidArchiveStore({ app: { getPath: () => root } });
    const saved = store.archiveBusinessBid({
      projectName: '商务项目',
      draft: { sections: [{ title: '资格证明', content: '证书内容' }], pendingMarkdown: '- 待补授权书' },
    });
    assert.equal(saved.kind, 'business');
    assert.match(store.get(saved.id).markdown, /证书内容/);
    assert.match(store.get(saved.id).markdown, /待补授权书/);
    assert.equal(store.archiveBusinessBid({ projectName: '空项目', draft: null }), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('archived image remains available after the active project image is removed', () => {
  const temporaryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bid-archives-'));
  const root = path.join(temporaryDir, '中文工作区');
  fs.mkdirSync(root);
  try {
    const image = path.join(root, 'workspace', 'generated-images', 'technical-plan', 'illustrations', '图.png');
    fs.mkdirSync(path.dirname(image), { recursive: true });
    fs.writeFileSync(image, 'saved image');
    const store = createBidArchiveStore({ app: { getPath: () => root } });
    const saved = store.archiveTechnicalPlan({
      outlineData: { project_name: '含图项目', outline: [{ title: '方案', content: '![图](yibiao-asset://generated-images/technical-plan/illustrations/%E5%9B%BE.png)' }] },
    });
    fs.rmSync(image);
    const archivedUrl = store.get(saved.id).markdown.match(/yibiao-asset:\/\/generated-images\/bid-archives\/[^)]+/)[0];
    const archivedPath = path.join(root, 'workspace', 'generated-images', decodeURIComponent(new URL(archivedUrl).pathname.slice(1)));
    assert.equal(fs.readFileSync(archivedPath, 'utf8'), 'saved image');
  } finally {
    fs.rmSync(temporaryDir, { recursive: true, force: true });
  }
});
