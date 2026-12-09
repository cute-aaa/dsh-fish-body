/**
 * 桌面 Helper 的渲染后端失败必须落到可见错误条，不能只剩透明舞台。
 * 用最小 DOM/共享层替身直接执行经典脚本，不开 Electron。
 */
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const globals = globalThis as unknown as Record<string, unknown>;
const saved = new Map<string, unknown>();
for (const key of ['PetSprite', 'window', 'document', 'errorEl', 'S', 'BASE']) saved.set(key, globals[key]);

/** 最小节点：只为 mountBackend 的建节点与错误条操作服务。 */
function element() {
  const classes = new Set<string>();
  return {
    className: '',
    style: {},
    textContent: '',
    children: [] as unknown[],
    classList: {
      add: (name: string) => classes.add(name),
      remove: (name: string) => classes.delete(name),
      contains: (name: string) => classes.has(name),
    },
    appendChild(child: unknown) {
      this.children.push(child);
      return child;
    },
  };
}

const errorEl = element();
const spriteProto = (() => {
  globals.PetSprite = function PetSprite() {};
  globals.window = { __dshPetDebug: {} };
  globals.document = { createElement: () => element() };
  globals.errorEl = errorEl;
  globals.BASE = 'http://127.0.0.1:1/dsh-pet-7340';
  globals.S = {
    resolveLayeredManifest: async () => null,
    layeredManifestPaths: () => [],
    LAYERED_MANIFEST_PATHS: [],
  };
  require('../../runtime/electron-helper/sprite/backend.js');
  return (globals.PetSprite as { prototype: Record<string, unknown> }).prototype;
})();

after(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete globals[key];
    else globals[key] = value;
  }
});

describe('桌面渲染后端失败', () => {
  test('mountBackend rejection 显示可见原因，不只留空舞台', async () => {
    const sprite = {
      renderer: 'layered',
      assetRoot: 'main',
      pet: { id: 'main', model: 'broken' },
      backend: null as unknown,
    };
    const stage = element();
    (spriteProto.mountBackend as (this: unknown, stage: unknown) => void).call(sprite, stage);
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(errorEl.classList.contains('visible'), true);
    assert.match(errorEl.textContent, /渲染失败/);
    assert.match(errorEl.textContent, /皮肤清单取不到/);
  });

  test('挂载错误里的机器路径只保留末两级', async () => {
    (globals.S as { resolveLayeredManifest: () => Promise<unknown> }).resolveLayeredManifest = async () => {
      throw new Error('ENOENT G:\\Projnew\\ai\\dsh-fish-body\\skin\\main\\skin.json');
    };
    const sprite = {
      renderer: 'layered',
      assetRoot: 'main',
      pet: { id: 'main', model: 'broken' },
      backend: null as unknown,
    };
    (spriteProto.mountBackend as (this: unknown, stage: unknown) => void).call(sprite, element());
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(errorEl.textContent, /…\/main\/skin.json/);
    assert.doesNotMatch(errorEl.textContent, /G:\\Projnew\\ai/);
  });
});
