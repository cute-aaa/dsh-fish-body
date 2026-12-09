'use strict';
/**
 * 把「打开目录」收敛成一个可测试的 Helper 能力。
 *
 * Windows 上 Electron `shell.openPath()` 在当前桌面环境会返回空字符串表示成功，
 * 但没有实际生成文件管理器窗口。设置页因此只能看到 `ok:true`，用户却什么也看不到。
 * Windows 直接拉起 `explorer.exe <目录>`；其余平台仍交给 `shell.openPath()`。
 *
 * @module dsh-fish-body/runtime/electron-helper/main/open-system-path
 */

const { spawn } = require('node:child_process');

/**
 * 造系统目录打开器。
 *
 * @param deps.platform - 当前平台。
 * @param deps.shellOpenPath - Electron `shell.openPath`。
 * @param deps.spawnImpl - 可替换的子进程拉起函数；测试用。
 * @returns `(target) => Promise<string>`：空串成功，非空字符串是失败原因。
 */
function createOpenSystemPath({ platform, shellOpenPath, spawnImpl = spawn }) {
  return (target) => {
    if (platform !== 'win32') return Promise.resolve(shellOpenPath(target));
    return new Promise((resolve) => {
      let child;
      try {
        child = spawnImpl('explorer.exe', [target], {
          detached: true,
          stdio: 'ignore',
          // 控制台程序一旦继承隐藏状态，再拉起的 Explorer 窗口也会隐藏；这里必须显式保留显示。
          windowsHide: false,
        });
      } catch (error) {
        resolve(error && error.message ? String(error.message) : String(error));
        return;
      }
      let settled = false;
      const finish = (message) => {
        if (settled) return;
        settled = true;
        resolve(message);
      };
      child.once('error', (error) => finish(error && error.message ? String(error.message) : String(error)));
      child.once('spawn', () => {
        child.unref?.();
        finish('');
      });
    });
  };
}

module.exports = { createOpenSystemPath };
