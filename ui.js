// ==========================================
// UI: сайдбар, тема, модалки, рейтинг, тосты, обложки
// ==========================================

function bindCtrlEnterSubmit(formEl) {
  formEl.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      if (typeof formEl.requestSubmit === "function") {
        formEl.requestSubmit();
      } else {
        formEl.dispatchEvent(new Event("submit", { cancelable: true }));
      }
    }
  });
}

function setupPasswordToggle(inputEl, btnEl) {
  btnEl.addEventListener("click", () => {
    const isHidden = inputEl.type === "password";
    inputEl.type = isHidden ? "text" : "password";
    btnEl.textContent = isHidden ? "Скрыть" : "Показать";
    btnEl.setAttribute("aria-pressed", String(isHidden));
  });
}

const modalCoverFraming = {
  games: { pos: "50% 50%", zoom: 1 },
  movies: { pos: "50% 50%", zoom: 1 },
  music: { pos: "50% 50%", zoom: 1 },
  books: { pos: "50% 50%", zoom: 1 }
};
const coverCropControlRefs = new Map();

function parseCoverPos(posStr) {
  const m = String(posStr || "").trim().match(/^(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/);
  if (!m) return { x: 50, y: 50 };
  return {
    x: Math.max(0, Math.min(100, Number(m[1]))),
    y: Math.max(0, Math.min(100, Number(m[2])))
  };
}

function formatCoverPos(x, y) {
  const cx = Math.max(0, Math.min(100, Math.round(x * 10) / 10));
  const cy = Math.max(0, Math.min(100, Math.round(y * 10) / 10));
  return `${cx}% ${cy}%`;
}

function applyCoverFraming(imgEl, pos, zoom, allowZoom = true) {
  if (!imgEl) return;
  const safePos = pos || "50% 50%";
  const safeZoom = allowZoom ? normalizeCoverZoom(zoom) : 1;
  imgEl.style.objectPosition = safePos;
  if (safeZoom > 1.001) {
    imgEl.style.transformOrigin = safePos;
    imgEl.style.transform = `scale(${safeZoom})`;
  } else {
    imgEl.style.transformOrigin = "";
    imgEl.style.transform = "";
  }
}

function setModalCoverFraming(section, pos, zoom) {
  const safePos = pos ? (normalizeCoverPos(pos) || "50% 50%") : "50% 50%";
  const safeZoom = normalizeCoverZoom(zoom);
  modalCoverFraming[section] = { pos: safePos, zoom: safeZoom };
  const ref = coverCropControlRefs.get(section);
  if (!ref) return;
  applyCoverFraming(ref.imgEl, safePos, safeZoom, true);
  ref.slider.value = String(Math.round(safeZoom * 100));
  ref.valEl.textContent = `${Math.round(safeZoom * 100)}%`;
}

function getModalCoverFraming(section) {
  const st = modalCoverFraming[section] || { pos: "50% 50%", zoom: 1 };
  return {
    coverPos: normalizeCoverPos(st.pos),
    coverZoom: normalizeCoverZoom(st.zoom)
  };
}

function syncCoverControlsVisibility(imgEl, hasImage) {
  for (const ref of coverCropControlRefs.values()) {
    if (ref.imgEl === imgEl) {
      ref.controls.hidden = !hasImage;
      ref.previewBox.classList.toggle("has-image", hasImage);
      ref.previewBox.title = hasImage ? "Зажми и перетащи, чтобы сдвинуть. Колёсико — масштаб. Короткий клик — выбрать файл." : "";
      break;
    }
  }
}

function initCoverCropControls(section, previewBox, imgEl) {
  if (!previewBox || !imgEl || coverCropControlRefs.has(section)) return;

  const col = document.createElement("div");
  col.className = "cover-preview-col";
  previewBox.parentNode.insertBefore(col, previewBox);
  col.appendChild(previewBox);

  const controls = document.createElement("div");
  controls.className = "cover-frame-controls";
  controls.hidden = imgEl.hidden;

  const slider = document.createElement("input");
  slider.type = "range";
  slider.className = "cover-zoom-slider";
  slider.min = "100";
  slider.max = "250";
  slider.step = "5";
  slider.value = "100";
  slider.setAttribute("aria-label", "Масштаб обложки");

  const valEl = document.createElement("span");
  valEl.className = "cover-zoom-val";
  valEl.textContent = "100%";

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "btn btn-ghost cover-frame-reset";
  resetBtn.textContent = "Сброс";
  resetBtn.title = "Сбросить позицию и масштаб";

  controls.append(slider, valEl, resetBtn);
  col.appendChild(controls);

  coverCropControlRefs.set(section, { previewBox, imgEl, controls, slider, valEl });

  slider.addEventListener("input", () => {
    const st = modalCoverFraming[section];
    setModalCoverFraming(section, st.pos, Number(slider.value) / 100);
  });

  resetBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setModalCoverFraming(section, "50% 50%", 1);
  });

  imgEl.draggable = false;
  previewBox.addEventListener("dragstart", (e) => {
    e.preventDefault();
  });

  previewBox.addEventListener("wheel", (e) => {
    if (imgEl.hidden) return;
    e.preventDefault();
    const st = modalCoverFraming[section];
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setModalCoverFraming(section, st.pos, st.zoom + delta);
  }, { passive: false });

  let dragState = null;
  let suppressClick = false;

  previewBox.addEventListener("pointerdown", (e) => {
    if (imgEl.hidden || e.button !== 0) return;
    e.preventDefault();
    const rect = previewBox.getBoundingClientRect();
    const cur = parseCoverPos(modalCoverFraming[section].pos);
    dragState = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPosX: cur.x,
      startPosY: cur.y,
      w: Math.max(1, rect.width),
      h: Math.max(1, rect.height),
      moved: false
    };
    try {
      previewBox.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  });

  const handleMove = (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (!dragState.moved && Math.hypot(dx, dy) > 3) {
      dragState.moved = true;
      previewBox.classList.add("is-dragging");
    }
    if (!dragState.moved) return;
    const zoom = Math.max(1, modalCoverFraming[section].zoom);
    const nextX = dragState.startPosX - (dx / (dragState.w * zoom)) * 100;
    const nextY = dragState.startPosY - (dy / (dragState.h * zoom)) * 100;
    setModalCoverFraming(section, formatCoverPos(nextX, nextY), modalCoverFraming[section].zoom);
  };

  const endDrag = (e) => {
    if (!dragState || (e && e.pointerId !== dragState.id)) return;
    if (dragState.moved) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 250);
    }
    previewBox.classList.remove("is-dragging");
    dragState = null;
  };

  window.addEventListener("pointermove", handleMove);
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  previewBox.addEventListener("click", (e) => {
    if (suppressClick || dragState?.moved) {
      e.preventDefault();
      e.stopImmediatePropagation();
      suppressClick = false;
    }
  }, true);
}

