/**
 * 右键菜单：打开/关闭、叶子动作派发，以及菜单里用到的自绘节点渲染。
 *
 * PetSprite 由 sprite.js 定义，本文件只往原型上挂方法，必须在其后加载。
 * 菜单结构与文案来自 shared-core（两端同一份）；这里只决定点下去之后做什么。
 * @module dsh-fish-body/runtime/electron-helper/sprite-menu
 */
'use strict';

// 菜单首项文案随宿主形态变：桌面应用唤起主窗口，独立模式打开本机 AI 设置页，web 宿主打开站点。
const OPEN_LABEL = { desktop: '打开软件', standalone: '打开 AI 设置', web: '打开网站' };

/** 睡觉拒绝台词的气泡时长（ms）：比默认 10s 略短，它只是「被打扰了」的一句回绝。 */
const SLEEP_REFUSE_BUBBLE_MS = 8000;

/**
 * 当前渲染方式声明的动作组：layered 读皮肤清单的 interaction.menu，live2d 读 model3 的 Motions/Expressions。
 *
 * 后端还在挂载时读不到，返回空数组——菜单少一组「动作」，其它项不受影响。
 *
 * @param {PetSprite} sprite - 宠物实例。
 * @returns {Array<object>} 共享层的 RendererActionGroup 数组。
 */
function rendererActionGroups(sprite) {
  const api = sprite.backend;
  if (!api) return [];
  if (sprite.renderer === 'layered') {
    const menu = api.skin && api.skin.interaction ? api.skin.interaction.menu : null;
    return S.skinMenuGroups(Array.isArray(menu) ? menu : []);
  }
  if (sprite.renderer === 'live2d') return Array.isArray(api.actionGroups) ? api.actionGroups : [];
  return [];
}

