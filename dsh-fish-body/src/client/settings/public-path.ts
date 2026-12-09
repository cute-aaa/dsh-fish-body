/**
 * 设置页展示层的路径脱敏兜底。
 *
 * 新宿主会下发 `displayPath` / `displayDir`；但旧宿主、旧缓存或第三方来源仍可能只给真实路径。
 * 面向用户的组件统一经这里收口，保证盘符、UNC 服务器名与用户目录不会进入 DOM。
 *
 * @module dsh-fish-body/src/client/settings/public-path
 */

/** 只保留路径末两级；空串保持空串。 */
function opaquePath(path: string): string {
  const raw = path.trim();
  if (raw === '') return '';
  const parts = raw
    .replace(/\\/g, '/')
    .replace(/^[A-Za-z]:/, '')
    .split('/')
    .filter((part) => part !== '' && part !== '.' && part !== '..');
  const tail = parts.slice(-2);
  return tail.length === 0 ? '…' : '…/' + tail.join('/');
}

/**
 * 一个路径的公开表达。
 *
 * @param value - 宿主 display 字段或旧宿主给出的真实路径。
 * @returns 已知别名原样返回；绝对/ UNC 路径只保留末两级。
 */
export function publicPath(value: string): string {
  const raw = value.trim();
  if (raw === '' || raw.startsWith('$')) return raw;
  if (/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(raw)) return opaquePath(raw);
  return raw;
}

/**
 * 对一条错误/诊断文本做最后一道路径脱敏。
 *
 * 已知 `$ALIAS` 不处理；真实盘符、UNC 和 POSIX 绝对路径替换为末两级。URL 不匹配。
 *
 * @param text - 用户可见文案。
 * @returns 不含机器绑定路径的文案。
 */
export function publicText(text: string): string {
  return text
    .replace(/(['"])(\/(?!\/)[^'"\r\n]*?)\1/g, (_all, quote: string, path: string) => {
      return quote + opaquePath(path) + quote;
    })
    .replace(/\b[A-Za-z]:[\\/][^"'<>\r\n，。；;）)]*/g, (match) => opaquePath(match))
    .replace(/\\\\[^\\/\r\n"'<>]+[\\/][^"'<>\r\n，。；;）)]*/g, (match) => opaquePath(match))
    .replace(
      /(^|[\s（(:：=])(\/(?!\/)[^\s"'<>\r\n，。；;）)]+(?:\/[^\s"'<>\r\n，。；;）)]+)+)/g,
      (_all, lead: string, path: string) => lead + opaquePath(path),
    );
}
