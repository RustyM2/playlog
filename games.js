// ==========================================
// Игры: карточки, таблица, модалка, обложки, статистика
// ==========================================

function createQuickHoursGroup(game) {
  const group = document.createElement("div");
  group.className = "quick-hours-group";
  group.addEventListener("click", (e) => e.stopPropagation());

  [0.5, 1, 2].forEach((step) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quick-hour-btn";
    btn.textContent = `+${step}`;
    btn.title = `Добавить ${step} ч`;
    btn.addEventListener("click", () => {
      const nextHours = Math.round(((Number(game.hours) || 0) + step) * 10) / 10;
      updateGameField(game.id, { hours: nextHours });
      showToast(`${game.title}: ${nextHours} ч`);
    });
    group.appendChild(btn);
  });

  return group;
}

function buildGameCardElement(game) {
  const session = isSessionGame(game);
  const card = document.createElement("article");
  card.className = `game-card${session ? " is-session" : ""}`;
  card.dataset.itemId = game.id;
  card.addEventListener("click", () => showRecord("games", game));

  const coverWrap = document.createElement("div");
  coverWrap.className = "card-cover-wrap";
  coverWrap.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(game), game.title));
  if (!session && game.status === "planned") {
    coverWrap.appendChild(createPinButton(game, true, false));
  }

  if (!session) {
    coverWrap.appendChild(createStatusSelect(game, true, false));
    if (game.platinum) {
      const platBadge = document.createElement("span");
      platBadge.className = "card-platinum-overlay";
      platBadge.textContent = "100%";
      platBadge.title = "Платина / 100% достижений";
      coverWrap.appendChild(platBadge);
    }
  }

  const body = document.createElement("div");
  body.className = "card-body";

  const headerRow = document.createElement("div");
  headerRow.className = "card-header-row";
  const title = document.createElement("h3");
  title.className = "card-title";
  appendTitleWithLink(title, game.title, game.link);
  headerRow.appendChild(title);

  const metaParts = [];
  if (game.platform) metaParts.push(game.platform);
  if (!session && Number(game.hours) > 0) metaParts.push(`${game.hours} ч`);
  if (metaParts.length > 0) {
    const meta = document.createElement("span");
    meta.className = "card-meta";
    meta.textContent = metaParts.join(" • ");
    headerRow.appendChild(meta);
  }

  const ratingRow = document.createElement("div");
  ratingRow.className = "card-rating-row";
  const ratingCtrl = createRatingControl({
    value: game.rating || 0,
    onChange: (val) => {
      updateGameField(game.id, { rating: val });
      showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
    },
    onBadgeClick: (badgeEl) => {
      openRatingPopover(badgeEl, game.rating || 0, (val) => {
        updateGameField(game.id, { rating: val });
        showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
      });
    }
  });
  ratingRow.appendChild(ratingCtrl.element);
  if (!session && game.status === "playing") {
    ratingRow.appendChild(createQuickHoursGroup(game));
  }

  body.append(headerRow, ratingRow);

  const genres = parseGenres(game.genre);
  const showPlaythroughs = !session && (Number(game.playthroughs) || 0) > 1;
  if (genres.length > 0 || showPlaythroughs) {
    const tagsRow = document.createElement("div");
    tagsRow.className = "card-tags-row";
    if (showPlaythroughs) {
      const replayPill = document.createElement("span");
      replayPill.className = "replay-pill";
      replayPill.textContent = `×${game.playthroughs}`;
      replayPill.title = `Прохождений: ${game.playthroughs}`;
      tagsRow.appendChild(replayPill);
    }
    appendGenreTagsToRow(tagsRow, genres);
    body.appendChild(tagsRow);
  }

  appendReviewPreview(body, game.review);
  card.append(coverWrap, body);
  return card;
}

