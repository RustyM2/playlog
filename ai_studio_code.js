// Ключи хранения в localStorage
const STORAGE_KEY = "playlog_games_v1";
const SETTINGS_KEY = "playlog_settings_v1";

// Справочник статусов (как в бэклог-сервисах + твоём Notion)
const STATUS_META = {
  all: { label: "Все" },
  playing: { label: "Играю" },
  completed: { label: "Пройдено" },
  planned: { label: "В планах" },
  dropped: { label: "Дропнул" }
};

// Стартовые примеры (включая игры с твоих скриншотов Notion)
const DEFAULT_GAMES = [
  {
    id: "witcher-3",
    title: "The Witcher 3: Wild Hunt",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/292030/header.jpg",
    status: "completed",
    platform: "PC",
    hours: 118,
    rating: 5,
    review: "Одна из лучших сюжетных RPG. Даже второстепенные заказы запоминаются, а дополнение «Кровь и вино» — идеальная точка.",
    updatedAt: 1734134400000
  },
  {
    id: "roboquest",
    title: "Roboquest",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/692890/header.jpg",
    status: "completed",
    platform: "PC",
    hours: 24,
    rating: 4,
    review: "Очень бодрый шутер-рогалик с крутым саундтреком и отзывчивой стрельбой. Отлично заходит на пару забегов вечером.",
    updatedAt: 1734048000000
  },
  {
    id: "elden-ring",
    title: "Elden Ring",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg",
    status: "playing",
    platform: "PC",
    hours: 52,
    rating: 5,
    review: "Огромный мир, где реально интересно сворачивать с дороги. Сейчас исследую окрестности столицы.",
    updatedAt: 1733961600000
  },
  {
    id: "hollow-knight",
    title: "Hollow Knight",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/header.jpg",
    status: "planned",
    platform: "PC",
    hours: 0,
    rating: 0,
    review: "",
    updatedAt: 1733875200000
  }
];

// Состояние интерфейса
let games = loadGames();
let settings = loadSettings();
let currentFilter = "all";
let currentSearch = "";
let currentSort = "newest";
let currentView = settings.viewMode || "grid";
let modalRating = 0;

// Элементы DOM
const statsSummary = document.getElementById("statsSummary");
const statusTabs = document.getElementById("statusTabs");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");
const viewGridBtn = document.getElementById("viewGridBtn");
const viewTableBtn = document.getElementById("viewTableBtn");
const gamesContainer = document.getElementById("gamesContainer");

// Модалка игры
const gameModal = document.getElementById("gameModal");
const gameModalTitle = document.getElementById("gameModalTitle");
const gameForm = document.getElementById("gameForm");
const gameIdInput = document.getElementById("gameIdInput");
const gameTitleInput = document.getElementById("gameTitleInput");
const searchCoverBtn = document.getElementById("searchCoverBtn");
const coverSearchStatus = document.getElementById("coverSearchStatus");
const coverResults = document.getElementById("coverResults");
const coverPreviewBox = document.getElementById("coverPreviewBox");
const coverPreviewImg = document.getElementById("coverPreviewImg");
const coverPlaceholder = document.getElementById("coverPlaceholder");
const coverUrlInput = document.getElementById("coverUrlInput");
const coverFileInput = document.getElementById("coverFileInput");
const clearCoverBtn = document.getElementById("clearCoverBtn");
const gameStatusSelect = document.getElementById("gameStatusSelect");
const gamePlatformInput = document.getElementById("gamePlatformInput");
const gameHoursInput = document.getElementById("gameHoursInput");
const modalStarRating = document.getElementById("modalStarRating");
const ratingTextLabel = document.getElementById("ratingTextLabel");
const gameReviewInput = document.getElementById("gameReviewInput");
const deleteGameBtn = document.getElementById("deleteGameBtn");

// Модалка настроек
const settingsModal = document.getElementById("settingsModal");
const rawgKeyInput = document.getElementById("rawgKeyInput");
const toastContainer = document.getElementById("toastContainer");

// Инициализация
init();

