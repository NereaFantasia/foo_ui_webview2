# DSP 音效处理 API

`dsp` 命名空间提供 DSP 效果器链检查、重排与预设应用能力。

## DSP API - 效果器管理

> [!NOTE]
> `dsp.getActivePreset` 与 `dsp.setActivePreset` 未在 C++ 端点注册；如需读写当前激活的预设名称，请改用 `config.getActiveDspPreset` 与 `config.setActiveDspPreset`。

### dsp.getChain

<!-- api-schema:begin dsp.getChain -->
获取当前生效的 DSP 效果器链及匹配的活动预设信息（若未匹配预设则返回 null）

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `dsps` | `DspChainEntry[]` | 按音频处理顺序排列的活动 DSP 条目列表 |
| `dsps[].index` | `integer` | 在 DSP 链中的索引位置 |
| `dsps[].guid` | `string` | 效果器处理器的 GUID 标识符（格式形如 `{...}`） |
| `dsps[].name` | `string` | 效果器处理器的显示名称 |
| `activePreset` | `string \| null` | 当前匹配的预设名称；当活动链未匹配任何预设（如经由 `addDsp`、`removeDsp`、`moveDsp` 或 `setChain` 修改后）时为 `null`。宿主为 `audio.commitSplice` 加入的处理器不算修改 |
| `activePresetIndex` | `integer` | 选中预设在 `dsp.getPresets` 预设列表中的序号；未选中任何预设时为 `-1` |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 手动修改活动链（调用 `addDsp`、`removeDsp`、`moveDsp` 或 `setChain`）会使当前链脱离预设绑定，此后 `activePreset` 为 `null`，`activePresetIndex` 为 `-1`。

### dsp.getPresets

<!-- api-schema:begin dsp.getPresets -->
获取用户配置目录中已保存的全部 DSP 预设列表及当前选中的预设序号

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `presets` | `DspPresetEntry[]` | 配置目录中保存的全部预设列表（按枚举顺序排列） |
| `presets[].index` | `integer` | 在预设列表中的索引序号（可直接传入 `dsp.applyPreset`） |
| `presets[].name` | `string` | 预设名称（对应用户配置目录 `dsp-presets` 下的文件名） |
| `presets[].active` | `boolean` | 是否为当前处于激活状态的预设 |
| `count` | `integer` | `presets` 列表包含的预设总数 |
| `selectedIndex` | `integer` | 当前选中的预设索引序号；未选中任何预设时为 `-1` |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 预设文件持久化保存在用户配置目录的 `dsp-presets/<名称>.fb2k-dsp`。

### dsp.applyPreset

<!-- api-schema:begin dsp.applyPreset -->
将指定 DSP 预设应用为当前活动链（支持按预设索引或名称指定，两者均传入时以 `index` 为准）；整条替换当前活动效果器链且不改写磁盘预设文件；名称匹配严格区分大小写（存在同名预设时匹配首个）；未指定任何参数以 `INVALID_PARAMS` 失败，索引超出范围以 `INVALID_INDEX` 失败，未查得匹配预设名称以 `NOT_FOUND` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `index` | `integer` | 否 | 目标预设在 `dsp.getPresets` 中的索引序号。不小于 `0`。 |
| `name` | `string` | 否 | 目标预设的完整名称（区分大小写） |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `appliedPreset` | `string` | 成功应用并生效的预设名称 |
| `appliedIndex` | `integer` | 成功应用并生效的预设索引序号 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 必须传入 `name` 或 `index` 至少一项（两者均缺失以 `INVALID_PARAMS` 失败）；同时传入时以 `index` 为准。

```javascript
// 按名称
await fb2k.invoke('dsp.applyPreset', { name: 'My Preset' });
// 按索引
await fb2k.invoke('dsp.applyPreset', { index: 0 });
```

> 应用预设将全量替换当前活动链（包含各效果器的内部参数配置）；该操作仅更新内存活动链，不会改写磁盘预设文件。

### dsp.getAvailable

