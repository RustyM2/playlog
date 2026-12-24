// ==========================================
// Кино: карточки, таблица, модалка, постеры, статистика
// ==========================================

function createQuickEpisodeBtn(series) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "quick-hour-btn";
  btn.textContent = "+1 серия";
  btn.title = "Отметить следующую серию";
  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    if (series.totalEpisodes && series.episode >= series.totalEpisodes) return showToast("Сезон уже просмотрен");
    const nextSeason = Number(series.season) > 0 ? Number(series.season) : 1;
    const nextEpisode = (Number(series.episode) || 0) + 1;
    const totalEp = Number(series.totalEpisodes) || 0;
    const patch = { season: nextSeason, episode: nextEpisode };

    if (totalEp > 0 && nextEpisode >= totalEp && series.status !== "completed") {
      const seasons = cleanSeasons(series.seasons);
      while (seasons.length < Math.min(99,nextSeason)) seasons.push({done:false,rating:0});
      if (seasons[nextSeason-1]) seasons[nextSeason-1].done = true;
      await updateMovieField(series.id, {...patch,seasons});
      showToast("Сезон отмечен просмотренным");
    } else {
      await updateMovieField(series.id,patch);
      showToast(`${series.title}: ${nextSeason} сезон, ${nextEpisode} серия`);
    }
  });
  return btn;
}

function formatSeriesProgress(item) {
  if (item.seasons?.length) return "Сезоны: " + item.seasons.filter(s => s.done).length + "/" + item.seasons.length;
  const s = Number(item.season) || 0;
  const e = Number(item.episode) || 0;
  if (s > 0 && e > 0) return `${s} сезон, ${e} серия`;
  if (s > 0) return `${s} сезон`;
  if (e > 0) return `${e} серия`;
  return "";
}

function buildMovieCardElement(movie) {
  const isSeries = movie.mediaType === "series";
  const card = document.createElement("article");
  card.className = "game-card";
  card.dataset.itemId = movie.id;
  card.addEventListener("click", () => showRecord("movies", movie));

  const coverWrap = document.createElement("div");
  coverWrap.className = "card-cover-wrap";
  coverWrap.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(movie), movie.title, "", "movies"));
  coverWrap.appendChild(createStatusSelect(movie, true, true));
  coverWrap.appendChild(createPinButton(movie, true, true));

  const hoverOverlay = document.createElement("div");
  hoverOverlay.className = "poster-hover-overlay";
  const hoverTitle = document.createElement("div");
  hoverTitle.className = "poster-hover-title";
  hoverTitle.textContent = movie.title;
  hoverOverlay.appendChild(hoverTitle);
  if (Number(movie.rating) > 0) {
    const hoverRating = document.createElement("div");
    hoverRating.className = "poster-hover-rating";
    hoverRating.textContent = `${formatRating(movie.rating)} / 10`;
    hoverOverlay.appendChild(hoverRating);
  }
  coverWrap.appendChild(hoverOverlay);

  const body = document.createElement("div");
  body.className = "card-body";

  const headerRow = document.createElement("div");
  headerRow.className = "card-header-row";
  const title = document.createElement("h3");
  title.className = "card-title";
  appendTitleWithLink(title, movie.title, movie.link);
  headerRow.appendChild(title);

  if (movie.releaseYear) {
    const meta = document.createElement("span");
    meta.className = "card-meta";
    meta.textContent = String(movie.releaseYear);
    headerRow.appendChild(meta);
  }

  const ratingRow = document.createElement("div");
  ratingRow.className = "card-rating-row";
  const ratingCtrl = createRatingControl({
    value: movie.rating || 0,
    onChange: (val) => {
      updateMovieField(movie.id, { rating: val });
      showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
    },
    onBadgeClick: (badgeEl) => {
      openRatingPopover(badgeEl, movie.rating || 0, (val) => {
        updateMovieField(movie.id, { rating: val });
        showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
      });
    }
  });
  ratingRow.appendChild(ratingCtrl.element);

  if (isSeries && movie.status === "watching") {
    ratingRow.appendChild(createQuickEpisodeBtn(movie));
  }

  body.append(headerRow, ratingRow);

  const totalEp = isSeries ? Number(movie.totalEpisodes) || 0 : 0;
  if (totalEp > 0) {
    const curEp = Number(movie.episode) || 0;
    const pct = Math.min(100, Math.round((curEp / totalEp) * 100));
    const progressWrap = document.createElement("div");
    progressWrap.className = "series-progress-wrap";

    const progressLabel = document.createElement("span");
    progressLabel.className = "series-progress-label";
    progressLabel.textContent = `${curEp} / ${totalEp} серий`;

    const progressBar = document.createElement("div");
    progressBar.className = "series-progress-bar";
    const progressFill = document.createElement("div");
    progressFill.className = "series-progress-fill";
    progressFill.style.width = `${pct}%`;
    progressBar.appendChild(progressFill);

    progressWrap.append(progressLabel, progressBar);
    body.appendChild(progressWrap);
  }

  const genres = parseGenres(movie.genre);
  const progressText = isSeries ? formatSeriesProgress(movie) : "";
  if (genres.length > 0 || progressText) {
    const tagsRow = document.createElement("div");
    tagsRow.className = "card-tags-row";
    if (progressText) {
      const progPill = document.createElement("span");
      progPill.className = "series-progress-pill";
      progPill.textContent = progressText;
      tagsRow.appendChild(progPill);
    }
    appendGenreTagsToRow(tagsRow, genres);
    body.appendChild(tagsRow);
  }

  appendReviewPreview(body, movie.review);
  card.append(coverWrap, body);
  return card;
}