function initAllCoverCropControls() {
  initCoverCropControls("games", dom.coverPreviewBox, dom.coverPreviewImg);
  initCoverCropControls("movies", dom.posterPreviewBox, dom.posterPreviewImg);
  initCoverCropControls("music", dom.musicCoverPreviewBox, dom.musicCoverPreviewImg);
  initCoverCropControls("books", dom.bookCoverPreviewBox, dom.bookCoverPreviewImg);
}

function resetCoverFramingByPreviewBox(previewBox) {
  for (const [section, ref] of coverCropControlRefs.entries()) {
    if (ref.previewBox === previewBox) {
      setModalCoverFraming(section, "50% 50%", 1);
      break;
    }
  }
}

function setupImageDropzone({ urlInput, clearBtn, previewBox, fileInput, dialogEl, onClearPending, onUpdatePreview, onFile }) {
  urlInput.addEventListener("input", () => {
    onClearPending();
    urlInput.placeholder = "https://...";
    onUpdatePreview(urlInput.value.trim());
  });
  clearBtn.addEventListener("click", () => {
    onClearPending();
    urlInput.value = "";
    urlInput.placeholder = "https://...";
    resetCoverFramingByPreviewBox(previewBox);
    onUpdatePreview("");
  });
  previewBox.addEventListener("click", () => fileInput.click());
  previewBox.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", (e) => {
    const file = e.target.files ? e.target.files[0] : null;
    if (file) onFile(file);
    fileInput.value = "";
  });
  dialogEl.addEventListener("dragover", (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
      e.preventDefault();
      dialogEl.classList.add("drag-over-modal");
      previewBox.classList.add("drag-over");
    }
  });
  dialogEl.addEventListener("dragleave", (e) => {
    if (!dialogEl.contains(e.relatedTarget)) {
      dialogEl.classList.remove("drag-over-modal");
      previewBox.classList.remove("drag-over");
    }
  });
  dialogEl.addEventListener("drop", (e) => {
    e.preventDefault();
    dialogEl.classList.remove("drag-over-modal");
    previewBox.classList.remove("drag-over");
    const file = e.dataTransfer && e.dataTransfer.files ? e.dataTransfer.files[0] : null;
    if (file && file.type.startsWith("image/")) {
      onFile(file);
    } else if (file) {
      showToast("Перетащи файл изображения (PNG, JPG, WebP)");
    }
  });
}

// ==========================================
// Сайдбар и модалки: доступность и фокус
// ==========================================

function openSidebar() {
  lastFocusedBeforeSidebar = document.activeElement;
  dom.sidebarBackdrop.hidden = false;
  dom.appSidebar.hidden = false;
  dom.sidebarToggleBtn.setAttribute("aria-expanded", "true");
  dom.closeSidebarBtn.focus();
}