function buildGameTableRow(game) {
  const session = isSessionGame(game);
  const tr = document.createElement("tr");
  if (session) tr.className = "is-session";
  tr.dataset.itemId = game.id;
  tr.addEventListener("click", () => showRecord("games", game));

  const tdGame = document.createElement("td");
  const cellBox = document.createElement("div");
  cellBox.className = "table-game-cell";
  cellBox.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(game), game.title, "table-thumb"));

  const titleBox = document.createElement("div");
  titleBox.className = "table-game-title-box";
  if (!session && game.status === "planned") {
    titleBox.appendChild(createPinButton(game, false, false));
  }
  const titleSpan = document.createElement("span");
  titleSpan.className = "table-game-title";
  appendTitleWithLink(titleSpan, game.title, game.link);
  titleBox.appendChild(titleSpan);

  if (!session && game.platinum) {
    const platPill = document.createElement("span");
    platPill.className = "platinum-pill";
    platPill.textContent = "100%";
    titleBox.appendChild(platPill);
  }
  if (!session && (Number(game.playthroughs) || 0) > 1) {
    const replayPill = document.createElement("span");
    replayPill.className = "replay-pill";
    replayPill.textContent = `×${game.playthroughs}`;
    titleBox.appendChild(replayPill);
  }

  cellBox.appendChild(titleBox);
  tdGame.appendChild(cellBox);
  tr.appendChild(tdGame);

  if (!session) {
    const tdStatus = document.createElement("td");
    tdStatus.appendChild(createStatusSelect(game, false, false));
    tr.appendChild(tdStatus);
  }

  const tdPlatform = document.createElement("td");
  tdPlatform.textContent = game.platform || "—";
  tr.appendChild(tdPlatform);

  tr.appendChild(buildGenreTableCell(game.genre));

  if (!session) {
    const tdHours = document.createElement("td");
    tdHours.className = "table-hours-cell";
    const hoursWrap = document.createElement("div");
    hoursWrap.className = "table-hours-wrap";
    const hoursText = document.createElement("span");
    hoursText.textContent = Number(game.hours) > 0 ? `${game.hours} ч` : "—";
    hoursWrap.appendChild(hoursText);
    if (game.status === "playing") hoursWrap.appendChild(createQuickHoursGroup(game));
    tdHours.appendChild(hoursWrap);
    tr.appendChild(tdHours);
  }

  tr.appendChild(buildRatingTableCell(game, false));
  tr.appendChild(buildNoteTableCell(game.review));
  tr.appendChild(buildEditTableCell(game.title, () => openGameModal(game.id)));
  return tr;
}

// ==========================================
// Точечное обновление и сортировка
// ==========================================

async function updateGameField(id, patch) {
  const idx = games.findIndex((g) => g.id === id);
  if (idx === -1) return;

  const prev = games[idx];
  const nextPatch = { ...patch };
  if (nextPatch.status === "completed" && (Number(prev.playthroughs) || 0) === 0 && nextPatch.playthroughs === undefined) {
    nextPatch.playthroughs = 1;
  }

  const updated = { ...prev, ...nextPatch, ratingScale: 10, updatedAt: nowIso() };
  games[idx] = updated;
  const saved = await persistPutItem("games", updated, games);
  if (!saved) {
    const curIdx = games.findIndex((g) => g.id === id);
    if (curIdx !== -1 && games[curIdx] === updated) games[curIdx] = prev;
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
    renderAll();
    return;
  }

  refreshItemInUi(updated, nextPatch, false);
}

function setModalGameRating(val, skipInputUpdate = false) {
  modalGameRating = normalizeRating(val);
  if (gameRatingController) gameRatingController.setValue(modalGameRating);
  if (!skipInputUpdate) {
    dom.modalRatingInput.value = modalGameRating > 0 ? String(modalGameRating) : "";
  }
  dom.ratingTextLabel.textContent = modalGameRating > 0 ? `${formatRating(modalGameRating)} / 10 ★` : "Без оценки";
}

function setModalGameType(type) {
  modalGameType = type === "session" ? "session" : "story";
  dom.gameTypeSwitch.querySelectorAll("[data-game-type]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.gameType === modalGameType);
  });
  const isSession = modalGameType === "session";
  dom.statusFieldWrapper.hidden = isSession;
  dom.hoursFieldWrapper.hidden = isSession;
  dom.storyMetaFields.hidden = isSession;
}

