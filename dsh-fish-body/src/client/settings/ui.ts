/**
 * 设置页共用的小件：字段、卡头、小节、说明行、开关格、改动圆点、折叠卡与画框宽度控件。
 *
 * 说明文字只有两个出口：卡片标题旁的 `?`（整卡语境）与字段标签的悬浮气泡（单字段语境）。
 * 过去每个字段各挂一个问号的做法已废弃——四十个问号把视线切碎，而它们承载的信息大多能从标签本身读出来；
 * 真正会让人踩坑的那几条改由调用方写成常显的 {@link SettingsUiKit.note}。
 * 全部小件只造节点，不含状态；样式规则在 `./css`，文案键在 `./locales`。
 * @module dsh-fish-body/src/client/settings/ui
 */
import type { ChangeEvent, KeyboardEvent } from 'react';
import type * as ReactNS from 'react';
import type { jsx } from 'react/jsx-runtime';
import { SIZE_MAX, SIZE_MIN, SIZE_STEP } from '../../shared/pet-size.ts';
import { NO_DIRTY, type DirtyQuery } from './dirty.ts';
import { needsRestart } from './restart-hint.ts';
import type { H, JsxElement, SettingsRuntime } from './runtime.ts';

/** 输入框与下拉框共用的类名。 */
export const INPUT_CLASS = 'dsh-pet-cfg__inp';

/** 开关的输入。 */
export interface SwitchOptions {
  /** 文案键（`t(label)` 得到文字）。 */
  readonly label: string;
  /** 当前勾选态。 */
  readonly value: boolean;
  /** 是否禁用。 */
  readonly disabled: boolean;
  /** 勾选态变化时回传布尔值（不是事件对象）。 */
  readonly onToggle: (value: boolean) => void;
  /** 悬浮说明正文；缺省按 `<文案键>Hint` 的惯例取，空串表示不挂气泡。 */
  readonly hint?: string;
  /** 这一项自己有未保存的改动：文字后面跟一颗小圆点。 */
  readonly dirty?: boolean;
}

/**
 * 造开关本体：一个透明 checkbox + 一条轨道 + 一个圆点 + 文字。
 *
 * 圆点必须是**真节点**，不能画在 `input::after` 上：`input` 是替换元素，伪元素在部分引擎里
 * 根本不生成——一旦不生成，开关就退化成「只会换色的色条」，点了像没反应。
 * 逻辑控件仍是那个 checkbox（铺在轨道正上方，点轨道即点它）：勾选态、禁用态、键盘与读屏语义
 * 全在它身上；轨道与圆点是 `aria-hidden` 的皮肤，键盘焦点环画在轨道上。
 *
 * @param h - 节点工厂。
 * @param t - 翻译函数。
 * @param options - 文案键、勾选态、禁用态、回调、可选说明与改动标记。
 * @returns 包着 input / 轨道 / 文字的 `<label>`。
 */
export function switchNode(h: H, t: (key: string) => string, options: SwitchOptions): JsxElement {
  const hint = options.hint === undefined ? t(options.label + 'Hint') : options.hint;
  return h('label', {
    ...(hint === '' ? {} : { 'data-tip': hint }),
    children: [
      h('input', {
        key: 'i',
        type: 'checkbox',
        checked: options.value,
        disabled: options.disabled,
        onChange: (e: ChangeEvent<HTMLInputElement>) => options.onToggle(e.target.checked),
      }),
      h('span', {
        key: 'track',
        className: 'dsh-pet-cfg__swTrack',
        'aria-hidden': 'true',
        children: h('span', { key: 'knob', className: 'dsh-pet-cfg__swKnob' }),
      }),
      h('span', { key: 't', className: 'dsh-pet-cfg__swText', children: t(options.label) }),
      options.dirty === true
        ? h('i', {
            key: 'd',
            className: 'dsh-pet-cfg__dot is-inline',
            role: 'img',
            'aria-label': t('unsaved'),
            title: t('unsaved'),
          })
        : null,
    ],
  });
}

/**
 * 数字输入的统一属性：非受控 + 失焦提交。
 *
 * 受控写法（`value={String(n)}` + `Number(e.target.value)`）在删空时必然把空串变成 0，
 * 用户想「删干净再输」时会被打断；这里让空框是合法中间态，失焦才解析并提交。
 * `key` 跟随值变化：外部改了配置就重挂载刷新，编辑期间 state 不动，所以不会打断输入。
 *
 * @param value - 当前生效值。
 * @param onCommit - 提交新值；只有真的变化时才回调。
 * @param extra - 该输入自己的属性（step / min / max / disabled 等）。
 * @returns 可直接摊给 `<input>` 的属性。
 */
