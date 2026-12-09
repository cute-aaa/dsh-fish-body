import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { applyLive2dRenderOrderCompat } from './live2d-compat.ts';

describe('applyLive2dRenderOrderCompat', () => {
  test('Core 6：顶层 renderOrders 回填给旧加载器', () => {
    const orders = new Int32Array([2, 0, 1]);
    const core = {
      getDrawableRenderOrders: () => undefined,
      getModel: () => ({ renderOrders: orders }),
    };
    assert.equal(applyLive2dRenderOrderCompat(core), true);
    assert.equal(core.getDrawableRenderOrders(), orders);
  });

  test('旧 Core 已能读取或只有 drawables 字段时不重复替换', () => {
    const oldOrders = new Int32Array([0, 1]);
    const old = { getDrawableRenderOrders: () => oldOrders, getModel: () => ({}) };
    assert.equal(applyLive2dRenderOrderCompat(old), false);
    assert.equal(old.getDrawableRenderOrders(), oldOrders);

    const nested = { renderOrders: new Int32Array([1, 0]) };
    const fallback = {
      getDrawableRenderOrders: () => undefined,
      getModel: () => ({ drawables: nested }),
    };
    assert.equal(applyLive2dRenderOrderCompat(fallback), true);
    assert.equal(fallback.getDrawableRenderOrders(), nested.renderOrders);
  });

  test('两端都拿不到顺序时保持原状', () => {
    const core = { getDrawableRenderOrders: () => undefined, getModel: () => ({}) };
    assert.equal(applyLive2dRenderOrderCompat(core), false);
  });

  test('空 typed array 视为缺失：继续查找非空回退，不把空数组写回', () => {
    const core = {
      getDrawableRenderOrders: () => new Int32Array(),
      getModel: () => ({ renderOrders: new Int32Array() }),
    };
    assert.equal(applyLive2dRenderOrderCompat(core), false);
    assert.equal(core.getDrawableRenderOrders().length, 0);
  });
});
