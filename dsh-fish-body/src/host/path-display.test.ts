import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';

import { displayPath, expandDisplayPath, redactPathText } from './path-display.ts';

const roots = {
  dshHome: 'D:/home/.dsh',
  dataRoot: 'D:/home/.dsh/fish-body',
  packageRoot: 'D:/home/.dsh/plugins/dsh-fish-body',
};

describe('path-display', () => {
  test('默认数据根显示为 $DSH_HOME/fish-body，包内路径优先 $PACKAGE', () => {
    assert.equal(
      displayPath(join(roots.dataRoot, 'config/main-config.jsonc'), roots),
      '$DSH_HOME/fish-body/config/main-config.jsonc',
    );
    assert.equal(displayPath(join(roots.packageRoot, 'assets/config.jsonc'), roots), '$PACKAGE/assets/config.jsonc');
  });

  test('$DSH_HOME 外的自定义数据根使用 $DATA_ROOT，未知根只保留末两级', () => {
    const custom = { ...roots, dataRoot: 'E:/fish-data' };
    assert.equal(displayPath('E:/fish-data/skin/layered/a', custom), '$DATA_ROOT/skin/layered/a');
    assert.equal(displayPath('F:/Users/private/skin/layered/a', custom), '…/layered/a');
    assert.equal(displayPath('\\\\server\\share\\private\\a.png', custom), '…/private/a.png');
    assert.equal(displayPath('/home/private/skin/a.png', custom), '…/skin/a.png');
  });

  test('别名展开可往返，未知别名不动', () => {
    const shown = '$DSH_HOME/fish-body/skin';
    assert.equal(displayPath(expandDisplayPath(shown, roots), roots), shown);
    assert.equal(expandDisplayPath('$SOMETHING/x', roots), '$SOMETHING/x');
  });

  test('相同前缀的兄弟目录不会被误认成根内路径', () => {
    assert.equal(displayPath('D:/home/.dsh/fish-body-other/a', roots), '$DSH_HOME/fish-body-other/a');
  });

  test('文本脱敏覆盖已知路径、盘符路径、UNC 与 POSIX，且不破坏 URL', () => {
    const known = 'F:/AI Voice/input/ref.wav';
    const text =
      `文件不存在：${known}；另一处 C:\\Users\\I\\private\\a.ckpt；` +
      '网络 \\\\server\\share\\private\\b.txt；服务 https://example.com/v1/audio';
    const shown = redactPathText(text, roots, [known]);
    assert.doesNotMatch(shown, /F:\/AI Voice|C:\\Users|\\\\server|I\\private/);
    assert.match(shown, /…\/input\/ref\.wav/);
    assert.match(shown, /…\/private\/a\.ckpt/);
    assert.match(shown, /…\/private\/b\.txt/);
    assert.match(shown, /https:\/\/example\.com\/v1\/audio/);
  });

  test('引号包裹的 POSIX 路径（含空格）也完整脱敏', () => {
    const text = `ENOENT: open '/home/private/voice packs/a.wav'；另一处 "/mnt/private/ref b.wav"`;
    const shown = redactPathText(text, roots);
    assert.doesNotMatch(shown, /\/home|\/mnt/);
    assert.match(shown, /…\/voice packs\/a\.wav/);
    assert.match(shown, /…\/private\/ref b\.wav/);
  });
});
