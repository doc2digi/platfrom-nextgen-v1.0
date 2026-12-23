import express from 'express';
import { once } from 'node:events';
import { expect, test } from 'vitest';
import { requestTiming, timeStage } from '../requestTiming';

test('server timings isolate concurrent requests and include failed stages', async () => {
  const app = express();
  app.use(requestTiming);
  app.get('/:stage', async (req, res) => {
    try {
      await timeStage(req.params.stage, async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
        if (req.params.stage === 'failed') throw new Error('failure');
      });
      res.json({ ok: true });
    } catch { res.status(500).json({ ok: false }); }
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address() as { port: number };
    const responses = await Promise.all(['first', 'second', 'failed'].map(stage => fetch(`http://127.0.0.1:${address.port}/${stage}`)));
    for (const [index, response] of responses.entries()) {
      const timings = response.headers.get('server-timing');
      expect(timings).toMatch(/app_total;dur=\d+\.\d/);
      expect(timings).toContain(`${['first', 'second', 'failed'][index]};dur=`);
      for (const other of ['first', 'second', 'failed'].filter((_, i) => i !== index)) expect(timings).not.toContain(`${other};dur=`);
    }
    expect(responses[2].status).toBe(500);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});
