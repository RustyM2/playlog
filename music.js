// ==========================================
// Музыка: папки, карточки, таблица, модалка, обложки, статистика
// ==========================================

function getActiveMusic() {
  return music.filter((m) => !m.deletedAt);
}

function getMusicFolders(includeDeleted = false) {
  const folders = Array.isArray(settings.musicFolders) ? settings.musicFolders : [];
  return includeDeleted ? folders : folders.filter(f => !f.deletedAt);
}

function getMusicFolderName(folderId) {
  if (!folderId) return "";
  const found = getMusicFolders().find((f) => f.id === folderId);
  return found ? found.name : "";
}

function setCurrentMusicFolder(folderId) {
  currentMusicFolder = folderId || "all";
  renderModeSwitchers();
  renderItems();
}

function renderMusicFolderBar() {
  const active = getActiveMusic();
  const folders = getMusicFolders();
  if (currentMusicFolder !== "all" && !folders.some((f) => f.id === currentMusicFolder)) {
    currentMusicFolder = "all";
  }

  dom.musicFolderTabs.innerHTML = "";

  const allBtn = document.createElement("button");
  allBtn.type = "button";
  allBtn.className = `mode-tab${currentMusicFolder === "all" ? " active" : ""}`;
  allBtn.setAttribute("aria-pressed", String(currentMusicFolder === "all"));
  allBtn.append("Все ");
  const allCount = document.createElement("span");
  allCount.className = "mode-count";
  allCount.textContent = String(active.length);
  allBtn.appendChild(allCount);
  allBtn.addEventListener("click", () => setCurrentMusicFolder("all"));
  dom.musicFolderTabs.appendChild(allBtn);

  folders.forEach((folder) => {
    const count = active.filter((m) => m.folderId === folder.id).length;
    const isActive = currentMusicFolder === folder.id;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `mode-tab${isActive ? " active" : ""}`;
    btn.setAttribute("aria-pressed", String(isActive));
    btn.append(`${folder.name} `);
    const countSpan = document.createElement("span");
    countSpan.className = "mode-count";
    countSpan.textContent = String(count);
    btn.appendChild(countSpan);
    btn.addEventListener("click", () => setCurrentMusicFolder(folder.id));
    dom.musicFolderTabs.appendChild(btn);
  });

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "mode-tab add-folder-btn";
  addBtn.textContent = "+ Папка";
  addBtn.addEventListener("click", () => openMusicFolderModal(null));
  dom.musicFolderTabs.appendChild(addBtn);

  dom.musicFolderActions.hidden = currentMusicFolder === "all";
}

function openMusicFolderModal(folderId) {
  closeRatingPopover();
  const existing = folderId ? getMusicFolders().find((f) => f.id === folderId) : null;
  dom.musicFolderIdInput.value = existing ? existing.id : "";
  dom.musicFolderModalTitle.textContent = existing ? "Переименовать папку" : "Новая папка";
  dom.musicFolderNameInput.value = existing ? existing.name : "";
  openModalWithFocus(dom.musicFolderModal, dom.musicFolderNameInput);
}

function closeMusicFolderModal() {
  closeModalAndRestoreFocus(dom.musicFolderModal);
}

function handleSaveMusicFolder(e) {
  e.preventDefault();
  const name = dom.musicFolderNameInput.value.trim();
  if (!name) return;

  const folders = [...getMusicFolders(true)];
  const existingId = dom.musicFolderIdInput.value;

  if (existingId) {
    const idx = folders.findIndex((f) => f.id === existingId);
    if (idx !== -1) {
      folders[idx] = { ...folders[idx], name, updatedAt:nowIso() };
    }
    showToast("Папка переименована");
  } else {
    const newId = generateId("folder");
    folders.push({ id: newId, name, updatedAt:nowIso() });
    currentMusicFolder = newId;
    showToast(`Папка «${name}» создана`);
  }

  settings.musicFolders = folders;
  saveSettings(settings);
  if (typeof scheduleCloudPush === "function") scheduleCloudPush();
  closeMusicFolderModal();
  renderAll();
}

