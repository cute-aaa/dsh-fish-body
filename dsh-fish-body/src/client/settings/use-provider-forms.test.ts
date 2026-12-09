/**
 * 接入表单默认值归一：字段声明的真实默认值只补空值，绝不覆盖用户已有配置。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { VoiceFieldView } from '../../shared/voice-providers.ts';
import { commitPatchOf, displayValuesOf, withFieldDefaults } from './use-provider-forms.ts';

test('withFieldDefaults：空值使用 defaultValue，已有值保持不变，无默认值不凭空补键', () => {
  const fields: VoiceFieldView[] = [
    { key: 'baseURL', label: '地址', kind: 'text', required: true, defaultValue: 'http://127.0.0.1:9880' },
    { key: 'voice', label: '音色', kind: 'text', required: false, defaultValue: 'stella' },
    { key: 'notes', label: '说明', kind: 'text', required: false },
  ];

  assert.deepEqual(withFieldDefaults(fields, { voice: 'tide', notes: '' }), {
    baseURL: 'http://127.0.0.1:9880',
    voice: 'tide',
    notes: '',
  });
});

test('路径展示值与真实值分离：未编辑的外部路径保存时仍回写原始路径', () => {
  const fields: VoiceFieldView[] = [
    { key: 'voicesDir', label: '音色包目录', kind: 'text', isPath: true, required: true },
    { key: 'startScript', label: '启动脚本', kind: 'text', isPath: true, required: false },
    { key: 'baseURL', label: '地址', kind: 'text', required: true },
  ];
  const raw = {
    voicesDir: 'D:/AI/private/voices',
    startScript: 'D:/AI/private/start-gsv.ps1',
    baseURL: 'http://127.0.0.1:9880',
  };
  const shown = displayValuesOf(fields, raw);
  assert.equal(shown.voicesDir, '…/private/voices');
  assert.equal(shown.startScript, '…/private/start-gsv.ps1');
  assert.doesNotMatch(JSON.stringify(shown), /D:[/\\]/);

  assert.deepEqual(
    commitPatchOf({ ...shown, baseURL: 'http://127.0.0.1:9999' }, shown, raw),
    { ...raw, baseURL: 'http://127.0.0.1:9999' },
    '用户没改的路径要回写真实值；改过的地址按草稿保存',
  );
});