function closeSidebar() {
  dom.sidebarBackdrop.hidden = true;
  dom.appSidebar.hidden = true;
  dom.sidebarToggleBtn.setAttribute("aria-expanded", "false");
  if (lastFocusedBeforeSidebar && typeof lastFocusedBeforeSidebar.focus === "function") {
    lastFocusedBeforeSidebar.focus();
    lastFocusedBeforeSidebar = null;
  }
}

const UI_SVG_PATHS = {
  games: '<line x1="6" y1="11" x2="10" y2="11"/><line x1="8" y1="9" x2="8" y2="13"/><line x1="15" y1="12" x2="15.01" y2="12"/><line x1="18" y1="10" x2="18.01" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.63 5.69A3 3 0 0 0 5.05 18a3 3 0 0 0 2.4-.9l1.4-1.6A2 2 0 0 1 10.35 15h3.3a2 2 0 0 1 1.5.5l1.4 1.6a3 3 0 0 0 2.4.9 3 3 0 0 0 2.978-3.72l-.63-5.69A4 4 0 0 0 17.32 5Z"/>',
  movies: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="7" y1="4" x2="7" y2="20"/><line x1="17" y1="4" x2="17" y2="20"/><line x1="3" y1="12" x2="21" y2="12"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  books: '<path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/>',
  notes: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/>',
  arrowRight: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>'
};

function svgIcon(name, size = 16, extraClass = "") {
  const path = UI_SVG_PATHS[name] || UI_SVG_PATHS.games;
  const cls = extraClass ? ` class="${extraClass}"` : "";
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function applyTheme(theme) {
  const normalized = theme === "light" ? "light" : theme === "onyx" ? "onyx" : "dark";
  if (normalized === "dark") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", normalized);
  }
  const meta = document.getElementById("themeColorMeta");
  const color = normalized === "light" ? "#f4f6f9" : normalized === "onyx" ? "#000000" : "#0f1115";
  if (meta) meta.setAttribute("content", color);
}

function setTheme(theme) {
  const next = theme === "light" ? "light" : theme === "onyx" ? "onyx" : "dark";
  settings.theme = next;
  applyTheme(next);
  saveSettings(settings);
  updateThemeLabels();
}

function toggleTheme() {
  const order = ["dark", "onyx", "light"];
  const idx = order.indexOf(settings.theme || "dark");
  setTheme(order[(idx + 1) % order.length]);
}

function updateThemeLabels() {
  const active = settings.theme === "light" ? "light" : settings.theme === "onyx" ? "onyx" : "dark";
  const switcher = document.getElementById("themeSwitcher");
  if (switcher) {
    switcher.querySelectorAll("[data-theme-value]").forEach((btn) => {
      const isMatch = btn.dataset.themeValue === active;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-pressed", String(isMatch));
    });
  }
}

function getActiveModalBackdrop() {
  if (!dom.confirmModal.hidden) return dom.confirmModal;
  if (!dom.importModeModal.hidden) return dom.importModeModal;
  if (!dom.trashModal.hidden) return dom.trashModal;
  if (!dom.randomModal.hidden) return dom.randomModal;
  if (!dom.bulkAddModal.hidden) return dom.bulkAddModal;
  if (!dom.gameModal.hidden) return dom.gameModal;
  if (!dom.movieModal.hidden) return dom.movieModal;
  if (!dom.musicModal.hidden) return dom.musicModal;
  if (dom.bookModal && !dom.bookModal.hidden) return dom.bookModal;
  if (!dom.musicFolderModal.hidden) return dom.musicFolderModal;
  if (dom.noteModal && !dom.noteModal.hidden) return dom.noteModal;
  if (!dom.statsModal.hidden) return dom.statsModal;
  if (!dom.settingsModal.hidden) return dom.settingsModal;
  if (!dom.syncModal.hidden) return dom.syncModal;
  if (!dom.syncConflictModal.hidden) return dom.syncConflictModal;
  return null;
}