function buildMovieTableRow(movie) {
  const isSeries = movie.mediaType === "series";
  const tr = document.createElement("tr");
  tr.dataset.itemId = movie.id;
  tr.addEventListener("click", () => showRecord("movies", movie));

  const tdTitle = document.createElement("td");
  const cellBox = document.createElement("div");
  cellBox.className = "table-game-cell";
  cellBox.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(movie), movie.title, "table-thumb"));

  const titleBox = document.createElement("div");
  titleBox.className = "table-game-title-box";
  titleBox.appendChild(createPinButton(movie, false, true));
  const titleSpan = document.createElement("span");
  titleSpan.className = "table-game-title";
  appendTitleWithLink(titleSpan, movie.title, movie.link);
  titleBox.appendChild(titleSpan);
  cellBox.appendChild(titleBox);
  tdTitle.appendChild(cellBox);
  tr.appendChild(tdTitle);

  const tdStatus = document.createElement("td");
  tdStatus.appendChild(createStatusSelect(movie, false, true));
  tr.appendChild(tdStatus);

  const tdYear = document.createElement("td");
  tdYear.className = "table-hours-cell";
  tdYear.textContent = movie.releaseYear ? String(movie.releaseYear) : "—";
  tr.appendChild(tdYear);

  if (isSeries) {
    const tdProg = document.createElement("td");
    tdProg.className = "table-hours-cell";
    const progWrap = document.createElement("div");
    progWrap.className = "table-hours-wrap";
    const progText = document.createElement("span");
    progText.textContent = formatSeriesProgress(movie) || "—";
    progWrap.appendChild(progText);
    if (movie.status === "watching") {
      progWrap.appendChild(createQuickEpisodeBtn(movie));
    }
    tdProg.appendChild(progWrap);
    tr.appendChild(tdProg);
  }

  tr.appendChild(buildGenreTableCell(movie.genre));
  tr.appendChild(buildRatingTableCell(movie, true));
  tr.appendChild(buildNoteTableCell(movie.review));
  tr.appendChild(buildEditTableCell(movie.title, () => openMovieModal(movie.id)));
  return tr;
}

async function updateMovieField(id, patch) {
  const idx = movies.findIndex((m) => m.id === id);
  if (idx === -1) return;

  const prev = movies[idx];
  const updated = { ...prev, ...patch, ratingScale: 10, updatedAt: nowIso() };
  movies[idx] = updated;
  const saved = await persistPutItem("movies", updated, movies);
  if (!saved) {
    const curIdx = movies.findIndex((m) => m.id === id);
    if (curIdx !== -1 && movies[curIdx] === updated) movies[curIdx] = prev;
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
    renderAll();
    return;
  }

  refreshItemInUi(updated, patch, true);
}