function handleDeleteActiveMusicFolder() {
  if (currentMusicFolder === "all") return;
  const folder = getMusicFolders().find((f) => f.id === currentMusicFolder);
  if (!folder) return;

  openConfirmModal(
    `Удалить папку «${folder.name}»?`,
    "Сами записи останутся в разделе «Музыка» (во вкладке «Все»), но будут откреплены от этой папки.",
    "Удалить папку",
    async () => {
      const targetId = folder.id;
      const stamp = nowIso();
      let changed = false;
      const next = music.map((item) => {
        if (item.folderId === targetId) {
          changed = true;
          return { ...item, folderId: "", updatedAt: nowIso() };
        }
        return item;
      });
      if (changed && !await persistAllItems("music", next)) {
        showToast("Папка не удалена. Проверь свободное место.");
        return;
      }
      music = next;
      settings.musicFolders = getMusicFolders(true).map(f => f.id === targetId
        ? {...f,deletedAt:stamp,updatedAt:stamp} : f);
      saveSettings(settings);
      scheduleCloudPush();

      currentMusicFolder = "all";
      renderAll();
      showToast(`Папка «${folder.name}» удалена`);
    }
  );
}

function populateMusicFolderSelect(selectedId = "") {
  dom.musicFolderSelect.innerHTML = "";
  const noneOpt = document.createElement("option");
  noneOpt.value = "";
  noneOpt.textContent = "Без папки";
  dom.musicFolderSelect.appendChild(noneOpt);

  getMusicFolders().forEach((folder) => {
    const opt = document.createElement("option");
    opt.value = folder.id;
    opt.textContent = folder.name;
    if (selectedId === folder.id) opt.selected = true;
    dom.musicFolderSelect.appendChild(opt);
  });
}

function buildMusicCardElement(item) {
  const card = document.createElement("article");
  card.className = "game-card";
  card.dataset.itemId = item.id;
  card.addEventListener("click", () => showRecord("music", item));

  const coverWrap = document.createElement("div");
  coverWrap.className = "card-cover-wrap";
  coverWrap.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(item), item.title, "", "music", item));
  coverWrap.appendChild(createPinButton(item, true, "music"));

  const body = document.createElement("div");
  body.className = "card-body";

  const headerRow = document.createElement("div");
  headerRow.className = "card-header-row";
  const title = document.createElement("h3");
  title.className = "card-title";
  appendTitleWithLink(title, item.title, item.link);
  headerRow.appendChild(title);

  if (item.era) {
    const meta = document.createElement("span");
    meta.className = "card-meta";
    meta.textContent = item.era;
    headerRow.appendChild(meta);
  }

  const ratingRow = document.createElement("div");
  ratingRow.className = "card-rating-row";
  const ratingCtrl = createRatingControl({
    value: item.rating || 0,
    onChange: (val) => {
      updateMusicField(item.id, { rating: val });
      showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
    },
    onBadgeClick: (badgeEl) => {
      openRatingPopover(badgeEl, item.rating || 0, (val) => {
        updateMusicField(item.id, { rating: val });
        showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
      });
    }
  });
  ratingRow.appendChild(ratingCtrl.element);

  body.append(headerRow, ratingRow);

  const folderName = getMusicFolderName(item.folderId);
  const genres = parseGenres(item.genre);
  if (folderName || genres.length > 0) {
    const tagsRow = document.createElement("div");
    tagsRow.className = "card-tags-row";
    if (folderName) {
      const folderPill = document.createElement("span");
      folderPill.className = "series-progress-pill";
      folderPill.textContent = folderName;
      tagsRow.appendChild(folderPill);
    }
    appendGenreTagsToRow(tagsRow, genres);
    body.appendChild(tagsRow);
  }

  appendReviewPreview(body, item.review);
  card.append(coverWrap, body);
  return card;
}