function getFocusableElements(container) {
  return Array.from(
    container.querySelectorAll(
      'a[href], button:not([disabled]):not([hidden]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => el.offsetParent !== null);
}

function trapFocusInContainer(container, e) {
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];

  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function openModalWithFocus(modalEl, preferredFocusEl = null) {
  if (!getActiveModalBackdrop()) {
    lastFocusedBeforeModal = document.activeElement;
  }
  modalEl.hidden = false;
  const target = preferredFocusEl || getFocusableElements(modalEl)[0];
  if (target && typeof target.focus === "function") {
    target.focus();
  }
}

function closeModalAndRestoreFocus(modalEl) {
  modalEl.hidden = true;
  if (!getActiveModalBackdrop() && lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
    lastFocusedBeforeModal.focus();
    lastFocusedBeforeModal = null;
  }
}

function openConfirmModal(title, text, actionLabel, onConfirm) {
  pendingConfirmAction = onConfirm;
  dom.confirmModalTitle.textContent = title;
  dom.confirmModalText.textContent = text;
  dom.confirmAcceptBtn.textContent = actionLabel;
  openModalWithFocus(dom.confirmModal, dom.confirmAcceptBtn);
}

function closeConfirmModal() {
  pendingConfirmAction = null;
  closeModalAndRestoreFocus(dom.confirmModal);
}

function appendTitleWithLink(container, titleText, linkUrl) {
  container.textContent = titleText;
  if (linkUrl && isSafeExternalUrl(linkUrl)) {
    const ext = document.createElement("a");
    ext.className = "card-ext-link";
    ext.href = linkUrl;
    ext.target = "_blank";
    ext.rel = "noopener noreferrer";
    ext.title = "Открыть ссылку";
    ext.textContent = "↗";
    ext.addEventListener("click", (e) => e.stopPropagation());
    container.appendChild(ext);
  }
}

function createStatusSelect(item, isCard, targetSection) {
  const isMovie = targetSection === true || targetSection === "movies";
  const isBook = targetSection === "books";
  const order = isBook ? BOOK_STATUS_ORDER : isMovie ? MOVIE_STATUS_ORDER : STATUS_ORDER;
  const meta = isBook ? BOOK_STATUS_META : isMovie ? MOVIE_STATUS_META : STATUS_META;

  const select = document.createElement("select");
  const baseClass = isCard ? "card-status-select card-status-overlay" : "table-status-select";
  select.className = `${baseClass} status-${item.status}`;
  select.setAttribute("aria-label", `Статус ${item.title}`);
  order.forEach((key) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = key === "waiting" && isMovie ? (item.mediaType === "series" ? "Жду новый сезон" : "Жду фильм") : meta[key].label;
    if (item.status === key) opt.selected = true;
    select.appendChild(opt);
  });
  select.addEventListener("click", (e) => e.stopPropagation());
  select.addEventListener("change", (e) => {
    const nextStatus = e.target.value;
    if (isBook) {
      updateBookField(item.id, { status: nextStatus });
    } else if (isMovie) {
      updateMovieField(item.id, { status: nextStatus });
    } else {
      updateGameField(item.id, { status: nextStatus });
    }
    showToast(`Статус обновлён: ${meta[nextStatus].label}`);
  });
  return select;
}

function createPinButton(item, isCard, targetSection) {
  const isPinned = Boolean(item.pinned);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `${isCard ? "card-pin-btn" : "table-pin-btn"}${isPinned ? " active" : ""}`;
  btn.innerHTML = svgIcon("star", isCard ? 13 : 13);
  btn.title = isPinned ? "Открепить" : "Закрепить в начале списка";
  btn.setAttribute("aria-label", isPinned ? `Открепить ${item.title || "заметку"}` : `Закрепить ${item.title || "заметку"}`);
  btn.setAttribute("aria-pressed", String(isPinned));
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const nextPinned = !Boolean(item.pinned);
    if (targetSection === "music") {
      updateMusicField(item.id, { pinned: nextPinned });
    } else if (targetSection === "books") {
      updateBookField(item.id, { pinned: nextPinned });
    } else if (targetSection === "notes") {
      updateNoteField(item.id, { pinned: nextPinned });
    } else if (targetSection === true || targetSection === "movies") {
      updateMovieField(item.id, { pinned: nextPinned });
    } else {
      updateGameField(item.id, { pinned: nextPinned });
    }
    showToast(nextPinned ? "Запись закреплена" : "Запись откреплена");
  });
  return btn;
}

function appendGenreTagsToRow(container, genres) {
  genres.slice(0, 2).forEach((tag) => {
    const span = document.createElement("span");
    span.className = "genre-tag";
    span.textContent = tag;
    container.appendChild(span);
  });
  if (genres.length > 2) {
    const extra = document.createElement("span");
    extra.className = "genre-tag";
    extra.textContent = `+${genres.length - 2}`;
    extra.title = genres.slice(2).join(", ");
    container.appendChild(extra);
  }
}

function appendReviewPreview(container, reviewText) {
  const review = document.createElement("p");
  if (reviewText && reviewText.trim()) {
    review.className = "card-review";
    review.textContent = reviewText;
  } else {
    review.className = "card-review-empty";
    review.textContent = "Нажми, чтобы написать короткий отзыв...";
  }
  container.appendChild(review);
}

function buildGenreTableCell(genreStr) {
  const td = document.createElement("td");
  td.className = "table-genre-cell";
  const genres = parseGenres(genreStr);
  if (genres.length > 0) {
    const tagsBox = document.createElement("div");
    tagsBox.className = "card-tags-row";
    appendGenreTagsToRow(tagsBox, genres);
    td.appendChild(tagsBox);
  } else {
    td.textContent = "—";
  }
  return td;
}

function buildRatingTableCell(item, targetSection) {
  const td = document.createElement("td");
  const updater = targetSection === "music"
    ? updateMusicField
    : targetSection === "books"
      ? updateBookField
      : (targetSection === true || targetSection === "movies")
        ? updateMovieField
        : updateGameField;
  const ratingCtrl = createRatingControl({
    value: item.rating || 0,
    onChange: (val) => {
      updater(item.id, { rating: val });
      showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
    },
    onBadgeClick: (badgeEl) => {
      openRatingPopover(badgeEl, item.rating || 0, (val) => {
        updater(item.id, { rating: val });
        showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
      });
    }
  });
  td.appendChild(ratingCtrl.element);
  return td;
}

