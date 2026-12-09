import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import { publicPath, publicText } from './public-path.ts';

describe('publicPath', () => {
  test('已知别名原样，空串原样', () => {
    assert.equal(
      publicPath('$DSH_HOME/fish-body/config/main-config.jsonc'),
      '$DSH_HOME/fish-body/config/main-config.jsonc',
    );
    assert.equal(publicPath(''), '');
  });

  test('Windows、UNC、POSIX 绝对路径只留末两级', () => {
    assert.equal(publicPath('C:\\Users\\I\\secret\\main-config.jsonc'), '…/secret/main-config.jsonc');
    assert.equal(publicPath('\\\\server\\share\\secret\\a.png'), '…/secret/a.png');
    assert.equal(publicPath('/home/private/skin/a.png'), '…/skin/a.png');
  });

  test('文本兜底脱敏不改写 URL', () => {
    const text = '失败：C:\\Users\\I\\a.wav；目录 \\\\nas\\x\\b；服务 https://example.com/v1';
    assert.doesNotMatch(publicText(text), /C:\\Users|\\\\nas/);
    assert.match(publicText(text), /https:\/\/example\.com\/v1/);
  });

  test('引号包裹且带空格的 POSIX 路径也完整脱敏', () => {
    const shown = publicText('ENOENT: open "/home/private/voice packs/a.wav"');
    assert.doesNotMatch(shown, /\/home/);
    assert.match(shown, /…\/voice packs\/a\.wav/);
  });
});
