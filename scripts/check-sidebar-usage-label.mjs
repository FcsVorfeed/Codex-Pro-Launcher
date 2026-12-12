import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { buildInjectionModulePaths } from "../src/launcher/injection-manifest.mjs";

// 运行真实额度计算和标题栏系统，只模拟数据推送与齿轮入口。
// Run real quota calculations and the title-bar system, mocking only updates and the trigger.
let prefix;
let render;
let signal;
let start;
const runtime = {
  lifecycle: { replaceController() {} },
  systemModules: { settingsMenu: { view: { setTriggerPrefix: (node) => { prefix = node; } } } },
  registerSystem(name, callback, options) {
    assert.equal(name, "sidebar-usage-label");
    assert.equal(options.enableSetting, "enableSidebarUsageLabel");
    start = callback;
  },
};
const context = vm.createContext({
  AbortController, window: { __codexProRuntime: runtime },
  document: { createElement: () => ({ setAttribute() {} }) },
});
for (const path of ["core/i18n.js", "systems/usage-data/quota-source.js", "systems/sidebar-usage-label/index.js"]) {
  vm.runInContext(await readFile(new URL("../src/inject/" + path, import.meta.url), "utf8"), context);
}
runtime.systemModules.usageData.subscribe = (listener, subscription) => {
  render = listener;
  signal = subscription;
  listener(null);
};
const controller = new AbortController();
runtime.lifecycle.replaceController = (_, instance) => controller.signal.addEventListener("abort", () => instance.abort());
runtime.i18n.setLocale("zh-CN");
const instance = start();
assert.equal(prefix.textContent, "--%");
assert.equal(prefix.title, "标题栏剩余额度");

// 窗口顺序可变，五小时耗尽或读数未知均不能被周窗口覆盖。
// Window order varies; depleted or unknown short quota must not be replaced by weekly quota.
const week = { limit_window_seconds: 604800, used_percent: 8 };
const short = { limit_window_seconds: 18000, used_percent: 100 };
render({ rate_limit: { primary_window: week, secondary_window: short } });
assert.equal(prefix.textContent, "0%");
assert.match(prefix.title, /5 小时/);
for (const used_percent of [null, undefined, "", NaN, Infinity]) {
  render({ rate_limit: { primary_window: { ...short, used_percent }, secondary_window: week } });
  assert.equal(prefix.textContent, "--%");
}
render({ rate_limit: { secondary_window: { ...short, used_percent: 0 } } });
assert.equal(prefix.textContent, "100%");
render({ rate_limit: { primary_window: week } });
assert.equal(prefix.textContent, "92%");
assert.match(prefix.title, /1 周/);
runtime.i18n.setLocale("en-US");
instance.sync();
assert.match(prefix.title, /1 week/);
runtime.i18n.setLocale("ja-JP");
instance.sync();
assert.match(prefix.title, /1 週間/);

// 无对应窗口时清除标签，恢复后可重挂，关闭时同时释放订阅。
// Hide unmatched windows, remount on recovery and release the subscription on disable.
render({ rate_limit: { primary_window: { limit_window_seconds: 60 } } });
assert.equal(prefix, null);
render(null);
assert.equal(prefix.textContent, "--%");
render({ rate_limit: { secondary_window: week } });
assert.equal(prefix.textContent, "92%");
controller.abort();
assert.equal(signal.aborted, true);
assert.equal(prefix, null);

// 单独使用标题栏时仍注入一次共享源，全部关闭时不加载数据或设置分区。
// Load the source once even with only the title bar, omitting data and settings when all are disabled.
const others = ["usage-panel", "context-usage-inline"];
for (const disabled of [[], others, [...others, "sidebar-usage-label"]]) {
  const paths = buildInjectionModulePaths(disabled).map((parts) => parts.join("/"));
  const enabled = !disabled.includes("sidebar-usage-label");
  assert.equal(paths.filter((p) => p.endsWith("usage-data/quota-source.js")).length, enabled ? 1 : 0);
  assert.equal(paths.filter((p) => p.includes("/sidebar-usage-label/")).length, enabled ? 2 : 0);
}
console.log("title bar quota checks passed");
