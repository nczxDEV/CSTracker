window.presentAnalysisWindow = async function () {
  try {
    await window.__TAURI__?.core?.invoke("present_analysis_window");
  } catch (error) {
    console.warn("Could not present the analysis window:", error);
  }
  // Hidden WebViews can throttle frame callbacks. Start the clock only
  // after showing the native window and letting the opening frame paint.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
};