function buildNoteTableCell(review) {
  const td = document.createElement("td");
  if (review && review.trim()) {
    const noteEl = document.createElement("div");
    noteEl.className = "table-note-preview";
    noteEl.textContent = review;
    noteEl.title = `${review}\n(Нажми, чтобы раскрыть полностью)`;
    noteEl.addEventListener("click", (e) => {
      e.stopPropagation();
      noteEl.classList.toggle("expanded");
    });
    td.appendChild(noteEl);
  } else {
    td.textContent = "—";
  }
  return td;
}

function buildEditTableCell(title, onOpen) {
  const td = document.createElement("td");
  td.className = "table-actions-col";
  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "table-edit-btn";
  editBtn.title = "Редактировать";
  editBtn.setAttribute("aria-label", `Редактировать ${title}`);
  editBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
  editBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    onOpen();
  });
  td.appendChild(editBtn);
  return td;
}

// ==========================================
// 10-балльный рейтинг
// ==========================================

function createRatingControl({ value = 0, large = false, showBadge = true, onChange, onBadgeClick }) {
  let currentVal = normalizeRating(value);

  const root = document.createElement("div");
  root.className = `rating-control${large ? " rating-control-large" : ""}`;

  const starsBar = document.createElement("div");
  starsBar.className = "rating-stars-bar";
  starsBar.setAttribute("role", "slider");
  starsBar.setAttribute("aria-label", "Оценка от 1 до 10");
  starsBar.setAttribute("aria-valuemin", "0");
  starsBar.setAttribute("aria-valuemax", "10");
  starsBar.setAttribute("aria-valuenow", String(currentVal));

  const fillLayers = [];
  for (let i = 0; i < 5; i++) {
    const cell = document.createElement("span");
    cell.className = "star-cell";

    const bg = document.createElement("span");
    bg.className = "star-cell-bg";
    bg.textContent = "★";

    const fill = document.createElement("span");
    fill.className = "star-cell-fill";
    fill.textContent = "★";

    cell.append(bg, fill);
    starsBar.appendChild(cell);
    fillLayers.push(fill);
  }

  let badge = null;
  if (showBadge) {
    badge = document.createElement("button");
    badge.type = "button";
    badge.className = "rating-score-badge";
    badge.title = "Нажми для точной оценки с шагом 0.5";
    badge.addEventListener("click", (e) => {
      e.stopPropagation();
      if (onBadgeClick) onBadgeClick(badge);
    });
  }

  function renderVisual(val) {
    fillLayers.forEach((fill, idx) => {
      const ratio = Math.max(0, Math.min(1, val / 2 - idx));
      fill.style.width = `${Math.round(ratio * 100)}%`;
    });
    if (badge) {
      badge.classList.toggle("rated", val > 0);
      badge.textContent = val > 0 ? `${formatRating(val)} / 10` : "— / 10";
    }
  }

  function computeStepFromEvent(e) {
    const rect = starsBar.getBoundingClientRect();
    if (!rect.width) return 0;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return Math.max(1, Math.min(10, Math.ceil(ratio * 10)));
  }

  starsBar.addEventListener("mousemove", (e) => {
    renderVisual(computeStepFromEvent(e));
  });

  starsBar.addEventListener("mouseleave", () => {
    renderVisual(currentVal);
  });

  starsBar.addEventListener("click", (e) => {
    e.stopPropagation();
    const clicked = computeStepFromEvent(e);
    const next = currentVal === clicked ? 0 : clicked;
    currentVal = next;
    starsBar.setAttribute("aria-valuenow", String(currentVal));
    renderVisual(currentVal);
    if (onChange) onChange(currentVal);
  });

  root.appendChild(starsBar);
  if (badge) root.appendChild(badge);
  renderVisual(currentVal);

  return {
    element: root,
    setValue(nextVal) {
      currentVal = normalizeRating(nextVal);
      starsBar.setAttribute("aria-valuenow", String(currentVal));
      renderVisual(currentVal);
    }
  };
}

