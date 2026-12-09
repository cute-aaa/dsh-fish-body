/**
 * 与 config.jsonc 同构的类型模型：animations / animationWeights / pets 只此一份定义。
 * 运行时（浏览器半侧、桌面 Helper、设置页）直接使用这套结构，不额外造转换后的类型。
 * 纯类型与常量，无 React / DOM 依赖。
 * @module dsh-fish-body/src/shared/types
 */
import type { HotkeyMap } from './hotkeys.ts';
import type { ScreenConfig } from './screen-config.ts';

/** 支持的角落。 */
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** 轴对齐矩形（左上角 + 宽高）：显示器工作区、窗口内容区、可视夹取区共用同一形状。 */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 显示位置：决定宠物在浏览器半侧与桌面中的可见性。 */
export type PetDisplay = 'web' | 'desktop' | 'both' | 'none';

/** 渲染后端：webm（视频）/ layered（分层 PNG canvas）/ live2d（Cubism 模型）。
 *  三种素材互斥（会冲突），由用户在桌宠右键菜单选择常态。 */
export type RendererKind = 'webm' | 'layered' | 'live2d';

/** 按渲染方式覆盖的画框宽度（px）：缺键回落 `pets[].size`。
 *  三种素材的人物占框比例不同（webm 只占中间 37.5%，画布后端铺满整块），
 *  同一只宠物切过去往往要跟着换尺寸，所以尺寸也跟着渲染方式分开记。 */
export type RenderSizes = Partial<Record<RendererKind, number>>;

/** 移动动作：动作名 + 可选覆盖参数（未写字段取 moves.default）。 */
export interface MoveSpec {
  name: string;
  params?: Record<string, number>;
}

/** 移动池。 */
export interface MovesConfig {
  default: Record<string, number>;
  actions: MoveSpec[];
}

/** 随机动作分类（带文字、镜像会颠倒，facing=right 时跳过）。 */
export interface Category {
  id: string;
  weight: number;
  noMirror?: boolean;
  actions: string[];
}

/** 事件档位槽位：单个动画名（固定播放）或候选数组（触发时档内随机抽 1）。 */
export type EventSlot = string | string[];

/** 事件动画：事件名 → 档位槽位数组（数组顺序即档位顺序；不进随机链，只由代码显式触发）。 */
export type Events = Record<string, EventSlot[]>;

/** 一套睡觉动作：入睡 → 循环 → 醒来。
 *  三段各是候选数组（进入该段时随机抽一个）；整套由 animations.sleep 的外层数组随机挑选，
 *  三段必须来自同一套，否则会出现「蹲着入睡、趴着醒来」。 */
export interface SleepSet {
  start: string[];
  loop: string[];
  end: string[];
}

/** 动画权重。 */
export interface Weights {
  idle: number;
  turn: number;
  move: number;
}

/** config.jsonc 的 animations 段。 */
export interface Animations {
  idle: string[];
  turn: string[];
  drag: string[];
  clicks: string[];
  moves: MovesConfig;
  categories: Category[];
  events: Events;
  /** 睡觉动作套（可选）：没写 = 该条目没有睡觉功能，右键菜单不出现「睡觉」。
   *  写了就「整套随机 → 段内随机」取，结构见 {@link SleepSet}。 */
  sleep?: SleepSet[];
  /** 内置玩法「吃白饭」的动画（可选）：键名即玩法 id，值是**恰好 5 个**动画名，
   *  按位置对应：跑向屏幕底部、追饭时的侧身跑、到位后等开饭、吃到碗饭、吃饭团。
   *  不写 = 该条目没有这个玩法；槽位数与顺序是玩法契约（代码按索引取），名字只是素材文件名。 */
  baifan?: string[];
}

