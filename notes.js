// ==========================================
// Заметки: двухпанельный редактор, безопасный Markdown, чеклисты, поиск
// ==========================================

const NOTES_EDITOR_MODE_KEY = "playlog_notes_editor_mode_v1";
const NOTES_AUTOSAVE_DELAY_MS = 700;

let activeNoteId = null;
let noteEditorMode = loadNoteEditorMode();
let noteSearchQuery = "";
let noteTagFilter = "all";
let noteSortMode = "updated_desc";
let noteSaveTimer = null;
let notePreviewTimer = null;
let noteHasUnsavedChanges = false;
let noteMobileEditorOpen = false;
let noteEventsBound = false;

let noteFindQuery = "";
let noteFindIndex = -1;
let noteFindTextMatches = [];
let noteFindMarkNodes = [];
let lastPasteSkipSmart = false;

function loadNoteEditorMode() {
  try {
    const val = localStorage.getItem(NOTES_EDITOR_MODE_KEY);
    if (val === "edit" || val === "preview" || val === "split") return val;
  } catch {
    // ignore
  }
  return "edit";
}

function saveNoteEditorMode(mode) {
  try {
    localStorage.setItem(NOTES_EDITOR_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

function getActiveNotes() {
  return notes.filter((n) => !n.deletedAt);
}

function findActiveNoteById(id) {
  if (!id) return null;
  return notes.find((n) => n.id === id && !n.deletedAt) || null;
}

// ==========================================
// Инициализация и привязка событий раздела «Заметки»
// ==========================================

function initNotesWorkspace() {
  if (noteEventsBound) return;
  if (!dom.notesWorkspace) return;
  noteEventsBound = true;

  // Левая панель: поиск, фильтры, сортировка, «+ Новая»
  dom.notesSearchInput.addEventListener("input", (e) => {
    noteSearchQuery = e.target.value.trim().toLowerCase();
    renderNotesList();
  });

  dom.notesTagFilter.addEventListener("change", (e) => {
    noteTagFilter = e.target.value;
    renderNotesList();
  });

  dom.notesSortSelect.addEventListener("change", (e) => {
    noteSortMode = e.target.value;
    renderNotesList();
  });

  dom.notesNewBtn.addEventListener("click", () => createNewNoteAndEdit());
  dom.notesEmptyNewBtn.addEventListener("click", () => createNewNoteAndEdit());

  // Кнопка «← Назад» на мобильных
  dom.notesBackBtn.addEventListener("click", async () => {
    await flushNoteAutosave();
    noteMobileEditorOpen = false;
    updateNotesMobileView();
  });

  // Переключатель режимов: Правка / Просмотр / Сплит
  dom.notesModeSwitch.querySelectorAll("[data-editor-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setNoteEditorMode(btn.dataset.editorMode);
    });
  });

  // Действия в шапке редактора
  dom.notesPinBtn.addEventListener("click", async () => {
    const note = findActiveNoteById(activeNoteId);
    if (!note) return;
    await flushNoteAutosave();
    const nextPinned = !Boolean(note.pinned);
    const saved = await updateNoteField(note.id, { pinned: nextPinned });
    if (!saved) return;
    updateNotePinButtonUi(nextPinned);
    renderNotesList();
    showToast(nextPinned ? "Заметка закреплена" : "Заметка откреплена");
  });

  dom.notesCopyBtn.addEventListener("click", handleCopyActiveNote);
  dom.notesExportMdBtn.addEventListener("click", handleExportActiveNoteMd);
  dom.notesDeleteBtn.addEventListener("click", handleDeleteActiveNote);

  // Поиск внутри открытой заметки
  dom.notesFindToggleBtn.addEventListener("click", () => toggleNoteFindBar());
  dom.notesFindCloseBtn.addEventListener("click", () => closeNoteFindBar());
  dom.notesFindInput.addEventListener("input", () => {
    noteFindQuery = dom.notesFindInput.value;
    runNoteFind(true);
  });
  dom.notesFindInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      stepNoteFind(e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeNoteFindBar();
    }
  });
  dom.notesFindPrevBtn.addEventListener("click", () => stepNoteFind(-1));
  dom.notesFindNextBtn.addEventListener("click", () => stepNoteFind(1));

  // Теги: input + компактный выпадающий поповер
  dom.notesTagsToggleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const willOpen = dom.notesTagsPopover.hidden;
    dom.notesTagsPopover.hidden = !willOpen;
    dom.notesTagsToggleBtn.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) {
      renderNoteTagChips(dom.notesTagInput, dom.notesQuickTagChips);
    }
  });

  document.addEventListener("click", (e) => {
    if (
      dom.notesTagsPopover &&
      !dom.notesTagsPopover.hidden &&
      !dom.notesTagsPopover.contains(e.target) &&
      e.target !== dom.notesTagsToggleBtn
    ) {
      dom.notesTagsPopover.hidden = true;
      dom.notesTagsToggleBtn.setAttribute("aria-expanded", "false");
    }
  });

  // Редактирование заголовка, тегов, текста
  dom.notesTitleInput.addEventListener("input", () => {
    if (!activeNoteId) return;
    scheduleNoteAutosave();
    updateSidebarCardLivePreview();
  });

  dom.notesTagInput.addEventListener("input", () => {
    if (!activeNoteId) return;
    renderNoteTagChips(dom.notesTagInput, dom.notesQuickTagChips);
    scheduleNoteAutosave();
  });

  dom.notesTextArea.addEventListener("input", () => {
    if (!activeNoteId) return;
    scheduleNoteAutosave();
    updateNoteStatsAndProgress(dom.notesTextArea.value);
    updateSidebarCardLivePreview();
    if (noteEditorMode === "split") {
      if (notePreviewTimer) clearTimeout(notePreviewTimer);
      notePreviewTimer = setTimeout(() => {
        notePreviewTimer = null;
        renderActiveNotePreview();
      }, 80);
    }
  });

  dom.notesTextArea.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "v") {
      lastPasteSkipSmart = true;
      setTimeout(() => { lastPasteSkipSmart = false; }, 250);
    }
    handleNoteTextareaKeydown(e);
  });
  dom.notesTextArea.addEventListener("paste", handleNoteSmartPaste);

  // Горячие клавиши Ctrl+S и Ctrl+F внутри раздела «Заметки»
  dom.notesWorkspace.addEventListener("keydown", (e) => {
    const isMod = e.ctrlKey || e.metaKey;
    if (!isMod) return;
    const key = e.key.toLowerCase();

    if (key === "s") {
      e.preventDefault();
      if (activeNoteId) {
        flushNoteAutosave(true);
      }
    } else if (key === "f" && activeNoteId && !dom.notesEditorShell.hidden) {
      e.preventDefault();
      openNoteFindBar();
    }
  });

  // Панель форматирования Markdown
  dom.notesMdToolbar.querySelectorAll("[data-md-action]").forEach((btn) => {
    btn.addEventListener("mousedown", (e) => {
      // Не забираем фокус у textarea при клике на кнопку тулбара
      e.preventDefault();
    });
    btn.addEventListener("click", () => {
      applyMarkdownToolbarAction(btn.dataset.mdAction);
    });
  });

  // Интерактивные чекбоксы в режиме «Просмотр» / «Сплит»
  dom.notesPreviewContent.addEventListener("change", (e) => {
    const checkbox = e.target;
    if (!(checkbox instanceof HTMLInputElement) || checkbox.type !== "checkbox") return;
    if (!checkbox.classList.contains("md-task-checkbox")) return;
    const lineIdx = Number(checkbox.dataset.lineIndex);
    if (!Number.isInteger(lineIdx) || lineIdx < 0) return;
    toggleChecklistLine(lineIdx, checkbox.checked);
  });

  // Флаш автосохранения при уходе со страницы / сворачивании
  window.addEventListener("beforeunload", () => {
    if (noteHasUnsavedChanges) flushNoteAutosave();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && noteHasUnsavedChanges) {
      flushNoteAutosave();
    }
  });

  window.addEventListener("resize", () => {
    if (currentSection === "notes") {
      applyNoteEditorModeClasses();
      updateNotesMobileView();
    }
  });
}

