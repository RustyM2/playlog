// ==========================================
// Заметки: быстрая форма, карточки (Google Keep), модалка, статистика
// ==========================================

function getActiveNotes() {
  return notes.filter((n) => !n.deletedAt);
}

function renderNoteTagChips(inputEl, chipsEl) {
  if (!inputEl || !chipsEl) return;
  const activeTags = new Set(parseGenres(inputEl.value));
  chipsEl.innerHTML = "";

  POPULAR_NOTE_TAGS.forEach((tag) => {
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
    });
    chipsEl.appendChild(btn);
  });
}

function buildNoteCardElement(note) {
  const card = document.createElement("article");
  card.className = `note-card${note.pinned ? " is-pinned" : ""}`;
  card.dataset.itemId = note.id;
  card.tabIndex = 0;
  card.addEventListener("click", () => openNoteModal(note.id));
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target === card) {
      e.preventDefault();
      openNoteModal(note.id);
    }
  });

  const pinBtn = createPinButton(note, true, "notes");
  card.appendChild(pinBtn);

  if (note.title) {
    const title = document.createElement("h3");
    title.className = "note-card-title";
    title.textContent = note.title;
    card.appendChild(title);
  }

  if (note.text) {
    const body = document.createElement("p");
    body.className = "note-card-text";
    body.textContent = note.text;
    card.appendChild(body);
  }

  const tags = parseGenres(note.tag);
  const dateLabel = note.updatedAt ? formatDateRu(getLocalIsoDate(new Date(note.updatedAt))) : "";
  if (tags.length > 0 || dateLabel) {
    const footer = document.createElement("div");
    footer.className = "note-card-footer";

    if (tags.length > 0) {
      const tagsWrap = document.createElement("div");
      tagsWrap.className = "note-card-tags";
      appendGenreTagsToRow(tagsWrap, tags);
      footer.appendChild(tagsWrap);
    }

    if (dateLabel) {
      const dateSpan = document.createElement("span");
      dateSpan.className = "note-card-date";
      dateSpan.textContent = dateLabel;
      footer.appendChild(dateSpan);
    }

    card.appendChild(footer);
  }

  return card;
}

async function updateNoteField(id, patch) {
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return;

  const prev = notes[idx];
  const updated = { ...prev, ...patch, updatedAt: nowIso() };
  notes[idx] = updated;
  const saved = await persistPutItem("notes", updated, notes);
  if (!saved) showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");

  refreshItemInUi(updated, patch, "notes");
}

async function handleQuickCreateNote(e) {
  e.preventDefault();
  const title = dom.noteQuickTitleInput.value.trim();
  const text = dom.noteQuickTextInput.value.trim();
  const tag = normalizeGenreString(dom.noteQuickTagInput.value);

  if (!title && !text) {
    dom.noteQuickTextInput.focus();
    showToast("Введи текст или заголовок заметки");
    return;
  }

  const now = nowIso();
  const payload = {
    id: generateId("note"),
    title,
    text,
    tag,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null
  };

  notes.unshift(payload);
  const saved = await persistPutItem("notes", payload, notes);
  if (!saved) showToast("Не удалось сохранить в хранилище.");

  dom.noteQuickTitleInput.value = "";
  dom.noteQuickTextInput.value = "";
  dom.noteQuickTagInput.value = "";
  renderNoteTagChips(dom.noteQuickTagInput, dom.noteQuickTagChips);

  renderAll();
  showToast("Заметка сохранена");
}

function openNoteModal(id) {
  closeRatingPopover();
  const existing = id ? notes.find((n) => n.id === id && !n.deletedAt) : null;

  dom.noteIdInput.value = existing ? existing.id : "";
  dom.noteModalTitle.textContent = existing ? "Редактировать заметку" : "Новая заметка";
  dom.noteTitleInput.value = existing ? existing.title || "" : "";
  dom.noteTextInput.value = existing ? existing.text || "" : "";
  dom.noteTagInput.value = existing ? existing.tag || "" : "";

  renderNoteTagChips(dom.noteTagInput, dom.noteModalTagChips);
  dom.deleteNoteBtn.hidden = !existing;
  openModalWithFocus(dom.noteModal, existing ? dom.noteTextInput : dom.noteTitleInput);
}

function closeNoteModal() {
  closeModalAndRestoreFocus(dom.noteModal);
}

async function handleSaveNote(e) {
  e.preventDefault();
  const title = dom.noteTitleInput.value.trim();
  const text = dom.noteTextInput.value.trim();
  const tag = normalizeGenreString(dom.noteTagInput.value);

  if (!title && !text) {
    dom.noteTextInput.focus();
    showToast("Введи текст или заголовок заметки");
    return;
  }

  const existingId = dom.noteIdInput.value;
  const existingIdx = existingId ? notes.findIndex((n) => n.id === existingId) : -1;
  const existingItem = existingIdx !== -1 ? notes[existingIdx] : null;
  const now = Date.now();

  const payload = {
    id: existingId || generateId("note"),
    title,
    text,
    tag,
    pinned: existingItem ? Boolean(existingItem.pinned) : false,
    createdAt: existingItem ? (existingItem.createdAt || now) : now,
    updatedAt: now,
    deletedAt: null
  };

  if (existingIdx !== -1) {
    notes[existingIdx] = payload;
    showToast("Заметка обновлена");
  } else {
    notes.unshift(payload);
    showToast("Заметка сохранена");
  }

  const saved = await persistPutItem("notes", payload, notes);
  if (!saved) showToast("Не удалось сохранить в хранилище.");
  renderAll();
  closeNoteModal();
}

async function handleDeleteNote() {
  const id = dom.noteIdInput.value;
  if (!id) return;
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return;

  const deleted = { ...notes[idx], deletedAt: nowIso(), updatedAt: nowIso() };
  notes[idx] = deleted;
  await persistPutItem("notes", deleted, notes);
  renderAll();
  closeNoteModal();

  showUndoToast(`Удалено: ${deleted.title || "заметка"}`, async () => {
    const restoreIdx = notes.findIndex((n) => n.id === deleted.id);
    if (restoreIdx !== -1) {
      const restored = { ...notes[restoreIdx], deletedAt: null, updatedAt: nowIso() };
      notes[restoreIdx] = restored;
      await persistPutItem("notes", restored, notes);
      renderAll();
      showToast(`Восстановлено: ${restored.title || "заметка"}`);
    }
  });
}

function renderNotesStats() {
  const active = getActiveNotes();
  const pinnedCount = active.filter((n) => n.pinned).length;
  const taggedCount = active.filter((n) => Boolean(n.tag)).length;

  appendMetricsGrid([
    { val: String(active.length), label: "Всего заметок" },
    { val: String(pinnedCount), label: "Закреплено" },
    { val: String(taggedCount), label: "С тегами" }
  ]);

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