export function numberInputProps(
  value: number,
  onCommit: (value: number) => void,
  extra: ReactNS.JSX.IntrinsicElements['input'] = {},
): ReactNS.JSX.IntrinsicElements['input'] {
  return {
    ...extra,
    type: 'number',
    className: INPUT_CLASS,
    defaultValue: String(value),
    key: String(value),
    onBlur: (e: ChangeEvent<HTMLInputElement>) => {
      const text = e.target.value.trim();
      const parsed = Number(text);
      // 空串/脏值 = 放弃这次编辑，把显示回退到生效值。
      const next = text !== '' && Number.isFinite(parsed) ? parsed : value;
      e.target.value = String(next);
      if (next !== value) onCommit(next);
    },
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') e.currentTarget.blur();
    },
  };
}

/** 等宽字体栈（路径与命令展示用），走系统栈以免多拉一份资源。 */
export const MONO_STACK = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Courier New", monospace';

/** 圆点的作用域：一个路径前缀，或一组前缀（同一张卡里几个不连续的路径）。 */
export type DirtyScope = string | readonly string[];

/** 折叠卡的输入：标题行常驻，正文收进裁剪层。 */
export interface FoldCardOptions {
  /** 正文 id，同时是标题按钮的 `aria-controls` 目标。 */
  readonly id: string;
  readonly title: string;
  /** 问号气泡里的说明。 */
  readonly hint: string;
  /** 展开后的若干行；`null` 表示该条不存在，整项跳过。 */
  readonly body: ReadonlyArray<ReturnType<typeof jsx> | null>;
  /** 当前是否展开；开合状态由调用方用 `useState` 持有，钩子顺序才稳定。 */
  readonly open: boolean;
  readonly onToggle: () => void;
  /** 收起时常驻在标题行右侧的一句话结论。 */
  readonly summary?: string;
  /** 摘要是否为失败状态。 */
  readonly summaryFailed?: boolean;
  /** 改动路径前缀（可给一组）：该前缀下有未保存改动就在标题后画点。 */
  readonly scope?: DirtyScope;
  /** 折叠加在分区最外层时的样式修饰（如 `is-stack` 让正文自身成列）。 */
  readonly className?: string;
}

/** 设置页的共用小件；由 {@link makeUiKit} 一次造好，各卡片共享同一套翻译与节点工厂。 */
export interface SettingsUiKit {
  /** 悬浮说明的展开属性：带 `data-tip` 即悬浮出气泡。 */
  tip: (text: string) => Record<string, string>;
  /** 问号说明入口：气泡的圆形触发元素（只用在卡头）。 */
  q: (text: string) => ReturnType<typeof jsx>;
  /** 未保存改动的圆点；自己拼卡头的卡片用它，作用域没改动时返回 `null`。 */
  dot: (scope?: DirtyScope) => ReturnType<typeof jsx> | null;
  /** 卡片头：标题与问号说明；右侧动作（如「打开文件夹」）作为第四个参数追加。 */
  cardHead: (
    title: string,
    hint?: string,
    scope?: DirtyScope,
    actions?: ReturnType<typeof jsx> | null,
  ) => ReturnType<typeof jsx>;
  /** 一个字段：标签（可带悬浮说明）在上、控件在下；给了配置路径就在标签后跟一颗改动圆点。 */
  field: (label: string, control: ReturnType<typeof jsx>, hint?: string, path?: string) => ReturnType<typeof jsx>;
  /** 开关的一格：勾选框、标题与悬浮说明；视觉是开关，语义仍是 checkbox。`path` 用来标「这一项改过」。 */
  toggleCell: (
    label: string,
    value: boolean,
    disabled: boolean,
    onToggle: (value: boolean) => void,
    path?: string,
  ) => ReturnType<typeof jsx>;
  /** 卡片内的小节：标题 + 若干行；与上一小节之间由 CSS 画一条分隔线。 */
  section: (title: string, children: ReadonlyArray<ReturnType<typeof jsx> | null>) => ReturnType<typeof jsx>;
  /** 常显说明行（替代过去挂在每个字段上的问号）。 */
  note: (text: string, tight?: boolean) => ReturnType<typeof jsx>;
  /** 两列同行容器：宽容器并排、窄容器堆叠（容器查询见 `style/cards.ts` 的 `.dsh-pet-cfg__pair`）。 */
  pair: (left: ReturnType<typeof jsx> | null, right: ReturnType<typeof jsx> | null) => ReturnType<typeof jsx>;
  /** 开关组：两列等宽；`muted` 表示整组从属于一个已关闭的父开关。 */
  switchGrid: (cells: ReadonlyArray<ReturnType<typeof jsx> | null>, muted?: boolean) => ReturnType<typeof jsx>;
  /**
   * 折叠卡骨架：标题行常驻且整行可点，正文收进裁剪层。
   *
   * 高度过渡走 `grid-template-rows` 的 0fr→1fr，不猜 max-height——正文多长都能收干净。
   */
  foldCard: (options: FoldCardOptions) => ReturnType<typeof jsx>;
  /**
   * 画框宽度的滑块 + 数字框：范围是 {@link SIZE_MIN}~{@link SIZE_MAX}。
   *
   * 两个控件写同一个值——滑块给手感，数字框给精确输入（`size` 常常不是整十数，只有滑块够不着）。
   * 越界值一律夹回区间：宿主 `/pet-size` 会拒收区间外的数字，不该让用户先存一次才发现。
   *
   * @param value - 当前生效宽度（px）。
   * @param disabled - 保存中或配置未就绪。
   * @param onChange - 提交新值（已夹取、已取整）。
   * @param extra - 数字框自己的附加属性（如 aria-label）。
   */
  sizeControl: (
    value: number,
    disabled: boolean,
    onChange: (value: number) => void,
    extra?: ReactNS.JSX.IntrinsicElements['input'],
  ) => ReturnType<typeof jsx>;
}

