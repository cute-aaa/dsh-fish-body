'use strict';
/**
 * 与宿主的唯一通道：bridge 模式把渲染端请求写成协议行走 stdout，再开一个本地端口收宿主应答；
 * 非 bridge（手动 start-desktop / 独立应用）退回 HTTP 直连。
 *
 * 回调地址与待应答表由本模块独占，调用方只问 callbackUrl()、只发 hostRequest()。
 * @module dsh-fish-body/runtime/electron-helper/main/bridge
 */

const fsPromises = require('node:fs/promises');
const fs = require('node:fs');
const path = require('node:path');
const { createHmac, timingSafeEqual } = require('node:crypto');
const { parseRange } = require('../range.js');

/** `/open-path` 的请求体上限：只传一个目录路径与签名，8 KiB 足够。 */
const OPEN_PATH_BODY_MAX = 8 * 1024;

/**
 * 造 bridge 通道。
 *
 * @param deps.isBridge - 是否由宿主以 bridge 模式拉起。
 * @param deps.prefix - 协议行前缀（与宿主 helper-process 的 prefix 一致）。
 * @param deps.origin - 非 bridge 模式下的宿主 HTTP 源。
 * @param deps.token - 独立应用的访问凭据（只进请求头）。
 * @param deps.pick - 可选的系统选择框能力（`createPickDialog` 的返回值）；不注入时 `/pick` 回 501。
 * @param deps.openPath - 可选的系统打开目录能力；Windows 由主进程直接拉起 Explorer，不注入时 `/open-path` 回 501。
 * @param deps.openToken - `/open-path` 的进程随机密钥；缺失时该能力不可用。
 */