<!-- api-schema:begin dsp.getAvailable -->
列出 foobar2000 DSP 管理器中可选的处理器及其配置支持状态

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `dsps` | `DspAvailableEntry[]` | 按服务枚举顺序排列的可选处理器 |
| `dsps[].guid` | `string` | 处理器的 GUID 标识符（格式形如 `{...}`，作为 `addDsp` 与 `setChain` 的参数） |
| `dsps[].name` | `string` | 效果器处理器的显示名称 |
| `dsps[].hasConfig` | `boolean` | 该处理器是否提供专属参数配置对话框 |
| `count` | `integer` | `dsps` 中的条目数 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dsp.addDsp

<!-- api-schema:begin dsp.addDsp -->
以默认参数将指定的 DSP 效果器插入当前活动链的指定位置

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `guid` | `string` | 是 | 待添加处理器的 GUID 标识符（取自 `dsp.getAvailable`）。不能为空。 |
| `position` | `integer` | 否 | 插入的目标索引位置；传入 `-1` 或超出链尾的数值均表示追加至末尾。默认 `-1`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `addedDsp` | `string` | 成功加入的处理器的显示名称 |
| `position` | `integer` | 插入条目在活动链中的实际位置序号 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```javascript
// 获取可用 DSP 列表，然后添加
const available = await fb2k.invoke('dsp.getAvailable');
if (available.success === false) throw new Error(available.error);
const eq = available.dsps.find(d => d.name === 'Equalizer');
if (eq) {
    await fb2k.invoke('dsp.addDsp', { guid: eq.guid });
}
```

### dsp.removeDsp

<!-- api-schema:begin dsp.removeDsp -->
从当前活动链中移除指定位置的 DSP 效果器条目

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `index` | `integer` | 是 | 待移除条目在活动链中的索引位置。不小于 `0`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `removedDsp` | `string` | 成功移除的处理器的显示名称 |
| `removedIndex` | `integer` | 该条目在移除前所处的索引位置 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dsp.moveDsp

<!-- api-schema:begin dsp.moveDsp -->
将当前活动链中的指定条目移动至目标位置并保留现有参数；重排效果器顺序时优先使用此方法（`setChain` 会以默认参数重建各项）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `from` | `integer` | 是 | 待移动条目的当前索引位置。不小于 `0`。 |
| `to` | `integer` | 是 | 条目重排后的目标索引位置。不小于 `0`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `movedDsp` | `string` | 移动的处理器的显示名称；当 `from === to` 未发生实际位移时缺省 |
| `from` | `integer` | 移动操作前的原始索引位置 |
| `to` | `integer` | 移动操作完成后的目标索引位置 |
| `message` | `string` | 状态提示文本；当 `from === to` 时固定为 `"No change needed"` |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 无论升序或降序移动，返回的 `to` 均与传入的目标索引一致；重排效果器顺序应始终使用本接口（`setChain` 只接受 `guid`，按默认预设重建每个效果器）。

### dsp.setChain

<!-- api-schema:begin dsp.setChain -->
全量替换当前生效的 DSP 效果器链（各项均按处理器默认配置构建，传入空列表代表清空链）；若任一条目无法解析为已安装的处理器，整次调用以失败返回且保持原活动链不变

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `dsps` | `DspChainSpec[]` | 是 | 替换后的新 DSP 链列表（按音频处理顺序排列，传入空数组代表清空链） |
| `dsps[].guid` | `string` | 是 | 待添加处理器的 GUID 标识符（取自 `dsp.getAvailable`）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `count` | `integer` | 链重置后包含的效果器条目总数 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

任意一项无法解析时整次调用被拒绝且**活动链保持不变**，错误信息带出错下标：

