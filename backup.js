// Настройки, хранилище и единый JSON / CSV
// ==========================================

function openSettingsModal() {
  closeRatingPopover();
  dom.rawgKeyInput.value = settings.rawgKey || "";
  dom.tmdbKeyInput.value = settings.tmdbKey || "";
  if (dom.shareJsonBtn) {
    dom.shareJsonBtn.hidden = !(typeof navigator.share === "function" && typeof File === "function");
  }
  updateStorageMeter();
  updateLastBackupIndicator();
  openModalWithFocus(dom.settingsModal);
}

function closeSettingsModal() {
  closeModalAndRestoreFocus(dom.settingsModal);
}

function isBackupOverdue() {
  const ts = Number(settings.lastBackupAt) || 0;
  if (!ts) return true;
  const days = Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24));
  return days >= 30;
}

function updateBackupWarningDots() {
  const overdue = isBackupOverdue();
  if (dom.topbarBackupDot) dom.topbarBackupDot.hidden = !overdue;
  if (dom.sidebarBackupDot) dom.sidebarBackupDot.hidden = !overdue;
}

function updateLastBackupIndicator() {
  const ts = Number(settings.lastBackupAt) || 0;
  dom.lastBackupText.classList.remove("backup-warning");
  updateBackupWarningDots();
  if (!ts) {
    dom.lastBackupText.textContent = "Последний JSON-бэкап: ещё не делался (рекомендуется скачать копию).";
    dom.lastBackupText.classList.add("backup-warning");
    return;
  }
  const days = Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24));
  const dateLabel = formatDateRu(getLocalIsoDate(new Date(ts)));
  if (days >= 30) {
    dom.lastBackupText.textContent = `Последний JSON-бэкап: ${dateLabel} (${days} дн. назад — пора обновить).`;
    dom.lastBackupText.classList.add("backup-warning");
  } else if (days === 0) {
    dom.lastBackupText.textContent = `Последний JSON-бэкап: сегодня (${dateLabel}).`;
  } else {
    dom.lastBackupText.textContent = `Последний JSON-бэкап: ${dateLabel} (${days} дн. назад).`;
  }
}