/** 一只宠物（与 config.jsonc 的 pets[i] 同形，position 嵌套）。
 *  可选段是渲染期派生或文件宠物专用：条目级字段由合并器在拍平时吹进每只实例，多实例共享；
 *  extra 标记文件宠物（设置页不可编辑、保存时排除，永不出现在持久化配置里）；
 *  assetRoot 是素材根（= 配置文件前缀），多实例共享同一素材目录，所以素材 URL 用它而不是 id。 */
export interface Pet {
  /** 唯一标识（程序定位用：素材、记忆、端点参数都按它；绝不重叠，冲突即配置错误） */
  id: string;
  /** 显示名（可重复）：悬浮提示、AI 人设、命令行定位都用它。
   *  缺失或留空按该宠物 id 处理并告警。 */
  name: string;
  size: number;
  /** 人物占屏宽上限（%，默认 20，不设上限）：按本体占屏换算出画框宽，`size` 仍是画框上限。
   *  100 ≈ 不限制（宽窗口下与按 px 显示一致）；填 150 人物会宽于屏幕，但画框仍被 `size` 夹住。
   *  小于 1 或非数字回落到 20。只作用于浏览器半侧——桌面透明窗始终用 `size`。 */
  sizePercent?: number;
  /** 是否启用余额功能：true = 触发余额动画并显示余额气泡，false = 该宠物完全禁用余额。缺失即配置错误 */
  balanceEnabled: boolean;
  /** 是否启用碎碎念：true = 按 eventsRefreshSec.whisper 周期生成一句话并播碎碎念动画，false = 禁用。
   *  缺失默认 true；碎碎念每次生成都会调用当前对话的模型，本地 LLM 单并发时会顶掉正在跑的任务的 KV cache，
   *  不需要的宠物请显式写 false。display 为 none 的宠物整体跳过：不生成、不调模型。 */
  whisperEnabled: boolean;
  /** 是否启用工作状态联动：true = 监听 DSH 会话事件，按 animations.events.workStatus 切档位动画与气泡。
   *  缺失默认 true。监听不调用模型，无 KV cache 风险。 */
  workStatusEnabled: boolean;
  /** 宠物固定：true = 随机链不抽转向与移动两档（权重按 0 算，份额并入原地小动作），只影响随机链——
   *  右键点播、/anim 接口、事件动画、点击回应与拖拽一律照常。缺失默认 false。 */
  fixedEnabled: boolean;
  /** 鼠标穿透（可选，缺省 false）：true = 桌面端该宠物的透明窗整窗忽略鼠标，点击落到下层应用，
   *  宠物只能看不能摸。**只作用于桌面端**——网页端 overlay 仍可拖拽。开启后该窗的右键菜单随之不可达，
   *  出口是设置页的同一勾选框（或配置文件的这个字段）。 */
  clickThrough?: boolean;
  /** 显示位置（必填）：缺失即配置错误，代码不做兜底 */
  display: PetDisplay;
  position: { corner: Corner; marginX: number; marginY: number };
  /** 渲染后端（可选，缺省 webm）：决定用哪套素材渲染这只宠物。三种互斥，右键切换。 */
  renderer?: RendererKind;
  /** 皮肤/模型选择（可选）：layered 选皮肤 id、live2d 选 `.model3.json` 相对路径（相对 <素材根>-skin/）。
   *  缺省/空串 = 取该素材根下第一个；右键「模型」子菜单切换时写回。 */
  model?: string;
  /** 按渲染方式覆盖的画框宽度（px，可选）：写了就用它，缺键回落 `size`。
   *  右键「大小」子菜单与设置页写回；空对象 = 没有覆盖，不落盘。 */
  sizes?: RenderSizes;
  /** 实例级人设（pets[].whisperPrompt）：碎碎念与对话共用的系统提示词正文。
   *  写了就取代所属条目顶层那一份（替换而非拼接），没写或空串则回落条目——回落发生在宿主半侧，不是错误。
   *  只写正文：名字与时间背景由宿主无条件追加，不要在这里重复写。 */
  whisperPrompt?: string;
  /** 人设角色引用（pets[].personaCharacter，可选）：缺键 = 不引用任何角色（正文由用户手写）；
   *  值 = 角色库（`<数据根>/data/persona-characters/`）里的 id。**只在「应用角色到此宠物」那一刻写**，
   *  之后用户仍可手改 whisperPrompt（此时这个键保留，表示「源自该角色、已被改过」）。
   *  与 whisperPrompt 同级：它是实例字段，没有顶层键，保存走 saveUserConfig 的实例白名单重建。 */
  personaCharacter?: string;
  animations?: Animations;
  /** 音效段（条目级，可被实例覆盖的那一份由合并器吹入）：事件槽/动作音/hook 的显式覆盖。 */
  sfx?: SfxConfig;
  animationWeights?: Weights;
  extra?: boolean;
  assetRoot?: string;
  /** 全局默认：事件刷新周期（秒，事件名 → 间隔；整段替换，缺的键由消费端各自兜底）。
   *  .whisper 按所属条目读（种类可覆盖），.balance 只读 main 条目。 */
  eventsRefreshSec?: Record<string, number>;
  /** 全局默认：拖拽抛掷物理参数（用户写一次即对所有宠物生效，含 pet pack；种类文件顶层写了则用自己那份） */
  physics?: PhysicsParams;
  /** 全局默认：是否锁定在当前屏幕——抛掷与自主漫游都只在当前所在那块屏内活动 */
  confineToScreen?: boolean;
  /** 全局默认：看屏幕与避让（十三个平键在拍平时收成这个嵌套对象，见 shared/screen-config）。
   *  网页端不用它；桌面 Helper 读它决定「这一拍拍不拍屏幕」与「现在该不该躲」。 */
  screen?: ScreenConfig;
  /** 全局：九个悬停键的键位（由 main 条目顶层那一段吹入，改动见 shared/hotkeys）。
   *  缺省 = 出厂键位；两端（网页 / 桌面）都用这一份，因此菜单键帽与实际判定永远一致。 */
  hotkeys?: HotkeyMap;
  /** 条目级：睡觉期间被手动打扰时弹的拒绝台词（非空字符串数组，随机挑一句）。 */
  sleepRefuseTexts?: string[];
  /** 条目级：入睡时弹的台词（播「开始」时随机挑一句）。 */
  sleepStartTexts?: string[];
  /** 条目级：醒来时弹的台词（播「起来」时随机挑一句）。 */
  sleepEndTexts?: string[];
  /** 条目级：工作状态气泡文案（外层索引 = 档位 0..5，内层每档可多句随机抽）。
   *  整字段缺失 = 不弹工作状态文本，只播动画。 */
  workStatusTexts?: string[][];
  /** 全局默认：碎碎念单独指定的服务商 + 模型；provider 与 model 都为空 = 跟随当前对话的模型 */
  whisperModel?: ModelSelection;
  /** 全局默认：对话单独指定的服务商 + 模型，都为空 = 跟随当前对话的模型 */
  chatModel?: ModelSelection;
  /** 全局默认：字体（种类 / 字号 / 是否随宠物大小缩放） */
  font?: FontConfig;
  /** 条目级：表情包清单（名称 → 给模型看的描述），合并器吹进每只实例、多实例共享。
   *  顺序即配置书写顺序，也就是 chatImageLimit 截取「前 N 张」的依据。 */
  memes?: Record<string, string>;
  /** 条目级：对话配图开关。true = 对话生成时把表情包清单交给模型按语境选一张；缺省按关处理。 */
  chatImageEnabled?: boolean;
  /** 条目级：对话动作联动开关。true = 对话时把 categories 下的动作清单交给模型，
   *  由模型在语境贴合时挑一个当场表演；缺省按关处理。 */
  chatAnimationEnabled?: boolean;
  /** 条目级：对话配图张数上限（非负整数，0 = 不限制）。只截「交给模型的清单」，不截碎碎念抽图。 */
  chatImageLimit?: number;
}

