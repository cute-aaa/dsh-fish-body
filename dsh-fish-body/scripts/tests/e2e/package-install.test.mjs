/**
 * 从当前 clone 生成真实 tarball，安装到全新临时目录并从安装副本启动。
 *
 * 只验证本任务创建的临时根；不接触真实 DSH_HOME，也不启动桌面窗口。
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const PACKAGE_DIR = fileURLToPath(new URL('../../..', import.meta.url));
const NPM_CLI = process.env.npm_execpath || join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
const ROUTE = '/dsh-pet-7340';

/** 用当前 Node 启动同一份 npm-cli，避免 Windows 下直接执行 npm.cmd 的兼容问题。 */
function npm(args, cwd) {
  const result = spawnSync(process.execPath, [NPM_CLI, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.status !== 0) {
    throw new Error(`npm ${args.join(' ')} 失败：\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

/** 选一个空闲回环端口。 */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

/** 条件轮询到指定文件出现且令牌可读。 */
async function waitForRuntime(file, port) {
  const started = Date.now();
  while (Date.now() - started < 20_000) {
    if (existsSync(file)) {
      try {
        const runtime = JSON.parse(readFileSync(file, 'utf8'));
        if (typeof runtime.token === 'string' && runtime.port === port) return runtime;
      } catch {
        // 文件可能正写到一半，下一轮再读。
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('安装后的 standalone 未在时限内启动');
}

test('clone 打包、干净安装后默认会话鱼与运行资源仍在', { timeout: 240_000 }, async () => {
  assert.equal(existsSync(NPM_CLI), true, `找不到 npm-cli.js：${NPM_CLI}`);
  const root = mkdtempSync(join(tmpdir(), 'dsh-fish-install-e2e-'));
  let child;
  try {
    const dryRun = JSON.parse(npm(['pack', '--ignore-scripts', '--dry-run', '--json'], PACKAGE_DIR))[0];
    const paths = new Set(dryRun.files.map((item) => item.path));
    for (const required of [
      'assets/webm/写代码.webm',
      'assets/config.jsonc',
      'assets/vendor/pixi.min.js',
      'assets/vendor/live2d-cubism4.min.js',
      'runtime/electron-helper/main.js',
      'lib/standalone.js',
    ]) {
      assert.equal(paths.has(required), true, `npm tarball 缺少 ${required}`);
    }

    const packed = JSON.parse(npm(['pack', '--ignore-scripts', '--json', '--pack-destination', root], PACKAGE_DIR))[0];
    const tarball = join(root, packed.filename);
    assert.equal(existsSync(tarball), true);

    const appRoot = join(root, 'app');
    mkdirSync(appRoot, { recursive: true });
    writeFileSync(join(appRoot, 'package.json'), '{"private":true}', 'utf8');
    npm(
      [
        'install',
        tarball,
        '--ignore-scripts',
        '--legacy-peer-deps',
        '--omit=optional',
        '--no-audit',
        '--no-fund',
        '--package-lock=false',
      ],
      appRoot,
    );

    const installed = join(appRoot, 'node_modules', 'dsh-fish-body');
    assert.equal(existsSync(join(installed, 'assets', 'webm', '写代码.webm')), true);
    assert.equal(existsSync(join(installed, 'runtime', 'electron-helper', 'main', 'bridge.js')), true);

    const home = join(root, 'home');
    const dataRoot = join(home, 'fish-body');
    mkdirSync(join(dataRoot, 'config'), { recursive: true });
    writeFileSync(
      join(dataRoot, 'config', 'main-config.jsonc'),
      JSON.stringify({
        pets: [
          {
            id: 'main',
            name: 'Fish',
            size: 240,
            balanceEnabled: false,
            display: 'web',
            position: { corner: 'top-right', marginX: 20, marginY: 20 },
          },
        ],
      }),
      'utf8',
    );

    const port = await freePort();
    child = spawn(process.execPath, [join(installed, 'lib', 'standalone.js'), '--port', String(port)], {
      cwd: installed,
      env: {
        ...process.env,
        DSH_HOME: home,
        DSH_PET_USER_ROOT: dataRoot,
        DSH_PET_ELECTRON_PATH: process.execPath,
      },
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    const runtime = await waitForRuntime(join(home, 'dsh-pet', 'standalone-runtime.json'), port).catch((error) => {
      throw new Error(`${error instanceof Error ? error.message : String(error)}\nstderr=${stderr.slice(-2000)}`);
    });
    const response = await fetch(`http://127.0.0.1:${port}${ROUTE}/session-fish/skins`, {
      headers: { 'x-dsh-pet-token': runtime.token },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(
      body.items.some((item) => item.id === '写代码.webm' && item.source === 'pack'),
      '干净安装后的默认会话鱼皮肤必须可枚举',
    );

    const animationsResponse = await fetch(`http://127.0.0.1:${port}${ROUTE}/animations?pet=main`, {
      headers: { 'x-dsh-pet-token': runtime.token },
    });
    assert.equal(animationsResponse.status, 200);
    const animations = await animationsResponse.json();
    assert.ok(animations.names.includes('待机呼吸休闲'), '安装包中的核心动画必须进入动作清单');
    assert.equal(animations.names.includes('点击回应-元气挥手'), false, '只配置、未随包发布的动作不能出现在菜单里');
    const missingResponse = await fetch(`http://127.0.0.1:${port}${ROUTE}/anim?pet=main&surface=web`, {
      method: 'POST',
      headers: { 'x-dsh-pet-token': runtime.token, 'content-type': 'application/json' },
      body: JSON.stringify({ name: '点击回应-元气挥手' }),
    });
    assert.equal(missingResponse.status, 200);
    const missing = await missingResponse.json();
    assert.equal(missing.ok, false);
    assert.equal(missing.reason, 'missing-animation');
  } finally {
    if (child && child.exitCode === null) {
      child.kill();
      await Promise.race([
        new Promise((resolve) => child.once('exit', resolve)),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
  }
});