// ==========================================
// Отображение раздела «Заметки»
// ==========================================

function renderNotesWorkspace() {
  initNotesWorkspace();
  renderNotesTagFilterOptions();

  const activeList = getActiveNotes();
  if (activeNoteId && !activeList.some((n) => n.id === activeNoteId)) {
    activeNoteId = null;
    noteMobileEditorOpen = false;
  }

  // На десктопе автоматически открываем первую заметку, если ничего не выбрано
  if (!activeNoteId && window.innerWidth > 860 && activeList.length > 0) {
    const filtered = getFilteredSortedNotes();
    if (filtered.length > 0) {
      activeNoteId = filtered[0].id;
    }
  }

  renderNotesList();
  renderActiveNoteEditor();
  applyNoteEditorModeClasses();
  updateNotesMobileView();
}

function renderNotesTagFilterOptions() {
  if (!dom.notesTagFilter) return;
  refreshFolders();
  const tags = new Set();
  getActiveNotes().forEach((n) => parseGenres(n.tag).forEach((t) => tags.add(t)));
  const sorted = Array.from(tags).sort((a, b) => a.localeCompare(b, "ru"));
  if (noteTagFilter !== "all" && !tags.has(noteTagFilter)) {
    noteTagFilter = "all";
  }
  fillSelectOptions(dom.notesTagFilter, "Все теги", sorted, noteTagFilter);
}

function getFilteredSortedNotes() {
  return getActiveNotes()
    .filter(n => !byId("noteFolderFilter").value || n.folder === byId("noteFolderFilter").value)
    .filter((n) => noteTagFilter === "all" || parseGenres(n.tag).includes(noteTagFilter))
    .filter((n) => {
      if (!noteSearchQuery) return true;
      const hay = `${n.title || ""} ${n.text || ""} ${n.tag || ""}`.toLowerCase();
      return hay.includes(noteSearchQuery);
    })
    .sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;

      if (noteSortMode === "title_asc") {
        return (a.title || "").localeCompare(b.title || "", "ru");
      }
      if (noteSortMode === "title_desc") {
        return (b.title || "").localeCompare(a.title || "", "ru");
      }
      if (noteSortMode === "created_desc") {
        return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      // updated_desc (по умолчанию)
      return toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt);
    });
}

function renderNotesList() {
  if (!dom.notesList) return;
  const list = getFilteredSortedNotes();
  const activeAll = getActiveNotes();

  dom.notesList.innerHTML = "";

  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "notes-list-empty";
    const msg = activeAll.length === 0
      ? "Заметок пока нет."
      : "По фильтру ничего не нашлось.";
    const p = document.createElement("p");
    p.textContent = msg;
    empty.appendChild(p);

    if (activeAll.length > 0 && (noteSearchQuery || noteTagFilter !== "all")) {
      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "btn btn-ghost btn-compact";
      resetBtn.textContent = "Сбросить фильтр";
      resetBtn.addEventListener("click", () => {
        noteSearchQuery = "";
        noteTagFilter = "all";
        dom.notesSearchInput.value = "";
        dom.notesTagFilter.value = "all";
        renderNotesList();
      });
      empty.appendChild(resetBtn);
    }
    dom.notesList.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  list.forEach((note) => {
    frag.appendChild(buildNoteListItemElement(note));
  });
  dom.notesList.appendChild(frag);
}

function buildNoteListItemElement(note) {
  const card = document.createElement("article");
  const isActive = note.id === activeNoteId;
  card.className = `note-list-item${isActive ? " is-active" : ""}${note.pinned ? " is-pinned" : ""}`;
  card.dataset.noteId = note.id;
  card.setAttribute("role", "listitem");
  card.tabIndex = 0;

  card.addEventListener("click", () => selectNote(note.id));
  card.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === card) {
      e.preventDefault();
      selectNote(note.id);
    }
  });

  const head = document.createElement("div");
  head.className = "note-list-item-head";

  const title = document.createElement("h3");
  title.className = "note-list-item-title";
  title.textContent = note.title || "Без названия";
  head.appendChild(title);

  const pinBadge = document.createElement("button");
  pinBadge.type = "button";
  pinBadge.className = `note-list-pin${note.pinned ? " active" : ""}`;
  pinBadge.textContent = "★";
  pinBadge.title = note.pinned ? "Открепить" : "Закрепить";
  pinBadge.setAttribute("aria-label", note.pinned ? `Открепить ${note.title || "заметку"}` : `Закрепить ${note.title || "заметку"}`);
  pinBadge.setAttribute("aria-pressed", String(Boolean(note.pinned)));
  pinBadge.addEventListener("click", async (e) => {
    e.stopPropagation();
    const nextPinned = !Boolean(note.pinned);
    const saved = await updateNoteField(note.id, { pinned: nextPinned });
    if (!saved) return;
    if (note.id === activeNoteId) updateNotePinButtonUi(nextPinned);
    renderNotesList();
    showToast(nextPinned ? "Заметка закреплена" : "Заметка откреплена");
  });
  head.appendChild(pinBadge);

  card.appendChild(head);

  const previewText = getNotePlainPreview(note.text);
  if (previewText) {
    const preview = document.createElement("p");
    preview.className = "note-list-item-preview";
    preview.textContent = previewText;
    card.appendChild(preview);
  }

  const tags = parseGenres(note.tag);
  const checklist = getNoteChecklistStats(note.text);
  const dateSource = note.updatedAt || note.createdAt;
  const dateLabel = dateSource ? formatNoteShortDate(dateSource) : "";

  if (tags.length > 0 || checklist.total > 0 || dateLabel) {
    const meta = document.createElement("div");
    meta.className = "note-list-item-meta";

    if (tags.length > 0) {
      const tagsWrap = document.createElement("div");
      tagsWrap.className = "note-list-item-tags";
      tags.slice(0, 2).forEach((t) => {
        const span = document.createElement("span");
        span.className = "genre-tag";
        span.textContent = t;
        tagsWrap.appendChild(span);
      });
      if (tags.length > 2) {
        const extra = document.createElement("span");
        extra.className = "genre-tag";
        extra.textContent = `+${tags.length - 2}`;
        tagsWrap.appendChild(extra);
      }
      meta.appendChild(tagsWrap);
    }

    const rightMeta = document.createElement("div");
    rightMeta.className = "note-list-item-right";

    if (checklist.total > 0) {
      const checkBadge = document.createElement("span");
      checkBadge.className = `note-check-badge${checklist.done === checklist.total ? " is-done" : ""}`;
      checkBadge.textContent = `☑ ${checklist.done}/${checklist.total}`;
      rightMeta.appendChild(checkBadge);
    }

    if (dateLabel) {
      const dateSpan = document.createElement("span");
      dateSpan.className = "note-list-item-date";
      dateSpan.textContent = dateLabel;
      rightMeta.appendChild(dateSpan);
    }

    meta.appendChild(rightMeta);
    card.appendChild(meta);
  }

  return card;
}

function updateSidebarCardLivePreview() {
  if (!activeNoteId || !dom.notesList) return;
  const card = dom.notesList.querySelector(`.note-list-item[data-note-id="${CSS.escape(activeNoteId)}"]`);
  if (!card) return;
  const titleEl = card.querySelector(".note-list-item-title");
  if (titleEl) {
    titleEl.textContent = dom.notesTitleInput.value.trim() || "Без названия";
  }
  const previewText = getNotePlainPreview(dom.notesTextArea.value);
  let previewEl = card.querySelector(".note-list-item-preview");
  if (previewText) {
    if (!previewEl) {
      previewEl = document.createElement("p");
      previewEl.className = "note-list-item-preview";
      const head = card.querySelector(".note-list-item-head");
      if (head && head.nextSibling) card.insertBefore(previewEl, head.nextSibling);
      else card.appendChild(previewEl);
    }
    previewEl.textContent = previewText;
  } else if (previewEl) {
    previewEl.remove();
  }
}

