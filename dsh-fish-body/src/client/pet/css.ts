/**
 * 宠物页面的内联样式与注入：只有伪类、过渡、指针手势与光标这类行内 style 表达不了的东西。
 * 菜单与悬浮提示的样式与桌面端共用同一份（`shared/menu`、`shared/tooltip`），不在这里抄第二份。
 * 注入按 `data-plugin-css` 去重：同一页面重复挂载不会长第二份样式。
 * @module dsh-fish-body/src/client/pet/css
 */
import { ROUTE_PATH } from '../../shared/constants.ts';
import { MENU_CSS } from '../../shared/menu.ts';
import { TIP_BASE_CSS, TOOLTIP_CSS } from '../../shared/tooltip.ts';

/** 宠物页面样式表。 */
const PET_CSS = [
  '.dsh-pet-root{position:fixed;z-index:40;pointer-events:none;user-select:none}',
  '.dsh-pet-root[data-corner="bottom-right"]{right:var(--dsh-pet-mx,24px);bottom:var(--dsh-pet-my,0)}',
  '.dsh-pet-root[data-corner="bottom-left"]{left:var(--dsh-pet-mx,24px);bottom:var(--dsh-pet-my,0)}',
  '.dsh-pet-root[data-corner="top-right"]{right:var(--dsh-pet-mx,24px);top:var(--dsh-pet-my,0)}',
  '.dsh-pet-root[data-corner="top-left"]{left:var(--dsh-pet-mx,24px);top:var(--dsh-pet-my,0)}',
  '.dsh-pet-stage{position:relative;width:var(--dsh-pet-size,462px);height:calc(var(--dsh-pet-size,462px)*9/16);pointer-events:none}',
  // 与桌面 helper 同一条修正，滤镜定义见 ensureAlphaFilter。
  // **换台用 visibility，不能用 opacity**（与 helper 同一口径）：
  // ① 两段半透明叠着合成时 alpha 掉到 0.75（1−(1−0.5)²），换动画会暗一下；
  // ② 更要命的是带 `filter` 的视频层只要 opacity 一变，Chromium 会整组滤镜重做，
  //    整整一帧什么都画不出来——就是用户说的「切动作闪一下空白」（CDP 逐帧录屏实测）。
  // visibility 变化不触发滤镜重做，一帧都不掉；换台本身仍要等新段出画后同一帧进行
  // （见 animation/animation.ts 的 handoff）。
  '.dsh-pet-video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;visibility:hidden;transform-origin:center;filter:url(#dsh-pet-alpha-fix)}',
  '.dsh-pet-video.is-front{visibility:visible}',
  // 渲染失败不能只留透明舞台：固定贴在舞台中央，文字与重试按钮都可交互。
  '.dsh-pet-render-error{position:absolute;left:50%;top:50%;z-index:2;display:flex;align-items:center;gap:8px;max-width:min(360px,90%);padding:8px 10px;border:1px solid var(--pet-error-border,#d33);border-radius:8px;background:var(--pet-error-bg,rgba(255,255,255,.97));box-shadow:var(--pet-error-shadow,0 6px 20px rgba(0,0,0,.18));pointer-events:auto;transform:translate(-50%,-50%)}',
  '.dsh-pet-render-error__message{min-width:0;color:var(--pet-error-text,#c22);font-size:var(--dsh-pet-font-tip,12px);line-height:1.45;overflow-wrap:anywhere}',
  '.dsh-pet-render-error__retry{flex:none;min-height:24px;padding:0 8px;border:1px solid var(--pet-error-button-border,rgba(0,0,0,.2));border-radius:6px;background:transparent;color:var(--pet-error-button-text,#222);font:inherit;font-size:var(--dsh-pet-font-tip,12px);cursor:pointer}',
  '.dsh-pet-render-error__retry:focus-visible{outline:none;box-shadow:var(--pet-focus-ring,0 0 0 2px #4a7dff)}',
  // 触屏拖拽必需：缺 touch-action:none 时浏览器会把手势判成滚动并触发 pointercancel；
  // 两条 -webkit-* 抑制长按选中与 iOS 长按系统菜单。
  `.dsh-pet-hit{position:absolute;pointer-events:auto;cursor:url("${ROUTE_PATH}/pic/cursor-grab.png") 16 16, grab;z-index:1;touch-action:none;-webkit-user-select:none;-webkit-touch-callout:none}`,
  `.dsh-pet-hit.dragging{cursor:url("${ROUTE_PATH}/pic/cursor-grabbing.png") 16 16, grabbing}`,
  // 统一右键菜单样式，与桌面注入同一份。
  MENU_CSS,
  // 悬浮提示样式，与桌面注入同一份（基类放定位与显隐，本类放宠物侧的外观）。
  TIP_BASE_CSS,
  TOOLTIP_CSS,
].join('\n');

/** 注入去重用的标记值，写在 `<style>` 的 `data-plugin-css` 上。 */
const cssTag = 'dsh-pet/style.css';

/** alpha 修正滤镜的 id，CSS 与注入的 SVG 共用。 */
const ALPHA_FIX_ID = 'dsh-pet-alpha-fix';

/**
 * 注入 alpha 修正滤镜：素材「透明」背景实测恒为 alpha 1/255，扣掉一档归零，
 * 宠物本体只降一档（≤1/255，不可见）；同一页面只注入一次。
 */
function ensureAlphaFilter(): void {
  if (document.querySelector('svg[data-dsh-pet-alpha-fix]') !== null) return;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('data-dsh-pet-alpha-fix', '');
  // 滤镜定义必须留在文档里（filter:url(#…) 按同文档 id 解析）；绝对定位让它不参与宿主的行内流。
  svg.style.position = 'absolute';
  const defs = document.createElementNS(NS, 'defs');
  const filter = document.createElementNS(NS, 'filter');
  filter.id = ALPHA_FIX_ID;
  const transfer = document.createElementNS(NS, 'feComponentTransfer');
  const func = document.createElementNS(NS, 'feFuncA');
  func.setAttribute('type', 'linear');
  func.setAttribute('slope', '1');
  func.setAttribute('intercept', '-0.0039215686');
  transfer.appendChild(func);
  filter.appendChild(transfer);
  defs.appendChild(filter);
  svg.appendChild(defs);
  document.body.appendChild(svg);
}

/** 注入宠物页面样式，每页只注入一次；没有 document 时静默返回。 */
export function injectPetCss(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector('style[data-plugin-css="' + cssTag + '"]') !== null) return;
  const tag = document.createElement('style');
  tag.dataset.plugin = 'dsh-pet';
  tag.dataset.pluginCss = cssTag;
  tag.textContent = PET_CSS;
  document.head.appendChild(tag);
  ensureAlphaFilter();
}
