import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createHelperOpenPath, type HelperOpenRequestImpl } from './open-path.ts';

const response = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('createHelperOpenPath', () => {
  test('成功、明确失败、老 Helper 不可用三态分开', async () => {
    const seen: string[] = [];
    const impl: HelperOpenRequestImpl = async (url, body, headers) => {
      seen.push(url + ' ' + body + ' ' + String(headers['x-dsh-pet-open-token']));
      if (url.endsWith('/ok/open-path')) return response(200, { ok: true });
      if (url.endsWith('/bad/open-path')) return response(200, { ok: false, message: '没有图形会话' });
      return response(404, {});
    };
    const open = (base: string) =>
      createHelperOpenPath(
        () => base,
        () => 'secret',
        impl,
      );
    assert.deepEqual(await open('http://127.0.0.1:1/ok')('D:/a'), { kind: 'opened' });
    assert.deepEqual(await open('http://127.0.0.1:1/bad')('D:/a'), { kind: 'failed', message: '没有图形会话' });
    assert.deepEqual(await open('http://127.0.0.1:1/old')('D:/a'), { kind: 'unavailable' });
    assert.match(seen[0] ?? '', /"path":"D:\/a"/);
    assert.match(seen[0] ?? '', /"signature":"/);
    assert.match(seen[0] ?? '', / secret$/);
  });

  test('未知端口 / 空 endpoint 直接不可用，不抛错', async () => {
    const refused: HelperOpenRequestImpl = async () => {
      throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    };
    assert.deepEqual(
      await createHelperOpenPath(
        () => 'http://127.0.0.1:1',
        () => 'secret',
        refused,
      )('D:/a'),
      {
        kind: 'unavailable',
      },
    );
    assert.deepEqual(
      await createHelperOpenPath(
        () => '',
        () => 'secret',
      )('D:/a'),
      { kind: 'unavailable' },
    );
    assert.deepEqual(
      await createHelperOpenPath(
        () => 'http://127.0.0.1:1',
        () => '',
      )('D:/a'),
      {
        kind: 'unavailable',
      },
    );
  });
});