async function updateStorageMeter() {
  let dataBytes = 0;
  [...games, ...movies, ...music, ...notes].forEach((item) => {
    if (item.cover instanceof Blob) {
      dataBytes += item.cover.size;
      const meta = { ...item, cover: "" };
      dataBytes += new Blob([JSON.stringify(meta)]).size;
    } else {
      dataBytes += new Blob([JSON.stringify(item)]).size;
    }
  });
  const formattedSize = formatBytes(dataBytes);

  if (usingIndexedDB) {
    let quotaText = "";
    let percent = Math.min(100, Math.round((dataBytes / (100 * 1024 * 1024)) * 100));

    if (navigator.storage && typeof navigator.storage.estimate === "function") {
      try {
        const est = await navigator.storage.estimate();
        if (est && est.quota) {
          quotaText = ` • Доступно браузером: ~${formatBytes(est.quota)}`;
          percent = Math.min(100, Math.max(dataBytes > 0 ? 2 : 0, Math.round((dataBytes / est.quota) * 100)));
        }
      } catch {
        // Игнорируем на file:///
      }
    }

    dom.storageMeterText.textContent = `Занято коллекцией: ${formattedSize} (IndexedDB${quotaText})`;
    dom.storageMeterBar.style.width = `${Math.max(dataBytes > 0 ? 2 : 0, percent)}%`;
  } else {
    const lsLimit = 5 * 1024 * 1024;
    const percent = Math.min(100, Math.round((dataBytes / lsLimit) * 100));
    dom.storageMeterText.textContent = `Занято: ${formattedSize} из ~5 МБ (резервный режим localStorage)`;
    dom.storageMeterBar.style.width = `${Math.max(dataBytes > 0 ? 2 : 0, percent)}%`;
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} ГБ`;
}

async function buildJsonBackupPayload() {
  return {
    version: 4,
    exportedAt: Date.now(),
    games: await serializeListForStorage(games),
    movies: await serializeListForStorage(movies),
    music: await serializeListForStorage(music),
    musicFolders: getMusicFolders(),
    notes: await serializeListForStorage(notes)
  };
}

function markBackupCompleted() {
  settings.lastBackupAt = Date.now();
  saveSettings(settings);
  updateLastBackupIndicator();
}

async function handleExportJson() {
  const payload = await buildJsonBackupPayload();
  const dateStr = getLocalIsoDate();
  downloadFile(JSON.stringify(payload, null, 2), `playlog-backup-${dateStr}.json`, "application/json");
  markBackupCompleted();
  showToast("Общий JSON-бэкап скачан");
}

async function handleShareJson() {
  const payload = await buildJsonBackupPayload();
  const dateStr = getLocalIsoDate();
  const filename = `playlog-backup-${dateStr}.json`;
  const jsonText = JSON.stringify(payload, null, 2);

  if (typeof navigator.share === "function" && typeof File === "function") {
    const file = new File([jsonText], filename, { type: "application/json" });
    const canShareFiles = typeof navigator.canShare !== "function" || navigator.canShare({ files: [file] });
    if (canShareFiles) {
      try {
        await navigator.share({
          title: "PlayLog — резервная копия",
          files: [file]
        });
        markBackupCompleted();
        showToast("JSON-бэкап отправлен");
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
  }

  downloadFile(jsonText, filename, "application/json");
  markBackupCompleted();
  showToast("Общий JSON-бэкап скачан");
}

function handleExportCsv() {
  const dateStr = getLocalIsoDate();

  if (currentSection === "movies") {
    const activeM = getActiveMovies();
    const header = ["ID", "Название", "Тип", "Статус", "Год", "Сезон", "Серия", "Жанр", "Оценка (из 10)", "Ссылка", "Отзыв", "Постер"];
    const rows = activeM.map((m) => {
      const coverInfo = m.cover instanceof Blob || (typeof m.cover === "string" && m.cover.startsWith("data:image/"))
        ? "[Локальный файл]" : (m.cover || "");
      return [
        m.id,
        m.title,
        m.mediaType === "series" ? "Сериал" : "Фильм",
        MOVIE_STATUS_META[m.status] ? MOVIE_STATUS_META[m.status].label : m.status,
        m.releaseYear || "",
        m.mediaType === "series" && m.season ? m.season : "",
        m.mediaType === "series" && m.episode ? m.episode : "",
        m.genre || "",
        m.rating > 0 ? formatRating(m.rating) : "",
        m.link || "",
        m.review || "",
        coverInfo
      ];
    });
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
    downloadFile(csv, `playlog-movies-${dateStr}.csv`, "text/csv;charset=utf-8");
    showToast("CSV фильмов и сериалов скачан");
    return;
  }

  if (currentSection === "music") {
    const activeMu = getActiveMusic();
    const header = ["ID", "Исполнитель", "Папка", "Год / эпоха", "Жанр", "Оценка (из 10)", "Ссылка", "Заметки", "Обложка"];
    const rows = activeMu.map((m) => {
      const coverInfo = m.cover instanceof Blob || (typeof m.cover === "string" && m.cover.startsWith("data:image/"))
        ? "[Локальный файл]" : (m.cover || "");
      return [
        m.id,
        m.title,
        getMusicFolderName(m.folderId) || "",
        m.era || "",
        m.genre || "",
        m.rating > 0 ? formatRating(m.rating) : "",
        m.link || "",
        m.review || "",
        coverInfo
      ];
    });
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
    downloadFile(csv, `playlog-music-${dateStr}.csv`, "text/csv;charset=utf-8");
    showToast("CSV музыки скачан");
    return;
  }

  if (currentSection === "notes") {
    const activeN = getActiveNotes();
    const header = ["ID", "Заголовок", "Текст", "Тег", "Закреплена", "Дата"];
    const rows = activeN.map((n) => [
      n.id,
      n.title || "",
      n.text || "",
      n.tag || "",
      n.pinned ? "Да" : "",
      n.createdAt ? getLocalIsoDate(new Date(n.createdAt)) : ""
    ]);
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
    downloadFile(csv, `playlog-notes-${dateStr}.csv`, "text/csv;charset=utf-8");
    showToast("CSV заметок скачан");
    return;
  }

  const activeG = getActiveGames();
  const header = ["ID", "Название", "Тип", "Статус", "Платформа", "Жанр", "Часы", "Оценка (из 10)", "100% / Платина", "Прохождений", "Ссылка", "Отзыв", "Обложка"];
  const rows = activeG.map((g) => {
    const coverInfo = g.cover instanceof Blob || (typeof g.cover === "string" && g.cover.startsWith("data:image/"))
      ? "[Локальный файл]" : (g.cover || "");
    const session = isSessionGame(g);
    return [
      g.id,
      g.title,
      session ? "Сессионная" : "Сюжетная",
      session ? "—" : (STATUS_META[g.status] ? STATUS_META[g.status].label : g.status),
      g.platform || "",
      g.genre || "",
      session ? "" : (Number(g.hours) || 0),
      g.rating > 0 ? formatRating(g.rating) : "",
      !session && g.platinum ? "Да" : "",
      !session && Number(g.playthroughs) > 0 ? g.playthroughs : "",
      g.link || "",
      g.review || "",
      coverInfo
    ];
  });
  const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
  downloadFile(csv, `playlog-games-${dateStr}.csv`, "text/csv;charset=utf-8");
  showToast("CSV игр скачан");
}

function handleImportJsonFile(e) {
  const file = e.target.files ? e.target.files[0] : null;
  e.target.value = "";
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      let importedGames = [];
      let importedMovies = [];
      let importedMusic = [];
      let importedMusicFolders = [];
      let importedNotes = [];
      let hasMoviesPayload = false;
      let hasMusicPayload = false;
      let hasMusicFoldersPayload = false;
      let hasNotesPayload = false;

      if (Array.isArray(parsed)) {
        importedGames = parsed
          .filter((item) => item && typeof item.title === "string" && item.title.trim())
          .map((item) => normalizeGameRecord(item));
      } else if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.games)) {
          importedGames = parsed.games
            .filter((item) => item && typeof item.title === "string" && item.title.trim())
            .map((item) => normalizeGameRecord(item));
        }
        if (Array.isArray(parsed.movies)) {
          hasMoviesPayload = true;
          importedMovies = parsed.movies
            .filter((item) => item && typeof item.title === "string" && item.title.trim())
            .map((item) => normalizeMovieRecord(item));
        }
        if (Array.isArray(parsed.music)) {
          hasMusicPayload = true;
          importedMusic = parsed.music
            .filter((item) => item && typeof item.title === "string" && item.title.trim())
            .map((item) => normalizeMusicRecord(item));
        }
        if (Array.isArray(parsed.musicFolders)) {
          hasMusicFoldersPayload = true;
          importedMusicFolders = normalizeMusicFolders(parsed.musicFolders);
        }
        if (Array.isArray(parsed.notes)) {
          hasNotesPayload = true;
          importedNotes = parsed.notes
            .filter((item) => item && ((typeof item.title === "string" && item.title.trim()) || (typeof item.text === "string" && item.text.trim())))
            .map((item) => normalizeNoteRecord(item));
        }
      } else {
        throw new Error("Invalid format");
      }

      const activeGamesInFile = importedGames.filter((g) => !g.deletedAt).length;
      const activeMoviesInFile = importedMovies.filter((m) => !m.deletedAt).length;
      const activeMusicInFile = importedMusic.filter((m) => !m.deletedAt).length;
      const activeNotesInFile = importedNotes.filter((n) => !n.deletedAt).length;

      if (
        activeGamesInFile === 0 && activeMoviesInFile === 0 && activeMusicInFile === 0 && activeNotesInFile === 0 &&
        importedGames.length === 0 && importedMovies.length === 0 && importedMusic.length === 0 && importedNotes.length === 0
      ) {
        showToast("В файле не найдено подходящих записей.");
        return;
      }

      pendingImportPayload = {
        games: importedGames,
        movies: importedMovies,
        music: importedMusic,
        musicFolders: importedMusicFolders,
        notes: importedNotes,
        hasMoviesPayload,
        hasMusicPayload,
        hasMusicFoldersPayload,
        hasNotesPayload
      };

      if (hasNotesPayload) {
        dom.importFileSummary.textContent = `Найдено в файле: игр — ${activeGamesInFile}, кино — ${activeMoviesInFile}, музыки — ${activeMusicInFile}, заметок — ${activeNotesInFile}. Выбери способ загрузки:`;
      } else if (hasMusicPayload) {
        dom.importFileSummary.textContent = `Найдено в файле: игр — ${activeGamesInFile}, кино — ${activeMoviesInFile}, музыки — ${activeMusicInFile}. Раздел заметок не будет затронут.`;
      } else if (hasMoviesPayload) {
        dom.importFileSummary.textContent = `Найдено в файле: игр — ${activeGamesInFile}, фильмов/сериалов — ${activeMoviesInFile}. Разделы музыки и заметок не будут затронуты.`;
      } else {
        dom.importFileSummary.textContent = `Найден старый формат бэкапа игр (${activeGamesInFile} активных записей). Остальные разделы не будут затронуты.`;
      }
      openModalWithFocus(dom.importModeModal);
    } catch {
      showToast("Не получилось прочитать файл. Проверь формат JSON.");
    }
  };
  reader.readAsText(file);
}

function closeImportModeModal() {
  pendingImportPayload = null;
  closeModalAndRestoreFocus(dom.importModeModal);
}

async function applyPendingImport(mode) {
  if (!pendingImportPayload) return;
  const {
    games: impGames,
    movies: impMovies,
    music: impMusic,
    musicFolders: impFolders,
    notes: impNotes,
    hasMoviesPayload,
    hasMusicPayload,
    hasMusicFoldersPayload,
    hasNotesPayload
  } = pendingImportPayload;

  if (mode === "replace") {
    revokeAllCoverObjectUrls();
    games = impGames;
    await persistAllItems("games", games);
    if (hasMoviesPayload) {
      movies = impMovies;
      await persistAllItems("movies", movies);
    }
    if (hasMusicPayload) {
      music = impMusic;
      await persistAllItems("music", music);
    }
    if (hasMusicFoldersPayload) {
      settings.musicFolders = impFolders;
      saveSettings(settings);
    }
    if (hasNotesPayload) {
      notes = impNotes;
      await persistAllItems("notes", notes);
    }
    renderAll();
    closeImportModeModal();
    closeSettingsModal();
    showToast("Данные заменены из бэкапа");
    return;
  }

  let addedGames = 0;
  const existingGameIds = new Set(games.map((g) => g.id));
  const existingGameTitles = new Set(getActiveGames().map((g) => g.title.trim().toLowerCase()));
  for (const item of impGames) {
    if (item.deletedAt) continue;
    const normTitle = item.title.trim().toLowerCase();
    if (!existingGameIds.has(item.id) && !existingGameTitles.has(normTitle)) {
      games.push(item);
      existingGameIds.add(item.id);
      existingGameTitles.add(normTitle);
      await persistPutItem("games", item, games);
      addedGames += 1;
    }
  }

  let addedMovies = 0;
  if (hasMoviesPayload) {
    const existingMovieIds = new Set(movies.map((m) => m.id));
    const existingMovieTitles = new Set(getActiveMovies().map((m) => m.title.trim().toLowerCase()));
    for (const item of impMovies) {
      if (item.deletedAt) continue;
      const normTitle = item.title.trim().toLowerCase();
      if (!existingMovieIds.has(item.id) && !existingMovieTitles.has(normTitle)) {
        movies.push(item);
        existingMovieIds.add(item.id);
        existingMovieTitles.add(normTitle);
        await persistPutItem("movies", item, movies);
        addedMovies += 1;
      }
    }
  }

  if (hasMusicFoldersPayload && impFolders.length > 0) {
    const currentFolders = [...getMusicFolders()];
    const existingFolderIds = new Set(currentFolders.map((f) => f.id));
    impFolders.forEach((f) => {
      if (!existingFolderIds.has(f.id)) {
        currentFolders.push(f);
        existingFolderIds.add(f.id);
      }
    });
    settings.musicFolders = currentFolders;
    saveSettings(settings);
  }

  let addedMusic = 0;
  if (hasMusicPayload) {
    const existingMusicIds = new Set(music.map((m) => m.id));
    const existingMusicTitles = new Set(getActiveMusic().map((m) => m.title.trim().toLowerCase()));
    for (const item of impMusic) {
      if (item.deletedAt) continue;
      const normTitle = item.title.trim().toLowerCase();
      if (!existingMusicIds.has(item.id) && !existingMusicTitles.has(normTitle)) {
        music.push(item);
        existingMusicIds.add(item.id);
        existingMusicTitles.add(normTitle);
        await persistPutItem("music", item, music);
        addedMusic += 1;
      }
    }
  }

  let addedNotes = 0;
  if (hasNotesPayload) {
    const existingNoteIds = new Set(notes.map((n) => n.id));
    for (const item of impNotes) {
      if (item.deletedAt) continue;
      if (!existingNoteIds.has(item.id)) {
        notes.push(item);
        existingNoteIds.add(item.id);
        await persistPutItem("notes", item, notes);
        addedNotes += 1;
      }
    }
  }

  renderAll();
  closeImportModeModal();
  closeSettingsModal();
  showToast(`Объединено: игр +${addedGames}, кино +${addedMovies}, музыки +${addedMusic}, заметок +${addedNotes}`);
}

// ==========================================
// Корзина (удалённые записи)
// ==========================================

function getTrashedItems() {
  const trashedGames = games
    .filter((g) => g.deletedAt !== null && Boolean(g.deletedAt))
    .map((item) => ({ section: "games", item }));
  const trashedMovies = movies
    .filter((m) => m.deletedAt !== null && Boolean(m.deletedAt))
    .map((item) => ({ section: "movies", item }));
  const trashedMusic = music
    .filter((m) => m.deletedAt !== null && Boolean(m.deletedAt))
    .map((item) => ({ section: "music", item }));
  const trashedNotes = notes
    .filter((n) => n.deletedAt !== null && Boolean(n.deletedAt))
    .map((item) => ({ section: "notes", item }));

  return [...trashedGames, ...trashedMovies, ...trashedMusic, ...trashedNotes].sort(
    (a, b) => toTimestampMs(b.item.deletedAt) - toTimestampMs(a.item.deletedAt)
  );
}

function openTrashModal() {
  closeRatingPopover();
  renderTrashList();
  openModalWithFocus(dom.trashModal);
}

function closeTrashModal() {
  closeModalAndRestoreFocus(dom.trashModal);
}

function renderTrashList() {
  const trashed = getTrashedItems();
  dom.trashList.innerHTML = "";
  dom.trashToolbar.hidden = trashed.length === 0;
  dom.trashCountHint.textContent = `В корзине: ${trashed.length}`;

  if (trashed.length === 0) {
    const empty = document.createElement("p");
    empty.className = "trash-empty-state";
    empty.textContent = "Корзина пуста.";
    dom.trashList.appendChild(empty);
    return;
  }

  trashed.forEach(({ section, item }) => {
    const row = document.createElement("div");
    row.className = "trash-item";

    const info = document.createElement("div");
    info.className = "trash-item-info";

    const title = document.createElement("div");
    title.className = "trash-item-title";
    title.textContent = item.title || (item.text ? item.text.slice(0, 60) : "Без названия");

    const sectionLabel = section === "movies"
      ? (item.mediaType === "series" ? "Сериалы" : "Фильмы")
      : section === "music"
        ? "Музыка"
        : section === "notes"
          ? "Заметки"
          : (isSessionGame(item) ? "Сессионные игры" : "Сюжетные игры");
    const dateLabel = item.deletedAt ? formatDateRu(getLocalIsoDate(new Date(item.deletedAt))) : "";
    const meta = document.createElement("div");
    meta.className = "trash-item-meta";
    meta.textContent = dateLabel ? `${sectionLabel} • Удалено ${dateLabel}` : sectionLabel;

    info.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "trash-item-actions";

    const restoreBtn = document.createElement("button");
    restoreBtn.type = "button";
    restoreBtn.className = "btn btn-secondary btn-compact";
    restoreBtn.textContent = "Восстановить";
    restoreBtn.addEventListener("click", () => restoreTrashedItem(section, item.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-compact";
    deleteBtn.textContent = "Удалить навсегда";
    deleteBtn.addEventListener("click", () => deleteTrashedItemPermanently(section, item.id));

    actions.append(restoreBtn, deleteBtn);
    row.append(info, actions);
    dom.trashList.appendChild(row);
  });
}

async function restoreTrashedItem(section, id) {
  const list = section === "movies" ? movies : section === "music" ? music : section === "notes" ? notes : games;
  const idx = list.findIndex((entry) => entry.id === id);
  if (idx === -1) return;

  const restored = { ...list[idx], deletedAt: null, updatedAt: nowIso() };
  list[idx] = restored;
  await persistPutItem(section, restored, list);
  renderAll();
  renderTrashList();
  showToast(`Восстановлено: ${restored.title || "заметка"}`);
}

async function deleteTrashedItemPermanently(section, id) {
  const list = section === "movies" ? movies : section === "music" ? music : section === "notes" ? notes : games;
  const idx = list.findIndex((entry) => entry.id === id);
  if (idx === -1) return;

  const removedTitle = list[idx].title || "заметка";
  revokeCoverObjectUrl(id);
  if (section === "movies") {
    movies = movies.filter((entry) => entry.id !== id);
    await persistAllItems("movies", movies);
  } else if (section === "music") {
    music = music.filter((entry) => entry.id !== id);
    await persistAllItems("music", music);
  } else if (section === "notes") {
    notes = notes.filter((entry) => entry.id !== id);
    await persistAllItems("notes", notes);
  } else {
    games = games.filter((entry) => entry.id !== id);
    await persistAllItems("games", games);
  }
  renderAll();
  renderTrashList();
  showToast(`Удалено навсегда: ${removedTitle}`);
}

function handleEmptyTrash() {
  const trashed = getTrashedItems();
  if (trashed.length === 0) return;

  openConfirmModal(
    "Очистить корзину?",
    `Будут удалены навсегда все записи в корзине (${trashed.length}). Это действие нельзя отменить.`,
    "Удалить навсегда",
    async () => {
      trashed.forEach(({ item }) => revokeCoverObjectUrl(item.id));
      games = games.filter((g) => !g.deletedAt);
      movies = movies.filter((m) => !m.deletedAt);
      music = music.filter((m) => !m.deletedAt);
      notes = notes.filter((n) => !n.deletedAt);
      await persistAllItems("games", games);
      await persistAllItems("movies", movies);
      await persistAllItems("music", music);
      await persistAllItems("notes", notes);
      renderAll();
      renderTrashList();
      showToast("Корзина очищена");
    }
  );
}
