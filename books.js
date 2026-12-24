// ==========================================
// Книги: карточки, таблица, модалка, автопоиск обложек, статистика
// ==========================================

function getActiveBooks() {
  return books.filter((b) => !b.deletedAt);
}

function formatBookPages(book) {
  const cur = Number(book.currentPage) || 0;
  const total = Number(book.totalPages) || 0;
  if (total > 0 && cur > 0) return `${cur} / ${total} стр.`;
  if (total > 0) return `${total} стр.`;
  if (cur > 0) return `стр. ${cur}`;
  return "";
}

function createQuickPagesGroup(book) {
  const group = document.createElement("div");
  group.className = "quick-hours-group";
  group.addEventListener("click", (e) => e.stopPropagation());

  [10, 25, 50].forEach((step) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quick-hour-btn";
    btn.textContent = `+${step}`;
    btn.title = `Добавить ${step} стр.`;
    btn.addEventListener("click", async () => {
      const total = Number(book.totalPages) || 0;
      const cur = Number(book.currentPage) || 0;
      let next = cur + step;
      if (total > 0 && next >= total) {
        next = total;
        await updateBookField(book.id, { currentPage: next });
        showToast(`${book.title}: дочитана до конца (${next} / ${total} стр.)`);
        return;
      }
      await updateBookField(book.id, { currentPage: next });
      showToast(total > 0 ? `${book.title}: ${next} / ${total} стр.` : `${book.title}: стр. ${next}`);
    });
    group.appendChild(btn);
  });

  return group;
}

function buildBookCardElement(book) {
  const card = document.createElement("article");
  card.className = "game-card";
  card.dataset.itemId = book.id;
  card.addEventListener("click", () => showRecord("books", book));

  const coverWrap = document.createElement("div");
  coverWrap.className = "card-cover-wrap";
  coverWrap.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(book), book.title, "", "books"));
  coverWrap.appendChild(createStatusSelect(book, true, "books"));
  coverWrap.appendChild(createPinButton(book, true, "books"));

  const hoverOverlay = document.createElement("div");
  hoverOverlay.className = "poster-hover-overlay";
  const hoverTitle = document.createElement("div");
  hoverTitle.className = "poster-hover-title";
  hoverTitle.textContent = book.title;
  hoverOverlay.appendChild(hoverTitle);
  if (Number(book.rating) > 0) {
    const hoverRating = document.createElement("div");
    hoverRating.className = "poster-hover-rating";
    hoverRating.textContent = `${formatRating(book.rating)} / 10`;
    hoverOverlay.appendChild(hoverRating);
  }
  coverWrap.appendChild(hoverOverlay);

  const body = document.createElement("div");
  body.className = "card-body";

  const headerRow = document.createElement("div");
  headerRow.className = "card-header-row";
  const title = document.createElement("h3");
  title.className = "card-title";
  appendTitleWithLink(title, book.title, book.link);
  headerRow.appendChild(title);

  const metaParts = [];
  if (book.author) metaParts.push(book.author);
  if (book.releaseYear) metaParts.push(String(book.releaseYear));
  if (metaParts.length > 0) {
    const meta = document.createElement("span");
    meta.className = "card-meta";
    meta.textContent = metaParts.join(" • ");
    headerRow.appendChild(meta);
  }

  const ratingRow = document.createElement("div");
  ratingRow.className = "card-rating-row";
  const ratingCtrl = createRatingControl({
    value: book.rating || 0,
    onChange: (val) => {
      updateBookField(book.id, { rating: val });
      showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
    },
    onBadgeClick: (badgeEl) => {
      openRatingPopover(badgeEl, book.rating || 0, (val) => {
        updateBookField(book.id, { rating: val });
        showToast(val > 0 ? `Оценка: ${formatRating(val)} / 10` : "Оценка снята");
      });
    }
  });
  ratingRow.appendChild(ratingCtrl.element);

  if (book.status === "reading") {
    ratingRow.appendChild(createQuickPagesGroup(book));
  }

  body.append(headerRow, ratingRow);

  const totalPages = Number(book.totalPages) || 0;
  if (totalPages > 0) {
    const curPage = Number(book.currentPage) || 0;
    const pct = Math.min(100, Math.round((curPage / totalPages) * 100));
    const progressWrap = document.createElement("div");
    progressWrap.className = "series-progress-wrap";

    const progressLabel = document.createElement("span");
    progressLabel.className = "series-progress-label";
    progressLabel.textContent = `${curPage} / ${totalPages} стр.`;

    const progressBar = document.createElement("div");
    progressBar.className = "series-progress-bar";
    const progressFill = document.createElement("div");
    progressFill.className = "series-progress-fill";
    progressFill.style.width = `${pct}%`;
    progressBar.appendChild(progressFill);

    progressWrap.append(progressLabel, progressBar);
    body.appendChild(progressWrap);
  }

  const genres = parseGenres(book.genre);
  if (genres.length > 0 || book.category) {
    const tagsRow = document.createElement("div");
    tagsRow.className = "card-tags-row";
    if (book.category) {
      const catPill = document.createElement("span");
      catPill.className = "series-progress-pill";
      catPill.textContent = book.category;
      tagsRow.appendChild(catPill);
    }
    appendGenreTagsToRow(tagsRow, genres);
    body.appendChild(tagsRow);
  }

  appendReviewPreview(body, book.review);
  card.append(coverWrap, body);
  return card;
}