/**
 * 造设置页的共用小件。
 *
 * @param rt - 只用到节点工厂 `h` 与翻译 `t`。
 * @param dirty - 未保存改动的查询口；缺省时所有圆点都不渲染（单测与独立渲染零负担）。
 * @returns 各卡片共享的小件集合。
 */
export function makeUiKit(rt: Pick<SettingsRuntime, 'h' | 't'>, dirty: DirtyQuery = NO_DIRTY): SettingsUiKit {
  const { h, t } = rt;

  /**
   * 悬浮说明的展开属性。
   *
   * @param text - 说明正文（已翻译）。
   */
  const tip = (text: string): Record<string, string> => ({ 'data-tip': text });

  /** 问号：气泡的触发元素。用 `<i>` 而不是 `<button>`——它只展示说明，点了不该有行为，也不该进 Tab 顺序。 */
  const q = (text: string): ReturnType<typeof jsx> =>
    h('i', { className: 'dsh-pet-cfg__q', ...tip(text), 'aria-label': text, role: 'img', children: '?' });

  /** 这组前缀里是否至少有一条改动。 */
  const changedUnder = (scope: DirtyScope): boolean =>
    (typeof scope === 'string' ? [scope] : scope).some((prefix) => dirty.has(prefix));

  /** 未保存改动的圆点；`scope` 缺省或没改动时返回 null，调用方直接塞进 children 即可。 */
  const dot = (scope?: DirtyScope): ReturnType<typeof jsx> | null =>
    scope !== undefined && changedUnder(scope)
      ? h('i', {
          className: 'dsh-pet-cfg__dot',
          role: 'img',
          'aria-label': t('unsaved'),
          title: t('unsaved'),
        })
      : null;

  /**
   * 单个控件的改动标记：路径本身或它的子路径有改动。
   *
   * 卡片头那颗点只说「这块改过」，改到哪个开关还得自己找——这一颗钉在改动项自己的标签后面。
   */
  const itemDot = (path?: string): ReturnType<typeof jsx> | null =>
    path !== undefined && dirty.has(path)
      ? h('i', {
          className: 'dsh-pet-cfg__dot is-inline',
          role: 'img',
          'aria-label': t('unsaved'),
          title: t('unsaved'),
        })
      : null;

  /** 这一项自己有没有改动（决定要不要给容器挂 `is-dirty`）。 */
  const itemDirty = (path?: string): boolean => path !== undefined && dirty.has(path);

  /**
   * 「需重启插件后生效」：改动过的、且生效要重建桌面窗口的那几项，标签下方立刻出现一行。
   *
   * 判定用 `./restart-hint` 的路径表，而不是在这里再列一遍字段：那张表是唯一真源，
   * 卡片以后加字段、换排版都不会让提示漏掉。没改动 / 不在表里都返回 `null`，调用方不必分支。
   */
  const restartNote = (path?: string): ReturnType<typeof jsx> | null =>
    path !== undefined && dirty.has(path) && needsRestart(path)
      ? h('p', {
          className: 'dsh-pet-cfg__note is-tight is-restart',
          role: 'note',
          children: t('restartNeededHint'),
        })
      : null;

  return {
    tip,
    q,
    dot,
    cardHead: (title, hint, scope, actions) =>
      h('div', {
        className: 'dsh-pet-cfg__cardHead',
        children: [
          h('span', {
            key: 'heading',
            className: 'dsh-pet-cfg__cardHeading',
            children: [
              h('span', { key: 't', className: 'dsh-pet-cfg__cardTitle', children: title }),
              hint ? q(hint) : null,
              dot(scope),
            ],
          }),
          actions === undefined || actions === null
            ? null
            : h('div', { key: 'a', className: 'dsh-pet-cfg__cardActions', children: actions }),
        ],
      }),
    field: (label, control, hint, path) =>
      h('div', {
        className: 'dsh-pet-cfg__field' + (itemDirty(path) ? ' is-dirty' : ''),
        children: [
          h('span', {
            key: 'l',
            className: 'dsh-pet-cfg__flabel',
            children: [label, itemDot(path)],
            ...(hint === undefined ? {} : tip(hint)),
          }),
          control,
          restartNote(path),
        ],
      }),
    toggleCell: (label, value, disabled, onToggle, path) => {
      // 有重启提示时整格改成竖排：`.dsh-pet-cfg__switch` 平时是一行 flex，塞进第二行文本会跟开关挤在一起。
      const restart = restartNote(path);
      const cell = switchNode(h, t, { dirty: itemDirty(path), disabled, label, onToggle, value });
      return h('div', {
        className:
          'dsh-pet-cfg__switch' + (itemDirty(path) ? ' is-dirty' : '') + (restart === null ? '' : ' is-stacked'),
        children: restart === null ? cell : [cell, restart],
      });
    },
    section: (title, children) =>
      h('div', {
        className: 'dsh-pet-cfg__section',
        children: [h('div', { key: 'h', className: 'dsh-pet-cfg__sectionTitle', children: title }), ...children],
      }),
    note: (text, tight) =>
      h('p', { className: 'dsh-pet-cfg__note' + (tight === true ? ' is-tight' : ''), children: text }),
    pair: (left, right) =>
      h('div', {
        className: 'dsh-pet-cfg__pair',
        children: [left, right],
      }),
    switchGrid: (cells, muted) =>
      h('div', { className: 'dsh-pet-cfg__switchGrid' + (muted === true ? ' is-muted' : ''), children: cells }),
    foldCard: (options) =>
      h('div', {
        className: 'dsh-pet-cfg__card is-fold' + (options.open ? ' is-open' : '') + (options.className ?? ''),
        children: [
          // 整行可点：标题、问号与箭头都在按钮里。问号自己拦掉冒泡，点它只出气泡、不开合。
          h('button', {
            key: 'head',
            type: 'button',
            className: 'dsh-pet-cfg__foldToggle',
            'aria-expanded': options.open,
            'aria-controls': options.id,
            onClick: options.onToggle,
            children: [
              h('span', {
                key: 'heading',
                className: 'dsh-pet-cfg__cardHeading',
                children: [
                  h('span', { key: 't', className: 'dsh-pet-cfg__cardTitle', children: options.title }),
                  dot(options.scope),
                  h('span', {
                    key: 'q',
                    className: 'dsh-pet-cfg__qWrap',
                    onClick: (e: ReactNS.MouseEvent<HTMLSpanElement>) => e.stopPropagation(),
                    children: q(options.hint),
                  }),
                ],
              }),
              options.summary === undefined
                ? null
                : h('span', {
                    key: 'summary',
                    className: 'dsh-pet-cfg__foldSummary' + (options.summaryFailed === true ? ' is-err' : ''),
                    children: options.summary,
                  }),
              // 箭头：展开时转 180°，与下拉的展开指示一致。
              h('i', {
                key: 'c',
                className: 'dsh-pet-cfg__chevron' + (options.open ? ' is-open' : ''),
                'aria-hidden': 'true',
              }),
            ],
          }),
          // 裁剪层承担 overflow，正文内层出高度：收起时 0fr 把 padding 一起裁掉，卡片底不留空缝。
          h('div', {
            key: 'body',
            id: options.id,
            className: 'dsh-pet-cfg__fold',
            'aria-hidden': options.open ? undefined : 'true',
            children: h('div', {
              className: 'dsh-pet-cfg__foldClip',
              children: h('div', { className: 'dsh-pet-cfg__foldBody', children: options.body }),
            }),
          }),
        ],
      }),

    sizeControl: (value, disabled, onChange, extra) => {
      /** 夹回区间并取整：宿主只收区间内的整数像素。 */
      const clamp = (raw: number): number =>
        Number.isFinite(raw) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(raw))) : SIZE_MIN;
      return h('div', {
        className: 'dsh-pet-cfg__sizeRow',
        children: [
          h('input', {
            key: 'range',
            type: 'range',
            className: 'dsh-pet-cfg__range',
            min: String(SIZE_MIN),
            max: String(SIZE_MAX),
            step: String(SIZE_STEP),
            value: String(clamp(value)),
            disabled,
            'aria-label': String(extra?.['aria-label'] ?? ''),
            onChange: (e: ChangeEvent<HTMLInputElement>) => onChange(clamp(Number(e.target.value))),
          }),
          h('input', {
            key: 'num',
            ...numberInputProps(clamp(value), (next) => onChange(clamp(next)), {
              min: String(SIZE_MIN),
              max: String(SIZE_MAX),
              step: String(SIZE_STEP),
              disabled,
              ...extra,
            }),
          }),
        ],
      });
    },
  };
}
