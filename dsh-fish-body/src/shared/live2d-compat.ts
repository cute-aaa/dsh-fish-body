/** Cubism Core 6 的模型对象：渲染顺序从 drawables 移到了顶层。 */
interface Live2dRenderOrderModel {
  readonly renderOrders?: ArrayLike<number>;
  readonly drawables?: { readonly renderOrders?: ArrayLike<number> };
}

/** 加载器使用的 CubismModel 兼容面。 */
interface Live2dRenderOrderCoreModel {
  getDrawableRenderOrders?: () => unknown;
  getModel?: () => Live2dRenderOrderModel;
}

/** 有非零长度的 render order 才算可用；空 typed array 仍会让绘制链拿不到序号。 */
function hasRenderOrders(value: unknown): value is ArrayLike<number> {
  return (
    value !== undefined &&
    value !== null &&
    typeof (value as { length?: unknown }).length === 'number' &&
    (value as ArrayLike<number>).length > 0
  );
}

/**
 * 补 Cubism Core 6 的渲染顺序字段迁移。
 *
 * `pixi-live2d-display@0.4` 仍读 `drawables.renderOrders`，Core 6 只在模型顶层给
 * `renderOrders`。不补这一层，首次绘制会在 `doDrawModel` 里读到 undefined。
 *
 * @param coreModel - 已加载模型的 CubismModel 包装。
 * @returns 是否真的替换了读取函数。
 */
export function applyLive2dRenderOrderCompat(coreModel: Live2dRenderOrderCoreModel): boolean {
  if (typeof coreModel.getDrawableRenderOrders !== 'function' || typeof coreModel.getModel !== 'function') return false;
  let current: unknown;
  try {
    current = coreModel.getDrawableRenderOrders();
  } catch {
    return false;
  }
  if (hasRenderOrders(current)) return false;
  const model = coreModel.getModel();
  const orders = model.renderOrders ?? model.drawables?.renderOrders;
  if (!hasRenderOrders(orders)) return false;
  coreModel.getDrawableRenderOrders = () => orders;
  return true;
}