/** 一处「服务商 + 模型」选择（config.jsonc 的 whisperModel / chatModel 段）。
 *  provider 与 model 要么都为空（= 跟随当前对话的模型），要么都非空，只填一半是配置错误。 */
export interface ModelSelection {
  /** 服务商路由 id（与 DSH 模型选择器同一命名空间） */
  provider: string;
  /** 该服务商下的模型 id */
  model: string;
}

/** config.jsonc 的 physics 段：拖拽抛掷手感参数（全局，所有宠物共用）。
 *  默认值见 {@link DEFAULT_PHYSICS}，内置配置与代码两侧保持一致。 */
export interface PhysicsParams {
  /** 重力加速度（px/s²）：越大落得越快；0 = 无重力（合法，均匀直线飞行） */
  gravity: number;
  /** 碰壁反弹恢复系数 0~1（1 = 完全弹性，0 = 撞上即停；墙与地共用） */
  restitution: number;
  /** 接触面切向摩擦（/s）：撞墙、落地、撞顶后沿接触面方向的速度衰减率，0 = 四面都像冰面 */
  groundFriction: number;
  /** 顶部是否反弹：false = 顶部无边界，抛掷可飞出屏幕顶部（重力仍会拉回落） */
  ceilingBounce: boolean;
  /** 总力度（拖拽与抛掷的输出增益）：弹簧 K/C、甩抛初速与软上限整体 ×p（1.0 = 现状，必须 > 0） */
  throwPower: number;
  /** 多宠物互相碰撞开关：true（默认）= 飞行中的宠物撞到其它宠物时按动量守恒弹开；false = 互相穿过 */
  petCollision: boolean;
  /** 倾斜控制重力：true（默认）= 手机倾斜方向代替固定向下的重力方向（大小仍由 gravity 决定，竖直时取满值；
   *  gravity 为 0 时倾斜没有可用的量，等同关闭）；false = 重力恒竖直向下。
   *  仅浏览器半侧生效，且传感器只在安全上下文（HTTPS / localhost）可用；缺键按 true。 */
  tiltGravity?: boolean;
  /** 摇一摇抛出：true（默认）= 摇一摇沿甩动方向把宠物甩出去（力度 = 基准 × throwPower），与重力大小无关，
   *  所以 gravity 为 0 时也能用；false = 不读加速度计。同样只在安全上下文可用。缺键按 true。 */
  shakeThrow?: boolean;
  /** 碰撞触觉反馈：true（默认）时撞墙 / 落地 / 撞顶与宠物互撞各震一下。
   *  仅浏览器半侧生效，且要求环境有 Vibration API——iOS 与桌面端没有，静默跳过。
   *  缺省按 true；旧配置里没有这个键也算开。 */
  hapticEnabled?: boolean;
}