function init() {
  rawgKeyInput.value = settings.rawgKey || "";
  updateViewButtons();
  renderModalStars();
  renderAll();
  bindEvents();
}

function bindEvents() {
  document.getElementById("openAddBtn").addEventListener("click", () => openGameModal(null));
  document.getElementById("closeGameModalBtn").addEventListener("click", closeGameModal);
  document.getElementById("cancelGameBtn").addEventListener("click", closeGameModal);

  document.getElementById("openSettingsBtn").addEventListener("click", openSettingsModal);
  document.getElementById("closeSettingsModalBtn").addEventListener("click", closeSettingsModal);

  // Закрытие по клику на затемнённый фон
  gameModal.addEventListener("click", (e) => {
    if (e.target === gameModal) closeGameModal();
  });
  settingsModal.addEventListener("click", (e) => {
    if (e.target === settingsModal) closeSettingsModal();
  });

  // Закрытие по Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!gameModal.hidden) closeGameModal();
      if (!settingsModal.hidden) closeSettingsModal();
    }
  });

  // Поиск и сортировка
  searchInput.addEventListener("input", (e) => {
    currentSearch = e.target.value.trim().toLowerCase();
    renderGames();
  });

  sortSelect.addEventListener("change", (e) => {
    currentSort = e.target.value;
    renderGames();
  });

  // Переключение вида Карточки / Таблица
  viewGridBtn.addEventListener("click", () => setViewMode("grid"));
  viewTableBtn.addEventListener("click", () => setViewMode("table"));

  // Сохранение формы игры
  gameForm.addEventListener("submit", handleSaveGame);
  deleteGameBtn.addEventListener("click", handleDeleteGame);

  // Работа с обложками: поиск, URL, файл, Drag&Drop, Ctrl+V
  searchCoverBtn.addEventListener("click", handleSearchCovers);
  coverUrlInput.addEventListener("input", () => updateCoverPreview(coverUrlInput.value.trim()));
  clearCoverBtn.addEventListener("click", () => {
    coverUrlInput.value = "";
    updateCoverPreview("");
  });

  coverPreviewBox.addEventListener("click", () => coverFileInput.click());
  coverFileInput.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (file) handleImageFile(file);
    coverFileInput.value = "";
  });

  coverPreviewBox.addEventListener("dragover", (e) => {
    e.preventDefault();
    coverPreviewBox.classList.add("drag-over");
  });
  coverPreviewBox.addEventListener("dragleave", () => {
    coverPreviewBox.classList.remove("drag-over");
  });
  coverPreviewBox.addEventListener("drop", (e) => {
    e.preventDefault();
    coverPreviewBox.classList.remove("drag-over");
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith("image/")) {
      handleImageFile(file);
    }
  });

  // Вставка картинки из буфера (Ctrl+V) внутри открытой модалки
  document.addEventListener("paste", (e) => {
    if (gameModal.hidden) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleImageFile(file);
        }
        break;
      }
    }
  });

  // Бэкап и настройки
  document.getElementById("exportJsonBtn").addEventListener("click", handleExportJson);
  document.getElementById("importJsonInput").addEventListener("change", handleImportJson);
  document.getElementById("saveRawgKeyBtn").addEventListener("click", () => {
    settings.rawgKey = rawgKeyInput.value.trim();
    saveSettings();
    showToast("Ключ RAWG сохранён");
  });
  document.getElementById("resetDemoBtn").addEventListener("click", () => {
    if (!confirm("Вернуть стартовые примеры? Текущий список будет заменён.")) return;
    games = structuredClone(DEFAULT_GAMES);
    saveGames();
    renderAll();
    closeSettingsModal();
    showToast("Стартовые примеры восстановлены");
  });
  document.getElementById("clearAllBtn").addEventListener("click", () => {
    if (!confirm("Точно удалить все игры из трекера?")) return;
    games = [];
    saveGames();
    renderAll();
    closeSettingsModal();
    showToast("Список очищен");
  });
}

