const { test } = require('node:test');
const assert = require('node:assert/strict');

const { getBidAnalysisTasks, runBidAnalysisTask } = require('./bidAnalysisTask.cjs');

test('a user-selected bid analysis retry gets a fresh bounded bridge attempt identity', async () => {
  const requests = [];
  const completedRequiredTasks = Object.fromEntries(
    getBidAnalysisTasks('key').map((task) => [task.id, {
      id: task.id,
      label: task.label,
      status: 'success',
      content: 'existing result',
    }]),
  );
  const aiService = {
    getConfig: () => ({}),
    chat: async (request) => {
      requests.push(request);
      return '采购清单结果';
    },
  };

  await runBidAnalysisTask({
    aiService,
    workspaceStore: {
      readTenderMarkdown: () => '采购清单：设备一，数量 1 台。',
      loadTechnicalPlan: () => ({
        bidSectionMode: 'single',
        bidAnalysisTasks: completedRequiredTasks,
      }),
    },
    updateTask: () => {},
    checkpointTask: () => {},
    payload: {
      mode: 'custom',
      selected_task_ids: ['procurementList'],
      task_ids: ['procurementList'],
    },
  });

  assert.equal(requests.length, 1);
  assert.match(requests[0].retryAttempt, /^manual-[A-Za-z0-9-]{1,64}$/);
});