/** 字体种类预设 id（font.family 白名单；`candy` 是兼容 id，实际指向 Dymon 手写体）。 */
export type FontFamilyId = 'candy' | 'yahei' | 'youyuan' | 'kaiti' | 'simsun' | 'comic' | 'system';

/** config.jsonc 的 font 段：字体（全局一份，所有宠物共用）。
 *  默认值 = shared/fonts.ts 的 DEFAULT_FONT（candy / 21 / true）。
 *  整段替换（与 physics 同）：写了就整段用自己的，缺的子键不会从内置默认补回来——
 *  手改时必须三个子键写全，否则整段非法 → 告警并取默认。 */
export interface FontConfig {
  /** 字体种类（预设 id）：影响气泡、悬浮提示、对话窗与得分弹窗 */
  family: FontFamilyId;
  /** 字号 px：只影响气泡与悬浮提示（对话窗与得分弹窗的字号不变），提示与气泡内小字按既有比例派生 */
  size: number;
  /** 字号是否随宠物大小等比缩放：true = 按「实际 size / 基准尺寸」缩放（默认）；false = 恒为 size px */
  followPet: boolean;
}

/**
 * 事件槽：固定触发时机，与动画名无关。
 *
 * 拖拽成立时不出声：它与随后的点击（或甩出）间隔常常只有几十毫秒，两条音叠在一起听起来像破音。
 */
