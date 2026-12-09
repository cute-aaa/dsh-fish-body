/**
 * 第三方语音实现的注册表：**多 provider + 回退链**，内置 edge 永远是最后一环。
 *
 * 与余额注册表不同，语音没有「按服务商名匹配」的键——一句话念出来就完事，谁合成的用户并不关心；
 * 所以这里按注册顺序排成一条链：前面的先试，不可用或失败就落到下一环，最后是内置 edge（不会缺席）。
 * 声明式 `fields` 只描述「这实现需要哪些配置项」，设置页据此生成控件（T3.6），本模块不读配置。
 * 注册表**不做取舍**：`billable`（按量计费）标记的实现在这里照常登记，由 `voice/chain.ts` 决定
 * 它能不能进链——会花钱的实现只能被用户显式选中，不能被「可用」自动选中。
 * 模块单例：注册返回 disposer；测试用 {@link resetVoiceProviders} 复位。
 * 只登记、排序与探测可用性，不合成、不缓存。
 * @module dsh-fish-body/src/host/voice/registry
 */
import type { AudioClip } from './audio.ts';

/** 内置实现的名字；缓存键与排障都用它，第三方不能占用。 */
export const BUILTIN_VOICE_ID = 'edge';

/** 声明式配置项的类型：设置页按它选控件。 */
export type VoiceFieldKind = 'text' | 'password' | 'number' | 'select';

/** 一个实现需要的配置项（只描述形状，值由调用方从配置/凭据里取）。 */
export interface VoiceField {
  /** 配置键（写进 `voiceProviderConfig[<providerId>][key]`）。 */
  readonly key: string;
  /** 控件标签。 */
  readonly label: string;
  /** 控件类型；`password` 的值走 DSH credentials，不进普通配置。 */
  readonly kind: VoiceFieldKind;
  /** 是否必填（缺它就不可用）。 */
  readonly required?: boolean;
  /** 输入框占位或选择框缺省提示。 */
  readonly placeholder?: string;
  /** 真正的生效默认值；空输入时可作为初值显示并保存。 */
  readonly defaultValue?: string;
  /** 值是路径：接口回显时用 `$DSH_HOME` 等稳定别名。 */
  readonly isPath?: boolean;
  /** `select` 的候选值。 */
  readonly options?: readonly string[];
  /** 一句说明，设置页显示在控件下方。 */
  readonly description?: string;
  /**
   * `password` 字段在 DSH 凭据库里的引用名（如 `DSH_FISH_BODY_CLOUD_TTS_KEY`）。
   *
   * 声明了就**不**进 `voice-providers.json`：值由凭据库持有，配置里一个字节都不留；
   * 没声明的 `password` 字段按普通文本处理（会有明文落盘的风险，所以新实现一律声明它）。
   */
  readonly credentialRef?: string;
  /**
   * 主引用没值时按序回退的**只读**引用（如复用 DSH 自己的 `DEEPSEEK_API_KEY`）。
   *
   * 只影响「配没配」的判定与合成时取值：保存与清除永远只动 {@link credentialRef}，
   * 否则用户点一次「清除」就会顺手删掉宿主自己的凭据。
   */
  readonly credentialFallbacks?: readonly string[];
}

/** 可用性结论：不可用时给一句人话，直接显示在设置页上。 */
export type VoiceProviderAvailability = { readonly ok: true } | { readonly ok: false; readonly reason: string };

/** 一个实现能念的音色（设置页与右键菜单里可切的选项）。 */
export interface ProviderVoiceInfo {
  /** 音色 id（写进 `voiceProviders.<providerId>.voice`）。 */
  readonly id: string;
  /** 展示名。 */
  readonly name: string;
  /** 补充说明（如音色包的一行描述）。 */
  readonly tag?: string;
  /**
   * 这个音色此刻能不能真的合成（缺权重、缺参考音频时为 false）。
   *
   * 缺省视为可用——老实现没有这个概念。不可用的音色**仍然列出来**（菜单/下拉里置灰），
   * 这样用户能看见「有这些嗓子，只是差一份文件」，而不是整个实现看起来只有半个音色表。
   */
  readonly available?: boolean;
  /** 不可用原因（缺哪份权重/参考音频），直接显示给用户。 */
  readonly reason?: string;
}

