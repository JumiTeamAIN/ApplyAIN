import assert from 'node:assert/strict';
import test from 'node:test';
import { AiExecutionError, aiErrorResponse, executeWithModelFallback } from '../server/services/modelManager.ts';

test('explicit quota exhaustion stops after one upstream attempt', async () => {
  let calls = 0;
  await assert.rejects(() => executeWithModelFallback({
    taskType:'proactive_discovery',
    requiredCapabilities:['googleSearch'],
    runWithModel: async () => {
      calls++;
      throw Object.assign(new Error('You exceeded your current quota, please check your plan and billing details'), {status:429});
    },
  }), (error: unknown) => error instanceof AiExecutionError && error.quotaExhausted && error.upstreamStatus === 429);
  assert.equal(calls,1);
});
test('quota status survives proxy and other failures avoid intercepted statuses', () => {
  assert.equal(aiErrorResponse(new AiExecutionError(429,true)).status,429);
  assert.equal(aiErrorResponse(new AiExecutionError(429,true)).body.code,'AI_QUOTA_EXHAUSTED');
  for (const status of [401,403,502,503,504]) {
    const response = aiErrorResponse(new AiExecutionError(status));
    assert.equal(response.status,500);
    assert.equal(response.body.upstreamStatus,status);
  }
  assert.equal(aiErrorResponse(new Error('private internal detail')).body.error.includes('private internal detail'),false);
});