export type SfxEventSlot = 'click' | 'throw' | 'floor' | 'wall' | 'ceiling' | 'pet' | 'sleepStart' | 'sleepEnd';

/** 播放面：两端各有一份播放器，`lane` 用来避免双端同时响。 */
export type SfxLane = 'web' | 'desktop';

/** cue 的生效面；缺省 both（与加 lane 之前的行为一致）。 */
export type SfxCueLane = 'both' | SfxLane;

/**
 * 自动匹配到某个文件的来源，供设置页展示与排障。
 *
 * `pool-*` 三个是共享资源池（`<用户根>/skin/`）的三层：资源目录内（文件名级/目录名级）、
 * 该渲染方式的兜底音效、池的全局音效；其余五个是旧布局与包内默认。
 */
export type SfxOrigin =
  | 'pool-skin'
  | 'pool-renderer'
  | 'pool-global'
  | 'skin'
  | 'sound'
  | 'animation'
  | 'user'
  | 'package-default'
  | 'config';

/**
 * 设置页「打开素材文件夹」能打开哪几类目录。
 *
 * 只给类别名，不给路径：宿主按素材根与皮肤算出真实目录，设置页不拼路径。
 * `pool-*` 五个指向共享资源池，其余五个是旧布局与包内默认。
 */
export type SfxFolderTarget =
  | 'sound'
  | 'skin'
  | 'animation'
  | 'user'
  | 'package'
  | 'pool-layered'
  | 'pool-live2d'
  | 'pool-webm'
  | 'pool-sound'
  | 'pool-global-sound';

/** 「建议放这里」：未命中池时告诉用户该把文件放到哪个池目录。 */
export interface SfxSuggestion {
  /** 对应的「打开素材文件夹」类别。 */
  which: SfxFolderTarget;
  /** 建议的相对路径（posix 分隔符，相对用户根，如 `skin/layered/character1/character1-click.wav`）。 */
  relative: string;
  /** 建议位置的绝对路径（设置页「打开文件夹」用它）。 */
  absolute: string;
}

/**
 * 一条音效定义（config.jsonc 的 sfx 段里每个槽位/动画名/hook 的值）。
 *
 * `file` 省略时用宿主索引里自动匹配到的文件；两处都没有就不响。
 * 事件槽的 cue 允许写成数组，含义是「多个变体随机抽一个」；
 * `animations` 下的数组含义是「时间线」，每一项按自己的 `at` 各自起播。
 */
export interface SfxCue {
  /** 音频文件名（相对 /sound 链）；省略 = 自动匹配。 */
  file?: string;
  /** 分项音量 0–1，乘在总音量上；缺省 1。 */
  volume?: number;
  /** 同槽节流窗口毫秒；缺省 click 100 / 碰撞 60 / 其余 80 / 睡眠与 hook 不节流。 */
  throttleMs?: number;
  /** 仅动作音：相对该动画起播的偏移毫秒，缺省 0。 */
  at?: number;
  /** 仅动作音：该动画持续在前台时的重复间隔毫秒；缺省不重复。 */
  everyMs?: number;
  /** 只在哪一端播；缺省按 both 处理。 */
  lane?: SfxCueLane;
  /** false = 关掉该槽（自动匹配到的文件也不播）。 */
  enabled?: boolean;
}

/** 一层显式覆盖：可出现在条目 `sfx`、`renderers[kind]`、`skins[model]` 与皮肤清单里。 */
export interface SfxLayer {
  events?: Partial<Record<SfxEventSlot, SfxCue | readonly SfxCue[]>>;
  animations?: Record<string, SfxCue | readonly SfxCue[]>;
  hooks?: Record<string, SfxCue | readonly SfxCue[]>;
}

