import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { startJobs } from '@server/job/schedule';
import availabilitySync from '@server/lib/availabilitySync';
import * as retryModule from '@server/lib/retryFailedRequests';
import { radarrScanner } from '@server/lib/scanners/radarr';

describe('startJobs', () => {
  it('runs the Radarr scan, the failed-request retry, then the availability sync, a minute after boot', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    const calls: string[] = [];
    t.mock.method(radarrScanner, 'run', async () => {
      calls.push('scan');
    });
    t.mock.method(retryModule, 'default', async () => {
      calls.push('retry');
    });
    t.mock.method(availabilitySync, 'run', async () => {
      calls.push('sync');
    });

    startJobs();
    t.mock.timers.tick(59 * 1000);
    await new Promise(setImmediate);
    assert.deepEqual(calls, []);

    t.mock.timers.tick(1000);
    // Let each job's promise settle before the next one starts
    for (let i = 0; i < 5; i++) {
      await new Promise(setImmediate);
    }
    assert.deepEqual(calls, ['scan', 'retry', 'sync']);
  });
});