| 情况 | `error` | `code` |
| --- | --- | --- |
| `dsps` 缺失 | `dsps is required` | `INVALID_PARAMS` |
| `dsps` 不是数组 | `dsps must be an array` | `INVALID_PARAMS` |
| 元素不是对象 | `dsps[0] must be an object` | `INVALID_PARAMS` |
| 缺 `guid` 或为空串 | `dsps[0].guid is required` | `INVALID_PARAMS` |
| `guid` 不是字符串 | `dsps[0].guid must be a string` | `INVALID_PARAMS` |
| 包含未知属性键 | `unknown parameter 'dsps[0].index'` | `INVALID_PARAMS` |
| GUID 格式非法 | `dsps[0]: Invalid GUID format: <值>` | `INVALID_PARAMS` |
| GUID 合法但该 DSP 未安装 | `dsps[0]: DSP not found or no default preset: <值>` | `NOT_FOUND` |

传入空数组可直接清空整条效果器链并返回 `count: 0`；数组元素仅接受 `guid` 属性（`dsp.getChain` 返回的条目包含 `index` 与 `name`，直接通过 `fb2k.invoke` 调用时须提前映射剔除多余字段；SDK 的 `fb.dsp.setChain` 会自动完成清洗映射）。

```javascript
await fb2k.invoke('dsp.setChain', {
    dsps: [
        { guid: '{EQ-GUID-HERE}' },
        { guid: '{LIMITER-GUID-HERE}' }
    ]
});
```

> 传入空数组将清空整条活动链。由于该接口仅接收 `guid`，各效果器均按其默认预设加载；参数能否保留取决于具体 DSP 组件的内部实现（多数 foobar2000 内置效果器把参数保存在全局配置里，因而保留设置；VST 包装器或部分第三方 DSP 按实例保存参数，会重置回默认值）。不可将 `dsp.getChain` 的返回对象原样回传至 `setChain` 执行重排；重排效果器应使用 `dsp.moveDsp`。

### dsp.getEqualizer

<!-- api-schema:begin dsp.getEqualizer -->
读取内置均衡器：是否可用、当前活动链中是否有均衡器，以及 18 段增益。链中有多个均衡器时读取第一个。收到 `audio:dspPresetChanged` 时重新读取；本页面自己的写入同样触发该事件。

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `available` | `boolean` | 内置均衡器是否已安装，且以本接口读写的 18 段格式保存设置 |
| `enabled` | `boolean` | 当前活动链中是否有均衡器 |
| `gains` | `integer[] \| null` | 各段增益，单位 dB，顺序与 `frequencies` 一致；均衡器未启用或不可用时为 `null`。按均衡器实际生效的值报告，其他写入者可能写入 −20 到 20 以外的值 |
| `frequencies` | `integer[]` | 各段的中心频率，单位 Hz，从 55 到 20000 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```js
const eq = await fb2k.invoke('dsp.getEqualizer');
if (eq.success === false) throw new Error(eq.error);
if (eq.enabled && eq.gains) {
    eq.frequencies.forEach((hz, i) => console.log(`${hz} Hz: ${eq.gains[i]} dB`));
}
```

内置均衡器固定为 18 段，从 55 Hz 到 20 kHz，增益为 −20 到 +20 的整数分贝，没有 Q 值，也没有前置增益。均衡器组件未安装，或其设置格式不是本接口读写的 18 段格式时，`available` 为 `false`。

要与原生均衡器面板、DSP 管理器和其他页面保持同步，在收到 `audio:dspPresetChanged` 时重新读取。页面自己调用 `dsp.setEqualizer` 也会发出该事件，因此用户拖动滑块期间应忽略重读的结果，松手后再刷新，否则在途的旧值会让滑块回跳。

### dsp.setEqualizer