function buildMusicTableRow(item) {
  const tr = document.createElement("tr");
  tr.dataset.itemId = item.id;
  tr.addEventListener("click", () => showRecord("music", item));

  const tdTitle = document.createElement("td");
  const cellBox = document.createElement("div");
  cellBox.className = "table-game-cell";
  cellBox.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(item), item.title, "table-thumb", "music", item));

  const titleBox = document.createElement("div");
  titleBox.className = "table-game-title-box";
  titleBox.appendChild(createPinButton(item, false, "music"));
  const titleSpan = document.createElement("span");
  titleSpan.className = "table-game-title";
  appendTitleWithLink(titleSpan, item.title, item.link);
  titleBox.appendChild(titleSpan);
  cellBox.appendChild(titleBox);
  tdTitle.appendChild(cellBox);
  tr.appendChild(tdTitle);

  const tdFolder = document.createElement("td");
  tdFolder.textContent = getMusicFolderName(item.folderId) || "—";
  tr.appendChild(tdFolder);

  const tdEra = document.createElement("td");
  tdEra.textContent = item.era || "—";
  tr.appendChild(tdEra);

  tr.appendChild(buildGenreTableCell(item.genre));
  tr.appendChild(buildRatingTableCell(item, "music"));
  tr.appendChild(buildNoteTableCell(item.review));
  tr.appendChild(buildEditTableCell(item.title, () => openMusicModal(item.id)));
  return tr;
}

async function updateMusicField(id, patch) {
  const idx = music.findIndex((m) => m.id === id);
  if (idx === -1) return;

  const prev = music[idx];
  const updated = { ...prev, ...patch, ratingScale: 10, updatedAt: nowIso() };
  recordEvent(prev,updated);
  music[idx] = updated;
  const saved = await persistPutItem("music", updated, music);
  if (!saved) {
    if (music[idx] === updated) music[idx] = prev;
    renderAll();
    showToast("Изменение не сохранено. Проверь свободное место.");
    return;
  }

  refreshItemInUi(updated, patch, "music");
}

function setModalMusicRating(val, skipInputUpdate = false) {
  modalMusicRating = normalizeRating(val);
  if (musicRatingController) musicRatingController.setValue(modalMusicRating);
  if (!skipInputUpdate) {
    dom.musicModalRatingInput.value = modalMusicRating > 0 ? String(modalMusicRating) : "";
  }
  dom.musicRatingTextLabel.textContent = modalMusicRating > 0 ? `${formatRating(modalMusicRating)} / 10 ★` : "Без оценки";
}

function openMusicModal(id) {
  closeRatingPopover();
  clearPendingMusicUpload();

  const existing = id ? music.find((m) => m.id === id && !m.deletedAt) : null;
  const existingCoverSrc = existing ? resolveCoverDisplaySrc(existing) : "";

  dom.musicIdInput.value = existing ? existing.id : "";
  dom.musicModalTitle.textContent = existing ? "Редактировать запись" : "Добавить исполнителя";
  fillWorld("music", existing);
  dom.musicTitleInput.value = existing ? existing.title : "";

  if (existing && (existing.cover instanceof Blob || (typeof existing.cover === "string" && existing.cover.startsWith("data:image/")))) {
    if (existing.cover instanceof Blob) uploadedMusicBlob = existing.cover;
    dom.musicCoverUrlInput.value = "";
    dom.musicCoverUrlInput.placeholder = "Загружена обложка (можно заменить ссылкой)";
  } else {
    dom.musicCoverUrlInput.value = existingCoverSrc;
    dom.musicCoverUrlInput.placeholder = "https://...";
  }

  const defaultFolderId = existing
    ? (existing.folderId || "")
    : (currentMusicFolder !== "all" ? currentMusicFolder : "");
  populateMusicFolderSelect(defaultFolderId);

  dom.musicEraInput.value = existing ? existing.era || "" : "";
  dom.musicGenreInput.value = existing ? existing.genre || "" : "";
  dom.musicLinkInput.value = existing ? existing.link || "" : "";
  prepareMedia("music",existing);
  dom.musicReviewInput.value = existing ? existing.review || "" : "";

  renderQuickGenreChips("music");
  setModalMusicRating(existing ? existing.rating || 0 : 0);

  dom.musicCoverResults.hidden = true;
  dom.musicCoverResults.innerHTML = "";
  dom.musicCoverSearchLinks.hidden = true;
  dom.musicCoverSearchLinks.innerHTML = "";
  dom.musicCoverSearchStatus.textContent = "Нажми «Найти обложку», вставь ссылку, перетащи файл или нажми Ctrl+V.";

  updateImagePreview(dom.musicCoverPreviewImg, dom.musicCoverPlaceholder, existingCoverSrc);
  setModalCoverFraming("music", existing?.coverPos, existing?.coverZoom);
  dom.deleteMusicBtn.hidden = !existing;
  openModalWithFocus(dom.musicModal, dom.musicTitleInput);
}

