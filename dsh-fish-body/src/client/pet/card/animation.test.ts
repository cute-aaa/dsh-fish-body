/**
 * 渲染实例身份的契约：同一后端换皮肤也必须被视为不同实例。
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { createCardAnimation, rendererIdentityKey, type CardAnimationInput } from './animation.ts';
import { registerRenderer, resetRenderers } from '../render/registry.ts';
import type { Renderer } from '../render/types.ts';

describe('rendererIdentityKey', () => {
  test('renderer 或 model 任一变化都会换 key', () => {
    assert.notEqual(rendererIdentityKey('layered', 'feiyu-05'), rendererIdentityKey('layered', 'feiyu-muyu'));
    assert.notEqual(
      rendererIdentityKey('layered', 'feiyu-05'),
      rendererIdentityKey('live2d', 'DeepSeek/大肥鱼.model3.json'),
    );
  });

  test('缺省值与显式 webm 等价，空 model 是稳定值', () => {
    assert.equal(rendererIdentityKey(undefined, undefined), rendererIdentityKey('webm', ''));
  });
});

describe('createCardAnimation —— 挂载失败', () => {
  test('mount rejection 会把脱敏原因交给卡片，失败不再静默', async () => {
    resetRenderers();
    const failing: Renderer = {
      kind: 'layered',
      mount: async () => {
        throw new Error("manifest 读取失败：'C:\\Users\\I\\private\\skin\\manifest.json'");
      },
      destroy: () => {},
      playAction: () => {},
      setIdle: () => {},
      setEndedHandler: () => {},
      stopLooping: () => {},
      setFrozen: () => null,
      isFrozen: () => false,
      frontElement: () => null,
      progress: () => ({ playbackId: null, anim: '', currentTime: 0, duration: 0, paused: true, buffering: false }),
      ready: false,
    };
    registerRenderer('layered', () => failing);
    const refs: Array<{ current: unknown }> = [];
    const effects: Array<() => void | (() => void)> = [];
    let refCursor = 0;
    const useRef = (<T>(initial: T): { current: T } => {
      const at = refCursor++;
      refs[at] ??= { current: initial };
      return refs[at] as { current: T };
    }) as never;
    const useEffect = ((effect: () => void | (() => void)) => {
      effects.push(effect);
    }) as never;
    const errors: Array<string | null> = [];
    const input = {
      card: {
        animRef: { current: 'idle' },
        facingRef: { current: 'left' },
        state: { anim: 'idle', cuePlayback: null, once: false, seq: 0 },
      },
      cfgRef: { current: { id: 'main', renderer: 'layered', model: 'broken', animations: { idle: ['idle'] } } },
      live: { current: {} },
      workStatusRef: { current: null },
      pendingSquash: { current: false },
      stage: () => ({}),
      report: () => {},
      setCuePlayback: () => {},
      petId: 'main',
      onBubbleAnchor: () => {},
      onMountError: (message: string | null) => errors.push(message),
      mountAttempt: 0,
    } as unknown as CardAnimationInput;
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { innerWidth: 1024 } });
    try {
      const hook = createCardAnimation({ useEffect, useRef });
      hook(input);
      effects[0]?.();
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow, writable: true });
      resetRenderers();
    }
    const visible = errors.find((message) => message !== null) ?? '';
    assert.match(visible, /渲染失败/);
    assert.match(visible, /manifest 读取失败/);
    assert.doesNotMatch(visible, /C:\\Users|private\\skin/);
  });

  test('点击重试会创建全新的渲染实例，不复用已销毁实例', async () => {
    resetRenderers();
    let creates = 0;
    let mounts = 0;
    let destroys = 0;
    const renderer = (): Renderer => {
      const instance = ++creates;
      return {
        kind: 'layered',
        mount: async () => {
          mounts++;
          if (instance === 1) throw new Error('broken manifest');
        },
        destroy: () => {
          destroys++;
        },
        playAction: () => {},
        setIdle: () => {},
        setEndedHandler: () => {},
        stopLooping: () => {},
        setFrozen: () => null,
        isFrozen: () => false,
        frontElement: () => null,
        progress: () => ({ playbackId: null, anim: '', currentTime: 0, duration: 0, paused: true, buffering: false }),
        ready: false,
      };
    };
    registerRenderer('layered', renderer);
    const refs: Array<{ current: unknown }> = [];
    const effects: Array<() => void | (() => void)> = [];
    let refCursor = 0;
    const useRef = (<T>(initial: T): { current: T } => {
      const at = refCursor++;
      refs[at] ??= { current: initial };
      return refs[at] as { current: T };
    }) as never;
    const useEffect = ((effect: () => void | (() => void)) => {
      effects.push(effect);
    }) as never;
    const errors: Array<string | null> = [];
    const input = {
      card: {
        animRef: { current: 'idle' },
        facingRef: { current: 'left' },
        state: { anim: 'idle', cuePlayback: null, once: false, seq: 0 },
      },
      cfgRef: { current: { id: 'main', renderer: 'layered', model: 'broken', animations: { idle: ['idle'] } } },
      live: { current: {} },
      workStatusRef: { current: null },
      pendingSquash: { current: false },
      stage: () => ({}),
      report: () => {},
      setCuePlayback: () => {},
      petId: 'main',
      onBubbleAnchor: () => {},
      onMountError: (message: string | null) => errors.push(message),
      mountAttempt: 0,
    } as unknown as CardAnimationInput;
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { innerWidth: 1024 } });
    try {
      const hook = createCardAnimation({ useEffect, useRef });
      hook(input);
      const cleanupFirst = effects[0]!();
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
      cleanupFirst?.();

      const beforeRetry = effects.length;
      hook({ ...input, mountAttempt: 1 });
      effects[beforeRetry]!();
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));

      assert.equal(creates, 2, '每次重试都必须新建 Renderer');
      assert.equal(mounts, 2, '新实例必须真正执行第二次 mount');
      assert.equal(destroys, 1, '清理只销毁旧的失败实例');
      assert.equal(errors[errors.length - 1], null, '重试成功后应清掉错误态');
    } finally {
      if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow, writable: true });
      resetRenderers();
    }
  });
});