function openRatingPopover(anchorEl, initialVal, onSave) {
  closeRatingPopover();

  let tempVal = normalizeRating(initialVal);
  const popover = document.createElement("div");
  popover.className = "rating-popover";
  popover.addEventListener("click", (e) => e.stopPropagation());

  const topRow = document.createElement("div");
  topRow.className = "rating-popover-top";

  const valLabel = document.createElement("span");
  valLabel.className = "rating-popover-value";

  const stepGroup = document.createElement("div");
  stepGroup.className = "rating-stepper";

  const minusBtn = document.createElement("button");
  minusBtn.type = "button";
  minusBtn.className = "btn btn-ghost btn-compact";
  minusBtn.textContent = "−0.5";

  const plusBtn = document.createElement("button");
  plusBtn.type = "button";
  plusBtn.className = "btn btn-ghost btn-compact";
  plusBtn.textContent = "+0.5";

  stepGroup.append(minusBtn, plusBtn);
  topRow.append(valLabel, stepGroup);

  const grid = document.createElement("div");
  grid.className = "rating-popover-grid";
  const numBtns = [];

  for (let i = 1; i <= 10; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rating-num-btn";
    b.textContent = String(i);
    b.addEventListener("click", () => {
      const next = tempVal === i ? 0 : i;
      onSave(next);
      closeRatingPopover();
    });
    grid.appendChild(b);
    numBtns.push(b);
  }

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "btn btn-ghost btn-compact";
  clearBtn.textContent = "Снять оценку";
  clearBtn.addEventListener("click", () => {
    onSave(0);
    closeRatingPopover();
  });

  function syncPopover() {
    valLabel.textContent = tempVal > 0 ? `${formatRating(tempVal)} / 10` : "Без оценки";
    numBtns.forEach((b, idx) => b.classList.toggle("active", idx + 1 === tempVal));
  }

  minusBtn.addEventListener("click", () => {
    tempVal = Math.max(0, normalizeRating(tempVal - 0.5));
    syncPopover();
    onSave(tempVal);
  });

  plusBtn.addEventListener("click", () => {
    tempVal = Math.min(10, normalizeRating(tempVal + 0.5));
    syncPopover();
    onSave(tempVal);
  });

  syncPopover();
  popover.append(topRow, grid, clearBtn);
  document.body.appendChild(popover);

  const rect = anchorEl.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();
  const left = Math.min(window.innerWidth - popRect.width - 12, Math.max(12, rect.left));
  let top = rect.bottom + 6;
  if (top + popRect.height > window.innerHeight - 12) {
    top = Math.max(12, rect.top - popRect.height - 6);
  }
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;

  activeRatingPopover = popover;
}

function closeRatingPopover() {
  if (activeRatingPopover) {
    activeRatingPopover.remove();
    activeRatingPopover = null;
  }
}

function initRatingWidgets() {
  gameRatingController = createRatingControl({
    value: 0,
    large: true,
    showBadge: false,
    onChange: (val) => setModalGameRating(val)
  });
  dom.modalRatingWidget.appendChild(gameRatingController.element);

  movieRatingController = createRatingControl({
    value: 0,
    large: true,
    showBadge: false,
    onChange: (val) => setModalMovieRating(val)
  });
  dom.movieModalRatingWidget.appendChild(movieRatingController.element);

  musicRatingController = createRatingControl({
    value: 0,
    large: true,
    showBadge: false,
    onChange: (val) => setModalMusicRating(val)
  });
  dom.musicModalRatingWidget.appendChild(musicRatingController.element);

  if (dom.bookModalRatingWidget) {
    bookRatingController = createRatingControl({
      value: 0,
      large: true,
      showBadge: false,
      onChange: (val) => setModalBookRating(val)
    });
    dom.bookModalRatingWidget.appendChild(bookRatingController.element);
  }
}

async function resolveSavedCover({ id, uploadedBlob, urlInput, existingItem }) {
  const urlVal = urlInput.value.trim();
  if (uploadedBlob) {
    revokeCoverObjectUrl(id);
    return usingIndexedDB ? uploadedBlob : await blobToDataUrl(uploadedBlob);
  }
  if (urlVal) {
    revokeCoverObjectUrl(id);
    return sanitizeCoverUrl(urlVal);
  }
  if (
    existingItem &&
    typeof existingItem.cover === "string" &&
    existingItem.cover.startsWith("data:image/") &&
    urlInput.placeholder.includes("Загружен")
  ) {
    return existingItem.cover;
  }
  revokeCoverObjectUrl(id);
  return "";
}

function updateImagePreview(imgEl, placeholderEl, url) {
  const clean = url && url.startsWith("blob:") ? url : sanitizeCoverUrl(url);
  if (clean) {
    imgEl.src = clean;
    imgEl.hidden = false;
    placeholderEl.hidden = true;
    syncCoverControlsVisibility(imgEl, true);
  } else {
    imgEl.removeAttribute("src");
    imgEl.hidden = true;
    placeholderEl.hidden = false;
    syncCoverControlsVisibility(imgEl, false);
  }
}