/** 第三方语音实现：给一段文本，返回音频字节与格式。 */
export interface VoiceProvider {
  /** 唯一标识；参与缓存键，换实现不会命中旧音频。 */
  readonly id: string;
  /** 展示名。 */
  readonly name: string;
  /** 需要哪些配置项（声明式，设置页据此生成控件）。 */
  readonly fields?: readonly VoiceField[];
  /**
   * 是否按量计费（云端 TTS）。
   *
   * 这类实现**永不进自动回退链**：被「可用」自动选中等于替用户花钱。
   * 只有用户显式开启（`voice-providers.json` 里该实现的付费开关）才作为链首来源，
   * 失败后回落免费链（见 `voice/chain.ts` 的 `voiceChainWithPreferred`）。
   */
  readonly billable?: boolean;
  /**
   * 「按**写入后生效值**，这份配置需不需要密钥」——由实现自己回答，路由不解析裸值。
   *
   * 为什么必须有这个钩子：云端四轴是「预设默认值 + 非空覆盖」，`authStyle`/`protocol` 存成空串
   * 表示「跟随预设」。路由只看裸值会把「预设要求鉴权」误判成「不需要 key」，于是空 key 也能存盘，
   * 到合成时才失败（QUA-19 / D-07 的假成功）。实现不给这个钩子时，路由按裸值兜底判。
   *
   * @param values - 该实现全部普通配置项的生效值（已合并本次 patch）。
   * @returns 需要密钥为 true。
   */
  needsKey?(values: Readonly<Record<string, string>>): boolean;
  /**
   * 「这份配置允许读哪些凭据引用」（主引用在前，其后是只读回退引用）。
   *
   * 缺省 = 每个密钥字段的 `credentialRef` + `credentialFallbacks`。实现可以收窄：
   * 云端只在 `deepseek` 预设下允许复用宿主 key，其它预设读宿主 key 等于把凭据发给第三方。
   *
   * @param values - 该实现全部普通配置项的生效值。
   * @returns 允许的引用名；空数组表示「这项密钥没有可读引用」。
   */
  keyRefs?(values: Readonly<Record<string, string>>): readonly string[];
  /**
   * 「这次 patch 带预设时，先把预设默认值展开进要写的值」（可选）。
   *
   * 存在的理由：`fields` 的说明承诺「选预设会预填四轴」，而只写用户给的键会让界面出现
   * 「说明说预填、字段全空」（QA-19）。展开放在**宿主**侧，客户端因此不必复制一份预设表。
   *
   * 路由的调用时机是「拆完普通项/密钥项之后、鉴权判定之前」：`needsKey` 必须看到展开后的
   * 生效值，否则 `preset=mimo` 会被判成「不需要密钥」（R2 与 D-07 的交点）。
   *
   * 必须是纯函数（不改入参、不读盘、不抛正常路径的错）：路由会把结果按该实现的 `fields`
   * 键白名单再过滤一遍，多写的键不会落盘。
   *
   * @param patch - 本次要写的普通配置项（已通过键白名单与取值形状校验）。
   * @param current - 盘上当前的普通配置项（缺项为空串）。
   * @returns 展开后的新 patch。
   */
  expandPatch?(
    patch: Readonly<Record<string, string>>,
    current: Readonly<Record<string, string>>,
  ): Record<string, string>;
  /**
   * 现在能不能用（服务没起、没配 key、音色没加载…）。
   *
   * 缺省视为可用；必须同步返回——每次合成都会现查一次，异步探测要自己缓存结论。
   * 不可用**不是错误**：链会跳过它落到下一环，用户只会更难听到声音，不会看到失败。
   */
  availability?(): VoiceProviderAvailability;
  /**
   * 能念的音色清单；不声明 = 这个实现没有可切换音色的概念。
   *
   * 同步返回（设置页与 `/voice/voices` 现取）：实现自己缓存扫描结果。
   */
  listVoices?(): readonly ProviderVoiceInfo[];
  /**
   * 当前选中的音色 id；不声明 = 没有「当前音色」这个概念（内置 edge 看请求里的 `voiceName`）。
   *
   * 设置页与右键菜单靠它打勾，避免把「配置里写的」和「正在用的」混成一个概念。
   */
  activeVoice?(): string;
  /**
   * 当前嗓子的指纹，进缓存键；不声明 = 音色不影响缓存（内置 edge 走请求里的 `voiceName`）。
   *
   * 换音色/换权重后指纹必须变，否则同一句话会命中旧嗓子合成的音频，听起来像「切了没生效」。
   */
  cacheTag?(): string;
  /**
   * 立刻重探一次可用性（可选）。
   *
   * 存在的意义：启停脚本刚跑完，缓存结论还停在旧值上——不主动探，设置页要等一轮 20s 的重探
   * 才看到按钮状态翻牌。实现可以不声明（那就只能等下一轮）。
   */
  refresh?(): Promise<boolean>;
  /**
   * 丢掉缓存后重新扫描/探测（可选）。
   *
   * 与 {@link refresh} 的区别：refresh 只重探可用性，扫描结果仍走软过期；导入参考音频、改了目录后
   * 需要「立刻看见新音色」，所以给一个明确的清缓存入口。
   */
  rescan?(): Promise<boolean>;
  /**
   * 最近一次合成失败的原因（可选）。
   *
   * 与 `availability` 分开：可用性只管「连不连得通」，而这一项记的是「通着却念不出来」
   * （参考音频坏了、服务端 stdout 失效导致 `/tts` 400…）。链会一直重试，用户只听到换了嗓子，
   * 所以必须有一处能看见这句话——设置页的接入卡把它当警告显示。
   * 合成成功即清空；同步返回。
   */
  lastError?(): string | undefined;
  /**
   * 扫描诊断（可选）：来源计数、配了但不存在的目录、版本错配、回落说明。
   *
   * 与 `lastError` 分开：这是「清单是怎么来的」，不是「刚才念失败了吗」。
   * 设置页的接入卡按行显示；同步返回，实现自己缓存扫描结果。
   */
  notes?(): readonly string[];
  /**
   * 把一段文本合成为音频。
   *
   * 失败必须抛错——宿主会记日志并落到下一环；自己吞掉会让上层以为成功。
   * 不接收音色：`voiceName` 是内置实现的白名单，第三方的嗓子由它自己决定。
   * MIME 决定缓存扩展名与 `/voice/speak` 的 Content-Type（见 voice/audio.ts）。
   */
  synthesize(input: { readonly text: string; readonly rate: string }): Promise<AudioClip>;
}