function closeMusicModal() {
  clearPendingMusicUpload();
  dom.musicModalDialog.classList.remove("drag-over-modal");
  dom.musicCoverPreviewBox.classList.remove("drag-over");
  closeModalAndRestoreFocus(dom.musicModal);
}

async function handleSaveMusic(e) {
  e.preventDefault();
  const title = dom.musicTitleInput.value.trim();
  if (!title) return;

  const existingId = dom.musicIdInput.value;
  const existingIdx = existingId ? music.findIndex((m) => m.id === existingId) : -1;
  const existingItem = existingIdx !== -1 ? music[existingIdx] : null;
  const id = existingId || generateId("music");

  const activeCover = await resolveSavedCover({
    id,
    uploadedBlob: uploadedMusicBlob,
    urlInput: dom.musicCoverUrlInput,
    existingItem
  });

  const rawLink = dom.musicLinkInput.value.trim();
  const ratingVal = dom.musicModalRatingInput.value.trim() !== ""
    ? normalizeRating(dom.musicModalRatingInput.value)
    : modalMusicRating;

  const now = nowIso();
  const payload = {
    ...readMedia("music"),
    id,
    title,
    cover: activeCover,
    ...getModalCoverFraming("music"),
    folderId: dom.musicFolderSelect.value || "",
    era: dom.musicEraInput.value.trim(),
    universe: document.getElementById("musicUniverse").value.trim(),
    genre: normalizeGenreString(dom.musicGenreInput.value),
    rating: ratingVal,
    ratingScale: 10,
    link: isSafeExternalUrl(rawLink) ? rawLink : "",
    pinned: existingItem ? Boolean(existingItem.pinned) : false,
    createdAt: existingItem ? (existingItem.createdAt || now) : now,
    updatedAt: now,
    deletedAt: null,
    review: dom.musicReviewInput.value.trim()
  };

  if (!await saveFormRecord("music",payload,music)) return;
  renderAll();
  closeMusicModal();
}

async function handleDeleteMusic() {
  const id = dom.musicIdInput.value;
  if (!id) return;
  const idx = music.findIndex((m) => m.id === id);
  if (idx === -1) return;

  const deleted = { ...music[idx], deletedAt: nowIso(), updatedAt: nowIso() };
  if (!await persistRecordChange("music", music, idx, deleted)) return;
  renderAll();
  closeMusicModal();

  showUndoToast(`Удалено: ${deleted.title}`, async () => {
    const restoreIdx = music.findIndex((m) => m.id === deleted.id);
    if (restoreIdx !== -1) {
      const restored = { ...music[restoreIdx], deletedAt: null, updatedAt: nowIso() };
      if (!await persistRecordChange("music", music, restoreIdx, restored)) return;
      renderAll();
      showToast(`Восстановлено: ${restored.title}`);
    }
  });
}

function clearPendingMusicUpload() {
  uploadedMusicBlob = null;
  if (uploadedMusicPreviewUrl) {
    URL.revokeObjectURL(uploadedMusicPreviewUrl);
    uploadedMusicPreviewUrl = "";
  }
}

