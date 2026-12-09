/**
 * 设置页与宿主的 HTTP 契约：读配置、读元信息、读候选模型、写用户层（PUT）、同步（POST）与写种类层。
 * 每个函数都是「总函数」——失败不抛给调用方，而是返回约定好的空值或判别联合，调用方只管分支与文案。
 * 写配置强制显式 `force` 布尔：严格 `=== true` 才拼 `?force=1`，绝不能让事件对象冒充真值绕过损坏预检。
 * @module dsh-fish-body/src/client/settings/config/http
 */
import { ROUTE_PATH } from '../../../shared/constants.ts';
import type { FolderTarget } from '../../../shared/folders.ts';
import type { HotkeyMap } from '../../../shared/hotkeys.ts';
import { screenWritePatch, type ScreenConfig } from '../../../shared/screen-config.ts';
import type { FontConfig, ModelSelection, Pet, PhysicsParams, SfxConfig, Weights } from '../../../shared/types.ts';
import type { ModelCatalogGroup } from '../picker/index.ts';
import type { MergedConfig } from './read.ts';

/** 树里的一个节点（宿主按 `user-layout` 生成，见 `host/routes/config/meta-layout`）。 */
export interface MetaNode {
  /** 稳定键：不翻译也不拼接，只用于取说明（`tree-notes` 的 `fsDesc.<key>`）。 */
  key: string;
  /** 展示用路径（相对数据根；皮肤/池根在根外时是绝对路径）。 */
  rel: string;
  /** 这一行自己的名字（目录名或文件名）。 */
  name: string;
  /** 绝对路径（卸载说明与调试用）。 */
  path: string;
  /** 给用户看的稳定别名路径；旧宿主缺省时回落到 rel。 */
  display?: string;
  kind: 'dir' | 'file' | 'pkg';
  /** 缩进层级：0 = 数据根。 */
  depth: number;
  exists: boolean;
  /** 可打开的目录类别。 */
  open?: FolderTarget;
}

/** Electron 运行时状态（设置页那行「运行时」）。 */
export interface RuntimeStatus {
  dir: string;
  exe: string;
  installed: boolean;
  version?: string;
  /** 目录来源：默认位置还是用户指定的目录。 */
  source?: 'default' | 'custom';
}

/** 一次下载的进度（`/desktop/runtime` 的 `download` 字段）。 */
export interface RuntimeDownload {
  active: boolean;
  doneBytes: number;
  totalBytes: number;
  mirror?: string;
  error?: string;
}

/** 「需要运行时」的提示（弹窗据 `needed` 决定出不出现）。 */
export interface RuntimePromptState {
  needed: boolean;
  reason?: 'missing' | 'deleted' | 'failed';
  since?: number;
}

/** `/desktop/runtime` 的完整快照。 */
export interface RuntimeSnapshot {
  runtime?: RuntimeStatus;
  download?: RuntimeDownload;
  prompt?: RuntimePromptState;
  /** 桌面模式是否正等着运行时。 */
  wanted?: boolean;
}

export interface ConfigMeta {
  /** 数据根（默认 `$DSH_HOME/fish-body`，可被指针文件或环境变量改到别处）。 */
  root: string;
  /** 数据根的 `$DSH_HOME` / `$DATA_ROOT` 别名展示。 */
  rootDisplay?: string;
  /** 目录树（顺序即展示顺序）。 */
  layout: MetaNode[];
  /** 包内只读参考（默认配置与随包素材）。 */
  readonly: MetaNode[];
  /** 用户皮肤目录（可能被 `locations.json` 指到数据根之外）。 */
  skin?: string;
  /** 用户皮肤目录的别名展示。 */
  skinDisplay?: string;
  /** 数据根是怎么选出来的：默认位置 / 指针文件 / 环境变量。 */
  rootSource?: 'default' | 'pointer' | 'env';
  /** 运行时状态：有没有装、装在哪。 */
  runtime?: RuntimeStatus;
  /** 插件本体目录（卸载时「不要手删」的就是它）。 */
  package?: string;
  /** 插件包根的别名展示。 */
  packageDisplay?: string;
  user: string;
  default: string;
  animations: string;
  /** 用户表情包目录（加图不必改包）。 */
  memes?: string;
  /** 内置皮肤池的根（`assets.pool`，默认 `<数据根>/assets/pet`）。 */
  pool?: string;
  /** 待办数据文件（一份用户级数据，不分宠物）。 */
  todos?: string;
  /** 统一日志文件；桌面版没控制台，排障只看它。 */
  logs?: string;
  /** 当前 profile 名（拼卸载命令用）。 */
  profile?: string;
}

