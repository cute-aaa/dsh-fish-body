/**
 * 宿主侧的原生打开路径客户端：把设置页的目录交给桌面 Helper 的 `POST /open-path`。
 *
 * 老 Helper 的 404/501 映射为 `unavailable`，允许调用方回退旧平台命令；Helper 明确给出的失败
 * 保留原因，不能伪装成成功。这里不设超时：该调用是即时系统操作，不是等待用户输入。
 */
import { createHmac } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { normalizeCallbackBase } from './dialog.ts';

/** 一次原生打开请求的传输实现；测试可替换对端。 */
export type HelperOpenRequestImpl = (
  url: string,
  body: string,
  headers: Readonly<Record<string, string>>,
) => Promise<Response>;

/** 原生打开的三态。 */
export type NativeOpenOutcome =
  | { readonly kind: 'opened' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'unavailable' };

/** 原生打开能力。 */
export type NativeOpener = (path: string) => Promise<NativeOpenOutcome>;

/** 生产传输：每请求一条新连接，不设响应超时。 */
const defaultRequest: HelperOpenRequestImpl = (url, body, authHeaders) =>
  new Promise<Response>((resolve, reject) => {
    const data = Buffer.from(body, 'utf8');
    const req = httpRequest(
      new URL(url),
      {
        method: 'POST',
        agent: false,
        headers: {
          'content-type': 'application/json',
          'content-length': String(data.byteLength),
          ...authHeaders,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () =>
          resolve(new Response(Buffer.concat(chunks).toString('utf8'), { status: res.statusCode ?? 0 })),
        );
      },
    );
    req.on('error', reject);
    req.end(data);
  });

/**
 * 造原生打开客户端。
 *
 * @param endpoint - Helper 本地回调基址；空串时直接不可用。
 * @param token - 当前 Helper 实例的私有打开密钥。
 * @param requestImpl - 传输替身，缺省走本机 HTTP。
 * @returns 永不抛错的原生打开能力。
 */
export function createHelperOpenPath(
  endpoint: () => string,
  token: () => string,
  requestImpl: HelperOpenRequestImpl = defaultRequest,
): NativeOpener {
  return async (path) => {
    const base = normalizeCallbackBase(endpoint());
    const secret = token();
    if (base === '' || secret === '') return { kind: 'unavailable' };
    try {
      const signature = createHmac('sha256', secret).update(path, 'utf8').digest('base64url');
      const response = await requestImpl(base + '/open-path', JSON.stringify({ path, signature }), {
        'x-dsh-pet-open-token': secret,
      });
      if (response.status === 404 || response.status === 501) return { kind: 'unavailable' };
      if (!response.ok) return { kind: 'unavailable' };
      const payload = (await response.json().catch(() => null)) as {
        ok?: unknown;
        message?: unknown;
      } | null;
      if (payload?.ok === true) return { kind: 'opened' };
      return {
        kind: 'failed',
        message: typeof payload?.message === 'string' && payload.message !== '' ? payload.message : '打开文件夹失败',
      };
    } catch {
      return { kind: 'unavailable' };
    }
  };
}