async function handleSearchMusicCovers() {
  const query = dom.musicTitleInput.value.trim();
  if (!query) {
    dom.musicCoverSearchStatus.textContent = "Сначала введи имя исполнителя или название группы.";
    dom.musicTitleInput.focus();
    return;
  }

  dom.musicCoverResults.innerHTML = "";
  dom.musicCoverResults.hidden = true;
  renderExternalLinks(dom.musicCoverSearchLinks, [
    { label: "Spotify", url: `https://open.spotify.com/search/${encodeURIComponent(query)}` },
    { label: "SoundCloud", url: `https://soundcloud.com/search?q=${encodeURIComponent(query)}` },
    { label: "YouTube", url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}` },
    { label: "Discogs", url: `https://www.discogs.com/search/?q=${encodeURIComponent(query)}&type=all` }
  ]);
  dom.musicCoverSearchStatus.textContent = "Ищем обложки в базе iTunes...";

  const candidates = [];
  const seenUrls = new Set();
  const pushCandidate = (url, label, info = {}) => {
    if (!url || !isAllowedCoverSrc(url) || seenUrls.has(url)) return;
    seenUrls.add(url);
    candidates.push({ url, label, info });
  };

  try {
    const [albumRes, artistRes] = await Promise.all([
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=album&limit=8`),
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=musicArtist&limit=4`)
    ]);

    if (albumRes.ok) {
      const albumData = await albumRes.json();
      (albumData.results || []).forEach((item) => {
        const rawArt = item.artworkUrl100 || "";
        const hiRes = rawArt ? rawArt.replace("100x100bb", "600x600bb") : "";
        const label = item.collectionName
          ? `${item.artistName || ""} — ${item.collectionName}`.trim()
          : (item.artistName || query);
        pushCandidate(hiRes, label, {
          artist: item.artistName || "",
          year: item.releaseDate ? String(item.releaseDate).slice(0, 4) : "",
          genre: item.primaryGenreName ? translateGenresToRu(item.primaryGenreName, "music") : "",
          link: item.collectionViewUrl || item.artistViewUrl || ""
        });
      });
    }

    if (artistRes.ok) {
      const artistData = await artistRes.json();
      (artistData.results || []).forEach((item) => {
        const rawArt = item.artworkUrl100 || "";
        const hiRes = rawArt ? rawArt.replace("100x100bb", "600x600bb") : "";
        pushCandidate(hiRes, item.artistName || query, {
          genre: item.primaryGenreName ? translateGenresToRu(item.primaryGenreName, "music") : "",
          link: item.artistLinkUrl || ""
        });
      });
    }
  } catch {
    // Офлайн или ошибка сети
  }

  if (candidates.length > 0) {
    renderCandidatePicker(dom.musicCoverResults, candidates, (url) => {
      clearPendingMusicUpload();
      dom.musicCoverUrlInput.value = url;
      dom.musicCoverUrlInput.placeholder = "https://...";
      updateImagePreview(dom.musicCoverPreviewImg, dom.musicCoverPlaceholder, url);
    });
    dom.musicCoverSearchStatus.textContent = `Найдено вариантов: ${candidates.length}. Нажми на нужную обложку или вставь свою.`;
  } else {
    dom.musicCoverSearchStatus.textContent = "Автопоиск не нашёл обложки — открой ссылки выше, перетащи файл или нажми Ctrl+V.";
  }
}

function renderMusicStats() {
  const active = getActiveMusic();
  const total = active.length;
  const foldersCount = getMusicFolders().length;
  const withLink = active.filter((m) => Boolean(m.link)).length;
  const rated = active.filter((m) => m.rating > 0);
  const avgRating = rated.length
    ? (rated.reduce((sum, m) => sum + m.rating, 0) / rated.length).toFixed(1)
    : "—";

  appendMetricsGrid([
    { val: String(total), label: "Записей в музыке" },
    { val: String(foldersCount), label: "Папок" },
    { val: String(withLink), label: "Со ссылками" },
    { val: avgRating === "—" ? "—" : `${avgRating} ★`, label: "Средняя оценка" }
  ]);

  appendTopGenresSection(active);
}