function createBridge({ isBridge, prefix, origin, token, pick, openPath, openToken }) {
  let bridgeSeq = 0;
  /** id -> {resolve, reject}：一个请求对应宿主的一次回调应答 */
  const bridgePending = new Map();
  let bridgeCallbackUrl = '';

  /** 渲染端请求 → 宿主（请求行带回调 URL）；返回宿主应答（{status, contentType?, body?, file?}），超时抛错 */
  function bridgeRequest(method, url, body) {
    return new Promise((resolve, reject) => {
      const id = ++bridgeSeq;
      bridgePending.set(id, { resolve, reject });
      process.stdout.write(prefix + JSON.stringify({ id, method, url, body, cb: bridgeCallbackUrl }) + '\n');
      // 宿主若长期不应答（进程退出/宿主动作挂起）不无限挂起：45s 兜底（LLM 生成最长 30-60s）
      setTimeout(() => {
        const p = bridgePending.get(id);
        if (!p) return;
        bridgePending.delete(id);
        p.reject(new Error('bridge request timeout'));
      }, 45000).unref?.();
    });
  }

  /** 把宿主回调应答（{id, status, ...}）派发给对应请求 */
  function bridgeResolve(resp) {
    const p = resp && bridgePending.get(resp.id);
    if (!p) return;
    bridgePending.delete(resp.id);
    p.resolve(resp);
  }

  /** 本地回调服务器：宿主把应答 POST 到这里（127.0.0.1 随机端口，绕开 stdin/DSH 闸门） */
  function startBridgeCallback() {
    const http = require('node:http');
    const server = http.createServer((req, res) => {
      // 两条路由共用同一个端口：`/respond`（宿主回话，语义一字不改）与 `/pick`（宿主让我弹选择框）。
      const url = typeof req.url === 'string' ? req.url.split('?')[0] : '';
      if (req.method === 'POST' && url === '/pick') {
        handlePick(req, res);
        return;
      }
      if (req.method === 'POST' && url === '/open-path') {
        handleOpenPath(req, res);
        return;
      }
      if (req.method !== 'POST' || url !== '/respond') {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('fish-body: not found');
        return;
      }
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        try {
          bridgeResolve(JSON.parse(raw));
          res.writeHead(200, { 'content-type': 'text/plain' });
          res.end('ok');
        } catch {
          res.writeHead(400, { 'content-type': 'text/plain' });
          res.end('fish-body: bad payload');
        }
      });
      req.on('error', () => {
        res.writeHead(400, { 'content-type': 'text/plain' });
        res.end('fish-body: bad payload');
      });
    });
    server.on('error', (e) => {
      console.error('[fish-body-desktop] bridge callback server error:', String(e && e.message ? e.message : e));
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      bridgeCallbackUrl = 'http://127.0.0.1:' + (addr && typeof addr === 'object' ? addr.port : 0) + '/respond';
      console.error('[fish-body-desktop] bridge callback: ' + bridgeCallbackUrl);
    });
    return server;
  }

  /** 处理一个渲染端请求：拼宿主请求行 → 等应答 → 组装 Response（素材读盘） */
  async function handleBridgeRequest(request) {
    const url = new URL(request.url); // dsh-pet-bridge://dsh-pet/dsh-pet-7340/...
    const method = request.method || 'GET';
    let body;
    // PATCH 也带体（待办的部分更新）：漏读会让宿主收到空体，把一次正常修改当成坏 JSON。
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      body = await request.text();
    }
    const resp = await bridgeRequest(method, url.pathname + url.search, body);
    const headers = { 'access-control-allow-origin': '*' }; // 渲染端页面是 file:// 源，scheme 跨源需 CORS
    if (resp.contentType) headers['content-type'] = resp.contentType;
    if (resp.file) {
      // 素材：直接读盘返回（宿主已解析好绝对路径）。视频会中途按 `Range: bytes=N-` 补数据，
      // 回整份会让播放器把整份当后半段拼，解到错位处提前 ended（动作被截断）。
      try {
        const data = await fsPromises.readFile(resp.file);
        const decision = parseRange(request.headers.get('range'), data.length);
        if (decision === 'unsatisfiable') {
          return new Response(null, {
            status: 416,
            headers: { ...headers, 'content-range': `bytes */${data.length}`, 'accept-ranges': 'bytes' },
          });
        }
        if (decision !== null) {
          const slice = data.subarray(decision.start, decision.end + 1);
          return new Response(new Uint8Array(slice), {
            status: 206,
            headers: {
              ...headers,
              'content-length': String(slice.length),
              'content-range': `bytes ${decision.start}-${decision.end}/${data.length}`,
              'accept-ranges': 'bytes',
            },
          });
        }
        return new Response(new Uint8Array(data), {
          status: resp.status || 200,
          headers: { ...headers, 'content-length': String(data.length), 'accept-ranges': 'bytes' },
        });
      } catch (e) {
        console.error('[fish-body-desktop] bridge file read failed:', resp.file, e);
        return new Response('fish-body: asset read failed', { status: 500, headers });
      }
    }
    return new Response(resp.body ?? '', { status: resp.status || 200, headers });
  }

  /**
   * `POST /pick`：宿主让我弹系统选择框，结果以 JSON 回给宿主。
   *
   * 三态与业务失败都在 200 里（`ok:true|false` 由 pick 自己给），与 `/pick-file` 的
   * 「业务失败也是 200」口径一致；只有「没注入 pick」才回 501（老 helper 遇到新宿主）。
   *
   * **断开语义**：选择框没有超时，宿主完全可能在框还开着的时候把连接断掉（页面关掉、进程被杀）。
   * 那时 `pick()` 之后落地，写应答前必须先看 socket 还能不能写——否则 `ERR_STREAM_WRITE_AFTER_END`
   * 会变成未捕获异常把 helper 主进程带崩。注意：断开**只**影响「写不写」，不影响 `pick()` 里的
   * `inFlight`（那个标记的生命周期是对话框本身，不是这条连接）。
   *
   * @param req - HTTP 请求（读 JSON 体）。
   * @param res - HTTP 应答。
   */
  function handlePick(req, res) {
    if (typeof pick !== 'function') {
      res.writeHead(501, { 'content-type': 'text/plain' });
      res.end('fish-body: pick not supported');
      return;
    }
    /** 宿主已经断开：不再写任何字节。只看 socket 状态，不改任何互斥/业务状态。 */
    const writable = () => res.writableEnded !== true && res.destroyed !== true;
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      let body;
      try {
        body = raw === '' ? {} : JSON.parse(raw);
      } catch {
        if (!writable()) return;
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ ok: false, reason: 'bad-request', message: 'fish-body: bad payload' }));
        return;
      }
      Promise.resolve()
        .then(() => pick(body))
        .then((outcome) => {
          if (!writable()) return;
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(outcome));
        })
        .catch((error) => {
          if (!writable()) return;
          const message = error && error.message ? String(error.message) : String(error);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, reason: 'unsupported', message: message }));
        });
    });
    req.on('error', () => {
      if (!writable()) return;
      res.writeHead(400, { 'content-type': 'text/plain' });
      res.end('fish-body: bad payload');
    });
  }

  /** 处理 `/open-path`：空串表示成功，非空字符串原样作为失败原因。 */
  function handleOpenPath(req, res) {
    if (typeof openPath !== 'function' || typeof openToken !== 'string' || openToken === '') {
      res.writeHead(501, { 'content-type': 'text/plain' });
      res.end('fish-body: open-path not supported');
      return;
    }
    const deny = (status, message) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, reason: 'bad-request', message }));
    };
    const supplied = req.headers['x-dsh-pet-open-token'];
    if (typeof supplied !== 'string' || !secretEqual(supplied, openToken)) {
      deny(403, 'fish-body: forbidden');
      return;
    }
    if (!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type'] || ''))) {
      deny(415, 'fish-body: expected application/json');
      return;
    }
    let raw = '';
    let tooLarge = false;
    req.on('data', (c) => {
      if (tooLarge) return;
      raw += c;
      if (Buffer.byteLength(raw, 'utf8') > OPEN_PATH_BODY_MAX) {
        tooLarge = true;
        deny(413, 'fish-body: open-path body too large');
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      let body;
      try {
        body = raw === '' ? {} : JSON.parse(raw);
      } catch {
        deny(400, 'fish-body: bad payload');
        return;
      }
      const target = body && typeof body.path === 'string' ? body.path : '';
      const signature = body && typeof body.signature === 'string' ? body.signature : '';
      if (target === '' || target.includes('\0') || !path.isAbsolute(target)) {
        deny(400, 'fish-body: path must be an existing absolute directory');
        return;
      }
      if (!secretEqual(signature, openSignature(openToken, target))) {
        deny(403, 'fish-body: invalid open-path signature');
        return;
      }
      let isDirectory = false;
      try {
        isDirectory = fs.statSync(target).isDirectory();
      } catch {
        isDirectory = false;
      }
      if (!isDirectory) {
        deny(400, 'fish-body: path must be an existing absolute directory');
        return;
      }
      Promise.resolve()
        .then(() => openPath(target))
        .then((failure) => {
          const message = typeof failure === 'string' ? failure : String(failure ?? '');
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(message === '' ? { ok: true } : { ok: false, reason: 'failed', message }));
        })
        .catch((error) => {
          const message = error && error.message ? String(error.message) : String(error);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ ok: false, reason: 'failed', message }));
        });
    });
    req.on('error', () => {
      if (res.writableEnded || res.destroyed) return;
      deny(400, 'fish-body: bad payload');
    });
  }

  /** 与宿主 handlePetRoute 通信：bridge 模式走管道，手动 start-desktop 流退回 HTTP 直连 */
  async function hostRequest(method, url, body) {
    if (isBridge) return bridgeRequest(method, url, body);
    const resp = await fetch(origin + url, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { 'X-DSH-Pet-Token': token } : {}),
      },
      body,
    });
    return { status: resp.status, body: await resp.text() };
  }

  return {
    hostRequest,
    handle: handleBridgeRequest,
    startCallback: startBridgeCallback,
    callbackUrl: () => bridgeCallbackUrl,
  };
}

/** 比较两个 UTF-8 字符串；长度不同仍走一次固定长度比较。 */
function secretEqual(left, right) {
  const a = Buffer.from(String(left), 'utf8');
  const b = Buffer.from(String(right), 'utf8');
  if (a.byteLength !== b.byteLength) return false;
  return timingSafeEqual(a, b);
}

/** 一条路径的宿主签名：密钥只在宿主与 Helper 内存中。 */
function openSignature(token, target) {
  return createHmac('sha256', token).update(target, 'utf8').digest('base64url');
}

module.exports = { createBridge, openSignature };
