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
  [...games, ...movies, ...music, ...books, ...finds, ...notes, ...diary].forEach((item) => {
    if (item.cover instanceof Blob) {
      dataBytes += item.cover.size;
      const meta = { ...item, cover: "" };
      dataBytes += new Blob([JSON.stringify(meta)]).size;
    } else {
      dataBytes += new Blob([JSON.stringify(item)]).size;
    }
  });
  if(usingIndexedDB){
    for(const id of journalPhotoIds(diary)){
      const file=await getAttachment(id).catch(()=>null);
      dataBytes+=file?.size||0;
    }
  }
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
    version: 8,
    exportedAt: Date.now(),
    games: await serializeListForStorage(games),
    movies: await serializeListForStorage(movies),
    music: await serializeListForStorage(music),
    musicFolders: getMusicFolders(true),
    books: await serializeListForStorage(books),
    diary, attachments: await exportAttachments(diary),
    finds: await serializeListForStorage(finds),
    notes: await serializeListForStorage(notes)
  };
}

function markBackupCompleted() {
  settings.lastBackupAt = Date.now();
  saveSettings(settings);
  updateLastBackupIndicator();
}

async function prepareBackup() {
  if (!await savePendingNotes()) {
    showToast("Не удалось сохранить изменения. Копия не создана.");
    return null;
  }
  try {
    const data=await buildJsonBackupPayload();
    const missing=journalPhotoIds(data.diary).size-Object.keys(data.attachments).length;
    if(missing && !confirm("На устройстве нет части фотографий дневника ("+missing+"). Они останутся ссылками. Продолжить экспорт?"))return null;
    return data;
  }
  catch { showToast("Не удалось прочитать данные. Копия не создана."); return null; }
}

async function handleExportJson() {
  const payload = await prepareBackup();
  if (!payload) return;
  const dateStr = getLocalIsoDate();
  downloadFile(JSON.stringify(payload, null, 2), `playlog-backup-${dateStr}.json`, "application/json");
  markBackupCompleted();
  showToast("Общий JSON-бэкап скачан");
}

