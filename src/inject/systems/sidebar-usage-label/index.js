(() => {
  // 沿用原系统标识和开关，保留用户的启停选择和硬屏蔽配置。
  // Preserve the system ID and preference for existing switches and hard disables.
  const runtime = window.__codexProRuntime;
  if (!runtime) return;
  const systemName = "sidebar-usage-label";

  // 仅在设置入口可用时订阅共享数据，避免额外的轮询和页面观察器。
  // Subscribe only with a settings trigger, without adding polling or DOM observers.
  runtime.registerSystem(systemName, () => {
    const view = runtime.systemModules.settingsMenu?.view;
    if (!view) return;
    const controller = new AbortController();
    runtime.lifecycle.replaceController(systemName, controller);
    const usageData = runtime.systemModules.usageData;
    const label = document.createElement("span");
    label.className = "codex-pro-settings-prefix";
    label.setAttribute("data-codex-pro-titlebar-usage-label", "");
    let periodKey = "";
    let mounted = false;

    // 切换界面语言时只更新提示，不重新订阅额度。
    // Refresh the tooltip on locale changes without resubscribing.
    function sync() {
      label.title = periodKey
        ? runtime.i18n.t("titlebarUsage.remaining", {
            period: runtime.i18n.t(periodKey), percent: label.textContent,
          })
        : runtime.i18n.t("settings.sidebarUsage.label");
    }

    // 优先使用五小时窗口，包括 0%；仅在该窗口不存在时使用周额度。
    // Prefer the five-hour window even at 0%, using weekly only when absent.
    function render(usage) {
      const short = usageData.windowRemaining(usage, 5 * 60 * 60);
      const value = short.visible ? short : usageData.weeklyRemaining(usage);
      periodKey = !usage ? "" : short.visible ? "usage.window.fiveHours" : "usage.window.oneWeek";
      if (label.textContent !== value.text) label.textContent = value.text;
      sync();

      // 不含百分比窗口的有效响应不占位，等待数据或请求失败时保留横杠。
      // Hide for valid responses without quota windows, keeping dashes while pending or offline.
      if (mounted !== value.visible) {
        mounted = value.visible;
        view.setTriggerPrefix(mounted ? label : null);
      }
    }

    // 关闭或热注入时释放入口和订阅，其他用量显示可继续刷新。
    // Release this prefix and subscription on teardown while other consumers keep refreshing.
    controller.signal.addEventListener("abort", () => view.setTriggerPrefix(null), { once: true });
    usageData.subscribe(render, controller.signal);
    return { sync };
  }, { enableSetting: "enableSidebarUsageLabel" });
})();