function handleUploadFile(file, section) {
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = 720;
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

      canvas.toBlob(
        (blob) => {
          if (!blob) return;
          if (section === "movies") {
            clearPendingMovieUpload();
            uploadedMovieBlob = blob;
            uploadedMoviePreviewUrl = URL.createObjectURL(blob);
            dom.posterUrlInput.value = "";
            dom.posterUrlInput.placeholder = "Загружен постер с ПК";
            updateImagePreview(dom.posterPreviewImg, dom.posterPlaceholder, uploadedMoviePreviewUrl);
            showToast("Постер загружен");
          } else if (section === "music") {
            clearPendingMusicUpload();
            uploadedMusicBlob = blob;
            uploadedMusicPreviewUrl = URL.createObjectURL(blob);
            dom.musicCoverUrlInput.value = "";
            dom.musicCoverUrlInput.placeholder = "Загружена обложка с ПК";
            updateImagePreview(dom.musicCoverPreviewImg, dom.musicCoverPlaceholder, uploadedMusicPreviewUrl);
            showToast("Обложка загружена");
          } else if (section === "books") {
            clearPendingBookUpload();
            uploadedBookBlob = blob;
            uploadedBookPreviewUrl = URL.createObjectURL(blob);
            dom.bookCoverUrlInput.value = "";
            dom.bookCoverUrlInput.placeholder = "Загружена обложка с ПК";
            updateImagePreview(dom.bookCoverPreviewImg, dom.bookCoverPlaceholder, uploadedBookPreviewUrl);
            showToast("Обложка загружена");
          } else {
            clearPendingGameUpload();
            uploadedGameBlob = blob;
            uploadedGamePreviewUrl = URL.createObjectURL(blob);
            dom.coverUrlInput.value = "";
            dom.coverUrlInput.placeholder = "Загружена картинка с ПК";
            updateImagePreview(dom.coverPreviewImg, dom.coverPlaceholder, uploadedGamePreviewUrl);
            showToast("Обложка загружена");
          }
        },
        "image/jpeg",
        0.85
      );
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}
function renderExternalLinks(container, links) {
  container.innerHTML = "";
  const prefix = document.createElement("span");
  prefix.textContent = "Открыть поиск:";
  container.appendChild(prefix);

  links.forEach(({ label, url }) => {
    const a = document.createElement("a");
    a.className = "cover-ext-search-link";
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = label;
    container.appendChild(a);
  });
  container.hidden = false;
}

function renderCandidatePicker(container, candidates, onPick) {
  container.hidden = false;
  candidates.slice(0, 8).forEach((cand) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cover-candidate";
    btn.title = cand.label;

    const img = document.createElement("img");
    img.src = cand.url;
    img.alt = cand.label;
    img.addEventListener("error", () => btn.remove());

    const label = document.createElement("span");
    label.className = "cover-candidate-label";
    const titleEl = document.createElement("span");
    titleEl.className = "cover-candidate-title";
    titleEl.textContent = cand.label;
    label.appendChild(titleEl);

    const info = cand.info || {};
    const metaParts = [];
    if (info.author) metaParts.push(info.author);
    if (info.year) metaParts.push(String(info.year));
    if (info.pages) metaParts.push(`${info.pages} стр.`);
    if (!info.author && info.genre) metaParts.push(String(info.genre).split(",")[0].trim());
    if (!metaParts.length && info.platform) metaParts.push(info.platform);
    if (metaParts.length) {
      const metaEl = document.createElement("span");
      metaEl.className = "cover-candidate-meta";
      metaEl.textContent = metaParts.join(" · ");
      label.appendChild(metaEl);
    }

    btn.append(img, label);
    btn.addEventListener("click", () => {
      onPick(cand.url, cand);
      container.querySelectorAll(".cover-candidate").forEach((el) => el.classList.remove("selected"));
      btn.classList.add("selected");
    });

    container.appendChild(btn);
  });
}

// ==========================================
// Модалка статистики (адаптирована под Игры и Кино)
// ==========================================

function openStatsModal() {
  closeRatingPopover();
  renderStatsModalContent();
  openModalWithFocus(dom.statsModal);
}

function closeStatsModal() {
  closeModalAndRestoreFocus(dom.statsModal);
}

function renderStatsModalContent() {
  dom.statsModalBody.innerHTML = "";
  if (currentSection === "movies") {
    renderMoviesStats();
  } else if (currentSection === "music") {
    renderMusicStats();
  } else if (currentSection === "books") {
    renderBooksStats();
  } else if (currentSection === "notes") {
    renderNotesStats();
  } else {
    renderGamesStats();
  }
}

function appendMetricsGrid(metrics) {
  const grid = document.createElement("div");
  grid.className = "stats-cards-grid";
  metrics.forEach((m) => {
    const box = document.createElement("div");
    box.className = "stats-metric-box";
    box.innerHTML = `
      <span class="stats-metric-val">${escapeHtml(m.val)}</span>
      <span class="stats-metric-label">${escapeHtml(m.label)}</span>
    `;
    grid.appendChild(box);
  });
  dom.statsModalBody.appendChild(grid);
}

function appendStatsSection(titleText, contentEl) {
  const sec = document.createElement("div");
  sec.className = "stats-section";
  const h3 = document.createElement("h3");
  h3.textContent = titleText;
  sec.append(h3, contentEl);
  dom.statsModalBody.appendChild(sec);
}