/** 注册表里的一环：实现 + 当下可用性（探测后的快照，供排序与排障）。 */
export interface VoiceProviderEntry {
  readonly provider: VoiceProvider;
  readonly available: boolean;
  /** 不可用时的原因；可用时为空。 */
  readonly reason?: string;
}

/** 注册顺序表：Map 保持插入顺序，同 id 重注册就地替换（位置不变，避免链序跳动）。 */
const providers = new Map<string, VoiceProvider>();

/**
 * 注册一个第三方语音实现（同 id 覆盖）。
 *
 * @param def - 实现定义；`id` 不能与内置实现同名（那会让缓存键撞在一起）。
 * @returns 注销函数；只在「当前仍是这一份」时才移除，迟到的注销不会顶掉后来者。
 * @throws {TypeError} 定义非法、`synthesize` 不是函数或 id 与内置同名时。
 */
export function registerVoiceProvider(def: VoiceProvider): () => void {
  if (!def || typeof def !== 'object') throw new TypeError('voice provider 定义必须是对象');
  if (typeof def.id !== 'string' || def.id.length === 0) throw new TypeError('id 必须是非空字符串');
  if (def.id === BUILTIN_VOICE_ID) throw new TypeError('不能与内置实现同名: ' + BUILTIN_VOICE_ID);
  if (typeof def.synthesize !== 'function') throw new TypeError('synthesize 必须是函数');
  if (def.availability !== undefined && typeof def.availability !== 'function') {
    throw new TypeError('availability 必须是函数');
  }

  providers.set(def.id, def);
  return () => {
    if (providers.get(def.id) === def) providers.delete(def.id);
  };
}

