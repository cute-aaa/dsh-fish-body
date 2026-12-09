/**
 * Helper `/open-path` 的协议：成功只看空字符串，失败原因原样回传，老 Helper 回 501。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

type Bridge = {
  startCallback(): { close(cb: () => void): void; closeAllConnections?(): void };
  callbackUrl(): string;
};
type CreateBridge = (deps: Record<string, unknown>) => Bridge;

const createBridge = createRequire(import.meta.url)('../../runtime/electron-helper/main/bridge.js')
  .createBridge as CreateBridge;
const createOpenSystemPath = createRequire(import.meta.url)('../../runtime/electron-helper/main/open-system-path.js')
  .createOpenSystemPath as (deps: {
  platform: NodeJS.Platform;
  shellOpenPath(target: string): Promise<string>;
  spawnImpl?: (
    command: string,
    args: readonly string[],
    options: Readonly<Record<string, unknown>>,
  ) => EventEmitter & { unref?: () => void };
}) => (target: string) => Promise<string>;

async function waitForUrl(bridge: Bridge): Promise<string> {
  for (let i = 0; i < 200; i += 1) {
    if (bridge.callbackUrl() !== '') return bridge.callbackUrl();
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('bridge callback server 没起来');
}

async function withBridge(deps: Record<string, unknown>, run: (url: string) => Promise<void>): Promise<void> {
  const bridge = createBridge({
    isBridge: true,
    prefix: 'p:',
    origin: 'http://127.0.0.1:1',
    token: '',
    openToken: 'open-secret',
    ...deps,
  });
  const server = bridge.startCallback();
  try {
    const url = (await waitForUrl(bridge)).replace(/\/respond$/, '/open-path');
    await run(url);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe('bridge POST /open-path', () => {
  test('空字符串是成功，非空字符串是失败原因', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fish-open-path-'));
    const seen: string[] = [];
    let failure = '';
    try {
      await withBridge(
        {
          openPath: async (path: string) => {
            seen.push(path);
            return failure;
          },
        },
        async (url) => {
          const signed = (path: string) =>
            JSON.stringify({
              path,
              signature: createHmac('sha256', 'open-secret').update(path, 'utf8').digest('base64url'),
            });
          const ok = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dsh-pet-open-token': 'open-secret' },
            body: signed(dir),
          });
          assert.deepEqual(await ok.json(), { ok: true });

          failure = 'No application is associated with the specified file';
          const failed = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dsh-pet-open-token': 'open-secret' },
            body: signed(dir),
          });
          assert.deepEqual(await failed.json(), {
            ok: false,
            reason: 'failed',
            message: 'No application is associated with the specified file',
          });
        },
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    assert.deepEqual(seen, [dir, dir]);
  });

  test('未注入能力回 501，坏 JSON 回 400', async () => {
    await withBridge({}, async (url) => {
      const unsupported = await fetch(url, { method: 'POST', body: JSON.stringify({ path: 'D:/x' }) });
      assert.equal(unsupported.status, 501);
    });
    await withBridge({ openPath: async () => '' }, async (url) => {
      const bad = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-dsh-pet-open-token': 'open-secret' },
        body: '{bad',
      });
      assert.equal(bad.status, 400);
    });
  });

  test('密钥/Content-Type/路径/签名逐层拒绝', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fish-open-path-deny-'));
    const dir = join(root, 'ok');
    const { mkdirSync } = await import('node:fs');
    mkdirSync(dir);
    try {
      await withBridge({ openPath: async () => '' }, async (url) => {
        const signedBody = (path: string) =>
          JSON.stringify({
            path,
            signature: createHmac('sha256', 'open-secret').update(path, 'utf8').digest('base64url'),
          });
        const noToken = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: signedBody(dir),
        });
        assert.equal(noToken.status, 403);

        const text = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'text/plain', 'x-dsh-pet-open-token': 'open-secret' },
          body: signedBody(dir),
        });
        assert.equal(text.status, 415);

        const relative = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-pet-open-token': 'open-secret' },
          body: signedBody('relative/path'),
        });
        assert.equal(relative.status, 400);

        const forged = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-pet-open-token': 'open-secret' },
          body: JSON.stringify({ path: dir, signature: 'forged' }),
        });
        assert.equal(forged.status, 403);
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('超过 8 KiB 的请求回 413，且绝不调用系统打开能力', async () => {
    let opened = 0;
    await withBridge(
      {
        openPath: async () => {
          opened += 1;
          return '';
        },
      },
      async (url) => {
        const oversized = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsh-pet-open-token': 'open-secret' },
          body: JSON.stringify({ path: 'x'.repeat(9 * 1024), signature: 'forged' }),
        });
        assert.equal(oversized.status, 413);
        assert.equal(opened, 0);
      },
    );
  });
});

describe('Helper 打开目录', () => {
  test('Windows 直接拉起 explorer.exe，不使用会假报成功的 shell.openPath', async () => {
    const calls: unknown[] = [];
    const child = Object.assign(new EventEmitter(), {
      unrefCalled: false,
      unref() {
        this.unrefCalled = true;
      },
    });
    const open = createOpenSystemPath({
      platform: 'win32',
      shellOpenPath: async () => {
        throw new Error('不应调用');
      },
      spawnImpl: (command, args, options) => {
        calls.push({ command, args, options });
        queueMicrotask(() => child.emit('spawn'));
        return child;
      },
    });
    assert.equal(await open('G:\\data\\fish-body'), '');
    assert.deepEqual(calls, [
      {
        command: 'explorer.exe',
        args: ['G:\\data\\fish-body'],
        options: { detached: true, stdio: 'ignore', windowsHide: false },
      },
    ]);
    assert.equal(child.unrefCalled, true);
  });

  test('Windows 拉起失败返回原因；其它平台继续使用 shell.openPath', async () => {
    const failedChild = new EventEmitter();
    const failed = createOpenSystemPath({
      platform: 'win32',
      shellOpenPath: async () => '',
      spawnImpl: () => {
        queueMicrotask(() => failedChild.emit('error', new Error('explorer unavailable')));
        return failedChild;
      },
    });
    assert.equal(await failed('G:\\data\\fish-body'), 'explorer unavailable');

    const seen: string[] = [];
    const nonWindows = createOpenSystemPath({
      platform: 'darwin',
      shellOpenPath: async (target) => {
        seen.push(target);
        return '';
      },
    });
    assert.equal(await nonWindows('/tmp/fish-body'), '');
    assert.deepEqual(seen, ['/tmp/fish-body']);
  });
});