function openGameModal(id) {
  closeRatingPopover();
  clearPendingGameUpload();

  const existing = id ? games.find((g) => g.id === id && !g.deletedAt) : null;
  const existingCoverSrc = existing ? resolveCoverDisplaySrc(existing) : "";

  dom.gameIdInput.value = existing ? existing.id : "";
  dom.gameModalTitle.textContent = existing ? "Редактировать игру" : "Добавить игру";
  fillWorld("game", existing);
  dom.gameTitleInput.value = existing ? existing.title : "";

  if (existing && (existing.cover instanceof Blob || (typeof existing.cover === "string" && existing.cover.startsWith("data:image/")))) {
    if (existing.cover instanceof Blob) uploadedGameBlob = existing.cover;
    dom.coverUrlInput.value = "";
    dom.coverUrlInput.placeholder = "Загружена картинка (можно заменить ссылкой)";
  } else {
    dom.coverUrlInput.value = existingCoverSrc;
    dom.coverUrlInput.placeholder = "https://...";
  }

  const initialType = existing
    ? (existing.gameType === "session" ? "session" : "story")
    : currentGameMode;
  setModalGameType(initialType);

  dom.gameStatusSelect.value = existing
    ? existing.status
    : (currentFilter !== "all" ? currentFilter : "completed");
  dom.gamePlatformInput.value = existing ? existing.platform || "" : "PC";
  dom.gameHoursInput.value = existing && Number(existing.hours) > 0 ? existing.hours : "";
  dom.gameGenreInput.value = existing ? existing.genre || "" : "";
  dom.gameLinkInput.value = existing ? existing.link || "" : "";
  dom.gamePlaythroughsInput.value = existing && Number(existing.playthroughs) > 0 ? existing.playthroughs : "";
  dom.gamePlatinumInput.checked = Boolean(existing && existing.platinum);
  dom.gameReviewInput.value = existing ? existing.review || "" : "";

  renderQuickGenreChips("games");
  setModalGameRating(existing ? existing.rating || 0 : 0);

  dom.coverResults.hidden = true;
  dom.coverResults.innerHTML = "";
  dom.coverSearchLinks.hidden = true;
  dom.coverSearchLinks.innerHTML = "";
  dom.coverSearchStatus.textContent = "Нажми «Найти обложку» (поиск по базе игр), вставь ссылку, перетащи файл или нажми Ctrl+V.";

  updateImagePreview(dom.coverPreviewImg, dom.coverPlaceholder, existingCoverSrc);
  dom.deleteGameBtn.hidden = !existing;
  openModalWithFocus(dom.gameModal, dom.gameTitleInput);
}

function closeGameModal() {
  clearPendingGameUpload();
  dom.gameModalDialog.classList.remove("drag-over-modal");
  dom.coverPreviewBox.classList.remove("drag-over");
  closeModalAndRestoreFocus(dom.gameModal);
}

async function handleSaveGame(e) {
  e.preventDefault();
  const title = dom.gameTitleInput.value.trim();
  if (!title) return;

  const existingId = dom.gameIdInput.value;
  const existingIdx = existingId ? games.findIndex((g) => g.id === existingId) : -1;
  const existingGame = existingIdx !== -1 ? games[existingIdx] : null;
  const id = existingId || generateId("game");

  const activeCover = await resolveSavedCover({
    id,
    uploadedBlob: uploadedGameBlob,
    urlInput: dom.coverUrlInput,
    existingItem: existingGame
  });

  const rawLink = dom.gameLinkInput.value.trim();
  const ratingVal = dom.modalRatingInput.value.trim() !== ""
    ? normalizeRating(dom.modalRatingInput.value)
    : modalGameRating;

  const isSession = modalGameType === "session";
  const now = nowIso();
  const payload = {
    id,
    title,
    cover: activeCover,
    gameType: modalGameType,
    status: isSession ? "playing" : dom.gameStatusSelect.value,
    platform: dom.gamePlatformInput.value.trim(),
    universe: document.getElementById("gameUniverse").value.trim(),
    genre: normalizeGenreString(dom.gameGenreInput.value),
    hours: isSession ? 0 : Math.max(0, Number(dom.gameHoursInput.value) || 0),
    rating: ratingVal,
    ratingScale: 10,
    link: isSafeExternalUrl(rawLink) ? rawLink : "",
    platinum: isSession ? false : dom.gamePlatinumInput.checked,
    playthroughs: isSession ? 0 : Math.max(dom.gameStatusSelect.value === "completed" ? 1 : 0, Math.floor(Number(dom.gamePlaythroughsInput.value) || 0)),
    pinned: existingGame ? Boolean(existingGame.pinned) : false,
    createdAt: existingGame ? (existingGame.createdAt || now) : now,
    updatedAt: now,
    deletedAt: null,
    review: dom.gameReviewInput.value.trim()
  };

  if (!await saveFormRecord("games",payload,games)) return;
  renderAll();
  closeGameModal();
}