function setModalMovieRating(val, skipInputUpdate = false) {
  modalMovieRating = normalizeRating(val);
  if (movieRatingController) movieRatingController.setValue(modalMovieRating);
  if (!skipInputUpdate) {
    dom.movieModalRatingInput.value = modalMovieRating > 0 ? String(modalMovieRating) : "";
  }
  dom.movieRatingTextLabel.textContent = modalMovieRating > 0 ? `${formatRating(modalMovieRating)} / 10 ★` : "Без оценки";
}

function setModalMovieType(type) {
  modalMovieType = type === "series" ? "series" : "movie";
  dom.movieTypeSwitch.querySelectorAll("[data-movie-type]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.movieType === modalMovieType);
  });
  document.getElementById("seasonPanel").hidden = modalMovieType !== "series";
  dom.movieStatusSelect.querySelector("[value=waiting]").textContent = modalMovieType === "series" ? "Жду новый сезон" : "Жду фильм";
  dom.seriesProgressFields.hidden = modalMovieType !== "series";
}

function openMovieModal(id) {
  closeRatingPopover();
  clearPendingMovieUpload();

  const existing = id ? movies.find((m) => m.id === id && !m.deletedAt) : null;
  const existingCoverSrc = existing ? resolveCoverDisplaySrc(existing) : "";

  dom.movieIdInput.value = existing ? existing.id : "";
  dom.movieModalTitle.textContent = existing
    ? "Редактировать запись"
    : (currentMovieMode === "series" ? "Добавить сериал" : "Добавить фильм");
  fillWorld("movie", existing);
  dom.movieTitleInput.value = existing ? existing.title : "";

  if (existing && (existing.cover instanceof Blob || (typeof existing.cover === "string" && existing.cover.startsWith("data:image/")))) {
    if (existing.cover instanceof Blob) uploadedMovieBlob = existing.cover;
    dom.posterUrlInput.value = "";
    dom.posterUrlInput.placeholder = "Загружен постер (можно заменить ссылкой)";
  } else {
    dom.posterUrlInput.value = existingCoverSrc;
    dom.posterUrlInput.placeholder = "https://...";
  }

  const initialType = existing ? existing.mediaType : currentMovieMode;
  setModalMovieType(initialType);

  dom.movieStatusSelect.value = existing
    ? existing.status
    : (currentFilter !== "all" ? currentFilter : "completed");
  document.getElementById("subtype").value = existing?.category || "";
  editSeasons(existing?.seasons);
  dom.movieYearInput.value = existing && existing.releaseYear ? existing.releaseYear : "";
  dom.movieSeasonInput.value = existing && Number(existing.season) > 0 ? existing.season : "";
  dom.movieEpisodeInput.value = existing && Number(existing.episode) > 0 ? existing.episode : "";
  dom.movieTotalEpisodesInput.value = existing && Number(existing.totalEpisodes) > 0 ? existing.totalEpisodes : "";
  dom.movieGenreInput.value = existing ? existing.genre || "" : "";
  dom.movieLinkInput.value = existing ? existing.link || "" : "";
  dom.movieReviewInput.value = existing ? existing.review || "" : "";

  renderQuickGenreChips("movies");
  setModalMovieRating(existing ? existing.rating || 0 : 0);

  dom.posterResults.hidden = true;
  dom.posterResults.innerHTML = "";
  dom.posterSearchLinks.hidden = true;
  dom.posterSearchLinks.innerHTML = "";
  dom.posterSearchStatus.textContent = "Нажми «Найти постер», вставь ссылку, перетащи файл или нажми Ctrl+V.";

  updateImagePreview(dom.posterPreviewImg, dom.posterPlaceholder, existingCoverSrc);
  dom.deleteMovieBtn.hidden = !existing;
  openModalWithFocus(dom.movieModal, dom.movieTitleInput);
}

function closeMovieModal() {
  clearPendingMovieUpload();
  dom.movieModalDialog.classList.remove("drag-over-modal");
  dom.posterPreviewBox.classList.remove("drag-over");
  closeModalAndRestoreFocus(dom.movieModal);
}