Object.assign(PetSprite.prototype, {
  onContextMenu(e) {
    const d = this.dragState;
    if (d.active || d.dragging || this.justDragged || this.menuOpen) return;
    e.preventDefault();
    this.stopThrow(); // 菜单弹出前停住飞行中的宠物
    this.stopMove(); // 菜单悬停期间宠物不漫游
    // 桌面专属工具根项 + 共享菜单树（动作 → 分类 → 具体动画）。碎碎念/对话无条件显示：手动触发
    // 不受 whisperEnabled 限制（该字段只影响自动轮询）。首项文案与去向随宿主形态变，见 OPEN_LABEL。
    // 顺序：打开软件 / 余额 / 待办 / 碎碎念 / 对话 / 配图 / 睡觉 → 渲染方式 / 模型 → 动作树 →
    //       显示位置 / 重载配置 / 回到初始位置。
    const tools = [
      {
        label: OPEN_LABEL[OPEN_TARGET],
        action: 'open-site',
        hint: OPEN_SHORTCUT_HINT,
      },
      // 「查看余额」无条件显示：关了 balanceEnabled 的宠物也能点，手动请求不受开关限制，点了一定给答复。
      { label: '查看余额', action: 'show-balance' },
      // 「待办事项」是待办面板的唯一入口（单击宠物不再弹面板），排在余额之后。
      { label: '待办事项', action: 'todo', hint: S.TODO_HOTKEY_HINT },
      { label: '碎碎念', action: 'whisper' },
      { label: '对话', action: 'chat', hint: S.CHAT_HOTKEY_HINT },
    ];
    // 「配图」：与浏览器端同一份分支（纳入对话的配图 / 其他），点一张就用它说一句；没有可用图时
    // 返回 null，整项不出现。数据来自拍平层吹入的条目级字段（this.pet.memes / chatImageEnabled /
    // chatImageLimit），与网页端同一个 flattenConfigPets；缩略图走 BASE 的 /pic/memes 绝对地址
    // （桌面窗口是 file://，相对路径取不到图）。
    const memeBranch = S.buildMemeBranch(this.pet, (name) => S.memeThumbUrl(BASE, this.pet.assetRoot, name));
    if (memeBranch) tools.push(memeBranch);
    // 睡觉/起来：睡着时这一项是「起来」（点它等于叫醒），醒着时是「睡觉」。两种文案共用一个位置，
    // 排在「配图」之后、动作树之前（与浏览器端的菜单同一排法）。
    // 该条目没配 animations.sleep 就整项不出现——与配置注释「不写 = 没有睡觉功能」一致。
    if (Array.isArray(this.animations.sleep) && this.animations.sleep.length > 0) {
      if (this.sleeping) tools.push({ label: '起来', action: 'wake', hint: S.SLEEP_HOTKEY_HINT });
      else tools.push({ label: '睡觉', action: 'sleep', hint: S.SLEEP_HOTKEY_HINT });
    }
    // 渲染方式（webm / layered / live2d 互斥）与模型清单：「动作」树之前，与浏览器端同一排法。
    // 缺素材的后端置灰（可用态来自 initPlayback 的探测）；点可用项写这只宠物的配置，
    // 宿主按写盘事件重启 Helper、按新配置重建窗口（本进程随即被换掉）。
    tools.push(S.rendererMenuBranch(this.renderer, this.rendererOptions));
    // 模型 / 皮肤：与渲染方式配套（live2d 列 .model3.json，layered 列皮肤 id），两者都写 pets[].model
    const picker =
      this.renderer === 'layered'
        ? S.skinMenuBranch(this.skinOptions || [], this.pet.model)
        : this.renderer === 'live2d'
          ? S.modelMenuBranch(this.modelOptions, this.pet.model)
          : null;
    if (picker) tools.push(picker);
    // 大小：只作用于当前渲染方式（写 pets[].sizes[renderer]），另一套素材的尺寸不受影响
    tools.push(S.sizeMenuBranch(S.renderSizeOf(this.pet), Number(this.pet.size) || this.size));
    // 看一眼屏幕：识屏开关关着时整项不出现（点了也只会得到 unsupported）。
    // 手动语义：跳过间隔与「DSH 空闲」两道门，但一样走宿主的 /screen/frame 与同一套提示词。
    if (this.pet.screen && this.pet.screen.readEnabled === true) {
      tools.push({ label: '看一眼屏幕', action: 'look-screen' });
    }
    // 音色：第三方语音实现（GSV）的嗓子清单；与「模型/皮肤」分开——那是画面，这是声音。
    // 与网页端同一份分支（S.voiceMenuBranch）：当前项打勾，服务没起时整层置灰并带原因。
    // 点下去只写 voice-providers.json，不重建窗口；下一句合成时 provider 自己切权重。
    const voiceBranch = S.voiceMenuBranch(this.voiceProviders || []);
    if (voiceBranch) tools.push(voiceBranch);
    // 外观（live2d）：外观是挂着的状态，可同时挂多个；勾表示当前挂着它，末尾另有复位项
    // （文案优先取 VTS 的 RemoveAllExpressions 热键名，没有就回落到内置的「恢复默认外观」）。
    if (this.renderer === 'live2d') {
      const api = this.backend;
      const accessory = S.accessoryMenuBranch(
        api && api.expressions ? api.expressions : [],
        api && api.activeExpressions ? api.activeExpressions() : [],
        api && api.expressionResetLabel ? api.expressionResetLabel() : undefined,
      );
      if (accessory) tools.push(accessory);
    }
    // 动作树之后是维护类：鼠标穿透 → 显示位置 → 重载配置 → 回到初始位置。
    const tail = [
      // 鼠标穿透：切的是 pets[].clickThrough，点了立刻生效（不重建窗口）并写回配置。
      // 开了以后本窗就点不到了（这正是它的用途），所以文案直接把状态写出来，并提示出口在设置页。
      {
        label: this.clickThrough ? '鼠标穿透（开）' : '鼠标穿透（关）',
        action: 'set-click-through',
        clickThrough: this.clickThrough !== true,
        hint: '设置页可关',
      },
      // 显示位置（仅网页/仅桌面/两者/都不）：改这只宠物的 display 配置，由宿主重载生效。
      // 与浏览器端注入同一份子菜单，两端文案与取值不会漂移。不就地开关窗：窗口是进程启动时按
      // DSH_PET_PETS 一次性建的，就地增删既改不了磁盘配置也改不了窗口数量。
      S.displayMenuBranch(),
      // 重载配置：请宿主重启桌面 Helper，全部窗口按最新配置重建。维护动作，排在回到初始位置之前。
      { label: '重载配置', action: 'reload' },
      // 重启插件：宿主重新组合本插件（有 HMR 时连新构建的宿主代码一起换上），本窗口由新的 Helper 重建。
      { label: '重启插件', action: 'reload-plugin' },
      { label: '回到初始位置', action: 'home' },
    ];
    // 第三方菜单项统一收在「更多」下：label 唯一的直接平铺，label 重名的按 owner 分子菜单。
    // 放在最后——「更多」不插在工具项与动作之间。
    const more = S.buildMoreBranch(this.menuItems);
    // 动作树随渲染方式不同：webm 用动画池，layered 用皮肤清单的 interaction.menu，
    // live2d 用模型声明的 Motions / Expressions（两端同一份判据，见 shared/menu/renderer-actions）。
    const actionTree = S.actionMenuTree(
      this.renderer,
      this.animations,
      rendererActionGroups(this),
      this.animationsAvailable || undefined,
    );
    const tree = tools.concat(actionTree, tail, more ? [more] : []);
    if (!tree.length) return;
    this.menuOpen = true;
    this.setInteractive(true); // 菜单是窗口内 DOM：悬停期间整窗保持可交互，关闭后恢复命中区穿透
    this.syncInputBusy();
    window.__dshPetDebug.menuOpen = true;
    const m = S.mountContextMenu({
      tree,
      x: e.clientX,
      y: e.clientY,
      // 只允许在「窗口 ∩ 工作区」内显示：宠物贴边时外扩余量伸出屏幕，菜单走进那里会被 OS 裁掉
      clamp: this.visibleClampRect(),
      onAction: (leaf) => this.onMenuAction(leaf),
      // 菜单被点外/Esc 关闭（非菜单项路径）：同样复位可交互标记，恢复命中区判定
      onClose: () => {
        this.menuOpen = false;
        window.__dshPetDebug.menuOpen = false;
        this.syncInputBusy();
        if (!this.inputBusy()) this.setInteractive(false);
      },
    });
    this.menuClose = m.close;
    this.syncInputRegions(); // mountContextMenu 完成布局后才能读取菜单矩形
  },

  /** keepFacing = 调用方已显式指定朝向：跳过下面「文字类动画点播前强制朝左」的镜像修正，显式值优先。 */
  onMenuAction(leaf, keepFacing, fromHost) {
    // 预览类项（外观 / 动作）点完不关菜单，才能连着试几个；见 shared/menu/types 的 keepOpen。
    if (!leaf || leaf.keepOpen !== true) this.closeMenu();
    if (!leaf || typeof leaf !== 'object') return;
    // 睡觉：打扰类动作在点击这一刻就拒绝——弹一句台词，什么都不执行。持锁时让路（锁=控制权交给第三方）。
    // 对话弹窗、待办面板、点播动画都是渲染端行为，宿主闸门拦不到；两端用同一份放行判定。
    if (this.sleeping && !this.frozen && !fromHost && !S.isSleepAllowedAction(leaf.action)) {
      const pool = Array.isArray(this.pet.sleepRefuseTexts) ? this.pet.sleepRefuseTexts : [];
      const text = pool[Math.floor(Math.random() * pool.length)];
      if (text !== undefined) this.showWhisper(text, undefined, undefined, SLEEP_REFUSE_BUBBLE_MS, false);
      return;
    }
    if (leaf.action === 'third-party') {
      // 第三方菜单项：只把 (owner, label) 交给宿主，具体做什么由注册方自己查 /menu/events。
      // 带上宠物 id——同一条菜单项在不同宠物上被点，注册方要能分辨是哪只。
      if (leaf.owner) {
        S.postAction(BASE + '/menu/click', { owner: leaf.owner, label: leaf.label, pet: this.pet.id }).catch(() => {
          /* 上报失败不影响本地：注册方下次轮询自然拿不到这次触发 */
        });
      }
      return;
    }
    if (leaf.action === 'open-site') {
      if (window.petBridge) window.petBridge.openDshSite(ORIGIN); // 系统默认浏览器打开（等效 Ctrl+点击链接）
      return;
    }
    if (leaf.action === 'show-balance') {
      this.showBalanceFromMenu(); // 立即拉余额并展示（无需等 1s 触发轮询，展示路径与周期触发一致）
      return;
    }
    if (leaf.action === 'sleep' || leaf.action === 'wake') {
      // 只发请求，画面等 sleep 叶子回来才动：三段名与时机都由宿主/渲染端状态机决定（见 setSleep）
      this.postSleepAction(leaf.action);
      return;
    }
    if (leaf.action === 'whisper') {
      // leaf.image 只在「配图」菜单的子项上出现：指定这一句用哪张图，其余入口不带（仍随机抽图）。
      this.showWhisperFromMenu(leaf.image); // 立即让 host 强制新生成一句并展示（绕过节流；展示路径与周期触发一致）
      return;
    }
    if (leaf.action === 'chat') {
      this.showChatFromMenu(); // 打开对话弹窗（记忆经 host /chat 读写，浏览器/桌面同一实例共享）
      return;
    }
    if (leaf.action === 'todo') {
      this.toggleTodo(); // 打开待办面板（右键菜单入口）
      return;
    }
    if (leaf.action === 'look-screen') {
      this.lookAtScreen(); // 立刻拍一帧交给宿主识屏（手动：跳过间隔与空闲门）
      return;
    }
    if (leaf.action === 'home') {
      this.goHome(); // 停漫游/移动，清会话位置，回配置角落
      return;
    }
    if (leaf.action === 'set-display') {
      this.setPetDisplay(leaf.display); // 改这只宠物的显示位置：写 display 配置，由宿主重载生效
      return;
    }
    if (leaf.action === 'reload') {
      this.reloadDesktop(); // 请宿主重启桌面 Helper：全部桌面宠物窗口按最新配置重建
      return;
    }
    if (leaf.action === 'reload-plugin') {
      this.reloadPlugin(); // 请宿主重新组合本插件：改完宿主代码不必重启整个 dsh profile
      return;
    }
    if (leaf.action === 'set-renderer') {
      this.setPetRenderer(leaf.renderer); // 换后端：写 renderer 配置，由宿主重启 Helper 重建窗口
      return;
    }
    if (leaf.action === 'set-model') {
      this.setPetModel(leaf.model); // 换皮肤/模型：写 model 配置，同样由宿主重载生效
      return;
    }
    if (leaf.action === 'set-size') {
      // 改当前渲染方式的画框宽度：宿主写盘后重启 Helper 重建窗口；size 缺省 = 删掉覆盖
      this.setPetSize(leaf.size);
      return;
    }
    if (leaf.action === 'set-click-through') {
      // 鼠标穿透：目标值由叶子带下来（当前值只有渲染端知道）；立即生效 + 写回配置，不重建窗口。
      this.applyClickThrough(leaf.clickThrough === true, { persist: true });
      return;
    }
    if (leaf.action === 'set-provider-voice') {
      // 换嗓子：只写 voice-providers.json（不重建窗口、不重启 Helper），下一句合成时切权重。
      this.setProviderVoice(leaf.voiceProvider, leaf.providerVoice);
      return;
    }
    if (leaf.action === 'renderer-action') {
      // 渲染器自带动作（layered 装配手势 / live2d motion、expression）：后端直接播一次，不进动画链。
      if (this.backend && typeof this.backend.playAction === 'function') this.backend.playAction(leaf.rendererAction);
      return;
    }
    if (!leaf.anim) return;
    // 回执归属：这一段若来自第三方点播，编号跟着换源走（自播动画传 null）
    const playbackId = typeof leaf.playbackId === 'string' && leaf.playbackId ? leaf.playbackId : null;
    // 文字类（noMirror）朝右是镜像的：点播前强制朝左，避免文字镜像。keepFacing 时跳过（显式值优先）。
    if (!keepFacing && S.isNoMirrorAnimation(this.animations.categories, leaf.anim) && this.facing === 'right') {
      this.facing = 'left';
    }
    // 点播移动动画：走真实移动（与随机游走同一套），只有「选哪个动画」由菜单决定；挪不动则退化纯播放。
    if (this.animations.moves.actions.some((a) => a.name === leaf.anim)) {
      const moved = this.tryMove(leaf.anim, playbackId);
      if (moved === false) this.playOnce(leaf.anim, playbackId);
      // moved === true = 已有移动/抛掷在进行中（没换源）：本段不会真的播起来 → 如实回 failed/busy
      else if (moved === true && playbackId) this.reportPlayback(playbackId, 'failed', 'busy');
      return;
    }
    this.playOnce(leaf.anim, playbackId);
  },

  closeMenu() {
    if (this.menuClose) {
      this.menuClose();
      this.menuClose = null;
    }
    this.menuOpen = false;
    window.__dshPetDebug.menuOpen = false;
    this.syncInputBusy(); // 菜单关：若没有别的占用（拖拽/弹窗）则交还常规判定
    if (!this.inputBusy()) this.setInteractive(false);
  },

  // 「查看余额」菜单：POST 动作让宿主刷新余额。结果这里什么都不用做——写叶子会让版本号变，
  // 挂着的长轮询那一拍立刻返回并展示（同一展示路径）。数据只有一个出口（S），菜单只负责让它刷新。
  // 不做 balanceEnabled 门控：手动请求不受开关限制，关了余额的宠物被点一次也该看到数据。
  showBalanceFromMenu() {
    S.postAction(BALANCE_URL)
      .then((ok) => {
        if (!ok) console.warn('[fish-body] 菜单查看余额：刷新动作未成功');
      })
      .catch((e) => {
        console.error('[fish-body] 菜单查看余额异常', e);
      });
  },

  // 「碎碎念」菜单：POST 动作让宿主立即新生成一句（写进 S）。动作不回文本，文本随版本号变化由
  // 挂着的长轮询送达。手动触发不受 whisperEnabled 限制（该字段只关自动周期）。
  // image 给了就只用这张（「配图」菜单点的是具体某张）：不在池内宿主回 unknown-image，本端只记日志。
  showWhisperFromMenu(image) {
    // surface 必填：本窗口就是桌面端
    // 桌面窗口是 file://，语音接口得走 bridge 绝对地址；念不念由 say.voiceTo 决定，
    // 本端身份在启动时已经 S.setSurface('desktop') 登记过。
    S.setVoiceBase(BASE);
    // 图名是配置里的中文键，必须编码（可能含空格与全角字符）
    const pic = image ? '&image=' + encodeURIComponent(image) : '';
    fetch(WHISPER_URL + '?pet=' + encodeURIComponent(this.pet.id) + '&surface=desktop' + pic, {
      method: 'POST',
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (res.ok && body && body.ok === true) return;
        const reason =
          body && typeof body.message === 'string' && body.message !== ''
            ? body.message
            : body && typeof body.reason === 'string'
              ? body.reason
              : 'HTTP ' + res.status;
        throw new Error(reason);
      })
      .catch((e) => {
        const reason = e && e.message ? e.message : String(e);
        console.warn('[fish-body] 菜单碎碎念异常', e);
        this.showWhisper('碎碎念失败：' + reason, undefined, undefined, 8000, false);
      });
  },

  // 「对话」菜单：最简输入框（shared 组件）——回车发送后弹窗消失，回复用碎碎念同款显示（说话动画 +
  // 气泡 10s），只多一步用户输入。记忆经宿主 /chat 读写，同一实例的浏览器与桌面共享。
  // 弹窗跟随身体命中区 this.hit（桌宠在视频中间，视频框右上角 ≠ 宠物右上角），超出视口自动夹回；
  // 弹窗是窗口内 DOM，期间整窗保持可交互，关闭后恢复命中区穿透。
  /** 悬停时粘贴一张图：弹窗没开就带着图打开，开着就塞进去；纯文字交给系统自己处理。 */
  onPasteImage(e) {
    if (!this.hoverBody) return;
    // 焦点在输入框里是正常粘贴，抢了会把文字粘丢——那种情况弹窗自己会接
    const active = document.activeElement;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) return;
    const file = S.firstImageFromClipboard(e.clipboardData);
    if (!file) return;
    e.preventDefault();
    if (this.chatMount) {
      void this.chatMount.setImageFile(file);
      return;
    }
    this.showChatFromMenu(file);
  },

  /** 立刻拍一帧交给宿主识屏（右键「看一眼屏幕」）。失败只打日志，不弹提示——背景行为以安静为底色。 */
  lookAtScreen() {
    const watch = window.dshScreenWatch;
    if (!watch || typeof watch.snapNow !== 'function') return;
    watch
      .snapNow()
      .then((r) => {
        if (r && r.ok === true) return;
        console.info('[fish-body] 看一眼屏幕失败：' + String((r && r.reason) || 'unknown'));
      })
      .catch(() => {
        /* 拿不到画面/宿主拒收：日志已在 screen.js 里留过 */
      });
  },

  /** 截一帧（主进程取宠物所在屏）；形状与浏览器侧 EncodedImage 一致，拿不到就抛给调用方决定。 */
  async captureEncoded() {
    if (!window.petBridge || typeof window.petBridge.captureScreen !== 'function') {
      throw new Error('当前环境不支持截屏');
    }
    const shot = await window.petBridge.captureScreen();
    if (!shot) throw new Error('没有取到屏幕画面');
    return {
      base64: shot.data,
      mediaType: shot.mediaType,
      bytes: shot.bytes,
      width: shot.width,
      height: shot.height,
      resized: true,
      previewUrl: 'data:' + shot.mediaType + ';base64,' + shot.data,
    };
  },

  /** 截图快捷键：弹窗开着就把图塞进当前弹窗，没开就带着图打开；截不到也开弹窗把原因写出来。 */
  async screenshotFromShortcut() {
    let encoded;
    try {
      encoded = await this.captureEncoded();
    } catch (error) {
      const reason = '截屏失败：' + (error && error.message ? error.message : error);
      if (this.chatMount) {
        this.chatMount.flash(reason);
        return;
      }
      this.showChatFromMenu();
      if (this.chatMount) this.chatMount.flash(reason);
      return;
    }
    if (this.chatMount) {
      this.chatMount.setEncoded(encoded);
      return;
    }
    this.showChatFromMenu(undefined, encoded);
  },

  showChatFromMenu(image, encoded) {
    if (this.chatMount) {
      this.chatMount.close();
      this.chatMount = null;
      return; // 已开着：先关旧的
    }
    // 语音接口同样走 bridge 地址；念不念由 say.voiceTo 决定（本端身份启动时已 setSurface('desktop')）
    S.setVoiceBase(BASE);
    const m = S.mountChatDialog({
      petId: this.pet.id,
      baseUrl: BASE + '/chat',
      surface: 'desktop',
      x: Math.max(4, this.hit.getBoundingClientRect().right + 6),
      y: Math.max(4, this.hit.getBoundingClientRect().top + 6),
      // 拖拽落到宠物身上时直接带着图开弹窗
      ...(image ? { initialImage: image } : {}),
      // 截图快捷键：截到的帧是 base64，没有 File
      ...(encoded ? { initialEncoded: encoded } : {}),
      // 截屏：主进程取宠物所在屏的一帧（JPEG base64），形状与浏览器侧一致
      capture: () => this.captureEncoded(),
      // 弹窗同菜单：只允许在「窗口 ∩ 工作区」内显示，贴边时不被屏幕裁掉
      clamp: this.visibleClampRect(),
      onSent: () => {
        // 发送成功：回复已写进 S → 版本号变 → 挂着的长轮询立刻返回并弹气泡
        console.info('[fish-body] 对话已发送 pet=' + this.pet.id);
      },
      onClose: () => {
        this.chatMount = null;
        this.chatOpen = false;
        window.__dshPetDebug.chatOpen = false;
        this.syncInputBusy(); // 弹窗关：交还常规判定（菜单还开着的话仍保持忙）
        if (!this.menuOpen) this.setInteractive(false); // 无菜单时恢复命中区穿透
      },
    });
    this.chatMount = m;
    this.chatOpen = true; // 穿透守卫：弹窗期间整窗保持可交互
    window.__dshPetDebug.chatOpen = true;
    // 内置 hook 点：hook-chat-open.wav 在每次新开窗时响一下（上面那条「已开着先关旧的」分支不算）。
    this.playHookSfx('chat-open');
    this.syncInputBusy();
    this.setInteractive(true);
  },

  // 快捷键「按住 M 说话」的两端：按下时若没有弹窗就先开一个，再让它开录；松开只收尾、不关窗，
  // 识别结果落进输入框等用户确认（不自动发送）。
  startHearChat() {
    if (!this.chatMount) this.showChatFromMenu();
    if (this.chatMount) this.chatMount.startHear();
  },

  stopHearChat() {
    if (this.chatMount) this.chatMount.stopHear();
  },

  // 待办面板开关：面板占气泡槽（优先级最高），期间整窗保持可交互，关闭后交还命中区穿透。
  // 与浏览器半侧共用 shared/todo/panel，只有接口基址不同（桌面是 file:// 页面，必须绝对地址）。
  toggleTodo() {
    if (this.todoPanel) {
      this.closeTodo();
      return;
    }
    const panel = S.createTodoPanel({
      baseUrl: BASE + '/todos',
      onClose: () => this.closeTodo(),
      // 点宠物本体不收起：拖它走是常见需求，收起就没法一边看清单一边挪位置。
      keepOpenOn: (target) => typeof target?.closest === 'function' && target.closest('.pet-hit') !== null,
    });
    // replaceChildren 而不是 appendChild：气泡里还留着上一次渲染的行（碎碎念/余额），
    // 而 renderBubble 在面板开着时会提前返回、走不到清空那一步，不清就会叠在面板上方。
    this.bubble.replaceChildren(panel.el);
    this.todoPanel = panel;
    this.todoOpen = true;
    window.__dshPetDebug.todoOpen = true;
    this.renderBubble();
    this.syncInputBusy();
    this.setInteractive(true);
  },

  // 收起待办面板：摘掉面板节点、撤掉气泡变体类，再把槽位交回正常判定。
  closeTodo() {
    const panel = this.todoPanel;
    if (!panel) return;
    panel.dispose();
    this.todoPanel = null;
    this.todoOpen = false;
    window.__dshPetDebug.todoOpen = false;
    this.renderBubble();
    if (!this.menuOpen && !this.chatOpen) this.setInteractive(false);
  },

  // 「回到初始位置」菜单：停掉漫游/移动，清掉记住的位置（连存储一起），回到配置角落。
  // 必须走 clearCustomPos：只把字段置 null 的话，下次重启 Helper 又会从存储里把旧坐标读回来。
  goHome() {
    this.stopThrow();
    this.stopMove();
    this.clearCustomPos();
    this.position();
  },

  // 「重载配置」菜单：请宿主重启桌面 Helper，与设置页「保存」同一条重启路径（宿主 POST /reload →
  // syncDesktop）。不在渲染端就地重拉：窗口数量/display/size 由宿主按 DSH_PET_PETS 建，且全局轮询是
  // 一次性启动的（loopsStarted），就地重建会漏启新循环或留下旧定时器。
  // 本请求由即将被重启的进程发出，响应可能永远不回（宿主杀进程时回调地址已失效），故不 await、
  // 不重试，失败只记日志——重载本身就是把本进程换掉。
  reloadDesktop() {
    fetch(BASE + '/reload', { method: 'POST' }).catch((e) => {
      console.warn('[fish-body] 重载配置请求失败（宿主不可达？）', e);
    });
  },

  // 「重启插件」菜单：POST /plugin-restart，宿主重新组合本插件——有 HMR 时连新构建的宿主代码与
  // 本窗口一起换掉；没有 HMR 时只有本窗口重建。与 reloadDesktop 同一处境：本进程会被换掉，故不 await。
  reloadPlugin() {
    fetch(BASE + '/plugin-restart', { method: 'POST' }).catch((e) => {
      console.warn('[fish-body] 重启插件请求失败（宿主不可达？）', e);
    });
  },

  // 「显示位置」菜单：改这一只宠物的 display，写它自己的配置，再由宿主重载生效。取值直接来自菜单项，
  // 渲染端不做推导（当前状态以配置为准）。不就地开关窗：窗口是进程启动时按 DSH_PET_PETS 一次性建的。
  // 与 reloadDesktop 同一处境：选「仅网页/都不」时本进程会在重载中被换掉，故不 await、不重试。
  // 请求形状与失败判据走共享的 S.postPetConfig（网页端用同一份，只有后续动作不同）。
  setPetDisplay(display) {
    if (!display) return;
    this.postConfig({ kind: 'display', display }, '显示位置');
  },

  // 「渲染方式」菜单：三种后端互斥，改这一只宠物的 renderer。宿主写盘后 requestRestart 重建窗口，
  // 本进程随即被换掉——与 setPetDisplay 同一处境：不 await、不重试，失败只记日志。
  setPetRenderer(renderer) {
    if (!renderer) return;
    this.postConfig({ kind: 'renderer', renderer }, '渲染方式');
  },

  // 「大小」菜单：只改当前渲染方式的尺寸（宿主按 pet.renderer 落键）。size 缺省 = 删掉该覆盖，
  // 回落 pets[].size；窗口重建后新尺寸才生效，所以同样不 await、不重试。
  setPetSize(size) {
    if (size !== undefined && !Number.isFinite(size)) return;
    this.postConfig({ kind: 'size', size }, '改大小');
  },

  // 「模型」菜单：layered 皮肤 id / live2d `.model3.json` 相对路径。写入后同样由宿主重载生效；
  // 空串是合法的「回到缺省」，所以只拒非字符串（与 /pet-model 的取值口径一致）。
  setPetModel(model) {
    if (typeof model !== 'string') return;
    this.postConfig({ kind: 'model', model }, '模型');
  },

  /**
   * 五个「写配置」菜单的共用出口：共享层负责端点、请求体与失败判据，本端只记日志。
   *
   * 桌面端不看回执里的成品聚合——宿主写盘后会重启 Helper，本进程随即被换掉，重渲染没有意义。
   *
   * @param {object} intent - 改什么（见 shared/pet-config-actions 的 PetConfigIntent）。
   * @param {string} label - 日志里的动作名。
   */
  postConfig(intent, label) {
    S.postPetConfig(BASE, this.pet.id, intent)
      .then((result) => {
        if (!result.ok) console.warn('[fish-body] ' + label + '请求失败：' + (result.message || ''));
      })
      .catch((e) => {
        console.warn('[fish-body] ' + label + '请求失败（宿主不可达？）', e);
      });
  },

  // 「音色」菜单：给第三方语音实现（GSV）换嗓子。写的是 voice-providers.json，与 pets[] 无关，
  // 所以不重建窗口、不重启 Helper——下一句合成时 provider 自己切权重。请求走共享的 S.postPetConfig；
  // 成功后用回执里的 providers 刷新本地快照，让下次右键的勾选跟着走。
  setProviderVoice(provider, voice) {
    if (typeof provider !== 'string' || !provider || typeof voice !== 'string' || !voice) return;
    S.postPetConfig(BASE, this.pet.id, { kind: 'provider-voice', provider, voice })
      .then((result) => {
        if (!result.ok) {
          console.warn('[fish-body] 音色切换未成功 provider=' + provider + ' voice=' + voice);
          return;
        }
        this.voiceProviders = S.readVoiceProviders(result.providers);
      })
      .catch((e) => {
        console.warn('[fish-body] 音色切换请求失败（宿主不可达？）', e);
      });
  },

  /**
   * 自定义节点树 → DOM（custom 形态的渲染器）。
   *
   * tag 与样式白名单在 shared 的解析层已裁过，这里只做映射：不用 innerHTML，文本走 createTextNode，
   * 第三方内容因而没有注入面。样式键是 camelCase，直接赋给 el.style 即可。
   */
  renderTree(node) {
    const el = document.createElement(node.tag);
    if (node.style) {
      for (const [key, value] of Object.entries(node.style)) el.style[key] = value;
    }
    if (node.tag === 'img') {
      el.src = node.src || '';
      el.alt = '';
      return el;
    }
    // 文本与子节点可同时存在：先文本、后子节点（与 textContent + appendChild 的顺序一致）
    if (node.text) el.appendChild(document.createTextNode(node.text));
    for (const child of node.children || []) el.appendChild(this.renderTree(child));
    return el;
  },
});