async function handleDeleteGame() {
  const id = dom.gameIdInput.value;
  if (!id) return;
  const idx = games.findIndex((g) => g.id === id);
  if (idx === -1) return;

  const prev = games[idx];
  const deleted = { ...prev, deletedAt: nowIso(), updatedAt: nowIso() };
  games[idx] = deleted;
  const saved = await persistPutItem("games", deleted, games);
  if (!saved) {
    const curIdx = games.findIndex((g) => g.id === prev.id);
    if (curIdx !== -1 && games[curIdx] === deleted) games[curIdx] = prev;
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
    return;
  }
  renderAll();
  closeGameModal();

  showUndoToast(`«${deleted.title}» удалена`, async () => {
    const restoreIdx = games.findIndex((g) => g.id === id);
    if (restoreIdx === -1) return;
    const restored = { ...games[restoreIdx], deletedAt: null, updatedAt: nowIso() };
    games[restoreIdx] = restored;
    await persistPutItem("games", restored, games);
    renderAll();
    showToast("Удаление отменено");
  });
}

function clearPendingGameUpload() {
  uploadedGameBlob = null;
  if (uploadedGamePreviewUrl) {
    URL.revokeObjectURL(uploadedGamePreviewUrl);
    uploadedGamePreviewUrl = "";
  }
}

// ==========================================
// Поиск обложек и постеров
// ==========================================

async function handleSearchGameCovers() {
  const query = dom.gameTitleInput.value.trim();
  if (!query) {
    dom.coverSearchStatus.textContent = "Сначала введи название игры.";
    dom.gameTitleInput.focus();
    return;
  }

  dom.searchCoverBtn.disabled = true;
  dom.searchCoverBtn.textContent = "Ищу...";
  dom.coverSearchStatus.textContent = "Ищем игровые обложки...";
  dom.coverResults.innerHTML = "";
  dom.coverResults.hidden = true;

  renderExternalLinks(dom.coverSearchLinks, [
    { label: "SteamGridDB ↗", url: `https://www.steamgriddb.com/search/grids?term=${encodeURIComponent(query)}` },
    { label: "Google Картинки ↗", url: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query + " game cover")}` }
  ]);

  const candidates = [];
  const seen = new Set();
  const pushCandidate = (url, label, info = {}) => {
    const clean = sanitizeCoverUrl(url);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    candidates.push({ url: clean, label, info });
  };

  const normalizedQuery = query.toLowerCase();
  STEAM_CATALOG.forEach((entry) => {
    const lowerName = entry.name.toLowerCase();
    const exactMatch = lowerName === normalizedQuery || entry.aliases.some((a) => a === normalizedQuery);
    const partialMatch = normalizedQuery.length >= 3 && (
      lowerName.includes(normalizedQuery) ||
      entry.aliases.some((a) => a.includes(normalizedQuery) || (a.length >= 3 && normalizedQuery.includes(a)))
    );
    if (exactMatch || partialMatch) {
      pushCandidate(
        `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${entry.appId}/header.jpg`,
        entry.name,
        { platform: "PC", genre: entry.genre || "", universe: entry.universe || "", link: `https://store.steampowered.com/app/${entry.appId}/` }
      );
    }
  });

  try {
    const tasks = [
      fetch(`https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(query)}&limit=10`)
        .then((r) => (r.ok ? r.json() : []))
        .then((items) => {
          if (!Array.isArray(items)) return;
          items.forEach((item) => {
            if (item.steamAppID) {
              pushCandidate(
                `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.steamAppID}/header.jpg`,
                item.external || query,
                { platform: "PC", link: `https://store.steampowered.com/app/${item.steamAppID}/` }
              );
            }
          });
        })
        .catch(() => {})
    ];

    if (settings.rawgKey) {
      tasks.push(
        fetch(`https://api.rawg.io/api/games?key=${encodeURIComponent(settings.rawgKey)}&search=${encodeURIComponent(query)}&page_size=6`)
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!data || !Array.isArray(data.results)) return;
            data.results.forEach((item) => {
              if (item.background_image) {
                pushCandidate(item.background_image, item.name, {
                  year: item.released ? String(item.released).slice(0, 4) : "",
                  genre: item.genres ? translateGenresToRu(item.genres.map((g) => g.name), "games") : "",
                  platform: Array.isArray(item.platforms) && item.platforms[0]?.platform?.name ? item.platforms[0].platform.name : "",
                  link: item.slug ? `https://rawg.io/games/${item.slug}` : ""
                });
              }
            });
          })
          .catch(() => {})
      );
    }

    await Promise.all(tasks);

    if (candidates.length === 0) {
      dom.coverSearchStatus.textContent = "В базе ПК-игр не найдено. Воспользуйся быстрым поиском ниже и вставь картинку через Ctrl+V.";
      return;
    }

    renderCandidatePicker(dom.coverResults, candidates, (url) => {
      clearPendingGameUpload();
      dom.coverUrlInput.value = url;
      dom.coverUrlInput.placeholder = "https://...";
      updateImagePreview(dom.coverPreviewImg, dom.coverPlaceholder, url);
    });
    dom.coverSearchStatus.textContent = "Кликни на подходящую обложку ниже (или вставь картинку через Ctrl+V):";
  } finally {
    dom.searchCoverBtn.disabled = false;
    dom.searchCoverBtn.textContent = "Найти обложку";
  }
}