async function handleShareJson() {
  const payload = await prepareBackup();
  if (!payload) return;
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

  if (currentSection === "books") {
    const activeB = getActiveBooks();
    const header = ["ID", "Название", "Автор", "Категория", "Статус", "Год", "Текущая страница", "Всего страниц", "Жанр", "Франшиза", "Оценка (из 10)", "Ссылка", "Отзыв", "Обложка"];
    const rows = activeB.map((b) => {
      const coverInfo = b.cover instanceof Blob || (typeof b.cover === "string" && b.cover.startsWith("data:image/"))
        ? "[Локальный файл]" : (b.cover || "");
      return [
        b.id,
        b.title,
        b.author || "",
        b.category || "",
        BOOK_STATUS_META[b.status] ? BOOK_STATUS_META[b.status].label : b.status,
        b.releaseYear || "",
        b.currentPage || "",
        b.totalPages || "",
        b.genre || "",
        b.universe || "",
        b.rating > 0 ? formatRating(b.rating) : "",
        b.link || "",
        b.review || "",
        coverInfo
      ];
    });
    const csv = "\uFEFF" + [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
    downloadFile(csv, `playlog-books-${dateStr}.csv`, "text/csv;charset=utf-8");
    showToast("CSV книг скачан");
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
      if (Number(parsed?.version) > 8) {
        showToast("Эта копия создана в более новой версии PlayLog. Обнови приложение.");
        return;
      }
      let importedGames = [];
      const hasGamesPayload = Array.isArray(parsed) || Array.isArray(parsed?.games);
      let importedMovies = [];
      let importedMusic = [];
      let importedMusicFolders = [];
      let importedBooks = [];
      let importedNotes = [];
      const importedDiary=Array.isArray(parsed.diary)?parsed.diary.map(normalizeDiary):null;
      const importedFinds = Array.isArray(parsed.finds) ? parsed.finds.map(normalizeFind) : null;
      let hasMoviesPayload = false;
      let hasMusicPayload = false;
      let hasMusicFoldersPayload = false;
      let hasBooksPayload = false;
      let hasNotesPayload = false;

      if (Array.isArray(parsed)) {
        importedGames = parsed
          .filter((item) => (item?.purged && item.deletedAt) || item && typeof item.title === "string" && item.title.trim())
          .map((item) => normalizeGameRecord(item));
      } else if (parsed && typeof parsed === "object") {
        if (Array.isArray(parsed.games)) {
          importedGames = parsed.games
            .filter((item) => (item?.purged && item.deletedAt) || item && typeof item.title === "string" && item.title.trim())
            .map((item) => normalizeGameRecord(item));
        }
        if (Array.isArray(parsed.movies)) {
          hasMoviesPayload = true;
          importedMovies = parsed.movies
            .filter((item) => (item?.purged && item.deletedAt) || item && typeof item.title === "string" && item.title.trim())
            .map((item) => normalizeMovieRecord(item));
        }
        if (Array.isArray(parsed.music)) {
          hasMusicPayload = true;
          importedMusic = parsed.music
            .filter((item) => (item?.purged && item.deletedAt) || item && typeof item.title === "string" && item.title.trim())
            .map((item) => normalizeMusicRecord(item));
        }
        if (Array.isArray(parsed.musicFolders)) {
          hasMusicFoldersPayload = true;
          importedMusicFolders = normalizeMusicFolders(parsed.musicFolders);
        }
        if (Array.isArray(parsed.books)) {
          hasBooksPayload = true;
          importedBooks = parsed.books
            .filter((item) => (item?.purged && item.deletedAt) || item && typeof item.title === "string" && item.title.trim())
            .map((item) => normalizeBookRecord(item));
        }
        if (Array.isArray(parsed.notes)) {
          hasNotesPayload = true;
          importedNotes = parsed.notes
            .filter((item) => (item?.purged && item.deletedAt) || item && ((typeof item.title === "string" && item.title.trim()) || (typeof item.text === "string" && (item.text.trim() || item.pictures?.length || item.id))))
            .map((item) => normalizeNoteRecord(item));
        }
      } else {
        throw new Error("Invalid format");
      }

      for (const key of libraryKeys) {
        const source = Array.isArray(parsed) ? (key === "games" ? parsed : undefined) : parsed[key];
        const list = {games:importedGames,movies:importedMovies,music:importedMusic,books:importedBooks,diary:importedDiary,finds:importedFinds,notes:importedNotes}[key];
        if (source !== undefined && (!Array.isArray(source) || source.length !== list.length || new Set(list.map(x=>x.id)).size !== list.length)) throw new Error("Некорректный раздел");
      }
      const activeGamesInFile = importedGames.filter((g) => !g.deletedAt).length;
      const activeMoviesInFile = importedMovies.filter((m) => !m.deletedAt).length;
      const activeMusicInFile = importedMusic.filter((m) => !m.deletedAt).length;
      const activeBooksInFile = importedBooks.filter((b) => !b.deletedAt).length;
      const activeNotesInFile = importedNotes.filter((n) => !n.deletedAt).length;

      if (
        activeGamesInFile === 0 && activeMoviesInFile === 0 && activeMusicInFile === 0 && activeBooksInFile === 0 && activeNotesInFile === 0 &&
        importedGames.length === 0 && importedMovies.length === 0 && importedMusic.length === 0 && importedBooks.length === 0 && importedNotes.length === 0 && !importedFinds?.length && !importedDiary?.length
      ) {
        showToast("В файле не найдено подходящих записей.");
        return;
      }

      pendingImportPayload = {
        games: importedGames, hasGamesPayload,
        movies: importedMovies,
        music: importedMusic,
        musicFolders: importedMusicFolders,
        books: importedBooks,
        diary: importedDiary, attachments:parsed.attachments, finds: importedFinds, notes: importedNotes,
        hasMoviesPayload,
        hasMusicPayload,
        hasMusicFoldersPayload,
        hasBooksPayload,
        hasNotesPayload
      };

      if (!hasGamesPayload) {
        dom.importFileSummary.textContent = "Игры не изменятся. Разделы для импорта: " + [
          hasMoviesPayload && "кино (" + activeMoviesInFile + ")",
          hasMusicPayload && "музыка (" + activeMusicInFile + ")",
          hasBooksPayload && "книги (" + activeBooksInFile + ")",
          hasNotesPayload && "заметки (" + activeNotesInFile + ")"
        ].filter(Boolean).join(", ");
      } else if (hasBooksPayload) {
        dom.importFileSummary.textContent = `Найдено в файле: игр — ${activeGamesInFile}, кино — ${activeMoviesInFile}, музыки — ${activeMusicInFile}, книг — ${activeBooksInFile}, заметок — ${activeNotesInFile}. Выбери способ загрузки:`;
      } else if (hasNotesPayload) {
        dom.importFileSummary.textContent = `Найдено в файле: игр — ${activeGamesInFile}, кино — ${activeMoviesInFile}, музыки — ${activeMusicInFile}, заметок — ${activeNotesInFile}. Выбери способ загрузки:`;
      } else if (hasMusicPayload) {
        dom.importFileSummary.textContent = `Найдено в файле: игр — ${activeGamesInFile}, кино — ${activeMoviesInFile}, музыки — ${activeMusicInFile}. Раздел заметок не будет затронут.`;
      } else if (hasMoviesPayload) {
        dom.importFileSummary.textContent = `Найдено в файле: игр — ${activeGamesInFile}, фильмов/сериалов — ${activeMoviesInFile}. Разделы музыки и заметок не будут затронуты.`;
      } else {
        dom.importFileSummary.textContent = `Найден старый формат бэкапа игр (${activeGamesInFile} активных записей). Остальные разделы не будут затронуты.`;
      }
      if(importedDiary) dom.importFileSummary.textContent += " Дневник: "+importedDiary.length;
      if(importedFinds) dom.importFileSummary.textContent += " Находки и папки: " + importedFinds.length;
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
  if (!pendingImportPayload || !await savePendingNotes()) return;
  const {
    games: impGames, hasGamesPayload,
    movies: impMovies,
    music: impMusic,
    musicFolders: impFolders,
    books: impBooks,
    notes: impNotes,
    hasMoviesPayload,
    hasMusicPayload,
    hasMusicFoldersPayload,
    hasBooksPayload,
    hasNotesPayload, diary:impDiary, attachments, finds: impFinds
  } = pendingImportPayload;

  const replace = mode === "replace";
  if (!await saveSnapshot("Перед импортом")) return;
  if(impDiary)try{await importAttachments(impDiary,attachments)}catch{return showToast("Не удалось восстановить вложения дневника")}
  const previous = {games,movies,music,books,notes,finds,diary};
  const combine = replace ? replacementRecords : combineSection;
  if (hasGamesPayload) games = combine(games,impGames);
  if (hasMoviesPayload) movies = combine(movies,impMovies);
  if (hasMusicPayload) music = combine(music,impMusic);
  if (hasBooksPayload) books = combine(books,impBooks);
  if(impDiary) diary=replace?replacementRecords(diary,impDiary).map(x=>x.purged?x:reviseDay(x,previous.diary.some(d=>d.id===x.id&&d.purged)?{createdAt:nowIso()}:{},true)):mergeDiary(diary,impDiary);
  if (impFinds) finds = combine(finds,impFinds);
  if (hasNotesPayload) notes = combine(notes,impNotes);
  if (!await persistLibrary()) {
    ({games,movies,music,books,notes,finds,diary}=previous);
    return;
  }
  if (hasMusicFoldersPayload) {
    settings.musicFolders = replace ? replacementRecords(getMusicFolders(true),impFolders)
      .map(f=>f.purged?{...f,name:"Удалённая папка"}:f) : mergeMusicFolders(getMusicFolders(true),impFolders);
    saveSettings(settings);
  }
  const [addedGames,addedMovies,addedMusic,addedBooks,addedNotes] = [games,movies,music,books,notes,finds].map((list,i)=>list.length-previous[libraryKeys[i]].length);
  revokeAllCoverObjectUrls();
  renderAll();
  closeImportModeModal();
  closeSettingsModal();
  showToast(replace ? "Данные заменены из бэкапа" : `Объединено: игр +${addedGames}, кино +${addedMovies}, музыки +${addedMusic}, книг +${addedBooks}, заметок +${addedNotes}`);
}

// ==========================================
// Корзина (удалённые записи)
// ==========================================

function getTrashedItems() {
  const trashedGames = games
    .filter((g) => !g.purged && g.deletedAt !== null && Boolean(g.deletedAt))
    .map((item) => ({ section: "games", item }));
  const trashedMovies = movies
    .filter((m) => !m.purged && m.deletedAt !== null && Boolean(m.deletedAt))
    .map((item) => ({ section: "movies", item }));
  const trashedMusic = music
    .filter((m) => !m.purged && m.deletedAt !== null && Boolean(m.deletedAt))
    .map((item) => ({ section: "music", item }));
  const trashedBooks = books
    .filter((b) => !b.purged && b.deletedAt !== null && Boolean(b.deletedAt))
    .map((item) => ({ section: "books", item }));
  const trashedNotes = notes
    .filter((n) => !n.purged && n.deletedAt !== null && Boolean(n.deletedAt))
    .map((item) => ({ section: "notes", item }));

  return [...diary.filter(x=>x.deletedAt&&!x.purged).map(item=>({section:"diary",item})), ...finds.filter(x=>x.deletedAt&&!x.purged).map(item=>({section:"finds",item})), ...trashedGames, ...trashedMovies, ...trashedMusic, ...trashedBooks, ...trashedNotes].sort(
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
    title.textContent = section==="diary"?dayLabel(item.id):item.title || (item.text ? item.text.slice(0, 60) : "Без названия");

    const sectionLabel = section === "movies"
      ? (item.mediaType === "series" ? "Сериалы" : "Фильмы")
      : section === "music"
        ? "Музыка"
        : section === "books"
          ? "Книга"
          : section==="diary"?"Дневник":section==="finds" ? "Находки" : section === "notes"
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
  const list = section==="diary"?diary:section==="finds" ? finds : section === "movies" ? movies : section === "music" ? music : section === "books" ? books : section === "notes" ? notes : games;
  const idx = list.findIndex((entry) => entry.id === id);
  if (idx === -1) return;

  if(section==="diary" && (!list[idx].deletedAt || list[idx].purged))return;
  const restored = section==="diary"?reviseDay(list[idx],{deletedAt:null},true):{ ...list[idx], deletedAt: null, updatedAt: nowIso() };
  if (!await persistPutItem(section,restored,list.map(x=>x.id===id?restored:x))) return showToast("Ошибка восстановления");
  list[idx] = restored;
  renderAll();
  renderTrashList();
  showToast(`Восстановлено: ${restored.title || (section==="diary"?dayLabel(id):"заметка")}`);
}

async function deleteTrashedItemPermanently(section, id) {
  const list = section==="diary"?diary:section==="finds" ? finds : section === "movies" ? movies : section === "music" ? music : section === "books" ? books : section === "notes" ? notes : games;
  const idx = list.findIndex((entry) => entry.id === id);
  if (idx === -1) return;

  if(!list[idx].deletedAt)return;
  const removedTitle = list[idx].title || (section==="diary"?dayLabel(id):"заметка");
  revokeCoverObjectUrl(id);
  const marker = purgeRecord(list[idx]);
  if (!await persistPutItem(section, marker, list.map(x => x.id === id ? marker : x))) return showToast("Ошибка удаления");
  list[idx] = marker;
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
      if(!await savePendingNotes())return;
      const previous = {diary:[...diary],games:[...games], movies:[...movies], music:[...music], books:[...books], finds:[...finds], notes:[...notes]};
      for (const {section, item} of trashed) {
        const list = {games,movies,music,books,notes,finds,diary}[section];
        const idx = list.findIndex(entry=>entry.id===item.id && entry.deletedAt);
        if (idx>=0) list[idx] = purgeRecord(item);
      }
      if (!await persistLibrary()) {
        ({games,movies,music,books,notes,finds,diary}=previous);
        return;
      }
      trashed.forEach(({item})=>revokeCoverObjectUrl(item.id));
      renderAll();
      renderTrashList();
      showToast("Корзина очищена");
    }
  );
}
