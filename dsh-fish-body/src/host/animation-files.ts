/**
 * 扫描动画素材目录，按配置名给出实际可播放的动画集合。
 *
 * 只读文件系统，不处理 HTTP，也不判断宠物归属；目录链由 `soundDirsFor` 提供，
 * 保证这里与 `/thumb` 的取文件顺序一致。目录缺失、读失败都按空集合处理。
 * @module dsh-fish-body/src/host/animation-files
 */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { listInstalled } from './packs/state.ts';

/** 动画播放端支持的扩展名（与 `/thumb` 路由一致）。 */
const ANIMATION_FILE_EXTS: ReadonlySet<string> = new Set(['.webm', '.mov']);

/** 组装动画候选目录所需的来源；顺序与 `/thumb` 完全一致。 */
export interface AnimationDirsInput {
  readonly extraAnimDir?: string | undefined;
  readonly poolDirs: readonly string[];
  readonly packsRoot?: string | undefined;
  readonly userDirs: readonly string[];
  readonly packageDirs: readonly string[];
}

/**
 * 专属动画目录 → 池 → 已装资源包 → 用户共享 → 包内。
 *
 * 这是 `/thumb`、`/animations` 与 `/anim` 共用的唯一候选顺序。资源包只接受有
 * `installed.json` 的完整安装；半装目录不参与。
 *
 * @param input - 各来源目录。
 * @returns 过滤空值后的目录链。
 */
export function animationAssetDirs(input: AnimationDirsInput): string[] {
  const packs =
    input.packsRoot === undefined
      ? []
      : listInstalled(input.packsRoot).map((pack) => join(input.packsRoot as string, pack.id));
  return [
    ...(input.extraAnimDir === undefined ? [] : [input.extraAnimDir]),
    ...input.poolDirs,
    ...packs,
    ...input.userDirs,
    ...input.packageDirs,
  ].filter((dir) => dir !== '');
}

/**
 * 列出目录链里实际存在的动画名（不含扩展名）。
 *
 * @param dirs - 按优先级排列的动画目录。
 * @returns 去重后的动画名；同名文件在多个目录出现时只保留一次。
 */
export function listAnimationFiles(dirs: readonly string[]): string[] {
  const out = new Set<string>();
  for (const dir of dirs) {
    let names: string[];
    try {
      names = readdirSync(dir, { withFileTypes: true })
        .filter((entry) => {
          if (entry.isFile()) return true;
          if (!entry.isSymbolicLink()) return false;
          try {
            return statSync(join(dir, entry.name), { throwIfNoEntry: false })?.isFile() === true;
          } catch {
            return false;
          }
        })
        .map((entry) => entry.name);
    } catch {
      continue;
    }
    for (const name of names) {
      const dot = name.lastIndexOf('.');
      if (dot <= 0) continue;
      if (!ANIMATION_FILE_EXTS.has(name.slice(dot).toLowerCase())) continue;
      out.add(name.slice(0, dot));
    }
  }
  return [...out];
}

/**
 * 把配置允许集合与实际文件集合取交集，保持配置顺序。
 *
 * @param configured - 配置声明的动画名。
 * @param files - 实际文件列表。
 * @returns 两端都存在的动画名。
 */
export function availableAnimationNames(configured: readonly string[], files: readonly string[]): string[] {
  const present = new Set(files);
  return configured.filter((name) => present.has(name));
}
