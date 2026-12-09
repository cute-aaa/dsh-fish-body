/**
 * 实际动画文件扫描与配置交集测试。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { animationAssetDirs, availableAnimationNames, listAnimationFiles } from './animation-files.ts';
import { writeInstalled } from './packs/state.ts';

describe('listAnimationFiles', () => {
  test('只收 webm / mov，去掉扩展名并跨目录去重', () => {
    const root = mkdtempSync(join(tmpdir(), 'fish-anim-files-'));
    const first = join(root, 'first');
    const second = join(root, 'second');
    mkdirSync(first);
    mkdirSync(second);
    writeFileSync(join(first, '写代码.webm'), '');
    writeFileSync(join(first, '挥手.MOV'), '');
    writeFileSync(join(first, '说明.txt'), '');
    writeFileSync(join(second, '写代码.webm'), '');
    writeFileSync(join(second, '新动作.webm'), '');
    try {
      assert.deepEqual(
        new Set(listAnimationFiles([first, second, join(root, 'missing')])),
        new Set(['写代码', '挥手', '新动作']),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('目录读取失败按空集合处理', () => {
    assert.deepEqual(listAnimationFiles(['', join(tmpdir(), 'definitely-missing-fish-dir')]), []);
  });

  test('跳过悬空文件链接和目录链接', (t) => {
    const root = mkdtempSync(join(tmpdir(), 'fish-anim-links-'));
    const dir = join(root, 'anim');
    const targetDir = join(root, 'target-dir');
    mkdirSync(dir);
    mkdirSync(targetDir);
    writeFileSync(join(root, 'real.webm'), '');
    try {
      try {
        symlinkSync(join(root, 'missing.webm'), join(dir, 'broken.webm'), 'file');
        symlinkSync(join(root, 'real.webm'), join(dir, 'linked.webm'), 'file');
        symlinkSync(targetDir, join(dir, 'directory.webm'), 'dir');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EPERM') {
          t.skip('当前 Windows 环境没有创建符号链接的权限');
          return;
        }
        throw error;
      }
      assert.deepEqual(listAnimationFiles([dir]), ['linked']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('availableAnimationNames', () => {
  test('保持配置顺序，只留下实际存在项', () => {
    assert.deepEqual(availableAnimationNames(['B', 'A', 'C'], ['A', 'B']), ['B', 'A']);
  });
});

describe('animationAssetDirs', () => {
  test('候选链包含已安装资源包，且半装目录不参与', () => {
    const root = mkdtempSync(join(tmpdir(), 'fish-anim-dirs-'));
    const packs = join(root, 'packs');
    const good = join(packs, 'anims-extra');
    mkdirSync(good, { recursive: true });
    writeInstalled(good, {
      id: 'anims-extra',
      sha256: 'a'.repeat(64),
      bytes: 1,
      files: 1,
      at: '2026-11-27T00:00:00.000Z',
    });
    mkdirSync(join(packs, 'half'), { recursive: true });
    try {
      assert.deepEqual(
        animationAssetDirs({
          extraAnimDir: join(root, 'own'),
          poolDirs: [join(root, 'pool')],
          packsRoot: packs,
          userDirs: [join(root, 'user')],
          packageDirs: [join(root, 'pkg')],
        }),
        [join(root, 'own'), join(root, 'pool'), good, join(root, 'user'), join(root, 'pkg')],
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