function formatNoteShortDate(isoOrMs) {
  const ms = toTimestampMs(isoOrMs);
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  }
  return formatDateRu(getLocalIsoDate(d));
}

function getNotePlainPreview(rawText) {
  if (!rawText || typeof rawText !== "string") return "";
  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  for (let i = 0; i < lines.length && out.length < 4; i++) {
    let line = lines[i].trim();
    if (!line || /^```/.test(line) || /^([-*_])\1{2,}$/.test(line)) continue;
    line = line
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*]\s+\[[ xX]\]\s*/, "☐ ")
      .replace(/^>\s*/, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/~~(.+?)~~/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1");
    out.push(line);
  }
  const joined = out.join("\n").trim();
  return joined.length > 180 ? `${joined.slice(0, 177)}…` : joined;
}

// ==========================================
// Выбор заметки и рендер редактора
// ==========================================

async function selectNote(id) {
  if (activeNoteId && activeNoteId !== id) {
    await flushNoteAutosave();
  }
  const note = findActiveNoteById(id);
  if (!note) return;

  activeNoteId = note.id;
  noteMobileEditorOpen = true;
  noteHasUnsavedChanges = false;
  clearNoteFindState();

  renderNotesList();
  renderActiveNoteEditor();
  applyNoteEditorModeClasses();
  updateNotesMobileView();
}

function renderActiveNoteEditor() {
  const note = findActiveNoteById(activeNoteId);
  if (!note) {
    dom.notesEmptyState.hidden = false;
    dom.notesEditorShell.hidden = true;
    return;
  }

  dom.notesEmptyState.hidden = true;
  dom.notesEditorShell.hidden = false;

  dom.notesTitleInput.value = note.title || "";
  dom.notesTagInput.value = note.tag || "";
  showPictures(note);
  dom.notesTextArea.value = note.text || "";
  updateNotePinButtonUi(Boolean(note.pinned));
  setNoteSaveStatus("Сохранено", "saved");

  if (!dom.notesTagsPopover.hidden) {
    renderNoteTagChips(dom.notesTagInput, dom.notesQuickTagChips);
  }

  updateNoteStatsAndProgress(note.text || "");
  if (noteEditorMode === "preview" || noteEditorMode === "split") {
    renderActiveNotePreview();
  }
  if (!dom.notesFindBar.hidden && noteFindQuery) {
    runNoteFind(false);
  }
}

function updateNotePinButtonUi(isPinned) {
  if (!dom.notesPinBtn) return;
  dom.notesPinBtn.classList.toggle("active", isPinned);
  dom.notesPinBtn.setAttribute("aria-pressed", String(isPinned));
  dom.notesPinBtn.title = isPinned ? "Открепить заметку" : "Закрепить заметку";
}

function updateNotesMobileView() {
  if (!dom.notesWorkspace) return;
  const isMobile = window.innerWidth <= 860;
  const showEditor = isMobile && noteMobileEditorOpen && Boolean(findActiveNoteById(activeNoteId));
  dom.notesWorkspace.classList.toggle("is-mobile-editor-open", showEditor);
}

function setNoteEditorMode(mode) {
  const valid = mode === "preview" || mode === "split" ? mode : "edit";
  noteEditorMode = valid;
  saveNoteEditorMode(valid);
  applyNoteEditorModeClasses();
  if (valid === "preview" || valid === "split") {
    renderActiveNotePreview();
  }
  if (!dom.notesFindBar.hidden && noteFindQuery) {
    runNoteFind(false);
  }
}

function applyNoteEditorModeClasses() {
  if (!dom.notesEditorBody) return;
  const isNarrow = window.innerWidth <= 1040;
  const effectiveMode = noteEditorMode === "split" && isNarrow ? "edit" : noteEditorMode;

  dom.notesEditorBody.classList.remove("mode-edit", "mode-preview", "mode-split");
  dom.notesEditorBody.classList.add(`mode-${effectiveMode}`);

  dom.notesTextareaWrap.hidden = effectiveMode === "preview";
  dom.notesPreviewWrap.hidden = effectiveMode === "edit";
  dom.notesMdToolbar.hidden = effectiveMode === "preview";

  dom.notesModeSwitch.querySelectorAll("[data-editor-mode]").forEach((btn) => {
    const active = btn.dataset.editorMode === effectiveMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function renderActiveNotePreview() {
  if (!dom.notesPreviewContent) return;
  const raw = dom.notesTextArea.value || "";
  dom.notesPreviewContent.innerHTML = renderNoteMarkdown(raw);
  linkPreview();
  if (!dom.notesFindBar.hidden && noteFindQuery) {
    highlightPreviewMatches(noteFindQuery, noteFindIndex);
  }
}

function updateNoteStatsAndProgress(text) {
  const raw = typeof text === "string" ? text : "";
  const linesCount = raw.length === 0 ? 0 : raw.replace(/\r\n/g, "\n").split("\n").length;
  const trimmed = raw.trim();
  const wordsCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charsCount = raw.length;

  dom.notesFooterStats.textContent = `${pluralizeRussian(linesCount, "строка", "строки", "строк")} • ${pluralizeRussian(wordsCount, "слово", "слова", "слов")} • ${charsCount} симв.`;

  const stats = getNoteChecklistStats(raw);
  if (stats.total > 0) {
    const pct = Math.round((stats.done / stats.total) * 100);
    dom.notesFooterProgress.hidden = false;
    dom.notesProgressLabel.textContent = `${stats.done}/${stats.total} (${pct}%)`;
    dom.notesProgressFill.style.width = `${pct}%`;
  } else {
    dom.notesFooterProgress.hidden = true;
    dom.notesProgressFill.style.width = "0%";
  }
}

// ==========================================
// Теги (быстрый выбор в выпадающем поповере)
// ==========================================

function renderNoteTagChips(inputEl, chipsEl) {
  if (!inputEl || !chipsEl) return;
  const activeTags = new Set(parseGenres(inputEl.value));
  const allTags = Array.from(
    new Set([
      ...POPULAR_NOTE_TAGS,
      ...getActiveNotes().flatMap((n) => parseGenres(n.tag))
    ])
  );
  chipsEl.innerHTML = "";

  allTags.forEach((tag) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `genre-chip-btn${activeTags.has(tag) ? " active" : ""}`;
    btn.textContent = tag;
    btn.addEventListener("click", () => {
      const list = parseGenres(inputEl.value);
      const idx = list.indexOf(tag);
      if (idx !== -1) list.splice(idx, 1);
      else list.push(tag);
      inputEl.value = list.join(", ");
      renderNoteTagChips(inputEl, chipsEl);
      if (inputEl === dom.notesTagInput && activeNoteId) {
        scheduleNoteAutosave();
      }
    });
    chipsEl.appendChild(btn);
  });
}

// ==========================================
// Автосохранение (дебаунс 700 мс) + синхронизация
// ==========================================

function setNoteSaveStatus(label, state) {
  if (!dom.notesSaveStatus) return;
  dom.notesSaveStatus.textContent = label;
  dom.notesSaveStatus.classList.remove("is-saving", "is-saved", "is-error");
  if (state) dom.notesSaveStatus.classList.add(`is-${state}`);
}

function scheduleNoteAutosave() {
  noteHasUnsavedChanges = true;
  setNoteSaveStatus("Сохраняю…", "saving");
  if (noteSaveTimer) clearTimeout(noteSaveTimer);
  noteSaveTimer = setTimeout(() => {
    noteSaveTimer = null;
    flushNoteAutosave(false);
  }, NOTES_AUTOSAVE_DELAY_MS);
}

async function flushNoteAutosave(showSavedToast = false) {
  if (noteSaveTimer) {
    clearTimeout(noteSaveTimer);
    noteSaveTimer = null;
  }
  if (!activeNoteId) return;

  const idx = notes.findIndex((n) => n.id === activeNoteId && !n.deletedAt);
  if (idx === -1) return;

  const prev = notes[idx];
  const nextTitle = dom.notesTitleInput.value.trim();
  const nextText = dom.notesTextArea.value;
  const nextTag = normalizeGenreString(dom.notesTagInput.value);

  const unchanged =
    (prev.title || "") === nextTitle &&
    (prev.text || "") === nextText &&
    (prev.tag || "") === nextTag;

  if (unchanged && !noteHasUnsavedChanges) {
    setNoteSaveStatus("Сохранено", "saved");
    return;
  }

  noteHasUnsavedChanges = false;

  if (unchanged) {
    setNoteSaveStatus("Сохранено", "saved");
    if (showSavedToast) showToast("Сохранено");
    return;
  }

  const updated = {
    ...prev,
    history: noteVersions(prev, nextText),
    title: nextTitle,
    text: nextText,
    tag: nextTag,
    updatedAt: nowIso()
  };
  notes[idx] = updated;

  const saved = await persistPutItem("notes", updated, notes);
  if (saved) {
    setNoteSaveStatus("Сохранено", "saved");
    if (showSavedToast) showToast("Заметка сохранена");
  } else {
    if (notes[idx] === updated) notes[idx] = prev;
    noteHasUnsavedChanges = true;
    setNoteSaveStatus("Ошибка сохранения", "error");
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
  }

  renderStatsSummary();
  renderNotesTagFilterOptions();
  renderDynamicFilterOptions();
  renderNotesList();
}

// ==========================================
// CRUD: создание, обновление, удаление, экспорт, копирование
// ==========================================

async function createNewNoteAndEdit() {
  initNotesWorkspace();
  if (activeNoteId) {
    await flushNoteAutosave();
  }

  const now = nowIso();
  const payload = {
    id: generateId("note"),
    title: "",
    text: "",
    folder: byId("noteFolderFilter").value,
    tag: noteTagFilter !== "all" ? noteTagFilter : "",
    pinned: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null
  };

  notes.unshift(payload);
  activeNoteId = payload.id;
  noteMobileEditorOpen = true;
  noteHasUnsavedChanges = false;

  const saved = await persistPutItem("notes", payload, notes);
  if (!saved) showToast("Не удалось сохранить заметку в хранилище.");

  if (noteEditorMode === "preview") {
    noteEditorMode = "edit";
    saveNoteEditorMode("edit");
  }

  renderStatsSummary();
  renderSidebarState();
  renderNotesTagFilterOptions();
  renderNotesList();
  renderActiveNoteEditor();
  applyNoteEditorModeClasses();
  updateNotesMobileView();

  dom.notesTitleInput.focus();
}

async function updateNoteField(id, patch) {
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return false;

  const prev = notes[idx];
  const updated = { ...prev, ...patch, updatedAt: nowIso() };
  notes[idx] = updated;
  const saved = await persistPutItem("notes", updated, notes);
  if (!saved) {
    const curIdx = notes.findIndex((n) => n.id === id);
    if (curIdx !== -1 && notes[curIdx] === updated) notes[curIdx] = prev;
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
    return false;
  }

  renderStatsSummary();
  renderSidebarState();
  return true;
}

function handleDeleteActiveNote() {
  const note = findActiveNoteById(activeNoteId);
  if (!note) return;
  const label = note.title || "Без названия";

  openConfirmModal(
    "Удалить заметку?",
    `Заметка «${label}» будет перемещена в корзину.`,
    "В корзину",
    async () => {
      if (noteSaveTimer) {
        clearTimeout(noteSaveTimer);
        noteSaveTimer = null;
      }
      noteHasUnsavedChanges = false;

      const idx = notes.findIndex((n) => n.id === note.id);
      if (idx === -1) return;
      const prev = notes[idx];
      const deleted = { ...prev, deletedAt: nowIso(), updatedAt: nowIso() };
      notes[idx] = deleted;
      const saved = await persistPutItem("notes", deleted, notes);
      if (!saved) {
        const curIdx = notes.findIndex((n) => n.id === prev.id);
        if (curIdx !== -1 && notes[curIdx] === deleted) notes[curIdx] = prev;
        showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
        return;
      }

      activeNoteId = null;
      noteMobileEditorOpen = false;

      renderAll();

      showUndoToast(`Удалено: ${deleted.title || "заметка"}`, async () => {
        const restoreIdx = notes.findIndex((n) => n.id === deleted.id);
        if (restoreIdx !== -1) {
          const restored = { ...notes[restoreIdx], deletedAt: null, updatedAt: nowIso() };
          notes[restoreIdx] = restored;
          await persistPutItem("notes", restored, notes);
          activeNoteId = restored.id;
          renderAll();
          showToast(`Восстановлено: ${restored.title || "заметка"}`);
        }
      });
    }
  );
}

async function handleCopyActiveNote() {
  const note = findActiveNoteById(activeNoteId);
  if (!note) return;
  const text = dom.notesTextArea.value || "";
  if (!text) {
    showToast("Заметка пуста");
    return;
  }
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast("Текст скопирован");
  } catch {
    showToast("Не удалось скопировать текст");
  }
}

function handleExportActiveNoteMd() {
  const note = findActiveNoteById(activeNoteId);
  if (!note) return;
  const title = (dom.notesTitleInput.value || note.title || "").trim();
  const body = dom.notesTextArea.value || "";
  const content = title ? `# ${title}\n\n${body}` : body;
  const safeName = (title || "note")
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "note";
  downloadFile(content, `${safeName}.md`, "text/markdown;charset=utf-8");
  showToast(`Экспортировано: ${safeName}.md`);
}

// Совместимость со старыми вызовами (если где-то в коде вызывается openNoteModal)
function openNoteModal(id) {
  if (id) {
    selectNote(id);
  } else {
    createNewNoteAndEdit();
  }
}

function closeNoteModal() {
  // No-op: модалка заметок заменена двухпанельным редактором
}

// ==========================================
// Интерактивные чекбоксы (переключение в text)
// ==========================================

function toggleChecklistLine(lineIndex, checked) {
  if (!activeNoteId) return;
  const raw = dom.notesTextArea.value.replace(/\r\n/g, "\n");
  const lines = raw.split("\n");
  if (lineIndex < 0 || lineIndex >= lines.length) return;

  const line = lines[lineIndex];
  const match = /^(\s*[-*]\s+)\[([ xX])\](\s*.*)$/.exec(line);
  if (!match) return;

  lines[lineIndex] = `${match[1]}[${checked ? "x" : " "}]${match[3]}`;
  const updatedText = lines.join("\n");
  dom.notesTextArea.value = updatedText;

  updateNoteStatsAndProgress(updatedText);
  if (noteEditorMode === "preview" || noteEditorMode === "split") {
    // Точечно обновляем стиль пункта без полной перерисовки (для 100+ пунктов)
    const cb = dom.notesPreviewContent.querySelector(`.md-task-checkbox[data-line-index="${lineIndex}"]`);
    if (cb) {
      const li = cb.closest(".md-task-item");
      if (li) li.classList.toggle("is-checked", checked);
    }
  }
  updateSidebarCardLivePreview();

  // Обновляем счётчик чекбоксов на карточке в списке и сразу сохраняем с дебаунсом в облако
  const noteId = activeNoteId;
  const idx = notes.findIndex((n) => n.id === noteId && !n.deletedAt);
  if (idx !== -1) {
    const prev = notes[idx];
    const updated = { ...prev, text: updatedText, updatedAt: nowIso() };
    notes[idx] = updated;
    noteHasUnsavedChanges = false;
    setNoteSaveStatus("Сохраняю…", "saving");
    persistPutItem("notes", updated, notes).then((saved) => {
      if (!saved) {
        const curIdx = notes.findIndex((n) => n.id === noteId);
        if (curIdx !== -1 && notes[curIdx] === updated) notes[curIdx] = prev;
        if (activeNoteId === noteId) {
          noteHasUnsavedChanges = true;
          setNoteSaveStatus("Ошибка сохранения", "error");
        }
        showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
        return;
      }
      if (activeNoteId === noteId) setNoteSaveStatus("Сохранено", "saved");
      updateSidebarCardChecklistBadge(noteId, updatedText);
    });
  }
}

// После облачного merge: безопасно обновить редактор и список, не затирая ввод пользователя
function syncNotesUiAfterMerge(previousActive) {
  if (typeof dom === "undefined" || !dom.notesList) return;
  renderNotesTagFilterOptions();
  renderNotesList();
  if (!activeNoteId) return;

  const current = findActiveNoteById(activeNoteId);
  if (!current) {
    if (noteHasUnsavedChanges || noteSaveTimer) {
      showToast("Заметка удалена в облаке, но в редакторе есть несохранённые правки. Текст оставлен открытым.");
      return;
    }
    activeNoteId = null;
    noteMobileEditorOpen = false;
    noteHasUnsavedChanges = false;
    clearNoteFindState();
    renderNotesList();
    renderActiveNoteEditor();
    return;
  }

  const prev = previousActive && previousActive.id === current.id ? previousActive : null;
  const noteChanged = !prev ||
    (prev.title || "") !== (current.title || "") ||
    (prev.text || "") !== (current.text || "") ||
    (prev.tag || "") !== (current.tag || "") ||
    Boolean(prev.pinned) !== Boolean(current.pinned);
  if (!noteChanged) return;
  // Пользователь печатает: не затираем несохранённый ввод
  if (noteHasUnsavedChanges || noteSaveTimer) return;

  const domTitle = dom.notesTitleInput.value.trim();
  const domTag = dom.notesTagInput.value;
  const domText = dom.notesTextArea.value;
  let domUpdated = false;
  let picturesChanged = false;
  if (prev) {
    const prevPics = Array.isArray(prev.pictures) ? prev.pictures : [];
    const curPics = Array.isArray(current.pictures) ? current.pictures : [];
    picturesChanged = prevPics.length !== curPics.length || prevPics.some((p, i) => p !== curPics[i]);
  }
  const pinnedChanged = !prev || Boolean(prev.pinned) !== Boolean(current.pinned);
  if (domTitle !== (current.title || "") || domTag !== (current.tag || "") || domText !== (current.text || "")) {
    const selectionStart = dom.notesTextArea.selectionStart;
    const selectionEnd = dom.notesTextArea.selectionEnd;
    const wasFocused = document.activeElement === dom.notesTextArea;
    dom.notesTitleInput.value = current.title || "";
    dom.notesTagInput.value = current.tag || "";
    dom.notesTextArea.value = current.text || "";
    if (wasFocused) {
      const maxLen = dom.notesTextArea.value.length;
      dom.notesTextArea.setSelectionRange(Math.min(selectionStart, maxLen), Math.min(selectionEnd, maxLen));
    }
    domUpdated = true;
  }
  showPictures(current);
  updateNotePinButtonUi(Boolean(current.pinned));
  updateNoteStatsAndProgress(current.text || "");
  if (!dom.notesTagsPopover.hidden) renderNoteTagChips(dom.notesTagInput, dom.notesQuickTagChips);
  if (noteEditorMode === "preview" || noteEditorMode === "split") renderActiveNotePreview();
  if (!dom.notesFindBar.hidden && noteFindQuery) runNoteFind(false);
  if (domUpdated || picturesChanged || pinnedChanged) {
    setNoteSaveStatus("Сохранено", "saved");
    showToast("Заметка обновлена из облака");
  }
}

function updateSidebarCardChecklistBadge(noteId, text) {
  if (!dom.notesList) return;
  const card = dom.notesList.querySelector(`.note-list-item[data-note-id="${CSS.escape(noteId)}"]`);
  if (!card) return;
  const stats = getNoteChecklistStats(text);
  let badge = card.querySelector(".note-check-badge");
  if (stats.total > 0) {
    if (!badge) {
      let meta = card.querySelector(".note-list-item-meta");
      if (!meta) {
        meta = document.createElement("div");
        meta.className = "note-list-item-meta";
        card.appendChild(meta);
      }
      let right = meta.querySelector(".note-list-item-right");
      if (!right) {
        right = document.createElement("div");
        right.className = "note-list-item-right";
        meta.appendChild(right);
      }
      badge = document.createElement("span");
      badge.className = "note-check-badge";
      right.prepend(badge);
    }
    badge.classList.toggle("is-done", stats.done === stats.total);
    badge.textContent = `☑ ${stats.done}/${stats.total}`;
  } else if (badge) {
    badge.remove();
  }
}

function getNoteChecklistStats(rawText) {
  if (!rawText || typeof rawText !== "string") return { done: 0, total: 0 };
  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  let inFence = false;
  let total = 0;
  let done = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = /^\s*[-*]\s+\[([ xX])\](?:\s|$)/.exec(line);
    if (m) {
      total += 1;
      if (m[1].toLowerCase() === "x") done += 1;
    }
  }
  return { done, total };
}

// ==========================================
// Умные клавиши в textarea (Tab, Enter) и тулбар Markdown
// ==========================================

function handleNoteTextareaKeydown(e) {
  const ta = dom.notesTextArea;

  if (e.key === "Tab") {
    e.preventDefault();
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    replaceTextareaSelection(ta, "  ", start, end, start + 2, start + 2);
    return;
  }

  if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const pos = ta.selectionStart;
    if (pos !== ta.selectionEnd) return;
    const val = ta.value;
    const lineStart = val.lastIndexOf("\n", pos - 1) + 1;
    const lineBeforeCursor = val.slice(lineStart, pos);

    // Чекбокс
    const taskMatch = /^(\s*)([-*])\s+\[([ xX])\](\s+)(.*)$/.exec(lineBeforeCursor);
    if (taskMatch) {
      e.preventDefault();
      if (!taskMatch[5].trim()) {
        // Пустой пункт — завершаем список
        replaceTextareaSelection(ta, "", lineStart, pos, lineStart, lineStart);
      } else {
        const insert = `\n${taskMatch[1]}${taskMatch[2]} [ ] `;
        replaceTextareaSelection(ta, insert, pos, pos, pos + insert.length, pos + insert.length);
      }
      return;
    }

    // Нумерованный список
    const olMatch = /^(\s*)(\d+)\.(\s+)(.*)$/.exec(lineBeforeCursor);
    if (olMatch) {
      e.preventDefault();
      if (!olMatch[4].trim()) {
        replaceTextareaSelection(ta, "", lineStart, pos, lineStart, lineStart);
      } else {
        const nextNum = Number(olMatch[2]) + 1;
        const insert = `\n${olMatch[1]}${nextNum}. `;
        replaceTextareaSelection(ta, insert, pos, pos, pos + insert.length, pos + insert.length);
      }
      return;
    }

    // Маркированный список
    const ulMatch = /^(\s*)([-*])(\s+)(.*)$/.exec(lineBeforeCursor);
    if (ulMatch) {
      e.preventDefault();
      if (!ulMatch[4].trim()) {
        replaceTextareaSelection(ta, "", lineStart, pos, lineStart, lineStart);
      } else {
        const insert = `\n${ulMatch[1]}${ulMatch[2]} `;
        replaceTextareaSelection(ta, insert, pos, pos, pos + insert.length, pos + insert.length);
      }
    }
  }
}

