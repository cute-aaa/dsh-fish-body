/**
 * 动作清单路由测试：菜单上界必须来自配置与实际文件的交集。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleMotionRoutes } from './motion.ts';
import type { PetRouteDeps } from './types.ts';

describe('handleMotionRoutes —— GET /animations', () => {
  test('只返回实际存在文件的配置动画，保持配置顺序', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fish-motion-route-'));
    writeFileSync(join(dir, '写代码.webm'), '');
    writeFileSync(join(dir, '入口.webm'), '');
    try {
      const deps = {
        requirePet: () =>
          ({
            ok: true,
            petId: 'main',
            entry: 'main',
            conf: {
              animations: {
                idle: ['入口', '缺文件'],
                clicks: ['写代码'],
              },
            },
            pet: { id: 'main' },
          }) as const,
        petConfigDir: dir,
        poolRoots: () => [],
        packsRoot: join(dir, 'packs'),
        userRootFor: () => dir,
        assetRootFor: () => dir,
      } as unknown as PetRouteDeps;
      const result = await handleMotionRoutes(deps, {
        url: new URL('http://localhost/animations?pet=main'),
        rest: 'animations',
        method: 'GET',
      });
      assert.equal(result?.kind, 'json');
      assert.equal(result?.status, 200);
      assert.deepEqual(result?.obj, { ok: true, petId: 'main', names: ['入口', '写代码'] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('非 GET → 405', async () => {
    const result = await handleMotionRoutes({} as PetRouteDeps, {
      url: new URL('http://localhost/animations?pet=main'),
      rest: 'animations',
      method: 'POST',
    });
    assert.equal(result?.kind, 'json');
    assert.equal(result?.status, 405);
  });
});