// Загрузка и сохранение данных
function loadGames() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_GAMES);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : structuredClone(DEFAULT_GAMES);
  } catch {
    return structuredClone(DEFAULT_GAMES);
  }
}

function saveGames() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(games));
  } catch {
    showToast("Не хватило места в браузере. Удали лишние загруженные файлы или сделай бэкап.");
  }
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? JSON.parse(raw) : { viewMode: "grid", rawgKey: "" };
  } catch {
    return { viewMode: "grid", rawgKey: "" };
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

// Отрисовка всего интерфейса
function renderAll() {
  renderStats();
  renderTabs();
  renderGames();
}

function renderStats() {
  const total = games.length;
  const completed = games.filter((g) => g.status === "completed").length;
  const playing = games.filter((g) => g.status === "playing").length;
  const hours = games.reduce((sum, g) => sum + (Number(g.hours) || 0), 0);
  const roundedHours = Math.round(hours * 10) / 10;

  statsSummary.textContent = `${total} игр • ${completed} пройдено • ${playing} в процессе • ${roundedHours} ч`;
}

function renderTabs() {
  const counts = {
    all: games.length,
    playing: 0,
    completed: 0,
    planned: 0,
    dropped: 0
  };
  games.forEach((g) => {
    if (counts[g.status] !== undefined) counts[g.status] += 1;
  });

  statusTabs.innerHTML = "";
  Object.entries(STATUS_META).forEach(([key, meta]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tab-btn${currentFilter === key ? " active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(currentFilter === key));
    btn.innerHTML = `${escapeHtml(meta.label)} <span class="tab-count">${counts[key]}</span>`;
    btn.addEventListener("click", () => {
      currentFilter = key;
      renderTabs();
      renderGames();
    });
    statusTabs.appendChild(btn);
  });
}

function getFilteredGames() {
  return games
    .filter((g) => currentFilter === "all" || g.status === currentFilter)
    .filter((g) => {
      if (!currentSearch) return true;
      const haystack = `${g.title} ${g.review || ""} ${g.platform || ""}`.toLowerCase();
      return haystack.includes(currentSearch);
    })
    .sort((a, b) => {
      if (currentSort === "rating_desc") {
        return (b.rating || 0) - (a.rating || 0) || (b.updatedAt || 0) - (a.updatedAt || 0);
      }
      if (currentSort === "hours_desc") {
        return (Number(b.hours) || 0) - (Number(a.hours) || 0);
      }
      if (currentSort === "title_asc") {
        return a.title.localeCompare(b.title, "ru");
      }
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
}

function renderGames() {
  const list = getFilteredGames();
  gamesContainer.innerHTML = "";

  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const msg = games.length === 0
      ? "Список пока пуст. Добавь первую игру, чтобы начать трекер."
      : "По текущему фильтру ничего не нашлось.";
    empty.innerHTML = `<p>${escapeHtml(msg)}</p>`;

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "btn btn-primary";
    if (games.length === 0) {
      actionBtn.textContent = "+ Добавить первую игру";
      actionBtn.addEventListener("click", () => openGameModal(null));
    } else {
      actionBtn.textContent = "Сбросить фильтры";
      actionBtn.addEventListener("click", () => {
        currentFilter = "all";
        currentSearch = "";
        searchInput.value = "";
        renderTabs();
        renderGames();
      });
    }
    empty.appendChild(actionBtn);
    gamesContainer.appendChild(empty);
    return;
  }

  if (currentView === "table") {
    renderTableView(list);
  } else {
    renderGridView(list);
  }
}

function renderGridView(list) {
  const grid = document.createElement("div");
  grid.className = "cards-grid";

  list.forEach((game) => {
    const card = document.createElement("article");
    card.className = "game-card";
    card.addEventListener("click", () => openGameModal(game.id));

    // Обложка
    const coverWrap = document.createElement("div");
    coverWrap.className = "card-cover-wrap";

    const img = createSafeCoverImg(game.cover, game.title);
    coverWrap.appendChild(img);

    const statusBadge = document.createElement("span");
    statusBadge.className = `status-pill status-${game.status} card-status-overlay`;
    statusBadge.textContent = STATUS_META[game.status]?.label || game.status;
    coverWrap.appendChild(statusBadge);

    // Тело карточки
    const body = document.createElement("div");
    body.className = "card-body";

    const headerRow = document.createElement("div");
    headerRow.className = "card-header-row";

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = game.title;

    const metaParts = [];
    if (game.platform) metaParts.push(game.platform);
    if (Number(game.hours) > 0) metaParts.push(`${game.hours} ч`);

    const meta = document.createElement("span");
    meta.className = "card-meta";
    meta.textContent = metaParts.join(" • ");

    headerRow.appendChild(title);
    if (metaParts.length > 0) headerRow.appendChild(meta);

    // Интерактивные звёзды прямо на карточке
    const stars = createInteractiveStars(game.rating || 0, (newRating) => {
      updateGameField(game.id, { rating: newRating });
      showToast(newRating ? `Оценка: ${newRating} ★` : "Оценка снята");
    });

    // Короткий отзыв
    const review = document.createElement("p");
    if (game.review && game.review.trim()) {
      review.className = "card-review";
      review.textContent = game.review;
    } else {
      review.className = "card-review-empty";
      review.textContent = "Нажми, чтобы написать короткий отзыв...";
    }

    body.append(headerRow, stars, review);
    card.append(coverWrap, body);
    grid.appendChild(card);
  });

  // Кнопка «+ Добавить» как удобная плитка в конце сетки
  const addTile = document.createElement("button");
  addTile.type = "button";
  addTile.className = "add-card-tile";
  addTile.innerHTML = "<span>+ Добавить игру</span>";
  addTile.addEventListener("click", () => openGameModal(null));
  grid.appendChild(addTile);

  gamesContainer.appendChild(grid);
}

function renderTableView(list) {
  const wrap = document.createElement("div");
  wrap.className = "table-wrap";

  const table = document.createElement("table");
  table.className = "games-table";
  table.innerHTML = `
    <thead>
      <tr>
        <th>Игра</th>
        <th>Статус</th>
        <th>Платформа</th>
        <th>Часы</th>
        <th>Оценка</th>
        <th>Отзыв</th>
      </tr>
    </thead>
  `;

  const tbody = document.createElement("tbody");
  list.forEach((game) => {
    const tr = document.createElement("tr");
    tr.addEventListener("click", () => openGameModal(game.id));

    // Игра + мини-обложка
    const tdGame = document.createElement("td");
    const cellBox = document.createElement("div");
    cellBox.className = "table-game-cell";
    const thumb = createSafeCoverImg(game.cover, game.title, "table-thumb");
    const titleSpan = document.createElement("span");
    titleSpan.className = "table-game-title";
    titleSpan.textContent = game.title;
    cellBox.append(thumb, titleSpan);
    tdGame.appendChild(cellBox);

    // Быстрая смена статуса прямо в таблице
    const tdStatus = document.createElement("td");
    const statusSelect = document.createElement("select");
    statusSelect.className = `table-status-select status-${game.status}`;
    statusSelect.setAttribute("aria-label", `Статус игры ${game.title}`);
    ["playing", "completed", "planned", "dropped"].forEach((key) => {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = STATUS_META[key].label;
      if (game.status === key) opt.selected = true;
      statusSelect.appendChild(opt);
    });
    statusSelect.addEventListener("click", (e) => e.stopPropagation());
    statusSelect.addEventListener("change", (e) => {
      updateGameField(game.id, { status: e.target.value });
      showToast(`Статус обновлён: ${STATUS_META[e.target.value].label}`);
    });
    tdStatus.appendChild(statusSelect);

    // Платформа
    const tdPlatform = document.createElement("td");
    tdPlatform.textContent = game.platform || "—";

    // Часы
    const tdHours = document.createElement("td");
    tdHours.textContent = Number(game.hours) > 0 ? `${game.hours} ч` : "—";

    // Оценка звёздами
    const tdRating = document.createElement("td");
    const stars = createInteractiveStars(game.rating || 0, (newRating) => {
      updateGameField(game.id, { rating: newRating });
      showToast(newRating ? `Оценка: ${newRating} ★` : "Оценка снята");
    });
    tdRating.appendChild(stars);

    // Превью отзыва
    const tdNote = document.createElement("td");
    tdNote.className = "table-note-preview";
    tdNote.textContent = game.review?.trim() ? game.review : "—";

    tr.append(tdGame, tdStatus, tdPlatform, tdHours, tdRating, tdNote);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
  gamesContainer.appendChild(wrap);
}

// Интерактивный компонент звёзд (1–5; повторный клик сбрасывает оценку)
function createInteractiveStars(value, onSelect) {
  const row = document.createElement("div");
  row.className = "stars-row";

  for (let i = 1; i <= 5; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `star-btn${i <= value ? " filled" : ""}`;
    btn.textContent = "★";
    btn.setAttribute("aria-label", `Поставить ${i} из 5`);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const next = value === i ? 0 : i;
      onSelect(next);
    });
    row.appendChild(btn);
  }
  return row;
}

function updateGameField(id, patch) {
  const idx = games.findIndex((g) => g.id === id);
  if (idx === -1) return;
  games[idx] = { ...games[idx], ...patch, updatedAt: Date.now() };
  saveGames();
  renderAll();
}

function setViewMode(mode) {
  currentView = mode;
  settings.viewMode = mode;
  saveSettings();
  updateViewButtons();
  renderGames();
}

function updateViewButtons() {
  viewGridBtn.classList.toggle("active", currentView === "grid");
  viewTableBtn.classList.toggle("active", currentView === "table");
}

// Модальное окно создания и редактирования игры
function openGameModal(id) {
  const existing = id ? games.find((g) => g.id === id) : null;

  gameIdInput.value = existing ? existing.id : "";
  gameModalTitle.textContent = existing ? "Редактировать игру" : "Добавить игру";
  gameTitleInput.value = existing ? existing.title : "";
  coverUrlInput.value = existing ? existing.cover || "" : "";
  gameStatusSelect.value = existing ? existing.status : (currentFilter !== "all" ? currentFilter : "completed");
  gamePlatformInput.value = existing ? existing.platform || "" : "PC";
  gameHoursInput.value = existing && Number(existing.hours) > 0 ? existing.hours : "";
  gameReviewInput.value = existing ? existing.review || "" : "";

  modalRating = existing ? existing.rating || 0 : 0;
  updateModalStarsUI();

  coverResults.hidden = true;
  coverResults.innerHTML = "";
  coverSearchStatus.textContent = "Нажми «Найти обложку», вставь ссылку, перетащи файл или нажми Ctrl+V для вставки из буфера.";

  updateCoverPreview(coverUrlInput.value);
  deleteGameBtn.hidden = !existing;

  gameModal.hidden = false;
  gameTitleInput.focus();
}

function closeGameModal() {
  gameModal.hidden = true;
}

function renderModalStars() {
  modalStarRating.innerHTML = "";
  for (let i = 1; i <= 5; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "star-btn";
    btn.textContent = "★";
    btn.setAttribute("aria-label", `Оценка ${i} из 5`);
    btn.addEventListener("click", () => {
      modalRating = modalRating === i ? 0 : i;
      updateModalStarsUI();
    });
    modalStarRating.appendChild(btn);
  }
}

function updateModalStarsUI() {
  const buttons = modalStarRating.querySelectorAll(".star-btn");
  buttons.forEach((btn, idx) => {
    btn.classList.toggle("filled", idx + 1 <= modalRating);
  });
  ratingTextLabel.textContent = modalRating > 0 ? `${modalRating} / 5 ★` : "Без оценки";
}

function handleSaveGame(e) {
  e.preventDefault();
  const title = gameTitleInput.value.trim();
  if (!title) return;

  const id = gameIdInput.value || `game-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const rawCover = coverUrlInput.value.trim();
  const safeCover = isAllowedCoverSrc(rawCover) ? rawCover : "";

  const payload = {
    id,
    title,
    cover: safeCover,
    status: gameStatusSelect.value,
    platform: gamePlatformInput.value.trim(),
    hours: Number(gameHoursInput.value) || 0,
    rating: modalRating,
    review: gameReviewInput.value.trim(),
    updatedAt: Date.now()
  };

  const existingIdx = games.findIndex((g) => g.id === id);
  if (existingIdx !== -1) {
    games[existingIdx] = payload;
    showToast("Изменения сохранены");
  } else {
    games.unshift(payload);
    showToast("Игра добавлена в бэклог");
  }

  saveGames();
  renderAll();
  closeGameModal();
}

function handleDeleteGame() {
  const id = gameIdInput.value;
  if (!id) return;
  if (!confirm("Удалить эту игру из списка?")) return;

  games = games.filter((g) => g.id !== id);
  saveGames();
  renderAll();
  closeGameModal();
  showToast("Игра удалена");
}

// Предпросмотр и сжатие загружаемых обложек
function updateCoverPreview(url) {
  if (isAllowedCoverSrc(url)) {
    coverPreviewImg.src = url;
    coverPreviewImg.hidden = false;
    coverPlaceholder.hidden = true;
  } else {
    coverPreviewImg.removeAttribute("src");
    coverPreviewImg.hidden = true;
    coverPlaceholder.hidden = false;
  }
}

function handleImageFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      // Сжимаем до ширины 640px, чтобы localStorage выдерживал десятки обложек
      const maxWidth = 640;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const width = Math.round(img.width * scale);
      const height = Math.round(img.height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#161920";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.82);
      coverUrlInput.value = compressedDataUrl;
      updateCoverPreview(compressedDataUrl);
      showToast("Обложка загружена и сжата");
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

// Автопоиск обложек: RAWG (если введён ключ) + Steam/CheapShark + Wikipedia
async function handleSearchCovers() {
  const query = gameTitleInput.value.trim();
  if (!query) {
    coverSearchStatus.textContent = "Сначала введи название игры.";
    gameTitleInput.focus();
    return;
  }

  searchCoverBtn.disabled = true;
  searchCoverBtn.textContent = "Ищу...";
  coverSearchStatus.textContent = "Ищем подходящие обложки...";
  coverResults.innerHTML = "";
  coverResults.hidden = true;

  const candidates = [];
  const seen = new Set();

  const pushCandidate = (url, label) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    candidates.push({ url, label });
  };

  try {
    const tasks = [];

    // 1. Поиск через RAWG API, если пользователь добавил свой бесплатный ключ
    if (settings.rawgKey) {
      const rawgUrl = `https://api.rawg.io/api/games?key=${encodeURIComponent(settings.rawgKey)}&search=${encodeURIComponent(query)}&page_size=6`;
      tasks.push(
        fetch(rawgUrl)
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            data?.results?.forEach((item) => {
              if (item.background_image) pushCandidate(item.background_image, item.name);
            });
          })
          .catch(() => {})
      );
    }

    // 2. Поиск Steam AppID через CheapShark (работает без ключа)
    const cheapUrl = `https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(query)}&limit=8`;
    tasks.push(
      fetch(cheapUrl)
        .then((r) => (r.ok ? r.json() : []))
        .then((items) => {
          if (!Array.isArray(items)) return;
          items.forEach((item) => {
            if (item.steamAppID) {
              pushCandidate(
                `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.steamAppID}/header.jpg`,
                item.external || query
              );
            } else if (item.thumb) {
              pushCandidate(item.thumb, item.external || query);
            }
          });
        })
        .catch(() => {})
    );

    // 3. Поиск через Wikipedia API (выручает для консольных эксклюзивов и ретро-игр)
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query + " video game")}&gsrlimit=4&prop=pageimages&piprop=thumbnail&pithumbsize=640&format=json&origin=*`;
    tasks.push(
      fetch(wikiUrl)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
          pages.forEach((p) => {
            if (p.thumbnail?.source) pushCandidate(p.thumbnail.source, p.title);
          });
        })
        .catch(() => {})
    );

    await Promise.all(tasks);

    if (candidates.length === 0) {
      coverSearchStatus.textContent = "Автопоиск ничего не нашёл. Вставь прямую ссылку на картинку или загрузи файл.";
      return;
    }

    coverResults.hidden = false;
    candidates.slice(0, 6).forEach((cand) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cover-candidate";
      btn.title = cand.label;

      const img = document.createElement("img");
      img.src = cand.url;
      img.alt = cand.label;
      img.addEventListener("error", () => btn.remove());

      btn.appendChild(img);
      btn.addEventListener("click", () => {
        coverUrlInput.value = cand.url;
        updateCoverPreview(cand.url);
        coverResults.querySelectorAll(".cover-candidate").forEach((el) => el.classList.remove("selected"));
        btn.classList.add("selected");
      });

      coverResults.appendChild(btn);
    });

    coverSearchStatus.textContent = "Кликни на подходящую обложку ниже (или вставь свою ссылку):";
  } finally {
    searchCoverBtn.disabled = false;
    searchCoverBtn.textContent = "Найти обложку";
  }
}

// Модалка настроек и JSON-бэкап
function openSettingsModal() {
  rawgKeyInput.value = settings.rawgKey || "";
  settingsModal.hidden = false;
}

function closeSettingsModal() {
  settingsModal.hidden = true;
}

function handleExportJson() {
  const blob = new Blob([JSON.stringify(games, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const dateStr = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `playlog-backup-${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("JSON-бэкап скачан");
}