function htmlFragmentToMarkdown(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toLowerCase();
    if (tag === "script" || tag === "style") return "";
    if (tag === "br") return "\n";
    if (tag === "pre") {
      const code = node.textContent || "";
      return `\n\`\`\`\n${code.replace(/\n$/, "")}\n\`\`\`\n`;
    }
    if (tag === "code") {
      return `\`${node.textContent || ""}\``;
    }
    const inner = Array.from(node.childNodes).map(walk).join("");
    if (tag === "strong" || tag === "b") return inner.trim() ? `**${inner.trim()}**` : "";
    if (tag === "em" || tag === "i") return inner.trim() ? `*${inner.trim()}*` : "";
    if (tag === "s" || tag === "del" || tag === "strike") return inner.trim() ? `~~${inner.trim()}~~` : "";
    if (tag === "a") {
      const href = node.getAttribute("href") || "";
      return href && /^https?:\/\//i.test(href) ? `[${inner.trim() || href}](${href})` : inner;
    }
    if (tag === "h1") return `\n\n# ${inner.trim()}\n\n`;
    if (tag === "h2") return `\n\n## ${inner.trim()}\n\n`;
    if (tag === "h3" || tag === "h4" || tag === "h5" || tag === "h6") return `\n\n### ${inner.trim()}\n\n`;
    if (tag === "li") {
      const parent = node.parentElement ? node.parentElement.tagName.toLowerCase() : "";
      if (parent === "ol") {
        const idx = Array.from(node.parentElement.children).indexOf(node) + 1;
        return `${idx}. ${inner.trim()}\n`;
      }
      return `- ${inner.trim()}\n`;
    }
    if (tag === "ul" || tag === "ol") return `\n${inner}\n`;
    if (tag === "blockquote") {
      return `\n${inner.trim().split("\n").map((l) => `> ${l}`).join("\n")}\n\n`;
    }
    if (tag === "p" || tag === "div") return `${inner}\n\n`;
    return inner;
  }
  return walk(doc.body)
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function smartFormatMarkdown(raw) {
  if (!raw || typeof raw !== "string") return raw || "";
  const text = raw.replace(/\r\n/g, "\n");
  const segments = text.split(/(```[\s\S]*?```)/g);

  return segments.map((seg, idx) => {
    if (idx % 2 === 1) return seg; // Не трогаем блоки кода
    let out = seg;

    // Если в одной строке склеен заголовок ### ... после другого текста
    out = out.replace(/([^\n])\s+(#{1,3}\s+(?=\S))/g, "$1\n\n$2");

    // Разбиваем склеенные маркеры списков вида "* **Ключ:**", "- **Ключ:**", "• пункт"
    out = out.replace(/([^\n])\s+\*\s+(\*\*[^*\n]+\*\*)/g, "$1\n- $2");
    out = out.replace(/([^\n])\s+-\s+(\*\*[^*\n]+\*\*)/g, "$1\n- $2");
    out = out.replace(/([^\n])\s+•\s+/g, "$1\n- ");

    // После заголовка перед первым пунктом списка — пустая строка
    out = out.replace(/^(#{1,3}\s+[^\n]+)\n(-\s+)/gm, "$1\n\n$2");

    // Убираем лишние 3+ пустых строк
    out = out.replace(/\n{3,}/g, "\n\n");
    return out;
  }).join("");
}

function handleNoteSmartPaste(e) {
  if (lastPasteSkipSmart) {
    lastPasteSkipSmart = false;
    return;
  }
  if (!activeNoteId || !e.clipboardData) return;
  const plain = e.clipboardData.getData("text/plain") || "";
  const html = e.clipboardData.getData("text/html") || "";
  if (!plain && !html) return;

  // Если вставляют чистый текст без HTML и без склеенного Markdown — не мешаем браузеру
  const candidate = html && /<(h[1-6]|strong|b|em|i|ul|ol|li|pre|blockquote)\b/i.test(html)
    ? smartFormatMarkdown(htmlFragmentToMarkdown(html))
    : smartFormatMarkdown(plain);

  if (!candidate || candidate === plain) return;

  e.preventDefault();
  const ta = dom.notesTextArea;
  replaceTextareaSelection(ta, candidate, ta.selectionStart, ta.selectionEnd, ta.selectionStart + candidate.length, ta.selectionStart + candidate.length);
  if (noteEditorMode === "split") {
    renderActiveNotePreview();
  }
}

function replaceTextareaSelection(ta, replacement, start, end, nextSelStart, nextSelEnd) {
  const before = ta.value.slice(0, start);
  const after = ta.value.slice(end);
  ta.value = before + replacement + after;
  ta.setSelectionRange(nextSelStart, nextSelEnd);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
}

function applyMarkdownToolbarAction(action) {
  if (!activeNoteId) return;
  const ta = dom.notesTextArea;
  ta.focus();

  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const val = ta.value;
  const selected = val.slice(start, end);

  const wrapInline = (prefix, suffix, placeholder) => {
    const inner = selected || placeholder;
    const replacement = `${prefix}${inner}${suffix}`;
    const selStart = start + prefix.length;
    const selEnd = selStart + inner.length;
    replaceTextareaSelection(ta, replacement, start, end, selStart, selEnd);
  };

  const getSelectedLineBounds = () => {
    const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    let lineEnd = val.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = val.length;
    // Если выделение заканчивается ровно в начале следующей строки — не захватываем её
    if (end > start && val[end - 1] === "\n") {
      lineEnd = end - 1;
    }
    return { lineStart, lineEnd };
  };

  if (action === "auto-format") {
    const hasSel = end > start;
    const source = hasSel ? selected : val;
    const formatted = smartFormatMarkdown(source);
    if (formatted === source) {
      showToast("Текст уже отформатирован");
      return;
    }
    if (hasSel) {
      replaceTextareaSelection(ta, formatted, start, end, start, start + formatted.length);
    } else {
      replaceTextareaSelection(ta, formatted, 0, val.length, Math.min(start, formatted.length), Math.min(start, formatted.length));
    }
    showToast("Форматирование применено");
    return;
  }
  if (action === "bold") {
    wrapInline("**", "**", "жирный текст");
    return;
  }
  if (action === "italic") {
    wrapInline("*", "*", "курсив");
    return;
  }
  if (action === "strike") {
    wrapInline("~~", "~~", "зачёркнутый");
    return;
  }
  if (action === "code") {
    if (selected.includes("\n")) {
      wrapInline("```\n", "\n```", "код");
    } else {
      wrapInline("`", "`", "код");
    }
    return;
  }
  if (action === "link") {
    const isUrl = /^(https?:\/\/|mailto:)/i.test(selected.trim());
    if (isUrl) {
      const replacement = `[текст](${selected.trim()})`;
      replaceTextareaSelection(ta, replacement, start, end, start + 1, start + 6);
    } else {
      const label = selected || "текст ссылки";
      const replacement = `[${label}](https://)`;
      const urlStart = start + label.length + 3;
      replaceTextareaSelection(ta, replacement, start, end, urlStart, urlStart + 8);
    }
    return;
  }

  const { lineStart, lineEnd } = getSelectedLineBounds();
  const block = val.slice(lineStart, lineEnd);
  const lines = block.split("\n");

  if (action === "h2") {
    const next = lines.map((line) => (/^##\s+/.test(line) ? line.replace(/^##\s+/, "") : `## ${line}`)).join("\n");
    replaceTextareaSelection(ta, next, lineStart, lineEnd, lineStart, lineStart + next.length);
    return;
  }

  if (action === "ul") {
    const next = lines
      .map((line) => {
        if (!line.trim()) return line;
        return /^(\s*)-\s+/.test(line) ? line.replace(/^(\s*)-\s+/, "$1") : `- ${line}`;
      })
      .join("\n");
    replaceTextareaSelection(ta, next, lineStart, lineEnd, lineStart, lineStart + next.length);
    return;
  }

  if (action === "ol") {
    let n = 1;
    const next = lines
      .map((line) => {
        if (!line.trim()) return line;
        const stripped = line.replace(/^\s*(?:\d+[.)]\s+|[-*]\s+\[[ xX]\]\s*|[-*]\s+)/, "");
        return `${n++}. ${stripped}`;
      })
      .join("\n");
    replaceTextareaSelection(ta, next, lineStart, lineEnd, lineStart, lineStart + next.length);
    return;
  }

  if (action === "checkbox") {
    const next = lines
      .map((line) => {
        if (/^\s*[-*]\s+\[[ xX]\]\s*/.test(line)) {
          return line.replace(/^(\s*)[-*]\s+\[[ xX]\]\s*/, "$1");
        }
        return `- [ ] ${line}`;
      })
      .join("\n");
    replaceTextareaSelection(ta, next, lineStart, lineEnd, lineStart, lineStart + next.length);
    return;
  }

  if (action === "to-checklist") {
    const hasH3Headings = lines.some((l) => /^\s*(?:[-*]\s+\[[ xX]\]\s*)?#{3,6}\s+/.test(l));
    const hasAnyHeadings = hasH3Headings || lines.some((l) => /^\s*(?:[-*]\s+\[[ xX]\]\s*)?#{1,6}\s+/.test(l));
    const next = lines
      .map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return line;

        // Очищаем уже ошибочно поставленный "- [ ] ### ..."
        const cleanHeadingMatch = /^(?:[-*]\s+\[[ xX]\]\s*)?(#{1,6})\s+(.+)$/.exec(trimmed);
        if (hasAnyHeadings && cleanHeadingMatch) {
          const level = cleanHeadingMatch[1].length;
          const titleText = cleanHeadingMatch[2].trim();
          // Если в выделении есть ### (игры), оставляем ## (этапы) обычным заголовком
          if (hasH3Headings && level <= 2) {
            return `${cleanHeadingMatch[1]} ${titleText}`;
          }
          const body = titleText.replace(/^\*\*(.+)\*\*$/, "$1");
          return `- [ ] **${body}**`;
        }

        // Если в выделении есть заголовки-пункты, подпункты (Длительность, Для серий и т.п.)
        // оставляем обычными пунктами списка без чекбокса
        if (hasAnyHeadings) {
          const withoutBrokenCheck = trimmed.replace(/^[-*]\s+\[[ xX]\]\s+/, "- ");
          if (/^[-*•]\s+/.test(withoutBrokenCheck)) {
            return `  - ${withoutBrokenCheck.replace(/^[-*•]\s+/, "")}`;
          }
          return line;
        }

        if (/^\s*[-*]\s+\[[ xX]\]\s*/.test(line)) return line;
        const indentMatch = /^(\s*)/.exec(line);
        const indent = indentMatch ? indentMatch[1] : "";
        const stripped = line
          .trimStart()
          .replace(/^(?:\d+[.)]\s+|[-*•]\s+)/, "");
        return `${indent}- [ ] ${stripped}`;
      })
      .join("\n");
    replaceTextareaSelection(ta, next, lineStart, lineEnd, lineStart, lineStart + next.length);
    showToast("Переведено в чеклист");
  }
}

// ==========================================
// Поиск внутри открытой заметки (Ctrl+F)
// ==========================================

function toggleNoteFindBar() {
  if (dom.notesFindBar.hidden) openNoteFindBar();
  else closeNoteFindBar();
}

function openNoteFindBar() {
  if (!activeNoteId || dom.notesEditorShell.hidden) return;
  dom.notesFindBar.hidden = false;
  dom.notesFindToggleBtn.setAttribute("aria-expanded", "true");
  dom.notesFindInput.focus();
  dom.notesFindInput.select();
  if (dom.notesFindInput.value) {
    noteFindQuery = dom.notesFindInput.value;
    runNoteFind(false);
  }
}

function closeNoteFindBar() {
  dom.notesFindBar.hidden = true;
  dom.notesFindToggleBtn.setAttribute("aria-expanded", "false");
  clearNoteFindState();
  if (noteEditorMode === "preview" || noteEditorMode === "split") {
    renderActiveNotePreview();
  }
}

function clearNoteFindState() {
  noteFindQuery = "";
  noteFindIndex = -1;
  noteFindTextMatches = [];
  noteFindMarkNodes = [];
  if (dom.notesFindCount) dom.notesFindCount.textContent = "0 / 0";
  if (dom.notesFindInput) dom.notesFindInput.value = "";
}

function runNoteFind(resetIndex) {
  const q = (noteFindQuery || "").toLowerCase();
  if (!q) {
    noteFindTextMatches = [];
    noteFindMarkNodes = [];
    noteFindIndex = -1;
    dom.notesFindCount.textContent = "0 / 0";
    if (noteEditorMode === "preview" || noteEditorMode === "split") {
      dom.notesPreviewContent.innerHTML = renderNoteMarkdown(dom.notesTextArea.value || "");
    }
    return;
  }

  if (noteEditorMode === "preview" || noteEditorMode === "split") {
    dom.notesPreviewContent.innerHTML = renderNoteMarkdown(dom.notesTextArea.value || "");
    noteFindMarkNodes = highlightPreviewMatches(noteFindQuery, -1);
    if (noteFindMarkNodes.length === 0) {
      noteFindIndex = -1;
      dom.notesFindCount.textContent = "0 / 0";
      return;
    }
    if (resetIndex || noteFindIndex < 0 || noteFindIndex >= noteFindMarkNodes.length) {
      noteFindIndex = 0;
    }
    applyCurrentPreviewFindMark();
    return;
  }

  // Edit mode
  const hay = (dom.notesTextArea.value || "").toLowerCase();
  const matches = [];
  let from = 0;
  while (from <= hay.length - q.length) {
    const pos = hay.indexOf(q, from);
    if (pos === -1) break;
    matches.push({ start: pos, end: pos + q.length });
    from = pos + q.length;
  }
  noteFindTextMatches = matches;
  if (matches.length === 0) {
    noteFindIndex = -1;
    dom.notesFindCount.textContent = "0 / 0";
    return;
  }
  if (resetIndex || noteFindIndex < 0 || noteFindIndex >= matches.length) {
    noteFindIndex = 0;
  }
  focusCurrentTextareaMatch();
}

function stepNoteFind(delta) {
  const total = noteEditorMode === "edit" ? noteFindTextMatches.length : noteFindMarkNodes.length;
  if (total === 0) return;
  noteFindIndex = (noteFindIndex + delta + total) % total;
  if (noteEditorMode === "edit") {
    focusCurrentTextareaMatch();
  } else {
    applyCurrentPreviewFindMark();
  }
}

function focusCurrentTextareaMatch() {
  const m = noteFindTextMatches[noteFindIndex];
  if (!m) return;
  dom.notesFindCount.textContent = `${noteFindIndex + 1} / ${noteFindTextMatches.length}`;
  const ta = dom.notesTextArea;
  ta.focus();
  ta.setSelectionRange(m.start, m.end);

  // Примерная прокрутка textarea к нужной строке
  const beforeText = ta.value.slice(0, m.start);
  const lineNumber = beforeText.split("\n").length - 1;
  const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 24;
  const targetScroll = Math.max(0, lineNumber * lineHeight - ta.clientHeight / 3);
  ta.scrollTop = targetScroll;
  dom.notesFindInput.focus();
}

function highlightPreviewMatches(query, currentIdx) {
  const marks = [];
  const q = query.toLowerCase();
  if (!q) return marks;

  const walker = document.createTreeWalker(
    dom.notesPreviewContent,
    NodeFilter.SHOW_TEXT,
    null
  );
  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    if (node.nodeValue && node.nodeValue.toLowerCase().includes(q)) {
      textNodes.push(node);
    }
  }

  textNodes.forEach((tn) => {
    const text = tn.nodeValue;
    const lower = text.toLowerCase();
    const frag = document.createDocumentFragment();
    let last = 0;
    let pos = lower.indexOf(q, last);
    while (pos !== -1) {
      if (pos > last) {
        frag.appendChild(document.createTextNode(text.slice(last, pos)));
      }
      const mark = document.createElement("mark");
      mark.className = "md-search-hit";
      if (marks.length === currentIdx) mark.classList.add("is-current");
      mark.textContent = text.slice(pos, pos + q.length);
      frag.appendChild(mark);
      marks.push(mark);
      last = pos + q.length;
      pos = lower.indexOf(q, last);
    }
    if (last < text.length) {
      frag.appendChild(document.createTextNode(text.slice(last)));
    }
    if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
  });

  return marks;
}

function applyCurrentPreviewFindMark() {
  noteFindMarkNodes.forEach((el, idx) => {
    el.classList.toggle("is-current", idx === noteFindIndex);
  });
  const current = noteFindMarkNodes[noteFindIndex];
  if (current) {
    current.scrollIntoView({ behavior: "smooth", block: "center" });
    dom.notesFindCount.textContent = `${noteFindIndex + 1} / ${noteFindMarkNodes.length}`;
  }
}

// ==========================================
// Безопасный рендер Markdown (XSS-safe, без CDN)
// ==========================================

function isSafeNoteHref(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  return /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
}

function renderInlineMarkdown(rawLine) {
  const placeholders = [];
  const stash = (html) => {
    const token = `\u0000MD${placeholders.length}\u0000`;
    placeholders.push(html);
    return token;
  };

  // 1. Инлайн-код (`...`) — защищаем до всего остального
  let s = rawLine.replace(/`([^`]+)`/g, (_, code) => {
    return stash(`<code>${escapeHtml(code)}</code>`);
  });

  // 2. Экранируем HTML против XSS
  s = escapeHtml(s);

  // 3. Markdown-ссылки [текст](url) — разрешаем только http://, https://, mailto:
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (full, label, href) => {
    const decodedHref = href.replace(/&amp;/g, "&");
    if (!isSafeNoteHref(decodedHref)) return full;
    const safeHref = escapeHtml(decodedHref);
    return stash(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  });

  // 4. Автоссылки (https://, http://, mailto:)
  s = s.replace(/(https?:\/\/[^\s<>")']+|mailto:[^\s<>")']+)/gi, (match) => {
    let url = match;
    let trailing = "";
    while (/[.,;:!?)]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }
    const decoded = url.replace(/&amp;/g, "&");
    if (!isSafeNoteHref(decoded)) return match;
    const safeHref = escapeHtml(decoded);
    return stash(`<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${url}</a>`) + trailing;
  });

  // 5. Жирный, курсив, зачёркнутый
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

  // 6. Восстанавливаем плейсхолдеры
  return s.replace(/\u0000MD(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)] || "");
}

function renderNoteMarkdown(rawText) {
  if (!rawText || !rawText.trim()) {
    return `<p class="md-empty-preview">Пустая заметка. Переключитесь в «Правка», чтобы начать писать.</p>`;
  }

  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let inCodeBlock = false;
  let codeLines = [];
  let listType = null; // "ul" | "ol" | "task" | null
  let paragraphLines = [];

  const closeList = () => {
    if (listType === "ul" || listType === "task") out.push("</ul>");
    else if (listType === "ol") out.push("</ol>");
    listType = null;
  };

  const flushParagraph = () => {
    if (paragraphLines.length === 0) return;
    out.push(`<p>${paragraphLines.map((l) => renderInlineMarkdown(l)).join("<br>")}</p>`);
    paragraphLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Блок кода ```
    if (/^\s*```/.test(line)) {
      if (inCodeBlock) {
        out.push(`<pre class="md-code-block"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
        codeLines = [];
        inCodeBlock = false;
      } else {
        flushParagraph();
        closeList();
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    // Пустая строка
    if (!line.trim()) {
      flushParagraph();
      closeList();
      continue;
    }

    // Горизонтальная линия ---
    if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      flushParagraph();
      closeList();
      out.push("<hr>");
      continue;
    }

    // Заголовки #, ##, ###
    const headingMatch = /^(#{1,3})\s+(.*)$/.exec(line);
    if (headingMatch) {
      flushParagraph();
      closeList();
      const level = headingMatch[1].length;
      out.push(`<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`);
      continue;
    }

    // Цитата >
    const quoteMatch = /^\s*>\s?(.*)$/.exec(line);
    if (quoteMatch) {
      flushParagraph();
      closeList();
      out.push(`<blockquote>${renderInlineMarkdown(quoteMatch[1])}</blockquote>`);
      continue;
    }

    // Чекбокс - [ ] / - [x]
    const taskMatch = /^\s*[-*]\s+\[([ xX])\](?:\s+(.*)|\s*)$/.exec(line);
    if (taskMatch) {
      flushParagraph();
      if (listType !== "task") {
        closeList();
        out.push('<ul class="md-task-list">');
        listType = "task";
      }
      const checked = taskMatch[1].toLowerCase() === "x";
      const content = taskMatch[2] || "";
      out.push(
        `<li class="md-task-item${checked ? " is-checked" : ""}">` +
        `<label class="md-task-label">` +
        `<input type="checkbox" class="md-task-checkbox" data-line-index="${i}"${checked ? " checked" : ""}>` +
        `<span class="md-task-text">${renderInlineMarkdown(content)}</span>` +
        `</label></li>`
      );
      continue;
    }

    // Маркированный список - / *
    const ulMatch = /^\s*[-*]\s+(.*)$/.exec(line);
    if (ulMatch) {
      flushParagraph();
      if (listType !== "ul") {
        closeList();
        out.push("<ul>");
        listType = "ul";
      }
      out.push(`<li>${renderInlineMarkdown(ulMatch[1])}</li>`);
      continue;
    }

    // Нумерованный список 1.
    const olMatch = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (olMatch) {
      flushParagraph();
      if (listType !== "ol") {
        closeList();
        out.push("<ol>");
        listType = "ol";
      }
      out.push(`<li>${renderInlineMarkdown(olMatch[1])}</li>`);
      continue;
    }

    // Обычный текст -> параграф
    closeList();
    paragraphLines.push(line);
  }

  if (inCodeBlock) {
    out.push(`<pre class="md-code-block"><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
  }
  flushParagraph();
  closeList();

  return out.join("\n");
}

// ==========================================
// Статистика раздела «Заметки»
// ==========================================

function renderNotesStats() {
  const active = getActiveNotes();
  const pinnedCount = active.filter((n) => n.pinned).length;
  const taggedCount = active.filter((n) => Boolean(n.tag)).length;
  let totalTasks = 0;
  let doneTasks = 0;
  active.forEach((n) => {
    const s = getNoteChecklistStats(n.text);
    totalTasks += s.total;
    doneTasks += s.done;
  });

  const metrics = [
    { val: String(active.length), label: "Всего заметок" },
    { val: String(pinnedCount), label: "Закреплено" },
    { val: String(taggedCount), label: "С тегами" }
  ];
  if (totalTasks > 0) {
    metrics.push({ val: `${doneTasks}/${totalTasks}`, label: "Чекбоксов выполнено" });
  }
  appendMetricsGrid(metrics);

  const tagMap = new Map();
  active.forEach((n) => {
    parseGenres(n.tag).forEach((t) => {
      tagMap.set(t, (tagMap.get(t) || 0) + 1);
    });
  });

  const topTags = Array.from(tagMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))
    .slice(0, 6);

  if (topTags.length === 0) {
    const hint = document.createElement("p");
    hint.className = "field-hint";
    hint.textContent = "Добавь теги к заметкам, чтобы увидеть статистику.";
    appendStatsSection("Топ тегов", hint);
    return;
  }

  const maxCount = topTags[0][1];
  const bars = document.createElement("div");
  bars.className = "stats-bars";
  topTags.forEach(([name, count]) => {
    const pct = Math.round((count / maxCount) * 100);
    bars.appendChild(createStatsBarRow(name, pct, pluralizeRussian(count, "заметка", "заметки", "заметок"), ""));
  });
  appendStatsSection("Топ тегов", bars);
}