function buildBookTableRow(book) {
  const tr = document.createElement("tr");
  tr.dataset.itemId = book.id;
  tr.addEventListener("click", () => showRecord("books", book));

  const tdTitle = document.createElement("td");
  const cellBox = document.createElement("div");
  cellBox.className = "table-game-cell";
  cellBox.appendChild(createSafeCoverImg(resolveCoverDisplaySrc(book), book.title, "table-thumb", "books"));

  const titleBox = document.createElement("div");
  titleBox.className = "table-game-title-box";
  titleBox.appendChild(createPinButton(book, false, "books"));
  const titleSpan = document.createElement("span");
  titleSpan.className = "table-game-title";
  appendTitleWithLink(titleSpan, book.title, book.link);
  titleBox.appendChild(titleSpan);
  cellBox.appendChild(titleBox);
  tdTitle.appendChild(cellBox);
  tr.appendChild(tdTitle);

  const tdStatus = document.createElement("td");
  tdStatus.appendChild(createStatusSelect(book, false, "books"));
  tr.appendChild(tdStatus);

  const tdAuthor = document.createElement("td");
  tdAuthor.textContent = book.author || "—";
  tr.appendChild(tdAuthor);

  const tdYear = document.createElement("td");
  tdYear.className = "table-hours-cell";
  tdYear.textContent = book.releaseYear ? String(book.releaseYear) : "—";
  tr.appendChild(tdYear);

  const tdPages = document.createElement("td");
  tdPages.className = "table-hours-cell";
  const pagesWrap = document.createElement("div");
  pagesWrap.className = "table-hours-wrap";
  const pagesText = document.createElement("span");
  pagesText.textContent = formatBookPages(book) || "—";
  pagesWrap.appendChild(pagesText);
  if (book.status === "reading") {
    pagesWrap.appendChild(createQuickPagesGroup(book));
  }
  tdPages.appendChild(pagesWrap);
  tr.appendChild(tdPages);

  tr.appendChild(buildGenreTableCell(book.genre));
  tr.appendChild(buildRatingTableCell(book, "books"));
  tr.appendChild(buildNoteTableCell(book.review));
  tr.appendChild(buildEditTableCell(book.title, () => openBookModal(book.id)));
  return tr;
}

async function updateBookField(id, patch) {
  const idx = books.findIndex((b) => b.id === id);
  if (idx === -1) return;

  const prev = books[idx];
  const next = { ...prev, ...patch, ratingScale: 10, updatedAt: nowIso() };
  if (next.totalPages > 0 && next.currentPage > next.totalPages) {
    next.currentPage = next.totalPages;
  }
  books[idx] = next;
  const saved = await persistPutItem("books", next, books);
  if (!saved) {
    const curIdx = books.findIndex((b) => b.id === id);
    if (curIdx !== -1 && books[curIdx] === next) books[curIdx] = prev;
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
    renderAll();
    return;
  }

  refreshItemInUi(next, patch, "books");
}

