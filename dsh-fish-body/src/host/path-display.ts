import { posix, win32 } from 'node:path';

/** 与输入路径风格匹配的 node:path 实现；Windows 盘符/UNC 永远按 win32 解释。 */
type PathApi = typeof win32;

/** 路径别名展开所需的三个根。 */
export interface PathAliasRoots {
  /** `$DSH_HOME`。 */
  readonly dshHome: string;
  /** `$DATA_ROOT`，插件自己的数据根。 */
  readonly dataRoot: string;
  /** `$PACKAGE`，插件包根。 */
  readonly packageRoot: string;
}

/** 一个别名根；顺序决定多个根嵌套时的优先展示。 */
const ALIASES = [
  ['$PACKAGE', 'packageRoot'],
  ['$DSH_HOME', 'dshHome'],
  ['$DATA_ROOT', 'dataRoot'],
] as const;

/** Windows 盘符或 UNC 路径优先按 win32 解释，其余按 POSIX。 */
function pathApiOf(path: string): PathApi {
  return /^(?:[A-Za-z]:[\\/]|\\\\)/.test(path.trim()) ? win32 : posix;
}

/**
 * 按路径自身风格拼接，不跟随宿主平台。
 *
 * @param base - 基准路径。
 * @param parts - 要追加的路径片段。
 * @returns 使用基准路径风格的真实路径字符串。
 */
export function joinPathLike(base: string, ...parts: string[]): string {
  return pathApiOf(base)
    .join(base, ...parts)
    .replace(/\\/g, '/');
}

/**
 * 取路径的卷根并统一成正斜杠小写，用于跨平台比较同盘。
 *
 * @param path - Windows 盘符、UNC 或 POSIX 路径。
 * @returns 例如 `d:/`、`//server/share/` 或 `/`。
 */
export function pathVolumeOf(path: string): string {
  return pathApiOf(path).parse(path).root.replace(/\\/g, '/').toLowerCase();
}

/**
 * 把路径压成不可识别机器的省略形式：只保留末两级。
 *
 * 未知根不能原样返回：设置页会把 `displayPath()` 的输出直接展示给用户，
 * 保留盘符或用户名目录会违反“界面不暴露本机路径”的契约。
 *
 * @param path - 任意路径。
 * @returns `…/末级/文件`；空串仍为空串。
 */
function opaquePath(path: string): string {
  const raw = path.trim();
  if (raw === '') return '';
  const normalized = raw.replace(/\\/g, '/');
  const parts = normalized
    .replace(/^[A-Za-z]:/, '')
    .split('/')
    .filter((part) => part !== '' && part !== '.' && part !== '..');
  const tail = parts.slice(-2);
  return tail.length === 0 ? '…' : '…/' + tail.join('/');
}

/**
 * 把绝对路径压成稳定别名；不在任何已知根内的路径只保留末两级。
 *
 * @param path - 绝对路径。
 * @param roots - 三个别名根。
 * @returns `$ALIAS/...`、根别名本身或 `…/末两级`。
 */
export function displayPath(path: string, roots: PathAliasRoots): string {
  if (path.trim() === '') return '';
  for (const [alias, key] of ALIASES) {
    const root = roots[key];
    const api = pathApiOf(root);
    if (pathApiOf(path) !== api) continue;
    const rel = api.relative(api.resolve(root), api.resolve(path));
    if (rel === '') return alias;
    if (rel === '..' || rel.startsWith('..' + api.sep) || api.isAbsolute(rel)) continue;
    return alias + '/' + rel.split(api.sep).join('/');
  }
  return opaquePath(path);
}

/**
 * 脱敏一段用户可见文本里的路径。
 *
 * 已知路径按别名替换，随后再兜底处理 Windows 盘符、UNC 与 POSIX 绝对路径。
 * 文本里的 URL 不会被当作 POSIX 路径：协议后的 `://` 不在匹配起点。
 *
 * @param text - 原始错误或诊断文案。
 * @param roots - 路径别名根。
 * @param knownPaths - 本次请求里已知的真实路径（优先整体替换，含空格路径也能覆盖）。
 * @returns 不含盘符、用户名目录或外部绝对路径的文案。
 */
export function redactPathText(text: string, roots: PathAliasRoots, knownPaths: readonly string[] = []): string {
  let out = text;
  const paths = [...new Set(knownPaths.filter((path) => path.trim() !== ''))].sort(
    (left, right) => right.length - left.length,
  );
  for (const path of paths) {
    const shown = displayPath(path, roots);
    out = out.split(path).join(shown);
    out = out.split(path.replace(/\\/g, '/')).join(shown);
    out = out.split(path.replace(/\//g, '\\')).join(shown);
  }
  out = out.replace(/(['"])(\/(?!\/)[^'"\r\n]*?)\1/g, (_all, quote: string, path: string) => {
    return quote + opaquePath(path) + quote;
  });
  out = out.replace(/\b[A-Za-z]:[\\/][^"'<>\r\n，。；;）)]*/g, (match) => opaquePath(match));
  out = out.replace(/\\\\[^\\/\r\n"'<>]+[\\/][^"'<>\r\n，。；;）)]*/g, (match) => opaquePath(match));
  out = out.replace(
    /(^|[\s（(:：=])(\/(?!\/)[^\s"'<>\r\n，。；;）)]+(?:\/[^\s"'<>\r\n，。；;）)]+)+)/g,
    (_all, lead: string, path: string) => lead + opaquePath(path),
  );
  return out;
}

/**
 * 展开已知路径别名；未知 `$...` 或普通路径原样返回。
 *
 * @param value - 配置或 UI 提交的路径。
 * @param roots - 三个别名根。
 * @returns 可交给文件系统或子进程的路径。
 */
export function expandDisplayPath(value: string, roots: PathAliasRoots): string {
  const raw = value.trim().replace(/\\/g, '/');
  for (const [alias, key] of ALIASES) {
    if (raw === alias) return roots[key];
    if (!raw.startsWith(alias + '/')) continue;
    const root = roots[key];
    return pathApiOf(root)
      .resolve(root, raw.slice(alias.length + 1))
      .replace(/\\/g, '/');
  }
  return value;
}
