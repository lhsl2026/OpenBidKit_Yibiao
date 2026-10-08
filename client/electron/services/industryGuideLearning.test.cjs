const test = require('node:test');
const assert = require('node:assert/strict');
const { __shouldRecordIndustryGuideOutcome: eligible } = require('./contentGenerationTask.cjs');

const leaves = [{ item: { id: '1', title: '实施方案' } }, { item: { id: '2', title: '验收方案' } }];
const successful = { 1: { status: 'success' }, 2: { status: 'success' } };

test('只从未取消的完整成功正文学习', () => {
  assert.equal(eligible({ finalStatus: 'success', leaves, sections: successful }), true);
  assert.equal(eligible({ finalStatus: 'error', leaves, sections: successful }), false);
  assert.equal(eligible({ finalStatus: 'success', targetItemId: '1', leaves, sections: successful }), false);
  assert.equal(eligible({ finalStatus: 'success', leaves, sections: { ...successful, 2: { status: 'ignored' } } }), false);
  assert.equal(eligible({ finalStatus: 'success', leaves, sections: successful, signal: { aborted: true } }), false);
});