function setModalBookRating(val, skipInputUpdate = false) {
  modalBookRating = normalizeRating(val);
  if (bookRatingController) bookRatingController.setValue(modalBookRating);
  if (!skipInputUpdate) {
    dom.bookModalRatingInput.value = modalBookRating > 0 ? String(modalBookRating) : "";
  }
  dom.bookRatingTextLabel.textContent = modalBookRating > 0 ? `${formatRating(modalBookRating)} / 10 ★` : "Без оценки";
}

function clearPendingBookUpload() {
  uploadedBookBlob = null;
  if (uploadedBookPreviewUrl) {
    URL.revokeObjectURL(uploadedBookPreviewUrl);
    uploadedBookPreviewUrl = "";
  }
}

function openBookModal(id) {
  closeRatingPopover();
  clearPendingBookUpload();

  const existing = id ? books.find((b) => b.id === id && !b.deletedAt) : null;
  const existingCoverSrc = existing ? resolveCoverDisplaySrc(existing) : "";

  dom.bookIdInput.value = existing ? existing.id : "";
  dom.bookModalTitle.textContent = existing ? "Редактировать книгу" : "Добавить книгу";
  fillWorld("book", existing);
  dom.bookTitleInput.value = existing ? existing.title : "";
  dom.bookAuthorInput.value = existing ? (existing.author || "") : "";

  if (existing && (existing.cover instanceof Blob || (typeof existing.cover === "string" && existing.cover.startsWith("data:image/")))) {
    if (existing.cover instanceof Blob) uploadedBookBlob = existing.cover;
    dom.bookCoverUrlInput.value = "";
    dom.bookCoverUrlInput.placeholder = "Загружена обложка (можно заменить ссылкой)";
  } else {
    dom.bookCoverUrlInput.value = existingCoverSrc;
    dom.bookCoverUrlInput.placeholder = "https://...";
  }

  dom.bookStatusSelect.value = existing
    ? existing.status
    : (currentFilter !== "all" ? currentFilter : "completed");
  dom.bookYearInput.value = existing && existing.releaseYear ? String(existing.releaseYear) : "";
  dom.bookCategorySelect.value = existing && existing.category ? existing.category : "";
  dom.bookCurrentPageInput.value = existing && existing.currentPage ? String(existing.currentPage) : "";
  dom.bookTotalPagesInput.value = existing && existing.totalPages ? String(existing.totalPages) : "";
  dom.bookGenreInput.value = existing ? (existing.genre || "") : "";
  dom.bookLinkInput.value = existing ? (existing.link || "") : "";
  dom.bookReviewInput.value = existing ? (existing.review || "") : "";

  renderQuickGenreChips("books");
  setModalBookRating(existing ? existing.rating : 0);

  updateImagePreview(dom.bookCoverPreviewImg, dom.bookCoverPlaceholder, existingCoverSrc);
  dom.bookCoverResults.innerHTML = "";
  dom.bookCoverResults.hidden = true;
  dom.bookCoverSearchLinks.innerHTML = "";
  dom.bookCoverSearchLinks.hidden = true;
  dom.bookCoverSearchStatus.textContent = "Нажми «Обложка и данные» (Google Books / Open Library), вставь ссылку, перетащи файл или нажми Ctrl+V.";
  dom.deleteBookBtn.hidden = !existing;

  openModalWithFocus(dom.bookModal, dom.bookTitleInput);
}

function closeBookModal() {
  clearPendingBookUpload();
  closeModalAndRestoreFocus(dom.bookModal);
}