function renderGamesStats() {
  const active = getActiveGames();
  const total = active.length;
  const storyGames = active.filter((g) => !isSessionGame(g));
  const sessionCount = active.length - storyGames.length;
  const rated = active.filter((g) => (g.rating || 0) > 0);
  const avgRating = rated.length > 0
    ? (rated.reduce((sum, g) => sum + g.rating, 0) / rated.length).toFixed(1)
    : "—";

  const platinumCount = storyGames.filter((g) => g.platinum).length;
  const totalStoryHours = Math.round(storyGames.reduce((sum, g) => sum + (Number(g.hours) || 0), 0) * 10) / 10;

  appendMetricsGrid([
    { val: pluralizeGames(total), label: "Всего игр" },
    { val: rated.length > 0 ? `${avgRating} / 10` : "—", label: `Средняя оценка (${rated.length})` },
    { val: `${totalStoryHours} ч`, label: "Часов (сюжетные)" },
    { val: `${platinumCount}`, label: "100% / Платина" },
    { val: `${sessionCount}`, label: "Сессионных игр" }
  ]);

  const statusBars = document.createElement("div");
  statusBars.className = "stats-bars";
  STATUS_ORDER.forEach((key) => {
    const count = storyGames.filter((g) => g.status === key).length;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    statusBars.appendChild(createStatsBarRow(STATUS_META[key].label, pct, `${count} (${pct}%)`, `fill-${key}`));
  });
  const sessionPct = total > 0 ? Math.round((sessionCount / total) * 100) : 0;
  statusBars.appendChild(createStatsBarRow("Сессионные", sessionPct, `${sessionCount} (${sessionPct}%)`, "fill-session"));
  appendStatsSection("По статусам и разделам", statusBars);

  const hoursPool = storyGames.filter((g) => Number(g.hours) > 0).sort((a, b) => Number(b.hours) - Number(a.hours)).slice(0, 5);
  if (hoursPool.length > 0) {
    const maxHours = Number(hoursPool[0].hours) || 1;
    const hoursBars = document.createElement("div");
    hoursBars.className = "stats-bars";
    hoursPool.forEach((g) => {
      const pct = Math.round((Number(g.hours) / maxHours) * 100);
      hoursBars.appendChild(createStatsBarRow(g.title, pct, `${g.hours} ч`, `fill-${g.status}`));
    });
    appendStatsSection("Топ сюжетных игр по часам", hoursBars);
  }

  appendTopGenresSection(active);
}

