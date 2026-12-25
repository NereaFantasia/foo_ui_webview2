/**
 * credential.* 的实机回归：在发起调用的页面的作用域里写入、读取、列出与删除凭据，并核对各项上限。
 *
 * 页面须是模板目录、开发服务器或 URL 页面，内置页面与组件目录中的页面以 PERMISSION_DENIED 失败，
 * 此时套件记为 blocked。credential.create 会弹出对话框，这里只测它的参数检查。
 * 套件写入的凭据名都带 runId 前缀，结束时删除。不涉及播放与音量。
 */

import {
    blockedError,
    closeClient,
    connectBridgePage,
    createBridge,
    createRecorder,
    report,
} from "./lib/e2e-harness.mjs";

const recorder = createRecorder();
const runId = `e2e-cred-${Date.now()}`;
const marker = `secret-${runId}`;

let client;
let bridge;
let fatalError;
let blocked = false;
const created = new Set();

async function call(method, params) {
    const outcome = await bridge.invokeRaw(method, params);
    return outcome?.kind === "result" ? outcome.value : { rejected: outcome };
}

function failedWith(result, code) {
    return result?.success === false && result.code === code;
}

async function store(name, fields) {
    created.add(name);
    return call("credential.store", { name, fields });
}

try {
    ({ client } = await connectBridgePage());
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: 15000 });

    const before = await call("credential.list");
    if (failedWith(before, "PERMISSION_DENIED")) {
        throw blockedError("这个页面不能使用凭据：请连接模板目录、开发服务器或 URL 页面", before);
    }

    // CR-01 写入后读回
    const name = `${runId}-a`;
    const stored = await store(name, { apiKey: marker, note: "中文值" });
    const read = await call("credential.get", { name });
    recorder.assertCase(
        "CR-01 credential.store then credential.get returns the fields and updatedAt",
        stored?.success === true && read?.found === true && read.fields?.apiKey === marker &&
            read.fields?.note === "中文值" && Number.isInteger(read.updatedAt) &&
            Math.abs(read.updatedAt - Date.now()) < 600000,
        { stored, read: { ...read, fields: read?.fields && Object.keys(read.fields) } },
        { found: true },
    );

    // CR-02 同名替换
    const replaced = await store(name, { apiKey: `${marker}-2` });
    const reread = await call("credential.get", { name });
    recorder.assertCase(
        "CR-02 storing under the same name replaces every field",
        replaced?.success === true && reread?.fields?.apiKey === `${marker}-2` && !("note" in (reread?.fields ?? {})),
        { keys: reread?.fields && Object.keys(reread.fields) },
        { keys: ["apiKey"] },
    );

    // CR-03 列表：按名字排序，不含字段值
    await store(`${runId}-b`, { token: marker });
    const list = await call("credential.list");
    const mine = (list?.credentials ?? []).filter((c) => c.name.startsWith(runId));
    const sorted = [...(list?.credentials ?? [])].map((c) => c.name);
    recorder.assertCase(
        "CR-03 credential.list names each saved credential with updatedAt, sorted by name, without values",
        list?.success === true && mine.length === 2 && mine.every((c) => Number.isInteger(c.updatedAt)) &&
            JSON.stringify(sorted) === JSON.stringify([...sorted].sort()) && !JSON.stringify(list).includes(marker),
        { mine },
        { count: 2 },
    );

    // CR-04 删除；CR-05 不存在的凭据
    const removed = await call("credential.remove", { name: `${runId}-b` });
    const gone = await call("credential.get", { name: `${runId}-b` });
    const removedAgain = await call("credential.remove", { name: `${runId}-b` });
    recorder.assertCase(
        "CR-04 credential.remove deletes the credential, and deleting it again succeeds",
        removed?.success === true && gone?.found === false && removedAgain?.success === true,
        { removed, gone, removedAgain },
        { found: false },
    );
    recorder.assertCase(
        "CR-05 credential.get of an unknown name answers found: false without fields",
        gone?.success === true && gone.found === false && !("fields" in gone) && !("updatedAt" in gone),
        gone,
        { success: true, found: false },
    );

    // CR-06 credential.store 的上限
    const many = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`f${i}`, "v"]));
    const longValue = "v".repeat(8 * 1024 + 1);
    const limits = {
        fields17: await call("credential.store", { name: `${runId}-x`, fields: many }),
        value8k: await call("credential.store", { name: `${runId}-x`, fields: { k: longValue } }),
        name65: await call("credential.store", { name: "n".repeat(65), fields: { k: "v" } }),
        empty: await call("credential.store", { name: `${runId}-x`, fields: {} }),
        key65: await call("credential.store", { name: `${runId}-x`, fields: { ["k".repeat(65)]: "v" } }),
    };
    created.add(`${runId}-x`);
    const atLimit = await store(`${runId}-y`, { k: "v".repeat(8 * 1024), [`${"k".repeat(64)}`]: "v" });
    recorder.assertCase(
        "CR-06 credential.store rejects 17 fields, values over 8 KiB, names and keys over 64 characters and empty fields with INVALID_PARAMS, without echoing values",
        Object.values(limits).every((r) => failedWith(r, "INVALID_PARAMS")) &&
            !JSON.stringify(limits).includes("vvvvvvvv") && atLimit?.success === true,
        { limits: Object.fromEntries(Object.entries(limits).map(([k, r]) => [k, r?.error])), atLimit },
        { code: "INVALID_PARAMS" },
    );

    // CR-07 credential.create 的参数检查，在弹出对话框之前
    const field = { key: "k", label: "Key" };
    const createChecks = {
        duplicateKey: await call("credential.create", { name: `${runId}-c`, label: "L", fields: [field, field] }),
        fields17: await call("credential.create", {
            name: `${runId}-c`, label: "L", fields: Array.from({ length: 17 }, (_, i) => ({ key: `k${i}`, label: "L" })),
        }),
        label65: await call("credential.create", { name: `${runId}-c`, label: "L".repeat(65), fields: [field] }),
        fieldLabel65: await call("credential.create", { name: `${runId}-c`, label: "L", fields: [{ key: "k", label: "L".repeat(65) }] }),
        noFields: await call("credential.create", { name: `${runId}-c`, label: "L", fields: [] }),
    };
    recorder.assertCase(
        "CR-07 credential.create rejects duplicate keys, 17 fields, labels over 64 characters and no fields with INVALID_PARAMS",
        Object.values(createChecks).every((r) => failedWith(r, "INVALID_PARAMS")),
        Object.fromEntries(Object.entries(createChecks).map(([k, r]) => [k, r?.code])),
        { code: "INVALID_PARAMS" },
    );

    // CR-08 每个作用域最多 64 条
    const existing = (await call("credential.list"))?.credentials?.length ?? 0;
    let overflow;
    for (let i = existing; i <= 64; i++) {
        const result = await store(`${runId}-n${String(i).padStart(2, "0")}`, { k: "v" });
        if (i === 64) overflow = result;
    }
    const countAfter = (await call("credential.list"))?.credentials?.length;
    recorder.assertCase(
        "CR-08 a page holds at most 64 credentials; one more fails with RESOURCE_LIMIT",
        failedWith(overflow, "RESOURCE_LIMIT") && countAfter === 64,
        { existing, overflow, countAfter },
        { code: "RESOURCE_LIMIT", count: 64 },
    );

    // CR-09 凭据不在 config.* 的存储里
    const all = await call("config.getAll");
    const exported = await call("config.export");
    recorder.assertCase(
        "CR-09 credentials are not in config.getAll or config.export",
        all?.success === true && exported?.success === true && !JSON.stringify([all, exported]).includes(marker),
        { getAll: all?.success, export: exported?.success },
        { containsMarker: false },
    );
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
} finally {
    if (bridge) {
        for (const name of created) await call("credential.remove", { name }).catch(() => {});
    }
    await closeClient(client);
}

process.exit(report({ recorder, blocked, fatalError, extra: { suite: "e2e-credential", runId } }));