function handleImportJson(e) {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!Array.isArray(imported)) throw new Error("Invalid format");

      const cleaned = imported
        .filter((item) => item && typeof item.title === "string" && item.title.trim())
        .map((item) => ({
          id: String(item.id || `game-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
          title: item.title.trim(),
          cover: isAllowedCoverSrc(item.cover) ? item.cover : "",
          status: STATUS_META[item.status] && item.status !== "all" ? item.status : "planned",
          platform: typeof item.platform === "string" ? item.platform.trim() : "",
          hours: Number(item.hours) || 0,
          rating: Math.min(5, Math.max(0, Math.round(Number(item.rating) || 0))),
          review: typeof item.review === "string" ? item.review.trim() : "",
          updatedAt: Number(item.updatedAt) || Date.now()
        }));

      games = cleaned;
      saveGames();
      renderAll();
      closeSettingsModal();
      showToast(`Восстановлено игр: ${cleaned.length}`);
    } catch {
      showToast("Не получилось прочитать файл. Проверь формат JSON.");
    }
  };
  reader.readAsText(file);
}

// Безопасный рендер обложки с заглушкой, если нет ссылки или пропала сеть
function createSafeCoverImg(src, title, extraClass = "") {
  const img = document.createElement("img");
  if (extraClass) img.className = extraClass;
  img.alt = `Обложка игры ${title}`;
  img.loading = "lazy";

  const fallback = makeFallbackSvg(title);
  img.src = isAllowedCoverSrc(src) ? src : fallback;

  img.addEventListener("error", () => {
    if (img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = "1";
    img.src = fallback;
  });

  return img;
}

function makeFallbackSvg(title) {
  const shortTitle = title.length > 26 ? `${title.slice(0, 24)}…` : title;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
      <rect width="320" height="180" fill="#12141a"/>
      <rect x="12" y="12" width="296" height="156" rx="8" fill="none" stroke="#2a2f3d" stroke-width="1.5"/>
      <text x="160" y="96" text-anchor="middle" fill="#8b92a2" font-family="sans-serif" font-size="14" font-weight="600">${escapeXml(shortTitle)}</text>
    </svg>
  `;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function isAllowedCoverSrc(url) {
  if (!url || typeof url !== "string") return false;
  return (
    url.startsWith("https://") ||
    url.startsWith("http://") ||
    url.startsWith("data:image/")
  );
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeXml(str) {
  return escapeHtml(str);
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
}