async function handleSaveBook(e) {
  e.preventDefault();
  const title = dom.bookTitleInput.value.trim();
  if (!title) return;

  const existingId = dom.bookIdInput.value;
  const existingIdx = existingId ? books.findIndex((b) => b.id === existingId) : -1;
  const existingBook = existingIdx !== -1 ? books[existingIdx] : null;
  const id = existingId || generateId("book");

  const activeCover = await resolveSavedCover({
    id,
    uploadedBlob: uploadedBookBlob,
    urlInput: dom.bookCoverUrlInput,
    existingItem: existingBook
  });

  const rawYear = Math.floor(Number(dom.bookYearInput.value) || 0);
  const releaseYear = rawYear >= 1000 && rawYear <= 2100 ? rawYear : 0;
  const totalPages = Math.max(0, Math.floor(Number(dom.bookTotalPagesInput.value) || 0));
  let currentPage = Math.max(0, Math.floor(Number(dom.bookCurrentPageInput.value) || 0));
  if (totalPages > 0 && currentPage > totalPages) currentPage = totalPages;

  const rawLink = dom.bookLinkInput.value.trim();
  const ratingVal = dom.bookModalRatingInput.value.trim() !== ""
    ? normalizeRating(dom.bookModalRatingInput.value)
    : modalBookRating;

  const now = nowIso();
  const payload = {
    id,
    title,
    author: dom.bookAuthorInput.value.trim(),
    releaseYear,
    category: dom.bookCategorySelect.value,
    status: dom.bookStatusSelect.value,
    currentPage,
    totalPages,
    genre: normalizeGenreString(dom.bookGenreInput.value),
    universe: document.getElementById("bookUniverse").value.trim(),
    link: isSafeExternalUrl(rawLink) ? rawLink : "",
    rating: ratingVal,
    ratingScale: 10,
    review: dom.bookReviewInput.value.trim(),
    cover: activeCover,
    pinned: existingBook ? Boolean(existingBook.pinned) : false,
    createdAt: existingBook ? (existingBook.createdAt || now) : now,
    updatedAt: now,
    deletedAt: null
  };

  if (!await saveFormRecord("books", payload, books)) return;
  renderAll();
  closeBookModal();
}

async function handleDeleteBook() {
  const id = dom.bookIdInput.value;
  if (!id) return;
  const idx = books.findIndex((b) => b.id === id);
  if (idx === -1) return;

  const prev = books[idx];
  const deleted = { ...prev, deletedAt: nowIso(), updatedAt: nowIso() };
  books[idx] = deleted;
  const saved = await persistPutItem("books", deleted, books);
  if (!saved) {
    const curIdx = books.findIndex((b) => b.id === prev.id);
    if (curIdx !== -1 && books[curIdx] === deleted) books[curIdx] = prev;
    showToast("Не хватило места в хранилище. Сделай JSON-бэкап.");
    return;
  }
  renderAll();
  closeBookModal();

  showUndoToast(`«${deleted.title}» удалена`, async () => {
    const restoreIdx = books.findIndex((b) => b.id === id);
    if (restoreIdx === -1) return;
    const restored = { ...books[restoreIdx], deletedAt: null, updatedAt: nowIso() };
    books[restoreIdx] = restored;
    await persistPutItem("books", restored, books);
    renderAll();
    showToast("Удаление отменено");
  });
}

async function handleSearchBookCovers() {
  const query = dom.bookTitleInput.value.trim();
  const authorHint = dom.bookAuthorInput.value.trim();
  if (!query) {
    dom.bookCoverSearchStatus.textContent = "Сначала введи название книги.";
    dom.bookTitleInput.focus();
    return;
  }

  const fullQuery = authorHint ? `${query} ${authorHint}` : query;
  dom.searchBookCoverBtn.disabled = true;
  dom.searchBookCoverBtn.textContent = "Ищу...";
  dom.bookCoverSearchStatus.textContent = "Ищем обложки в Google Books и Open Library...";
  dom.bookCoverResults.innerHTML = "";
  dom.bookCoverResults.hidden = true;

  renderExternalLinks(dom.bookCoverSearchLinks, [
    { label: "LiveLib ↗", url: `https://www.livelib.ru/find/${encodeURIComponent(query)}` },
    { label: "Goodreads ↗", url: `https://www.goodreads.com/search?q=${encodeURIComponent(fullQuery)}` },
    { label: "Google Картинки ↗", url: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(fullQuery + " книга обложка")}` }
  ]);

  const candidates = [];
  const seen = new Set();
  const pushCandidate = (url, label, info = {}) => {
    const clean = sanitizeCoverUrl(url);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    candidates.push({ url: clean, label, info });
  };

  try {
    // 1. Основной источник: Google Books API
    await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(fullQuery)}&maxResults=8`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.items)) return;
        data.items.forEach((item) => {
          const v = item.volumeInfo || {};
          const img = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || "";
          if (!img) return;
          const secureImg = img.replace(/^http:\/\//i, "https://").replace("&edge=curl", "");
          pushCandidate(secureImg, v.title || query, {
            author: Array.isArray(v.authors) ? v.authors.join(", ") : "",
            year: v.publishedDate ? String(v.publishedDate).slice(0, 4) : "",
            pages: Number(v.pageCount) > 0 ? Number(v.pageCount) : 0,
            genre: Array.isArray(v.categories) ? translateGenresToRu(v.categories, "books") : "",
            link: v.infoLink || ""
          });
        });
      })
      .catch(() => {});

    // 2. Резервный источник: Open Library API
    if (candidates.length < 4) {
      await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(fullQuery)}&limit=8`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !Array.isArray(data.docs)) return;
          data.docs.forEach((doc) => {
            if (!doc.cover_i) return;
            pushCandidate(
              `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`,
              doc.title || query,
              {
                author: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 2).join(", ") : "",
                year: doc.first_publish_year ? String(doc.first_publish_year) : "",
                pages: Number(doc.number_of_pages_median) > 0 ? Number(doc.number_of_pages_median) : 0,
                genre: Array.isArray(doc.subject) ? translateGenresToRu(doc.subject.slice(0, 4), "books") : "",
                link: doc.key ? `https://openlibrary.org${doc.key}` : ""
              }
            );
          });
        })
        .catch(() => {});
    }

    if (candidates.length === 0) {
      dom.bookCoverSearchStatus.textContent = "Ничего не найдено. Открой поиск ниже, скопируй картинку и вставь через Ctrl+V.";
      return;
    }

    renderCandidatePicker(dom.bookCoverResults, candidates, (url) => {
      clearPendingBookUpload();
      dom.bookCoverUrlInput.value = url;
      dom.bookCoverUrlInput.placeholder = "https://...";
      updateImagePreview(dom.bookCoverPreviewImg, dom.bookCoverPlaceholder, url);
    });
    dom.bookCoverSearchStatus.textContent = "Кликни на обложку ниже (или вставь свою через Ctrl+V):";
  } finally {
    dom.searchBookCoverBtn.disabled = false;
    dom.searchBookCoverBtn.textContent = "Найти обложку";
  }
}