<!-- api-schema:begin dsp.setEqualizer -->
写入内置均衡器的增益，或启用、停用它，返回写入后的状态。启用时把均衡器插到当前活动链的链首，增益取 `gains`，不传则各段为 0 dB。停用时移除链中全部均衡器，增益随之丢失，重新启用时须再传 `gains`。只传 `gains` 时写入第一个均衡器，链中没有均衡器时以 `NOT_FOUND` 失败。两个键都不传、`gains` 与 `enabled: false` 同时传入，或 `gains` 不是恰好 18 项，均以 `INVALID_PARAMS` 失败；均衡器不可用（`available` 为 `false`）时以 `NOT_SUPPORTED` 失败。宿主不合并调用，每次改变状态的调用写一次 DSP 链。增益写入持续到达期间，foobar2000 2.25 及以上版本以较低延迟应用改动，直到 5 秒内没有新的写入。较低延迟在第一次写入之后不久才生效，因此在拖动开始时写入一次未改动的增益，可以让第一次改动更早生效。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `gains` | `integer[]` | 否 | 18 段各自的增益，单位 dB，顺序与 `dsp.getEqualizer` 返回的 `frequencies` 一致。每一项取值 `-20` 到 `20`（含端点）。 |
| `enabled` | `boolean` | 否 | `true` 启用均衡器，`false` 停用 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `available` | `boolean` | 内置均衡器是否已安装，且以本接口读写的 18 段格式保存设置 |
| `enabled` | `boolean` | 当前活动链中是否有均衡器 |
| `gains` | `integer[] \| null` | 各段增益，单位 dB，顺序与 `frequencies` 一致；均衡器未启用或不可用时为 `null`。按均衡器实际生效的值报告，其他写入者可能写入 −20 到 20 以外的值 |
| `frequencies` | `integer[]` | 各段的中心频率，单位 Hz，从 55 到 20000 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```js
// 启用均衡器并提升低音
await fb2k.invoke('dsp.setEqualizer', {
    enabled: true,
    gains: [6, 5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
});

// 停用均衡器，上面的增益随之丢失
await fb2k.invoke('dsp.setEqualizer', { enabled: false });
```

拖动滑块时，某一段的整数分贝值每变化一次，就发送一次完整的 `gains` 数组。每次改变增益的调用写一次 DSP 链，与原生均衡器面板每动一格写一次相同。

只传 `gains` 不会启用均衡器。如果其他窗口在此期间停用了均衡器，调用以 `NOT_FOUND` 失败，不会撤销那次停用。

### dsp.showConfig

<!-- api-schema:begin dsp.showConfig -->
打开当前活动链中某一项的原生设置对话框，对话框关闭后才应答；对话框打开期间调用不会超时。对话框里的每次改动立即写入该项。取消能否恢复原设置取决于该处理器，内置均衡器会恢复。对话框的所有者是发起调用的页面所在的顶层窗口，面板页面为 foobar2000 主窗口；对话框关闭前，所有者窗口处于禁用状态。索引超出最后一项以 `INVALID_INDEX` 失败，`guid` 与该项不符以 `STALE_TARGET` 失败，处理器没有设置对话框以 `NOT_SUPPORTED` 失败，经本方法打开的另一个对话框尚未关闭时以 `BUSY` 失败。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `index` | `integer` | 是 | 该项在 `dsp.getChain` 中的位置。不小于 `0`。 |
| `guid` | `string` | 否 | 指定位置应有的处理器 GUID，取自 `dsp.getChain`。GUID 不符时调用以 `STALE_TARGET` 失败。同一处理器的多个实例共用一个 GUID。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `changed` | `boolean` | 对话框最后接受的预设是否与打开时的预设不同 |
| `targetGone` | `boolean` | 写回设置时是否发现索引越界或该位置的处理器 GUID 已变。发现后，宿主会丢弃本次及后续改动 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

```js
const chain = await fb2k.invoke('dsp.getChain');
if (chain.success === false) throw new Error(chain.error);
const entry = chain.dsps[0];
if (entry) {
    const res = await fb2k.invoke('dsp.showConfig', { index: entry.index, guid: entry.guid });
    if (res.success && res.changed) console.log(`${entry.name} 的设置已改动`);
}
```

只为 `dsp.getAvailable` 中 `hasConfig` 为 `true` 的处理器提供设置按钮。用户关闭对话框后 Promise 才会落定，可能长达数分钟。

对话框打开期间的改动即时写入，播放中可以听到，也会发出 `audio:dspPresetChanged`。对话框打开期间该项被移除或移动时，此后对话框里的改动均被丢弃，`targetGone` 为 `true`。
