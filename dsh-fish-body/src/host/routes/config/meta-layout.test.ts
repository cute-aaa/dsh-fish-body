/**
 * 目录树同时保留真实路径与别名展示：执行用真路径，界面只认 display。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { userPaths } from '../../user-layout.ts';
import { layoutNodes, readonlyNodes } from './meta-layout.ts';
import { PACKAGE_ROOT } from '../../paths.ts';

describe('目录树路径别名', () => {
  test('数据根节点保留真实 path，display 使用 $DSH_HOME，树深度不变', () => {
    const dshHome = mkdtempSync(join(tmpdir(), 'fish-meta-'));
    try {
      const dataRoot = join(dshHome, 'fish-body');
      const paths = userPaths(dataRoot);
      const aliases = { dshHome, dataRoot, packageRoot: join(dshHome, 'plugins/dsh-fish-body') };
      const nodes = layoutNodes({ paths, aliases });
      const root = nodes.find((node) => node.key === 'root');
      const config = nodes.find((node) => node.key === 'config');
      assert.equal(root?.path, dataRoot);
      assert.equal(root?.rel, 'fish-body/');
      assert.equal(root?.display, '$DSH_HOME/fish-body');
      assert.equal(config?.rel, 'config');
      assert.equal(config?.display, '$DSH_HOME/fish-body/config');
      assert.equal(config?.depth, 1);
    } finally {
      rmSync(dshHome, { recursive: true, force: true });
    }
  });

  test('只读参考使用 $PACKAGE 别名', () => {
    const aliases = {
      dshHome: 'D:/dsh',
      dataRoot: 'D:/dsh/fish-body',
      packageRoot: PACKAGE_ROOT,
    };
    const nodes = readonlyNodes(aliases);
    assert.ok(nodes.every((node) => node.rel === node.path));
    assert.ok(nodes.every((node) => node.display.startsWith('$PACKAGE/')));
  });
});