/** 保存要提交的全部字段；键名即宿主 `PUT /config` 的字段名。 */
export interface SaveFields {
  pets: readonly Pet[];
  notificationsEnabled: boolean;
  /** 音效总开关。 */
  sfxEnabled: boolean;
  /** 音效常驻预热（默认开）。 */
  sfxKeepAlive: boolean;
  /** 音效总音量系数（0–1）。 */
  sfxVolume: number;
  /** 条目级音效覆盖（事件槽 / 动作音 / hook / 按渲染方式 / 按皮肤）。 */
  sfx: SfxConfig;
  whisperImageEnabled: boolean;
  chatImageEnabled: boolean;
  /** 对话动作联动开关。 */
  chatAnimationEnabled: boolean;
  confineToScreen: boolean;
  trayEnabled: boolean;
  /** 桌宠总开关：false = 桌面不建窗、网页不渲染、定时任务停跑。 */
  petEnabled: boolean;
  /** 全局隐藏 / 暂停的系统级组合键（Electron accelerator 写法）；空串 = 关掉。 */
  hideAllHotkey: string;
  /** 手动播报开关：手动触发的碎碎念与对话回复。 */
  voiceEnabled: boolean;
  /** 语音音色 id（白名单内的四个之一）。 */
  voiceName: string;
  /** 播放音量系数：0–1 的小数，1 = 最大音量，0 = 静音。 */
  voiceVolume: number;
  /** 周期碎碎念要不要念出来。 */
  voiceWhisperEnabled: boolean;
  /** 待办提醒要不要念出来。 */
  voiceTodoEnabled: boolean;
  /** 工作状态播报要不要念出来（任务完成 / 出错 / 等确认时念一句配置台词）。 */
  voiceNotifyEnabled: boolean;
  /** 播报时要不要去掉文本里的表情符号（合成前清洗）。 */
  speakStripEmoji: boolean;
  physics: PhysicsParams;
  whisperModel: ModelSelection;
  chatModel: ModelSelection;
  chatMemoryRounds: number;
  chatImageLimit: number;
  font: FontConfig;
  /** 动作频率权重（main 条目）：三项合计 ≤ 100，随机动作是余量。 */
  animationWeights: Weights;
  /** 九个悬停键（main 条目顶层那一段，见 shared/hotkeys）。 */
  hotkeys: HotkeyMap;
  /** 看屏幕与避让的十三项（保存时摊成十三个平键，键名与配置文件一致）。 */
  screen: ScreenConfig;
}

/** 保存结果：调用方按 `kind` 分支，不再猜 HTTP 细节。 */
export type SaveOutcome =
  | { kind: 'ok'; merged: MergedConfig }
  | { kind: 'corrupt'; userFile: string | null; userFileDisplay: string | null }
  | { kind: 'invalid' }
  | { kind: 'error' };

/**
 * 把表单状态压成请求体。
 *
 * @param fields - 表单当前值。
 * @returns 直接可 `JSON.stringify` 的对象；字段名必须与宿主校验的键一一对应。
 */
export function buildSaveBody(fields: SaveFields): Record<string, unknown> {
  return {
    pets: fields.pets,
    notificationsEnabled: fields.notificationsEnabled,
    sfxEnabled: fields.sfxEnabled,
    sfxKeepAlive: fields.sfxKeepAlive,
    sfxVolume: fields.sfxVolume,
    sfx: fields.sfx,
    whisperImageEnabled: fields.whisperImageEnabled,
    chatImageEnabled: fields.chatImageEnabled,
    chatAnimationEnabled: fields.chatAnimationEnabled,
    confineToScreen: fields.confineToScreen,
    trayEnabled: fields.trayEnabled,
    petEnabled: fields.petEnabled,
    hideAllHotkey: fields.hideAllHotkey,
    voiceEnabled: fields.voiceEnabled,
    voiceName: fields.voiceName,
    voiceVolume: fields.voiceVolume,
    voiceWhisperEnabled: fields.voiceWhisperEnabled,
    voiceTodoEnabled: fields.voiceTodoEnabled,
    voiceNotifyEnabled: fields.voiceNotifyEnabled,
    speakStripEmoji: fields.speakStripEmoji,
    physics: fields.physics,
    whisperModel: fields.whisperModel,
    chatModel: fields.chatModel,
    chatMemoryRounds: fields.chatMemoryRounds,
    chatImageLimit: fields.chatImageLimit,
    font: fields.font,
    animationWeights: fields.animationWeights,
    hotkeys: fields.hotkeys,
    // 看屏幕 / 避让：十三个平键由共享映射展开（键名与配置文件逐字一致）
    ...screenWritePatch(fields.screen),
  };
}

/**
 * 读成品配置。
 *
 * @param signal - 卸载或重试时中断请求。
 * @returns 成品聚合；非 2xx、网络错误或被中断时返回 `null`。
 */