/** 探一次可用性；实现没声明 `availability` 一律当可用。 */
function probe(provider: VoiceProvider): VoiceProviderAvailability {
  try {
    return provider.availability?.() ?? { ok: true };
  } catch (error) {
    // 探测自己炸了：当作不可用，别让它把整条链带走
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * 当前注册链（按注册顺序，带可用性快照）。
 *
 * @returns 每一环的实现与可用性；没注册任何实现时为空数组。
 */
export function voiceProviderEntries(): VoiceProviderEntry[] {
  return [...providers.values()].map((provider) => {
    const verdict = probe(provider);
    return verdict.ok ? { provider, available: true } : { provider, available: false, reason: verdict.reason };
  });
}

/**
 * 当前可用的一环（链上第一个可用的）。
 *
 * @returns 可用实现；都不可以用或没注册时返回 `null`，调用方据此落到内置 edge。
 */
export function activeVoiceProvider(): VoiceProvider | null {
  return voiceProviderEntries().find((entry) => entry.available)?.provider ?? null;
}

/**
 * 列出可用实现，用于排障「为什么没走我注册的那个」。
 *
 * @returns `builtin` 恒为内置实现；`external` 是注册顺序的全部第三方 id（含当下不可用的）。
 */
export function listVoiceProviders(): { builtin: string[]; external: string[] } {
  return { builtin: [BUILTIN_VOICE_ID], external: [...providers.keys()] };
}

/** 设置页/排障用的一环状态。 */
export interface VoiceProviderStatus {
  readonly id: string;
  readonly name: string;
  /** 是否内置（edge 恒可用、不可注册、不看 `fields`）。 */
  readonly builtin: boolean;
  readonly available: boolean;
  /** 不可用原因（含「没配必填项」）。 */
  readonly reason?: string;
  /** 最近一次合成失败的原因（服务通着但念不出来）；合成成功即消失。 */
  readonly lastError?: string;
  /** 声明式配置项（内置实现为空数组）。 */
  readonly fields: readonly VoiceField[];
  /** 能念的音色（内置实现为空数组：它的音色走请求里的 `voiceName` 白名单）。 */
  readonly voices: readonly ProviderVoiceInfo[];
  /** 当前选中的音色 id；没有这个概念（内置实现）时为空串。 */
  readonly voice: string;
  /** 扫描诊断（清单是怎么来的、哪些目录不存在、哪些音色缺文件）。 */
  readonly notes?: readonly string[];
}

/**
 * 全部实现的状态（内置 + 第三方），给 `/voice/voices` 与设置页用。
 *
 * @returns 第三方按注册顺序在前，内置 edge 收尾。
 */
export function voiceProviderStatuses(): VoiceProviderStatus[] {
  const external = voiceProviderEntries().map((entry) => {
    const lastError = safelyOptional(() => entry.provider.lastError?.());
    const notes = safelyList(() => entry.provider.notes?.() ?? []);
    return {
      id: entry.provider.id,
      name: entry.provider.name,
      builtin: false,
      available: entry.available,
      ...(entry.reason === undefined ? {} : { reason: entry.reason }),
      ...(lastError === undefined || lastError === '' ? {} : { lastError }),
      fields: entry.provider.fields ?? [],
      // 音色扫描失败（目录没配、磁盘抽风）不该让整条链不可用：空数组就是「暂时列不出音色」
      voices: safely(() => entry.provider.listVoices?.() ?? []),
      voice: safelyText(() => entry.provider.activeVoice?.() ?? ''),
      ...(notes.length === 0 ? {} : { notes }),
    };
  });
  return [
    ...external,
    {
      id: BUILTIN_VOICE_ID,
      name: 'edge 在线语音',
      builtin: true,
      available: true,
      fields: [],
      voices: [],
      voice: '',
    },
  ];
}

/** 取音色清单时的兜底：实现自己抛错只当「列不出来」。 */
function safely(read: () => readonly ProviderVoiceInfo[]): readonly ProviderVoiceInfo[] {
  try {
    return read();
  } catch {
    return [];
  }
}

/** 取「当前音色」时的兜底：实现自己抛错只当「没选」。 */
function safelyText(read: () => string): string {
  try {
    return read();
  } catch {
    return '';
  }
}

/** 取可选文本（最近合成失败原因）时的兜底：实现自己抛错只当「没有」。 */
function safelyOptional(read: () => string | undefined): string | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** 取诊断清单时的兜底：实现自己抛错只当「没有诊断」，坏条目静默丢弃。 */
function safelyList(read: () => readonly string[]): string[] {
  try {
    return read().filter((item) => typeof item === 'string' && item.trim() !== '');
  } catch {
    return [];
  }
}

/**
 * 按 id 取当前注册的实现（路由要拿它做「立刻重探」这类动作）。
 *
 * @param id - 实现 id。
 * @returns 实现本体；没注册时 undefined（内置实现不在这个表里）。
 */
export function voiceProviderOf(id: string): VoiceProvider | undefined {
  return providers.get(id);
}

/**
 * 清空注册，供测试隔离用例。
 * @internal
 */
export function resetVoiceProviders(): void {
  providers.clear();
}