async function handleSaveMovie(e) {
  e.preventDefault();
  const title = dom.movieTitleInput.value.trim();
  if (!title) return;

  const existingId = dom.movieIdInput.value;
  const existingIdx = existingId ? movies.findIndex((m) => m.id === existingId) : -1;
  const existingMovie = existingIdx !== -1 ? movies[existingIdx] : null;
  const id = existingId || generateId("movie");

  const activeCover = await resolveSavedCover({
    id,
    uploadedBlob: uploadedMovieBlob,
    urlInput: dom.posterUrlInput,
    existingItem: existingMovie
  });

  const rawYear = Math.floor(Number(dom.movieYearInput.value) || 0);
  const releaseYear = rawYear >= 1900 && rawYear <= 2100 ? rawYear : "";
  const rawLink = dom.movieLinkInput.value.trim();
  const ratingVal = dom.movieModalRatingInput.value.trim() !== ""
    ? normalizeRating(dom.movieModalRatingInput.value)
    : modalMovieRating;

  const isSeries = modalMovieType === "series";
  if (isSeries && Number(dom.movieTotalEpisodesInput.value)>0 && Number(dom.movieEpisodeInput.value)>Number(dom.movieTotalEpisodesInput.value)) return showToast("Серия выходит за пределы сезона");
  const now = nowIso();
  const payload = {
    id,
    title,
    cover: activeCover,
    mediaType: modalMovieType,
    status: dom.movieStatusSelect.value,
    releaseYear,
    universe: document.getElementById("movieUniverse").value.trim(),
    genre: normalizeGenreString(dom.movieGenreInput.value),
    seasons: isSeries ? readSeasons() : [],
    category: document.getElementById("subtype").value,
    season: isSeries ? Math.max(0, Math.floor(Number(dom.movieSeasonInput.value) || 0)) : 0,
    episode: isSeries ? Math.max(0, Math.floor(Number(dom.movieEpisodeInput.value) || 0)) : 0,
    totalEpisodes: isSeries ? Math.max(0, Math.floor(Number(dom.movieTotalEpisodesInput.value) || 0)) : 0,
    rating: ratingVal,
    ratingScale: 10,
    link: isSafeExternalUrl(rawLink) ? rawLink : "",
    pinned: existingMovie ? Boolean(existingMovie.pinned) : false,
    createdAt: existingMovie ? (existingMovie.createdAt || now) : now,
    updatedAt: now,
    deletedAt: null,
    review: dom.movieReviewInput.value.trim()
  };

  if (!await saveFormRecord("movies",payload,movies)) return;
  renderAll();
  closeMovieModal();
}

async function handleDeleteMovie() {
  const id = dom.movieIdInput.value;
  if (!id) return;
  const idx = movies.findIndex((m) => m.id === id);
  if (idx === -1) return;

  const prev = movies[idx];
  const deleted = { ...prev, deletedAt: nowIso(), updatedAt: nowIso() };
  movies[idx] = deleted;
  const saved = await persistPutItem("movies", deleted, movies);
  if (!saved) {
    const curIdx = movies.findIndex((m) => m.id === prev.id);
    if (curIdx !== -1 && movies[curIdx] === deleted) movies[curIdx] = prev;
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
    return;
  }
  renderAll();
  closeMovieModal();

  showUndoToast(`«${deleted.title}» удалена`, async () => {
    const restoreIdx = movies.findIndex((m) => m.id === id);
    if (restoreIdx === -1) return;
    const restored = { ...movies[restoreIdx], deletedAt: null, updatedAt: nowIso() };
    movies[restoreIdx] = restored;
    await persistPutItem("movies", restored, movies);
    renderAll();
    showToast("Удаление отменено");
  });
}

function clearPendingMovieUpload() {
  uploadedMovieBlob = null;
  if (uploadedMoviePreviewUrl) {
    URL.revokeObjectURL(uploadedMoviePreviewUrl);
    uploadedMoviePreviewUrl = "";
  }
}

