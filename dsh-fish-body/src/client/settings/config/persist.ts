/**
 * 设置页的写路径：把表单整包存进用户层，或把内置默认整份写回去（重置设置）。
 *
 * 保存是两层写入：先 PUT /config（main 实例 + 全局字段），再逐个 POST /pet-config（有改动的
 * 种类层）。写完必须立刻把成品交给容器（`petBridge.reload`）并让通知引擎重读——两条都是
 * 「保存即生效」的实现前提。结果归一成判别联合，弹窗与红字由设置页决定。
 * @module dsh-fish-body/src/client/settings/config/persist
 */
import { reloadNotifications } from '../../notify.ts';
import { petBridge } from '../bridge.ts';
import { buildSaveBody, saveConfig, savePetLayer, syncConfig, type SaveFields } from './http.ts';
import type { MergedConfig } from './read.ts';
import type { PackWrite } from './pack-writes.ts';
import { publicPath } from '../public-path.ts';

/** 保存结果；`corrupt` 带出真实写入路径，`partial` 列出没写成功的种类。 */
export type SaveResult =
  | { kind: 'ok' }
  | { kind: 'invalid' }
  | { kind: 'error' }
  | { kind: 'corrupt'; path: string }
  | { kind: 'partial'; failed: readonly string[] };

/**
 * 保存表单。
 *
 * @param fields - 要提交的全部字段（main 实例 + 全局字段）。
 * @param packWrites - 本次有改动的种类层；串行写，main 失败时一条都不写。
 * @param force - 用户在损坏弹窗里确认过才为 `true`。
 * @param fallbackUserFile - 宿主没回写入路径时的兜底（meta 里读到的用户配置路径）。
 * @returns 保存结果；成功或部分成功时已完成容器重载与通知重读。
 */
export async function persistSettings(
  fields: SaveFields,
  packWrites: readonly PackWrite[],
  force: boolean,
  fallbackUserFile: string,
): Promise<SaveResult> {
  const outcome = await saveConfig(buildSaveBody(fields), force);
  if (outcome.kind === 'corrupt') {
    return { kind: 'corrupt', path: outcome.userFileDisplay ?? publicPath(outcome.userFile ?? fallbackUserFile) };
  }
  if (outcome.kind !== 'ok') return { kind: outcome.kind };
  // main 落盘后再逐个写种类层：每条都是整段替换，串行才不会互相覆盖（宿主侧还有一条全局队列）。
  let merged = outcome.merged;
  const failed: string[] = [];
  for (const write of packWrites) {
    const result = await savePetLayer(write.entry, write.pets);
    if (result.kind === 'ok') merged = result.merged;
    else failed.push(write.entry);
  }
  petBridge.reload(merged);
  void reloadNotifications(); // 保存后即时生效，无需刷新。
  return failed.length > 0 ? { kind: 'partial', failed } : { kind: 'ok' };
}

/**
 * 把内置默认配置整份写回用户层（「重置设置」的后端动作）。
 *
 * 与「保存」不同：这一条不经过表单，直接用项目内置的默认配置（含注释）覆盖用户配置，
 * 所以宠物列表、自定义人设与文件里的注释都会回到默认值。调用方必须先让用户确认。
 *
 * @returns 写入后的成品聚合（调用方还要用它刷新表单与基线）；失败返回 `null`。
 */
export async function restoreDefaults(): Promise<MergedConfig | null> {
  const merged = await syncConfig();
  if (merged === null) return null;
  petBridge.reload(merged);
  void reloadNotifications();
  return merged;
}