function appendTopGenresSection(list) {
  const genreMap = new Map();
  list.forEach((item) => {
    parseGenres(item.genre).forEach((tag) => {
      genreMap.set(tag, (genreMap.get(tag) || 0) + 1);
    });
  });

  const topGenres = Array.from(genreMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))
    .slice(0, 6);

  if (topGenres.length === 0) {
    const hint = document.createElement("p");
    hint.className = "field-hint";
    hint.textContent = "Добавь жанры к записям, чтобы увидеть статистику.";
    appendStatsSection("Топ жанров", hint);
    return;
  }

  const maxCount = topGenres[0][1];
  const bars = document.createElement("div");
  bars.className = "stats-bars";
  topGenres.forEach(([name, count]) => {
    const pct = Math.round((count / maxCount) * 100);
    bars.appendChild(createStatsBarRow(name, pct, pluralizeRussian(count, "запись", "записи", "записей"), ""));
  });
  appendStatsSection("Топ жанров", bars);
}

function createStatsBarRow(label, widthPct, valueText, fillClass) {
  const row = document.createElement("div");
  row.className = "stats-bar-row";
  row.innerHTML = `
    <span class="stats-bar-label" title="${escapeHtml(label)}">${escapeHtml(label)}</span>
    <div class="stats-bar-track">
      <div class="stats-bar-fill ${escapeHtml(fillClass)}"></div>
    </div>
    <span class="stats-bar-value">${escapeHtml(valueText)}</span>
  `;
  row.querySelector(".stats-bar-fill").style.width = `${widthPct}%`;
  return row;
}

// ==========================================
// Обложки и уведомления
// ==========================================

function createSafeCoverImg(src, title, extraClass = "", sectionHint = "", framing = null) {
  const img = document.createElement("img");
  if (extraClass) img.className = extraClass;
  img.alt = `Обложка ${title}`;
  img.loading = "lazy";
  img.referrerPolicy="no-referrer";

  const fallback = makeFallbackSvg(title, sectionHint || (typeof currentSection === "string" ? currentSection : "games"));
  img.src = src && (isAllowedCoverSrc(src) || src.startsWith("blob:")) ? src : fallback;

  if (framing && (framing.coverPos || Number(framing.coverZoom) > 1)) {
    const cls = String(extraClass || "");
    const allowZoom = !cls.includes("table-thumb") && !cls.includes("entry-thumb");
    applyCoverFraming(img, framing.coverPos, framing.coverZoom, allowZoom);
  }

  img.addEventListener("error", () => {
    if (img.dataset.fallbackApplied) return;
    img.dataset.fallbackApplied = "1";
    img.src = fallback;
    applyCoverFraming(img, "50% 50%", 1, true);
  });

  return img;
}

function makeFallbackSvg(title, section = "games") {
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const isOnyx = document.documentElement.getAttribute("data-theme") === "onyx";
  const bg = isLight ? "#e9edf3" : isOnyx ? "#090a0d" : "#12141a";
  const stroke = isLight ? "#cbd5e1" : "#242938";
  const fg = isLight ? "#273349" : "#eeeef4";
  const iconFg = isLight ? "#64748b" : "#5e677a";
  const safeTitle = String(title || "Без названия");
  const hue=Array.from(safeTitle).reduce((n,c)=>(n*31+c.codePointAt(0))%360,0);
  const shortTitle = safeTitle.length > 26 ? `${safeTitle.slice(0, 24)}…` : safeTitle;
  const iconMarkup = UI_SVG_PATHS[section] || UI_SVG_PATHS.games;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
      <defs><linearGradient id="cover" x2="1" y2="1"><stop stop-color="hsl(${hue},35%,${isLight?84:26}%)"/><stop offset="1" stop-color="${bg}"/></linearGradient></defs><rect width="320" height="200" fill="url(#cover)"/>
      <rect x="12" y="12" width="296" height="176" rx="10" fill="none" stroke="${stroke}" stroke-width="1.2"/>
      <g transform="translate(144, 60) scale(1.33)" fill="none" stroke="${iconFg}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${iconMarkup}</g>
      <text x="160" y="128" text-anchor="middle" fill="${fg}" font-family="Inter, sans-serif" font-size="13.5" font-weight="600">${escapeHtml(shortTitle)}</text>
    </svg>
  `;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message) {
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 2800);
}

function showUndoToast(message, onUndo) {
  const toast = document.createElement("div");
  toast.className = "toast";

  const text = document.createElement("span");
  text.textContent = message;

  const undoBtn = document.createElement("button");
  undoBtn.type = "button";
  undoBtn.className = "btn btn-secondary btn-compact";
  undoBtn.textContent = "Отменить";

  let resolved = false;
  undoBtn.addEventListener("click", async () => {
    if (resolved) return;
    resolved = true;
    toast.remove();
    await onUndo();
  });

  toast.append(text, undoBtn);
  dom.toastContainer.appendChild(toast);
  setTimeout(() => {
    if (!resolved) toast.remove();
  }, 5000);
}