export async function loadConfig(signal?: AbortSignal): Promise<MergedConfig | null> {
  try {
    const response = await fetch(ROUTE_PATH + '/config', signal === undefined ? {} : { signal });
    if (!response.ok) return null;
    const body = (await response.json()) as MergedConfig & { ok?: unknown };
    // 业务失败也是 200：ok:false 不是成品配置，按读不到处理（否则会拿失败体去拍平）
    if (body.ok === false) return null;
    return body;
  } catch {
    return null;
  }
}

/**
 * 读配置文件的路径与存储清单。
 *
 * @returns 元信息；读不到时返回 `null`，调用方据此隐藏「高级配置」与「卸载与存储」两张卡。
 */
export async function loadMeta(): Promise<ConfigMeta | null> {
  try {
    const response = await fetch(ROUTE_PATH + '/config/meta');
    if (!response.ok) return null;
    return (await response.json()) as ConfigMeta;
  } catch {
    return null;
  }
}

/**
 * 读候选模型清单。
 *
 * @returns 服务商分组；响应缺 `providers` 或请求失败时返回 `null`（选择器显示「拉取失败」）。
 */
export async function loadModelCatalog(): Promise<ModelCatalogGroup[] | null> {
  try {
    const response = await fetch(ROUTE_PATH + '/models');
    if (!response.ok) return null;
    const body = (await response.json()) as { providers?: unknown };
    if (!body || !Array.isArray(body.providers)) return null;
    return body.providers as ModelCatalogGroup[];
  } catch {
    return null;
  }
}

/**
 * 全量写用户层配置。
 *
 * @param body - {@link buildSaveBody} 的输出。
 * @param force - 严格 `true` 才允许按白名单重建损坏文件（用户在损坏弹窗里确认过）。
 * @returns 保存结果；409 带出宿主给出的真实写入路径，供弹窗显示。
 */
export async function saveConfig(body: Record<string, unknown>, force: boolean): Promise<SaveOutcome> {
  try {
    const response = await fetch(ROUTE_PATH + '/config' + (force === true ? '?force=1' : ''), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    // 接口统一 200 + 实体：失败看体里的 ok/reason，状态码只兜传输层故障。
    const payload = (await response.json().catch(() => null)) as {
      ok?: unknown;
      reason?: unknown;
      userFile?: unknown;
      userFileDisplay?: unknown;
    } | null;
    if (payload && payload.ok === false) {
      // 损坏预检拦下：白名单重建会把文件里剩下的内容整份丢掉，必须让用户决定。
      if (payload.reason === 'user-config-unparsable') {
        return {
          kind: 'corrupt',
          userFile: typeof payload.userFile === 'string' ? payload.userFile : null,
          userFileDisplay: typeof payload.userFileDisplay === 'string' ? payload.userFileDisplay : null,
        };
      }
      if (payload.reason === 'bad-request' || payload.reason === 'invalid-json') return { kind: 'invalid' };
      return { kind: 'error' };
    }
    if (!response.ok) return { kind: 'error' };
    return { kind: 'ok', merged: payload as MergedConfig };
  } catch {
    return { kind: 'error' };
  }
}

/**
 * 把内置默认配置整份写入用户层（设置页的「同步」）。
 *
 * @returns 写入后的成品聚合；失败返回 `null`。
 */
export async function syncConfig(): Promise<MergedConfig | null> {
  try {
    const response = await fetch(ROUTE_PATH + '/config', { method: 'POST' });
    if (!response.ok) return null;
    return (await response.json()) as MergedConfig;
  } catch {
    return null;
  }
}

/** 写单个种类层的结果；没有「损坏需确认」分支——那条只属于用户主配置。 */
export type PetLayerOutcome =
  | { readonly kind: 'ok'; readonly merged: MergedConfig }
  | { readonly kind: 'invalid'; readonly message: string }
  | { readonly kind: 'error' };

/**
 * 把某个种类的全部实例写回它自己的配置文件。
 *
 * @param entry - 条目名（= 素材根）。
 * @param pets - 该条目的全部实例；漏传一只等于删除它。
 * @returns 写后的成品聚合，或失败分类；`invalid` 带出宿主给的就地文案（如 id 冲突）。
 */
export async function savePetLayer(entry: string, pets: readonly Pet[]): Promise<PetLayerOutcome> {
  try {
    const response = await fetch(ROUTE_PATH + '/pet-config', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ entry, pets }),
    });
    const payload = (await response.json().catch(() => null)) as {
      ok?: unknown;
      reason?: unknown;
      message?: unknown;
    } | null;
    if (payload && payload.ok === false) {
      // 参数类失败就地显示宿主文案（例如 id 与其它种类冲突），其余归为传输或写盘故障。
      if (payload.reason === 'bad-request' || payload.reason === 'unknown-entry') {
        return { kind: 'invalid', message: typeof payload.message === 'string' ? payload.message : '' };
      }
      return { kind: 'error' };
    }
    if (!response.ok) return { kind: 'error' };
    return { kind: 'ok', merged: payload as MergedConfig };
  } catch {
    return { kind: 'error' };
  }
}