/** 条目级 `sfx` 段：在覆盖层之上再加「按渲染方式 / 按皮肤」两层。 */
export interface SfxConfig extends SfxLayer {
  renderers?: Partial<Record<RendererKind, SfxLayer>>;
  skins?: Record<string, SfxLayer>;
}

/** 宿主索引：已按搜索链算好优先级；事件槽恒完整（缺省填内置默认文件名）。 */
export interface SfxIndex {
  /** 槽位 → 文件名；某槽缺键表示该槽不响（内置默认里没有的槽才会缺）。 */
  events: Partial<Record<SfxEventSlot, string>>;
  /** 动画名 → 文件名。 */
  animations: Record<string, string>;
  /** 自定义 hook 名 → 文件名。 */
  hooks: Record<string, string>;
  /** 槽位 → 文件从哪来（排障与设置页标签）。 */
  origin: Partial<Record<SfxEventSlot, SfxOrigin>>;
  /** 槽位 → 实际命中的绝对路径（宿主算好；设置页只展示，不解析路径）。 */
  paths?: Partial<Record<SfxEventSlot, string>>;
  /** 槽位 → 实际命中路径的稳定别名；新增客户端只展示这一份。 */
  displayPaths?: Partial<Record<SfxEventSlot, string>>;
  /** hook 名 → 实际命中的绝对路径。 */
  hookPaths?: Record<string, string>;
  /** hook 名 → 实际命中路径的稳定别名。 */
  hookDisplayPaths?: Record<string, string>;
  /** 槽位 → 未命中池时的「建议放这里」。 */
  suggestions?: Partial<Record<SfxEventSlot, SfxSuggestion>>;
}

/** 生效中的一条 cue：可选值已补齐，`file` 已确定。 */
export interface ResolvedSfxCue {
  /** 音频文件名。 */
  file: string;
  /** 相对总音量的分项音量（0–1）。 */
  volume: number;
  throttleMs: number;
  /** 动作音起播偏移毫秒。 */
  at: number;
  /** 动作音重复间隔；`null` = 不重复。 */
  everyMs: number | null;
  origin: SfxOrigin;
}

/**
 * 共享资源池的配置段（`assets`，只读 main 条目）。
 *
 * 池是「这台机器上的共享素材库」：所有条目共用一份，所以只认 main 那一份配置。
 */
export interface AssetsConfig {
  /** 池根：相对用户根（默认 `skin`）或绝对路径；空串/非法即回落默认。 */
  pool?: string;
  /**
   * 额外的素材根（绝对路径或相对用户根）：**按顺序并入池视图**。
   *
   * 与 `pool` 同一语义层级——都是「这台机器上的共享素材库」，主根写在 `pool`、其余排在这里。
   * 用途是直接接外部皮肤工程（`D:\AI\FishChi\body\skins` 这类），不必把文件搬进数据根。
   * 同 id 资源先到先得：主根优先，然后按本数组顺序。
   */
  resourceDirs?: string[];
}

/**
 * 池里扫出来的一个资源（宿主内部与清单接口共用）。
 *
 * `id` 就是 `pets[].model` 该写的值：layered 是目录名，live2d 是 `.model3.json` 的相对路径。
 */
export interface PoolEntry {
  /** 资源 id（`model` 写什么）。 */
  id: string;
  /** 这种资源属于哪种渲染方式。 */
  renderer: RendererKind;
  /** 来源恒为池（旧皮肤由别处给出 `pack`）。 */
  source: 'pool';
}

/** 模型/皮肤清单的一项：带来源，供设置页标注「池 / pack」。 */
export interface PoolEntryItem {
  /** 皮肤 id 或 `.model3.json` 的相对路径。 */
  id: string;
  /** 这份素材在旧布局（pack）里，还是在池里。 */
  source: 'pack' | 'pool';
}

