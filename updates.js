// An installed worker waits for consent. Other open tabs keep their drafts.
async function setupUpdates() {
  const settingsButton = byId("checkUpdates");
  const status = byId("updateStatus");
  const notice = byId("updateNotice");
  const install = byId("installUpdate");
  let registration;
  let activating = false;
  let reloadNeeded = false;
  let lastCheck = 0;
  let controlled = !!navigator.serviceWorker.controller;

  function showReady() {
    if (activating) return;
    settingsButton.textContent = install.textContent = "Обновить";
    status.textContent = "Обновление готово. Страница перезагрузится.";
    notice.hidden = false;
  }
  function watch(worker) {
    if (!worker) return;
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed" && controlled) showReady();
      if (worker.state === "redundant" && !activating) {
        status.textContent = "Не удалось загрузить обновление. Попробуй ещё раз.";
      }
      if (worker.state === "activated" && !reloadNeeded) {
        status.textContent = "Приложение готово к работе.";
      }
    });
  }

  async function connect() {
    if (!registration) {
      registration = await navigator.serviceWorker.register("./service-worker.js", {updateViaCache:"none"});
      registration.addEventListener("updatefound", () => watch(registration.installing));
      watch(registration.installing);
    }
    if (registration.waiting) showReady();
  }
  async function check(manual) {
    if (activating) return;
    if (!manual && (document.hidden || Date.now() - lastCheck < 3600000)) return;
    lastCheck = Date.now();
    if (manual) status.textContent = "Проверяем обновления…";
    try {
      await connect();
      if (registration.waiting || reloadNeeded) return showReady();
      await registration.update();
      if (registration.waiting || reloadNeeded) showReady();
      else if (manual) status.textContent = registration.installing ? "Загружаем обновление…" : "Обновлений нет.";
    } catch {
      if (manual) status.textContent = "Не удалось проверить обновления. Проверь подключение.";
    }
  }
  async function apply() {
    if (activating) return;
    const modal = getActiveModalBackdrop();
    if ((modal && modal !== dom.settingsModal) || byId("explore").open || syncInProgress) {
      showToast("Заверши редактирование или синхронизацию перед обновлением.");
      return;
    }
    activating = true;
    try {
      if (!await savePendingNotes()) throw Error("Сначала сохрани изменения.");
      if (reloadNeeded) return location.reload();
      if (!registration?.waiting) {
        activating = false;
        return check(true);
      }
      document.body.inert = true;
      registration.waiting.postMessage({type:"APPLY_UPDATE"});
      setTimeout(() => {
        document.body.inert = false;
        activating = false;
        status.textContent = "Обновление задерживается. Повтори попытку.";
      }, 10000);
    } catch (error) {
      document.body.inert = false;
      activating = false;
      showToast(error.message);
    }
  }
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!controlled) { controlled = true; return; }
    if (activating) return location.reload();
    reloadNeeded = true;
    showReady();
  });
  install.onclick = apply;
  byId("laterUpdate").onclick = () => { notice.hidden = true; };
  byId("updateControls").hidden = false;
  settingsButton.onclick = () => reloadNeeded || registration?.waiting ? apply() : check(true);
  document.addEventListener("visibilitychange", () => check(false));
  window.addEventListener("online", () => { lastCheck = 0; check(false); });
  lastCheck = Date.now();
  try { await connect(); } catch { status.textContent = "Проверка обновлений пока недоступна."; }
}