function renderBooksStats() {
  const active = getActiveBooks();
  const total = active.length;
  const completed = active.filter((b) => b.status === "completed");
  const totalPages = Math.round(
    active.reduce((sum, b) => {
      if (b.status === "completed") return sum + (Number(b.totalPages) || Number(b.currentPage) || 0);
      return sum + (Number(b.currentPage) || 0);
    }, 0)
  );
  const rated = active.filter((b) => (b.rating || 0) > 0);
  const avgRating = rated.length > 0
    ? (rated.reduce((sum, b) => sum + b.rating, 0) / rated.length).toFixed(1)
    : "—";

  appendMetricsGrid([
    { val: pluralizeRussian(total, "книга", "книги", "книг"), label: "Всего книг" },
    { val: String(completed.length), label: "Прочитано" },
    { val: String(totalPages), label: "Страниц прочитано" },
    { val: rated.length > 0 ? `${avgRating} / 10` : "—", label: `Средняя оценка (${rated.length})` }
  ]);

  // Распределение по статусам
  const statusBars = document.createElement("div");
  statusBars.className = "stats-bars";
  const maxStatus = Math.max(1, ...BOOK_STATUS_ORDER.map((key) => active.filter((b) => b.status === key).length));
  BOOK_STATUS_ORDER.forEach((key) => {
    const count = active.filter((b) => b.status === key).length;
    if (count === 0) return;
    statusBars.appendChild(createStatsBarRow(BOOK_STATUS_META[key].label, count, `${count} шт.`, Math.round((count / maxStatus) * 100), `fill-${key}`));
  });
  if (statusBars.childElementCount > 0) {
    appendStatsSection("По статусам", statusBars);
  }

  // Топ авторов
  const authorMap = new Map();
  active.forEach((b) => {
    const author = String(b.author || "").trim();
    if (!author) return;
    authorMap.set(author, (authorMap.get(author) || 0) + 1);
  });
  const topAuthors = Array.from(authorMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ru"))
    .slice(0, 6);
  if (topAuthors.length > 0) {
    const authorBars = document.createElement("div");
    authorBars.className = "stats-bars";
    const maxA = topAuthors[0][1];
    topAuthors.forEach(([name, count]) => {
      authorBars.appendChild(createStatsBarRow(name, count, `${count} шт.`, Math.round((count / maxA) * 100)));
    });
    appendStatsSection("Топ авторов", authorBars);
  }

  appendTopGenresSection(active);
}
