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

function applyTheme(theme) {
  const isLight = theme === "light";
  if (isLight) {
    document.documentElement.setAttribute("data-theme", "light");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  const meta = document.getElementById("themeColorMeta");
  if (meta) meta.setAttribute("content", isLight ? "#f4f6f9" : "#0f1115");
}

function toggleTheme() {
  const next = settings.theme === "light" ? "dark" : "light";
  settings.theme = next;
  applyTheme(next);
  saveSettings(settings);
  updateThemeLabels();
}

function updateThemeLabels() {
  const label = settings.theme === "light" ? "Тёмная тема" : "Светлая тема";
  if (dom.sidebarThemeBtn) dom.sidebarThemeBtn.textContent = label;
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

function createStatusSelect(item, isCard, isMovie) {
  const order = isMovie ? MOVIE_STATUS_ORDER : STATUS_ORDER;
  const meta = isMovie ? MOVIE_STATUS_META : STATUS_META;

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
    if (isMovie) {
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
  btn.textContent = "★";
  btn.title = isPinned ? "Открепить" : "Закрепить в начале списка";
  btn.setAttribute("aria-label", isPinned ? `Открепить ${item.title || "заметку"}` : `Закрепить ${item.title || "заметку"}`);
  btn.setAttribute("aria-pressed", String(isPinned));
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const nextPinned = !Boolean(item.pinned);
    if (targetSection === "music") {
      updateMusicField(item.id, { pinned: nextPinned });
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
  } else {
    imgEl.removeAttribute("src");
    imgEl.hidden = true;
    placeholderEl.hidden = false;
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
    label.textContent = cand.label;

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

function createSafeCoverImg(src, title, extraClass = "") {
  const img = document.createElement("img");
  if (extraClass) img.className = extraClass;
  img.alt = `Обложка ${title}`;
  img.loading = "lazy";

  const fallback = makeFallbackSvg(title);
  img.src = src && (isAllowedCoverSrc(src) || src.startsWith("blob:")) ? src : fallback;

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
      <text x="160" y="96" text-anchor="middle" fill="#8b92a2" font-family="sans-serif" font-size="14" font-weight="600">${escapeHtml(shortTitle)}</text>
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