async function handleSearchMoviePosters() {
  const query = dom.movieTitleInput.value.trim();
  if (!query) {
    dom.posterSearchStatus.textContent = "Сначала введи название фильма или сериала.";
    dom.movieTitleInput.focus();
    return;
  }

  dom.searchPosterBtn.disabled = true;
  dom.searchPosterBtn.textContent = "Ищу...";
  dom.posterSearchStatus.textContent = "Ищем постеры...";
  dom.posterResults.innerHTML = "";
  dom.posterResults.hidden = true;

  renderExternalLinks(dom.posterSearchLinks, [
    { label: "TMDB ↗", url: `https://www.themoviedb.org/search?query=${encodeURIComponent(query)}` },
    { label: "Кинопоиск ↗", url: `https://www.kinopoisk.ru/index.php?kp_query=${encodeURIComponent(query)}` },
    { label: "Google Картинки ↗", url: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query + " постер")}` }
  ]);

  const candidates = [];
  const seen = new Set();
  const pushCandidate = (url, label, info = {}) => {
    const clean = sanitizeCoverUrl(url);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    candidates.push({ url: clean, label, info });
  };

  const isSeries = modalMovieType === "series";

  try {
    const tasks = [
      fetch(`https://itunes.apple.com/search?media=${isSeries ? "tvShow" : "movie"}&limit=8&term=${encodeURIComponent(query)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !Array.isArray(data.results)) return;
          data.results.forEach((item) => {
            const art = item.artworkUrl100 || "";
            if (art) {
              const hiRes = art.replace("100x100bb", "600x600bb");
              pushCandidate(hiRes, item.trackName || item.collectionName || query, {
                year: item.releaseDate?.slice(0, 4) || "",
                genre: item.primaryGenreName ? translateGenresToRu(item.primaryGenreName, "movies") : "",
                link: item.trackViewUrl || item.collectionViewUrl || ""
              });
            }
          });
        })
        .catch(() => {})
    ];

    if (settings.tmdbKey) {
      const endpoint = isSeries ? "tv" : "movie";
      tasks.push(
        fetch(`https://api.themoviedb.org/3/search/${endpoint}?api_key=${encodeURIComponent(settings.tmdbKey)}&language=ru-RU&query=${encodeURIComponent(query)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (!data || !Array.isArray(data.results)) return;
            data.results.slice(0, 6).forEach((item) => {
              const imgPath = item.backdrop_path || item.poster_path;
              if (imgPath) {
                pushCandidate(`https://image.tmdb.org/t/p/w780${imgPath}`, item.title || item.name || query, {
                  year: (item.release_date || item.first_air_date)?.slice(0, 4) || "",
                  genre: Array.isArray(item.genre_ids) ? translateGenresToRu(item.genre_ids, "movies") : "",
                  link: `https://www.themoviedb.org/${isSeries ? "tv/" : "movie/"}${item.id}`
                });
              }
            });
          })
          .catch(() => {})
      );
    }

    await Promise.all(tasks);

    if (candidates.length === 0) {
      dom.posterSearchStatus.textContent = "Ничего не найдено. Открой поиск ниже, скопируй картинку и вставь через Ctrl+V.";
      return;
    }

    renderCandidatePicker(dom.posterResults, candidates, (url) => {
      clearPendingMovieUpload();
      dom.posterUrlInput.value = url;
      dom.posterUrlInput.placeholder = "https://...";
      updateImagePreview(dom.posterPreviewImg, dom.posterPlaceholder, url);
    });
    dom.posterSearchStatus.textContent = "Кликни на постер ниже (или вставь свой через Ctrl+V):";
  } finally {
    dom.searchPosterBtn.disabled = false;
    dom.searchPosterBtn.textContent = "Найти обложку";
  }
}

function renderMoviesStats() {
  const active = getActiveMovies();
  const total = active.length;
  const filmsCount = active.filter((m) => m.mediaType === "movie").length;
  const seriesCount = total - filmsCount;
  const rated = active.filter((m) => (m.rating || 0) > 0);
  const avgRating = rated.length > 0
    ? (rated.reduce((sum, m) => sum + m.rating, 0) / rated.length).toFixed(1)
    : "—";
  const watched = active.filter((m) => m.status === "completed").length;

  appendMetricsGrid([
    { val: pluralizeRussian(total, "запись", "записи", "записей"), label: "Всего в кино" },
    { val: String(filmsCount), label: "Фильмов" },
    { val: String(seriesCount), label: "Сериалов" },
    { val: String(watched), label: "Посмотрел" },
    { val: rated.length > 0 ? `${avgRating} / 10` : "—", label: `Средняя оценка (${rated.length})` }
  ]);

  const statusBars = document.createElement("div");
  statusBars.className = "stats-bars";
  MOVIE_STATUS_ORDER.forEach((key) => {
    const count = active.filter((m) => m.status === key).length;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    statusBars.appendChild(createStatsBarRow(MOVIE_STATUS_META[key].label, pct, `${count} (${pct}%)`, `fill-${key}`));
  });
  appendStatsSection("По статусам", statusBars);

  appendTopGenresSection(active);
}

