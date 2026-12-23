(() => {
  let opening = false;
  window.openDemoStudio = async () => {
    if (opening) return;
    opening = true;

    try {
      if (!window.__TAURI__?.core?.invoke) throw new Error("Open the desktop app to use Demo Studio.");
      await window.__TAURI__.core.invoke("open_demo_analyzer");

    } catch (error) { alert(String(error)); }
    finally { opening = false; }
  };
  document.getElementById("open-demo-studio")?.addEventListener("click", window.openDemoStudio);
})();
