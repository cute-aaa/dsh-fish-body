/** 渲染失败态必须进入 DOM，并提供可点击的重试入口。 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { jsx } from 'react/jsx-runtime';

import { makeCardView, type CardViewProps } from './view.ts';

interface Node {
  tag: string;
  props: Record<string, unknown>;
}

const h = ((tag: unknown, props: Record<string, unknown>) => ({ tag, props })) as unknown as typeof jsx;

/** 把节点树摊平，便于按类名/标签查找。 */
function flatten(value: unknown): Node[] {
  if (value === null || value === undefined || typeof value === 'string') return [];
  if (Array.isArray(value)) return value.flatMap(flatten);
  const node = value as Node;
  return [node, ...flatten(node.props?.children)];
}

function props(patch: Partial<CardViewProps> = {}): CardViewProps {
  return {
    rootRef: { current: null },
    stageRef: { current: null },
    tipRef: { current: null },
    corner: 'bottom-right',
    facing: 'left',
    size: 325,
    marginX: 24,
    marginY: 0,
    fontBubblePx: 18,
    fontTipPx: 12,
    rootStyle: {},
    stageStyle: {},
    hitStyle: {},
    bubble: null,
    renderError: null,
    onRetryRender: () => {},
    tipOn: false,
    name: '鱼',
    onClick: () => {},
    onPointerDown: () => {},
    onPointerMove: () => {},
    onPointerUp: () => {},
    onPointerEnter: () => {},
    onPointerLeave: () => {},
    onContextMenu: () => {},
    ...patch,
  };
}

describe('CardView —— 渲染失败可见态', () => {
  test('正常时不显示错误节点', () => {
    const tree = makeCardView({ h })(props());
    assert.equal(
      flatten(tree).some((node) => String(node.props.className ?? '').includes('dsh-pet-render-error')),
      false,
    );
  });

  test('失败时显示 alert 文案，重试按钮调用重挂入口', () => {
    let retries = 0;
    const tree = makeCardView({ h })(
      props({
        renderError: '渲染失败：模型文件损坏',
        onRetryRender: () => {
          retries += 1;
        },
      }),
    );
    const alert = flatten(tree).find((node) => node.props.role === 'alert');
    assert.ok(alert, '失败必须渲染 role=alert');
    const retry = flatten(alert).find(
      (node) => node.tag === 'button' && String(node.props.className).includes('dsh-pet-render-error__retry'),
    );
    assert.ok(retry, '失败态必须有重试按钮');
    (retry.props.onClick as () => void)();
    assert.equal(retries, 1);
  });
});