/** config.jsonc 全集——运行时直接使用。 */
export interface ClientConfig {
  /** 桌宠总开关：false = 全部宠物一起收起（桌面不建窗、网页不渲染、定时任务停跑）。
   *  与每只宠物的 `display` 正交：display 管这只去哪一屏，这一项管所有宠物开不开。缺失默认 true。 */
  petEnabled?: boolean;
  /** 全局隐藏 / 暂停的系统级组合键（Electron accelerator 写法）；空串 = 关掉这条快捷键。 */
  hideAllHotkey?: string;
  /** 系统通知总开关：true = 对话完成 / 生成失败 / 输出截断 / 权限申请 / 用户选择时弹出通知；缺失即配置错误 */
  notificationsEnabled: boolean;
  /** 音效总开关：true = 按 sfx 段（含自动匹配到的文件）出音；false = 全程静音。
   *  内置默认 true。只读 main 条目这一份，pet pack 不单独覆盖。 */
  sfxEnabled: boolean;
  /** 音效常驻预热：true = 开着音效期间用一个听不见的极小音源一直占着音频设备，久不发声之后
   *  的第一下也不会缺音头，且系统混音器里常驻一项「Electron」可整体调音量；false = 设备闲置即释放。
   *  内置默认 true；只有用户显式关掉或字段为 false 才关。 */
  sfxKeepAlive: boolean;
  /** 音效总音量系数（0–1）：乘在每条 cue 自己的 volume 上，与 voiceVolume 分开；内置默认 0.5。 */
  sfxVolume: number;
  /** 音效段（条目级）：事件槽/动作音/hook 的显式覆盖 + 按渲染方式、按皮肤分层。 */
  sfx: SfxConfig;
  /** 桌面模式系统托盘开关：true = 桌面端启动后在通知区域（macOS 为菜单栏）建托盘，列出配置里全部宠物
   *  （含 display 为 web/none 的），勾选即可切回桌面；false = 不建。
   *  缺失默认 true。关掉后「把不在桌面的宠物叫回桌面」在桌面侧没有入口，只能走设置页或网页端右键菜单。 */
  trayEnabled: boolean;
  /** 碎碎念配图开关：true = 每次从表情包池随机抽 1 张连同文本显示（碎碎念无上下文，故随机） */
  whisperImageEnabled: boolean;
  /** 对话配图开关：true = 把表情包清单交模型按语境选 1 张（可不选），false = 纯文本 */
  chatImageEnabled: boolean;
  /** 对话动作联动开关：true = 把 categories 下的动作清单交模型按语境挑一个当场表演，false = 纯文字 */
  chatAnimationEnabled: boolean;
  /** 是否锁定在当前屏幕：true = 宠物只在当前所在那块屏内活动——甩出去只在该屏内弹（屏缝当墙），
   *  自主漫游也只在屏内走；false = 跨屏飞行与跨屏行走。根字段，不属于 physics——它不改手感，只改「被允许去哪」。
   *  条目级，必填，缺失即配置错误。 */
  confineToScreen: boolean;
  pets: Pet[];
  animations: Animations;
  animationWeights: Weights;
  /** 拖拽抛掷物理参数（全局，所有宠物共用；合并器已填默认） */
  physics: PhysicsParams;
  /** 碎碎念用的服务商 + 模型（条目级；两者都为空 = 跟随当前对话的模型） */
  whisperModel: ModelSelection;
  /** 对话用的服务商 + 模型（条目级；两者都为空 = 跟随当前对话的模型） */
  chatModel: ModelSelection;
  /** 事件刷新周期（秒）：事件名 → 间隔；balance = 余额数据刷新与动画触发间隔 */
  eventsRefreshSec: Record<string, number>;
  /** 共享资源池的根（全局，只读 main 条目；缺省 `skin`）。 */
  assets?: AssetsConfig;
}
