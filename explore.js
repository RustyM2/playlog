const byId = id => document.getElementById(id);
const sectionNames = {games:"Игры", movies:"Кино", music:"Музыка", books:"Книги", diary:"Дневник", finds:"Находки", notes:"Заметки"};

function element(tag, text = "", cls = "") {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

function action(label, handler, cls = "btn btn-secondary") {
  const button = element("button", label, cls);
  button.type = "button";
  button.onclick = handler;
  return button;
}

function allEntries() {
  return Object.entries({games,movies,music,books,notes,finds}).flatMap(([section,list]) =>
    list.filter(i => !i.deletedAt).map(item => ({section,item})));
}

function panel(title) {
  const dialog = byId("explore");
  const body = byId("exploreBody");
  body.replaceChildren();
  byId("exploreTitle").textContent = title;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  return body;
}

function entryButton({section,item}, click) {
  const button = action("", click || (() => showRecord(section,item)), "entryLink");
  if (section !== "notes") button.append(createSafeCoverImg(resolveCoverDisplaySrc(item), item.title, "entry-thumb", section, item));
  const name = element("span",item.title || "Без названия");
  const status = (section === "movies" ? MOVIE_STATUS_META : section === "books" ? BOOK_STATUS_META : STATUS_META)[item.status]?.label;
  name.append(element("small", [sectionNames[section],item.author,item.category,item.releaseYear,item.platform,
    isSessionGame(item) ? "Сессионная" : status,item.rating && item.rating+"/10"].filter(Boolean).join(" · ")));
  button.append(name);
  return button;
}

function group(box, label, entries) {
  if (!entries.length) return;
  box.append(element("h3",label));
  for (const entry of entries) box.append(entryButton(entry));
}

function searchEverywhere(query = "", insert = false) {
  const box = panel(insert ? "Связать с записью" : "Поиск по всей коллекции");
  const field = element("input");
  field.type = "search";
  field.placeholder = "Название, жанр, вселенная или фраза…";
  field.value = query;
  const results = element("div","","entryList");
  box.append(field, results);
  const entries = allEntries().sort((a,b)=>toTimestampMs(b.item.updatedAt)-toTimestampMs(a.item.updatedAt));
  const index=entries.map(entry=>{
    const x=entry.item;
    const values=[x.title,x.author,x.genre,x.review,x.text,x.tag,x.universe,x.platform,x.releaseYear,x.category,x.era,x.creator,x.description,x.folder,x.link,x.mediaYear,...(x.albums||[]).map(a=>a.title),...(x.tracks||[]).map(a=>a.title)];
    return {entry,values,hay:values.join(" ").toLowerCase()};
  });
  field.oninput = () => {
    results.replaceChildren();
    const terms = field.value.trim().toLowerCase().split(/\s+/);
    const queryText = field.value.trim().toLowerCase();
    const exact = entry => entry.item.title?.toLowerCase() === queryText;
    const sorted=queryText?[...index.filter(i=>exact(i.entry)),...index.filter(i=>!exact(i.entry))]:index;
    for (const {entry,values,hay} of sorted) {
      const x=entry.item;
      if (terms.every(t => hay.includes(t)) && (!insert || x.title)) {
        const button=entryButton(entry, insert ? () => insertNoteText("[["+x.title+"]]") : null);
        if(queryText){
          const source=String(values.find(v=>String(v||"").toLowerCase().includes(terms[0]))||"");
          const at=source.toLowerCase().indexOf(terms[0]);
          if(at>=0){
            const excerpt=element("small",source.slice(Math.max(0,at-24),at));
            excerpt.append(element("mark",source.slice(at,at+terms[0].length)),source.slice(at+terms[0].length,at+terms[0].length+36));
            button.lastElementChild.append(excerpt);
          }
        }
        results.append(button);
        if(results.childElementCount>=100){results.append(element("small","Первые 100 записей · уточни запрос"));break}
      }
    }
    if(queryText && !insert) for(const day of Journal.search(queryText)) results.append(action("Дневник · "+dayLabel(day.id),()=>Journal.open(day.id),"entryLink"));
    if (!results.childElementCount) results.textContent = "Совпадений нет";
  };
  field.onkeydown = e => { if (e.key === "Enter") results.firstElementChild?.click(); };
  field.oninput();
  field.focus();
}

function getAllFranchiseNames() {
  const names = new Set();
  allEntries().forEach(({ item }) => {
    const val = String(item.universe || "").trim();
    if (val) names.add(val);
  });
  return Array.from(names).sort((a, b) => a.localeCompare(b, "ru"));
}

function getFranchiseStats(name) {
  const entries = allEntries().filter(({ item }) => String(item.universe || "").trim() === name);
  const trackable = entries.filter(({ section, item }) => section !== "notes" && section !== "music" && !isSessionGame(item));
  const completed = trackable.filter(({ item }) => item.status === "completed").length;
  const rated = entries.filter(({ item }) => Number(item.rating) > 0);
  const avg = rated.length ? Math.round((rated.reduce((s, e) => s + Number(e.rating), 0) / rated.length) * 10) / 10 : 0;
  const gamesCount = entries.filter((e) => e.section === "games").length;
  const moviesCount = entries.filter((e) => e.section === "movies").length;
  const musicCount = entries.filter((e) => e.section === "music").length;
  const booksCount = entries.filter((e) => e.section === "books").length;
  const covers = entries
    .filter((e) => e.section !== "notes")
    .map((e) => ({ src: resolveCoverDisplaySrc(e.item), title: e.item.title, section: e.section, item: e.item }))
    .slice(0, 3);
  return { entries, trackable, completed, avg, gamesCount, moviesCount, musicCount, booksCount, covers };
}

function formatFranchiseCounts(stats) {
  const parts = [];
  if (stats.gamesCount) parts.push(`${stats.gamesCount} игр.`);
  if (stats.moviesCount) parts.push(`${stats.moviesCount} кино`);
  if (stats.booksCount) parts.push(`${stats.booksCount} кн.`);
  if (stats.musicCount) parts.push(`${stats.musicCount} муз.`);
  return parts.join(" · ") || `${stats.entries.length} зап.`;
}

function showUniverse(name) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return;
  const box = panel(`Франшиза · ${cleanName}`);
  const stats = getFranchiseStats(cleanName);

  const hero = element("div", "", "franchise-hero");
  const statRow = element("div", "", "franchise-hero-stats");
  const summaryParts = [formatFranchiseCounts(stats)];
  if (stats.avg > 0) summaryParts.push(`Средняя: ${formatRating(stats.avg)} / 10`);
  if (stats.trackable.length > 0) summaryParts.push(`Завершено: ${stats.completed} из ${stats.trackable.length}`);
  statRow.textContent = summaryParts.join(" • ");
  hero.append(statRow);

  if (stats.trackable.length > 0) {
    const pct = Math.round((stats.completed / stats.trackable.length) * 100);
    const track = element("div", "", "franchise-progress-track");
    const fill = element("div", "", "franchise-progress-fill");
    fill.style.width = `${pct}%`;
    track.append(fill);
    hero.append(track);
  }

  const actions = element("div", "", "record-actions");
  actions.append(
    action("+ Добавить сюда", () => {
      byId("explore").close();
      const targetSec = ["notes","finds","diary"].includes(currentSection) ? "games" : currentSection;
      if (targetSec !== currentSection) setCurrentSection(targetSec);
      openActiveAddModal(null);
      const map = { games: "gameUniverse", movies: "movieUniverse", music: "musicUniverse", books: "bookUniverse" };
      const input = byId(map[targetSec]);
      if (input) {
        input.value = cleanName;
        renderUniverseChips(targetSec === "games" ? "game" : targetSec === "movies" ? "movie" : targetSec === "books" ? "book" : "music");
      }
    }, "btn btn-primary"),
    action("Переименовать", async () => {
      const nextName = window.prompt("Новое название франшизы:", cleanName);
      if (nextName === null) return;
      const trimmed = nextName.trim();
      if (!trimmed || trimmed === cleanName) return;
      await renameFranchiseEverywhere(cleanName, trimmed);
      showToast(`Франшиза переименована: ${trimmed}`);
      showUniverse(trimmed);
    }, "btn btn-secondary")
  );
  hero.append(actions);
  box.append(hero);

  group(box, "Игры", stats.entries.filter((e) => e.section === "games"));
  group(box, "Фильмы и сериалы", stats.entries.filter((e) => e.section === "movies"));
  group(box, "Книги", stats.entries.filter((e) => e.section === "books"));
  group(box, "Музыка", stats.entries.filter((e) => e.section === "music"));

  const linkedNotes = allEntries().filter(
    (e) => e.section === "notes" && (
      String(e.item.universe || "").trim() === cleanName ||
      stats.entries.some((se) => se.item.title && e.item.text?.includes(`[[${se.item.title}]]`))
    )
  );
  group(box, "Связанные заметки", linkedNotes);

  if (!stats.entries.length) {
    box.append(element("small", "В этой франшизе пока нет записей."));
  }
}

async function renameFranchiseEverywhere(oldName, newName) {
  const stamp = nowIso();
  const patchList = async (section, list) => {
    let changed = false;
    for (let i = 0; i < list.length; i++) {
      if (!list[i].deletedAt && String(list[i].universe || "").trim() === oldName) {
        list[i] = { ...list[i], universe: newName, updatedAt: stamp };
        changed = true;
      }
    }
    if (changed) await persistAllItems(section, list);
  };
  await patchList("games", games);
  await patchList("movies", movies);
  await patchList("music", music);
  await patchList("books", books);
  if (typeof currentUniverse === "string" && currentUniverse === oldName) {
    currentUniverse = newName;
  }
  renderAll();
}

function showRecord(section, item) {
  if(section==="finds") return showFind(item);
  if (section === "notes") {
    byId("explore").close();
    setCurrentSection("notes");
    selectNote(item.id);
    return;
  }
  const box = panel(item.title);
  const coverSrc = resolveCoverDisplaySrc(item);

  const hero = element("div", "", "record-hero");
  if (coverSrc) {
    const bg = element("div", "", "record-hero-bg");
    bg.style.backgroundImage = `url("${coverSrc.replace(/"/g, '\\"')}")`;
    hero.append(bg);
  }
  tintHero(hero,coverSrc);
  const inner = element("div", "", "record-hero-inner");
  const coverClass = (section === "movies" || section === "books") ? "record-hero-cover-wrap is-poster" : section === "music" ? "record-hero-cover-wrap is-square" : "record-hero-cover-wrap";
  const coverWrap = element("div", "", coverClass);
  coverWrap.append(createSafeCoverImg(coverSrc, item.title, "", section, item));
  inner.append(coverWrap);

  const info = element("div", "", "record-hero-info");
  const status = (section === "movies" ? MOVIE_STATUS_META : section === "books" ? BOOK_STATUS_META : STATUS_META)[item.status]?.label;
  const badges = element("div", "", "record-badges");
  const pushBadge = (text, cls = "") => {
    if (!text) return;
    badges.append(element("span", text, `record-badge${cls ? ` ${cls}` : ""}`));
  };
  pushBadge(isSessionGame(item) ? "Сессионная" : status, "is-accent");
  pushBadge(item.category || sectionNames[section]);
  pushBadge(item.creator);pushBadge(item.mediaYear);
  if (item.author) pushBadge(item.author);
  if (item.releaseYear) pushBadge(String(item.releaseYear));
  if (item.era) pushBadge(item.era);
  if (item.platform) pushBadge(item.platform);
  if (item.hours) pushBadge(`${item.hours} ч`);
  if (section === "books" && typeof formatBookPages === "function") {
    const pagesLabel = formatBookPages(item);
    if (pagesLabel) pushBadge(pagesLabel);
  }
  if (item.platinum) pushBadge("100% / Платина", "is-gold");
  info.append(badges);

  if (Number(item.rating) > 0) {
    const ratingWrap = element("div");
    ratingWrap.style.pointerEvents = "none";
    const stars = createRatingControl({ value: item.rating, showBadge: true });
    ratingWrap.append(stars.element);
    info.append(ratingWrap);
  }

  if (item.genre) {
    info.append(element("small", item.genre));
  }

  const actions = element("div", "", "record-actions");
  actions.append(action("Изменить", () => {
    byId("explore").close();
    ({ games: openGameModal, movies: openMovieModal, music: openMusicModal, books: openBookModal })[section](item.id);
  }, "btn btn-primary"));
  if (isSafeExternalUrl(item.link || "")) {
    actions.append(action("Открыть ↗", () => window.open(item.link, "_blank", "noopener")));
  }
  actions.append(action("+ Заметка", async () => {
    byId("explore").close();
    setCurrentSection("notes");
    await createNewNoteAndEdit();
    insertNoteText(`[[${item.title}]]\n`);
  }));
  info.append(actions);

  inner.append(info);
  hero.append(inner);
  box.append(hero);

  storyBlocks(box,item);

  if (item.mediaType === "series") {
    box.append(element("h3", formatSeriesProgress(item)));
    item.seasons?.forEach((s, i) => box.append(element("div", `${s.done ? "✓" : "○"} Сезон ${i + 1}${s.rating ? ` · ${s.rating}/10` : ""}`)));
  }

  const all = allEntries();
  if (item.universe) {
    const fStats = getFranchiseStats(item.universe);
    const fCard = element("div", "", "franchise-inline-card");
    const fLeft = element("div");
    fLeft.append(
      element("small", "Франшиза"),
      element("strong", item.universe),
      element("small", formatFranchiseCounts(fStats))
    );
    fCard.append(fLeft, action("Открыть все →", () => showUniverse(item.universe), "btn btn-secondary btn-compact"));
    box.append(fCard);
    const siblings = fStats.entries.filter((e) => e.item !== item);
    if (siblings.length) {
      siblings.slice(0, 4).forEach((e) => box.append(entryButton(e)));
    }
  }

  group(box, "Связанные заметки", all.filter((e) => e.item.text?.includes(`[[${item.title}]]`)));
}

function overview() {
  closeSidebar();
  const box = panel("Обзор");
  const all = allEntries().sort((a, b) => toTimestampMs(b.item.updatedAt) - toTimestampMs(a.item.updatedAt));
  const tiles = element("div", "", "overviewTiles");
  for (const key of libraryKeys) {
    const count = key==="diary"?diary.filter(d=>!d.deletedAt).length:all.filter((e) => e.section === key).length;
    const tile = action(sectionNames[key], () => { byId("explore").close(); setCurrentSection(key); }, "entryLink");
    tile.prepend(element("strong", count));
    tiles.append(tile);
  }
  box.append(tiles,action("Что вспомнить?",memoryMenu));
  group(box,"Закреплённые",all.filter(e=>e.item.pinned).slice(0,12));

  const finished = all.filter((e) => e.item.status === "completed").length;
  const awards = [1, 10, 25, 50, 100, 250, 500, 1000].filter((n) => n <= finished);
  box.append(element("small", awards.length ? `Завершено ${finished} · отметка ${awards.at(-1)}` : "Первая отметка откроется после прохождения или просмотра"));

  const map = element("div", "", "activityMap");
  const days = new Map();
  for (const { item } of all) {
    const key = getLocalIsoDate(new Date(item.updatedAt));
    days.set(key, (days.get(key) || 0) + 1);
  }
  for (let i = 83; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const day = getLocalIsoDate(date);
    const cell = element("span");
    const count = days.get(day) || 0;
    cell.title = `${formatDateRu(day)} · ${count}`;
    if (count) {
      const alpha = Math.min(1, 0.28 + count * 0.16);
      cell.style.background = `rgba(111, 124, 240, ${alpha})`;
      cell.style.borderColor = "transparent";
    }
    map.append(cell);
  }

  const legend = element("div", "", "activity-legend");
  legend.append(element("span", "Меньше"));
  const swatches = element("div", "", "activity-legend-swatches");
  [0, 0.3, 0.52, 0.76, 1].forEach((a) => {
    const sw = element("span");
    sw.style.background = a === 0 ? "var(--surface-hover)" : `rgba(111, 124, 240, ${a})`;
    if (a > 0) sw.style.borderColor = "transparent";
    swatches.append(sw);
  });
  legend.append(swatches, element("span", "Больше"));

  box.append(element("h3", "Последние изменения · 12 недель"), map, legend);

  const worlds = getAllFranchiseNames();
  if (worlds.length) {
    box.append(element("h3", "Франшизы"));
    const grid = element("div", "", "franchise-grid");
    worlds.forEach((name) => {
      const stats = getFranchiseStats(name);
      const card = element("button", "", "franchise-card");
      card.type = "button";
      card.onclick = () => showUniverse(name);

      if (stats.covers.length) {
        const collage = element("div", "", `franchise-collage count-${Math.min(3, stats.covers.length)}`);
        stats.covers.forEach((c) => collage.append(createSafeCoverImg(c.src, c.title, "", c.section, c.item)));
        card.append(collage);
      }

      card.append(element("span", name, "franchise-card-title"));
      const metaParts = [formatFranchiseCounts(stats)];
      if (stats.avg > 0) metaParts.push(`${formatRating(stats.avg)}/10`);
      card.append(element("span", metaParts.join(" · "), "franchise-card-meta"));

      if (stats.trackable.length > 0) {
        const track = element("div", "", "franchise-progress-track");
        const fill = element("div", "", "franchise-progress-fill");
        fill.style.width = `${Math.round((stats.completed / stats.trackable.length) * 100)}%`;
        track.append(fill);
        card.append(track);
      }
      grid.append(card);
    });
    box.append(grid);
  }

  group(box, "Пора открыть капсулу", all.filter((e) => e.item.remindAt && Date.parse(e.item.remindAt) <= Date.now()));
  group(box, "Сейчас в процессе", all.filter((e) => !isSessionGame(e.item) && ["watching", "playing", "reading"].includes(e.item.status)));
  group(box, "Жду выхода", all.filter((e) => e.item.status === "waiting"));
  group(box, "Недавно изменено", all.slice(0, 6));
}

function syncUniverseClearBtn(type) {
  const input = byId(`${type}Universe`);
  const btn = document.querySelector(`[data-clear-universe="${type}"]`);
  if (!input || !btn) return;
  btn.hidden = !input.value.trim();
}

function renderUniverseChips(type) {
  const input = byId(`${type}Universe`);
  const box = byId(`${type}UniverseChips`);
  syncUniverseClearBtn(type);
  if (!input || !box) return;
  box.replaceChildren();
  const worlds = getAllFranchiseNames();
  if (!worlds.length) return;
  const currentVal = input.value.trim();
  worlds.slice(0, 12).forEach((name) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `genre-chip-btn${currentVal === name ? " active" : ""}`;
    btn.textContent = name;
    btn.onclick = () => {
      input.value = currentVal === name ? "" : name;
      renderUniverseChips(type);
    };
    box.append(btn);
  });
}

function fillWorld(type, item) {
  const input = byId(`${type}Universe`);
  input.value = item?.universe || "";
  const worlds = getAllFranchiseNames();
  byId("worldNames").replaceChildren(...worlds.map((name) => new Option(name, name)));
  renderUniverseChips(type);
  input.oninput = () => renderUniverseChips(type);
  const clearBtn = document.querySelector(`[data-clear-universe="${type}"]`);
  if (clearBtn) {
    clearBtn.onclick = () => {
      input.value = "";
      renderUniverseChips(type);
      input.focus();
    };
  }
}

function readSeasons() {
  return cleanSeasons(Array.from(byId("seasonRows").children,row=>({
    done: row.querySelector("input").checked, rating: row.querySelector("select").value
  })));
}

function editSeasons(list) {
  const rows = byId("seasonRows");
  rows.replaceChildren();
  const seasons = cleanSeasons(list);
  seasons.forEach((s,i)=>{
    const row = element("div","","seasonRow");
    const label = element("label"," Сезон "+(i+1));
    const check = element("input");
    check.type = "checkbox";
    check.checked = s.done;
    label.prepend(check);
    const rating = element("select");
    rating.ariaLabel = "Оценка сезона "+(i+1);
    for(let n=0;n<=10;n+=0.5) rating.add(new Option(n?n+"/10":"Без оценки",n));
    rating.value = s.rating||0;
    row.append(label,rating);
    if (i===seasons.length-1) row.append(action("−",()=>editSeasons(readSeasons().slice(0,-1))));
    rows.append(row);
  });
  byId("addSeason").disabled = seasons.length>=99;
}

const TMDB_GENRE_MAP = {
  28: "Боевик", 12: "Приключения", 16: "Мультфильм", 35: "Комедия",
  80: "Криминал", 99: "Документальное", 18: "Драма", 10751: "Семейный",
  14: "Фэнтези", 36: "История", 27: "Хоррор", 10402: "Музыка",
  9648: "Детектив", 10749: "Мелодрама", 878: "Фантастика", 10770: "Телефильм",
  53: "Триллер", 10752: "Военный", 37: "Вестерн", 10759: "Боевик",
  10762: "Детский", 10763: "Новости", 10764: "Реалити", 10765: "Фантастика",
  10766: "Мелодрама", 10767: "Ток-шоу", 10768: "Военный"
};

const GENRE_TRANSLATIONS_RU = {
  "action": "Экшен",
  "action & adventure": "Боевик, Приключения",
  "adventure": "Приключения",
  "animation": "Мультфильм",
  "anime": "Аниме",
  "biography": "Биография",
  "biography & autobiography": "Биография",
  "blues": "Блюз",
  "classic": "Классика",
  "classical": "Классика",
  "classics": "Классика",
  "comedy": "Комедия",
  "comics": "Комикс",
  "comics & graphic novels": "Комикс",
  "crime": "Криминал",
  "detective": "Детектив",
  "documentary": "Документальное",
  "drama": "Драма",
  "electronic": "Электроника",
  "electronica": "Электроника",
  "family": "Семейный",
  "fantasy": "Фэнтези",
  "fiction": "Художественная",
  "fighting": "Файтинг",
  "folk": "Фолк",
  "hip-hop": "Хип-хоп",
  "hip-hop/rap": "Хип-хоп",
  "rap": "Хип-хоп",
  "historical": "История",
  "history": "История",
  "horror": "Хоррор",
  "indie": "Инди",
  "alternative": "Инди",
  "jazz": "Джаз",
  "kids": "Детский",
  "manga": "Манга",
  "massively multiplayer": "MMO",
  "metal": "Метал",
  "heavy metal": "Метал",
  "hard rock": "Рок",
  "mystery": "Детектив",
  "nonfiction": "Нон-фикшн",
  "non-fiction": "Нон-фикшн",
  "platformer": "Платформер",
  "pop": "Поп",
  "psychology": "Психология",
  "puzzle": "Головоломка",
  "r&b/soul": "R&B",
  "racing": "Гонки",
  "rock": "Рок",
  "roguelike": "Рогалик",
  "romance": "Романтика",
  "rpg": "RPG",
  "role-playing": "RPG",
  "sci-fi": "Фантастика",
  "sci-fi & fantasy": "Фантастика, Фэнтези",
  "science": "Научпоп",
  "science fiction": "Фантастика",
  "self-help": "Саморазвитие",
  "shooter": "Шутер",
  "simulation": "Симулятор",
  "soundtrack": "Саундтрек",
  "sports": "Спорт",
  "strategy": "Стратегия",
  "suspense": "Триллер",
  "thriller": "Триллер",
  "war": "Военный",
  "western": "Вестерн",
  "ambient": "Эмбиент"
};

function translateGenresToRu(raw, section = "movies") {
  if (!raw) return "";
  const list = Array.isArray(raw) ? raw : String(raw).split(/[,;/]+/);
  const out = [];
  const seen = new Set();
  const push = (val) => {
    const clean = String(val || "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  for (const item of list) {
    if (typeof item === "number") {
      if (TMDB_GENRE_MAP[item]) push(TMDB_GENRE_MAP[item]);
      continue;
    }
    const clean = String(item || "").trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (GENRE_TRANSLATIONS_RU[lower]) {
      const mapped = GENRE_TRANSLATIONS_RU[lower];
      if (mapped === "Экшен" && section === "movies") push("Боевик");
      else mapped.split(",").forEach(push);
    } else if (/[а-яё]/i.test(clean)) {
      push(clean);
    } else {
      push(clean);
    }
  }
  return out.slice(0, 4).join(", ");
}

const WIKIDATA_DESC_HINTS = {
  games: ["игр", "видеоигр", "computer game", "video game", "action", "role-playing", "rpg", "shooter", "indie"],
  movies: ["фильм", "сериал", "мульт", "аниме", "кино", "film", "movie", "series", "television", "animated", "miniseries"],
  music: ["альбом", "группа", "музык", "певец", "певица", "исполнит", "рэпер", "band", "album", "musician", "singer", "rapper", "artist", "song"],
  books: ["книг", "роман", "повест", "манг", "комикс", "рассказ", "монограф", "book", "novel", "manga", "comic", "story", "biography", "non-fiction"]
};

function fetchJsonWithTimeout(url, timeoutMs = 6500) {
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  return fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .finally(() => { if (timer) clearTimeout(timer); });
}

async function fetchWikidataMetadata(query, section) {
  const clean = String(query || "").trim();
  if (!clean) return {};

  const searchLang = async (lang) => {
    const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(clean)}&language=${lang}&uselang=ru&format=json&origin=*&limit=6`;
    const data = await fetchJsonWithTimeout(url);
    return Array.isArray(data?.search) ? data.search : [];
  };

  let results = await searchLang("ru");
  if (!results.length) results = await searchLang("en");
  if (!results.length) return {};

  const hints = WIKIDATA_DESC_HINTS[section] || [];
  const scoreEntity = (item) => {
    const desc = String(item.description || "").toLowerCase();
    const label = String(item.label || "").toLowerCase();
    let score = 0;
    if (hints.some((h) => desc.includes(h))) score += 10;
    if (label === clean.toLowerCase()) score += 4;
    else if (label.includes(clean.toLowerCase())) score += 2;
    return score;
  };
  results.sort((a, b) => scoreEntity(b) - scoreEntity(a));
  let best = results[0];
  if(results.length>1){
    const choice=await chooseEntity(results);
    if(!choice)throw Error("Отменено");
    best=choice;
  }
  if (!best?.id) return {};

  const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(best.id)}&props=labels|claims&languages=ru|en&format=json&origin=*`;
  const entityData = await fetchJsonWithTimeout(entityUrl);
  const entity = entityData?.entities?.[best.id];
  if (!entity?.claims) return {};

  const claims = entity.claims;
  const extractIds = (prop, limit = 5) => {
    const arr = Array.isArray(claims[prop]) ? claims[prop] : [];
    return arr
      .map((c) => c?.mainsnak?.datavalue?.value?.id)
      .filter((id) => typeof id === "string" && id.startsWith("Q"))
      .slice(0, limit);
  };

  const genreIds = extractIds("P136", 5);

  const authorIds = extractIds(section==="games"?"P178":section==="movies"?"P57":"P50",2);
  const platformIds = section === "games" ? extractIds("P400", 3) : [];
  const allIds = Array.from(new Set([...genreIds, ...authorIds, ...platformIds]));

  let labelMap = {};
  if (allIds.length) {
    const labelsUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(allIds.join("|"))}&props=labels&languages=ru|en&format=json&origin=*`;
    const labelsData = await fetchJsonWithTimeout(labelsUrl);
    if (labelsData?.entities) {
      for (const [qid, ent] of Object.entries(labelsData.entities)) {
        const lbl = ent?.labels?.ru?.value || ent?.labels?.en?.value || "";
        if (lbl) labelMap[qid] = lbl;
      }
    }
  }

  let year = "";
  const dateClaim = Array.isArray(claims.P577) ? claims.P577[0] : null;
  const rawTime = dateClaim?.mainsnak?.datavalue?.value?.time || "";
  const yearMatch = String(rawTime).match(/([12]\d{3})/);
  if (yearMatch) year = yearMatch[1];

  const genresRaw = genreIds.map((id) => labelMap[id]).filter(Boolean);
  const genre = genresRaw.length ? translateGenresToRu(genresRaw, section) : "";

  const author = authorIds.map((id) => labelMap[id]).filter(Boolean).join(", ");

  let platform = "";
  if (platformIds.length) {
    const firstPlat = labelMap[platformIds[0]] || "";
    if (/windows|linux|macos|pc|steam|microsoft windows/i.test(firstPlat)) platform = "PC";
    else if (/playstation 5|ps5/i.test(firstPlat)) platform = "PlayStation 5";
    else if (/nintendo switch/i.test(firstPlat)) platform = "Nintendo Switch";
    else if (/xbox series/i.test(firstPlat)) platform = "Xbox Series X";
  }

  return {
    description:best.description||"",creator:author,
    title: entity.labels?.ru?.value || entity.labels?.en?.value || best.label || "",
    genre,
    year,
    author,
    platform
  };
}

function findLocalSteamEntry(query) {
  const norm = String(query || "").trim().toLowerCase();
  if (!norm || typeof STEAM_CATALOG === "undefined") return null;
  return STEAM_CATALOG.find((entry) => {
    const lower = entry.name.toLowerCase();
    return lower === norm || entry.aliases.some((a) => a === norm);
  }) || (norm.length >= 3 ? STEAM_CATALOG.find((entry) => {
    const lower = entry.name.toLowerCase();
    return lower.includes(norm) || entry.aliases.some((a) => a.includes(norm) || (a.length >= 3 && norm.includes(a)));
  }) : null);
}

async function handleFillMetadataByTitle(type) {
  const map = {
    game: { section: "games", btnId: "fillGameMetaBtn", titleInput: dom.gameTitleInput, statusEl: dom.coverSearchStatus },
    movie: { section: "movies", btnId: "fillMovieMetaBtn", titleInput: dom.movieTitleInput, statusEl: dom.posterSearchStatus },
    music: { section: "music", btnId: "fillMusicMetaBtn", titleInput: dom.musicTitleInput, statusEl: dom.musicCoverSearchStatus },
    book: { section: "books", btnId: "fillBookMetaBtn", titleInput: dom.bookTitleInput, statusEl: dom.bookCoverSearchStatus }
  };
  const cfg = map[type];
  if (!cfg || !cfg.titleInput) return;

  const query = cfg.titleInput.value.trim();
  if (!query) {
    if (cfg.statusEl) cfg.statusEl.textContent = "Сначала введи название.";
    cfg.titleInput.focus();
    return;
  }

  const btn = byId(cfg.btnId);
  const origLabel = btn ? btn.textContent : "Заполнить по названию";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Ищу...";
  }
  if (cfg.statusEl) cfg.statusEl.textContent = "Собираем данные по названию...";

  try {
    const merged = {};
    const apply = (obj) => {
      if (!obj || typeof obj !== "object") return;
      for (const [k, v] of Object.entries(obj)) {
        if (v && !merged[k]) merged[k] = v;
      }
    };

    if (type === "game") {
      const local = findLocalSteamEntry(query);
      if (local) {
        apply({
          title: local.name,
          platform: "PC",
          genre: local.genre || "",
          universe: local.universe || "",
          link: local.appId ? `https://store.steampowered.com/app/${local.appId}/` : ""
        });
      }
      const [wiki, shark, rawg] = await Promise.all([
        fetchWikidataMetadata(local ? local.name : query, "games"),
        fetchJsonWithTimeout(`https://www.cheapshark.com/api/1.0/games?title=${encodeURIComponent(query)}&limit=3`).then((items) => {
          const hit = Array.isArray(items) ? items.find((i) => i.steamAppID) : null;
          return hit ? { platform: "PC", link: `https://store.steampowered.com/app/${hit.steamAppID}/` } : null;
        }),
        settings.rawgKey
          ? fetchJsonWithTimeout(`https://api.rawg.io/api/games?key=${encodeURIComponent(settings.rawgKey)}&search=${encodeURIComponent(query)}&page_size=1`).then((data) => {
              const item = Array.isArray(data?.results) ? data.results[0] : null;
              return item ? {
                title: item.name || "",
                genre: item.genres ? translateGenresToRu(item.genres.map((g) => g.name), "games") : "",
                link: item.slug ? `https://rawg.io/games/${item.slug}` : ""
              } : null;
            })
          : Promise.resolve(null)
      ]);
      apply(wiki);
      apply(rawg);
      apply(shark);
    } else if (type === "movie") {
      const isSeries = modalMovieType === "series";
      const [wiki, itunes, tmdb] = await Promise.all([
        fetchWikidataMetadata(query, "movies"),
        fetchJsonWithTimeout(`https://itunes.apple.com/search?media=${isSeries ? "tvShow" : "movie"}&limit=1&term=${encodeURIComponent(query)}`).then((data) => {
          const item = Array.isArray(data?.results) ? data.results[0] : null;
          return item ? {
            title: item.trackName || item.collectionName || "",
            year: item.releaseDate ? String(item.releaseDate).slice(0, 4) : "",
            genre: item.primaryGenreName ? translateGenresToRu(item.primaryGenreName, "movies") : "",
            link: item.trackViewUrl || item.collectionViewUrl || ""
          } : null;
        }),
        settings.tmdbKey
          ? fetchJsonWithTimeout(`https://api.themoviedb.org/3/search/${isSeries ? "tv" : "movie"}?api_key=${encodeURIComponent(settings.tmdbKey)}&language=ru-RU&query=${encodeURIComponent(query)}`).then((data) => {
              const item = Array.isArray(data?.results) ? data.results[0] : null;
              return item ? {
                title: item.title || item.name || "",
                year: (item.release_date || item.first_air_date)?.slice(0, 4) || "",
                genre: Array.isArray(item.genre_ids) ? translateGenresToRu(item.genre_ids, "movies") : "",
                link: `https://www.themoviedb.org/${isSeries ? "tv/" : "movie/"}${item.id}`
              } : null;
            })
          : Promise.resolve(null)
      ]);
      apply(wiki);
      apply(tmdb);
      apply(itunes);
    } else if (type === "music") {
      const [wiki, itunes] = await Promise.all([
        fetchWikidataMetadata(query, "music"),
        fetchJsonWithTimeout(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=album&limit=1`).then((data) => {
          const item = Array.isArray(data?.results) ? data.results[0] : null;
          return item ? {
            title: item.artistName || "",
            year: item.releaseDate ? String(item.releaseDate).slice(0, 4) : "",
            genre: item.primaryGenreName ? translateGenresToRu(item.primaryGenreName, "music") : "",
            link: item.collectionViewUrl || item.artistViewUrl || ""
          } : null;
        })
      ]);
      apply(itunes);
      apply(wiki);
    } else if (type === "book") {
      const authorHint = dom.bookAuthorInput?.value.trim() || "";
      const fullQuery = authorHint ? `${query} ${authorHint}` : query;
      const [gBooks, wiki, openLib] = await Promise.all([
        fetchJsonWithTimeout(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(fullQuery)}&maxResults=3`).then((data) => {
          const item = Array.isArray(data?.items) ? data.items[0] : null;
          const v = item?.volumeInfo;
          return v ? {
            title: v.title || "",
            author: Array.isArray(v.authors) ? v.authors.join(", ") : "",
            year: v.publishedDate ? String(v.publishedDate).slice(0, 4) : "",
            pages: Number(v.pageCount) > 0 ? Number(v.pageCount) : 0,
            genre: Array.isArray(v.categories) ? translateGenresToRu(v.categories, "books") : "",
            link: v.infoLink || ""
          } : null;
        }),
        fetchWikidataMetadata(query, "books"),
        fetchJsonWithTimeout(`https://openlibrary.org/search.json?q=${encodeURIComponent(fullQuery)}&limit=1`).then((data) => {
          const doc = Array.isArray(data?.docs) ? data.docs[0] : null;
          return doc ? {
            title: doc.title || "",
            author: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 2).join(", ") : "",
            year: doc.first_publish_year ? String(doc.first_publish_year) : "",
            pages: Number(doc.number_of_pages_median) > 0 ? Number(doc.number_of_pages_median) : 0,
            genre: Array.isArray(doc.subject) ? translateGenresToRu(doc.subject.slice(0, 4), "books") : "",
            link: doc.key ? `https://openlibrary.org${doc.key}` : ""
          } : null;
        })
      ]);
      apply(wiki);
      apply(gBooks);
      apply(openLib);
    }

    if(cfg.titleInput.value.trim()!==query)return;
    const filledLabels = [];
    const setVal = (inputEl, val, label) => {
      if (!val || !inputEl || inputEl.value.trim()) return;
      inputEl.value = String(val);
      filledLabels.push(label);
    };

    setVal(byId(type+"description"),merged.description,"описание");
    setVal(byId(type+"creator"),merged.creator,"автор");
    if (type === "game") {
      setVal(byId("gamemediaYear"),merged.year,"год");
      setVal(dom.gameTitleInput, merged.title, "название");
      setVal(dom.gamePlatformInput, merged.platform, "платформа");
      setVal(dom.gameGenreInput, merged.genre, "жанр");

      setVal(dom.gameLinkInput, merged.link, "ссылка");
      renderQuickGenreChips("games");
      renderUniverseChips("game");
    } else if (type === "movie") {
      setVal(dom.movieTitleInput, merged.title, "название");
      setVal(dom.movieYearInput, merged.year, "год");
      setVal(dom.movieGenreInput, merged.genre, "жанр");
      setVal(dom.movieLinkInput, merged.link, "ссылка");
      renderQuickGenreChips("movies");
      renderUniverseChips("movie");
    } else if (type === "music") {
      setVal(dom.musicTitleInput, merged.title, "название");
      setVal(dom.musicEraInput, merged.year, "год");
      setVal(dom.musicGenreInput, merged.genre, "жанр");
      setVal(dom.musicLinkInput, merged.link, "ссылка");
      renderQuickGenreChips("music");
      renderUniverseChips("music");
    } else if (type === "book") {
      setVal(dom.bookTitleInput, merged.title, "название");
      setVal(dom.bookAuthorInput, merged.author, "автор");
      setVal(dom.bookYearInput, merged.year, "год");
      setVal(dom.bookTotalPagesInput, merged.pages, "страницы");
      setVal(dom.bookGenreInput, merged.genre, "жанр");
      setVal(dom.bookLinkInput, merged.link, "ссылка");
      renderQuickGenreChips("books");
      renderUniverseChips("book");
    }

    const linksBoxMap = {
      game: dom.coverSearchLinks,
      movie: dom.posterSearchLinks,
      music: dom.musicCoverSearchLinks,
      book: dom.bookCoverSearchLinks
    };
    const linksBox = linksBoxMap[type];
    const missingMeta = !merged.genre || (type === "book" && !merged.author);
    if (linksBox && (filledLabels.length === 0 || missingMeta)) {
      const googleSuffix = type === "game" ? "игра" : type === "movie" ? "фильм" : type === "book" ? "книга" : "музыка";
      renderExternalLinks(linksBox, [
        { label: "Wikidata ↗", url: `https://www.wikidata.org/w/index.php?search=${encodeURIComponent(query)}` },
        { label: "Google ↗", url: `https://www.google.com/search?q=${encodeURIComponent(`${query} ${googleSuffix}`)}` }
      ]);
    }

    if (filledLabels.length) {
      const msg = `Заполнено: ${filledLabels.join(", ")}`;
      if (cfg.statusEl) cfg.statusEl.textContent = msg;
      if (typeof showToast === "function") showToast(msg);
    } else {
      if (cfg.statusEl) cfg.statusEl.textContent = "По этому названию данные не найдены.";
      if (typeof showToast === "function") showToast("По этому названию данные не найдены");
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = origLabel;
    }
  }
}

function noteVersions(prev,text) {
  const history = cleanHistory(prev.history);
  if (!prev.text || prev.text===text || (history.length && Date.now()-Date.parse(history[0].at)<300000)) return history;
  return [{text:prev.text,at:nowIso()},...history].slice(0,5);
}

function insertNoteText(text) {
  byId("explore").close();
  if (noteEditorMode==="preview") setNoteEditorMode("edit");
  const field = dom.notesTextArea;
  field.setRangeText(text,field.selectionStart,field.selectionEnd,"end");
  field.dispatchEvent(new Event("input",{bubbles:true}));
  field.focus();
}

function noteTools() {
  const note = findActiveNoteById(activeNoteId);
  if (!note) return;
  const box = panel("Инструменты заметки");
  noteExtras(box,note);
  box.append(action("Вставить [[ссылку]]",()=>searchEverywhere("",true)),
    action("Спойлер",()=>insertNoteText("||Скрытый текст||")),
    action("Чеклист",()=>insertNoteText("\n- [ ] Задача\n- [ ] Задача\n")),
    action("Впечатления",()=>insertNoteText("\n## Что запомнилось\n\n## Что не понравилось\n\n## Итог\n")));
  box.append(element("h3","История текста"),element("small","До пяти копий с интервалом от пяти минут. Выбери версию, чтобы посмотреть её."));
  cleanHistory(note.history).forEach(h=>box.append(action(new Date(h.at).toLocaleString("ru"),()=>{
    const preview = panel("Ранняя версия");
    preview.append(element("p",h.text,"recordReview"),action("Добавить в конец",()=>{
      dom.notesTextArea.selectionStart = dom.notesTextArea.selectionEnd = dom.notesTextArea.value.length;
      insertNoteText("\n"+h.text);
    }));
  })));
}

function linkPreview() {
  const walker = document.createTreeWalker(dom.notesPreviewContent,NodeFilter.SHOW_TEXT);
  const nodes = [];
  while(walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node=>{
    if(node.parentElement.closest("a,code,pre,button")) return;
    const parts = node.data.split(/(\[\[.+?\]\]|\|\|.+?\|\|)/g);
    if(parts.length<2) return;
    node.replaceWith(...parts.map((part,i)=>{
      if(i%2===0) return part;
      const text = part.slice(2,-2);
      if(part.startsWith("||")) return action("Спойлер",e=>e.target.textContent=text);
      return action(text,()=>searchEverywhere(text));
    }));
  });
}

function spinChoice(pool,pick) {
  if(pool.length<2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const wheel = element("div","","wheel");
  const names = element("div","","wheelName");
  names.textContent = pool[0].title;
  let step = 0;
  const timer = setInterval(()=>{
    names.textContent = pool[++step%pool.length].title;
    if (step>=10 || !names.isConnected) {
      clearInterval(timer);
      names.remove();
      wheel.remove();
    }
  },90);
  const size = 360/pool.length;
  wheel.style.background = "repeating-conic-gradient(#9685ea 0deg "+size*.5+"deg,#59bcb1 "+size*.5+"deg "+size+"deg)";
  const angle = 1080-(pool.indexOf(pick)+.5)*size;
  wheel.animate([{transform:"rotate(0deg)"},{transform:"rotate("+angle+"deg)"}],{duration:950,easing:"ease-out",fill:"forwards"});
  dom.randomModalBody.prepend(wheel,names);
  dom.randomModalBody.lastElementChild.animate([{opacity:0},{opacity:1}],{delay:700,duration:230,fill:"backwards"});
}

function initExplore() {
  byId("overviewBtn").onclick = overview;
  byId("globalFind").onclick = ()=>searchEverywhere();
  byId("dismissExplore").onclick = ()=>byId("explore").close();
  byId("showCopies").onclick = listSnapshots;
  byId("noteFolderFilter").onchange = renderNotesList;
  byId("noteTools").onclick = noteTools;
  byId("addSeason").onclick = ()=>editSeasons([...readSeasons(),{}]);
  document.addEventListener("keydown",e=>{
    if (byId("explore").open && (["Escape","Tab","/"].includes(e.key)||e.ctrlKey||e.metaKey)) e.stopPropagation();
    if (!byId("explore").open && (e.ctrlKey || e.metaKey) && e.code==="KeyK" && !getActiveModalBackdrop()) {
      e.preventDefault();
      closeSidebar();
      searchEverywhere();
    }
  },true);
  document.addEventListener("contextmenu",e=>{
    const row = e.target.closest("[data-item-id]");
    if (!row || e.target.closest("input,select,a")) return;
    const section = currentSection;
    const item = ({games,movies,music,books})[section]?.find(x=>x.id===row.dataset.itemId);
    if (!item) return;
    e.preventDefault();
    const box = panel(item.title);
    box.append(action("Подробнее",()=>showRecord(section,item)),
      action("Изменить",()=>{
        byId("explore").close();
        ({games:openGameModal,movies:openMovieModal,music:openMusicModal,books:openBookModal})[section](item.id);
      }),
      action(item.pinned?"Открепить":"Закрепить",()=>{
        byId("explore").close();
        ({games:updateGameField,movies:updateMovieField,music:updateMusicField,books:updateBookField})[section](item.id,{pinned:!item.pinned});
      }));
  });

}

function cleanPictures(list) {
  return Array.isArray(list) ? list.filter(src=>typeof src==="string" && /^data:image\/(png|jpeg|webp);base64,/.test(src)) : [];
}

function refreshFolders() {
  const filter = byId("noteFolderFilter");
  const previous = filter.value;
  const names = new Set(getActiveNotes().map(n=>n.folder).filter(Boolean));
  filter.replaceChildren(new Option("Все папки",""),...Array.from(names).sort().map(name=>new Option(name,name)));
  if (names.has(previous)) filter.value = previous;
}

function showPictures(note) {
  const box = byId("notePictures");
  box.replaceChildren();
  cleanPictures(note.pictures).forEach((src,index)=>{
    const btn = action("",()=>{
      const body = panel("Скриншот");
      const img = element("img");
      img.src = src;
      img.style.width = "100%";
      body.append(img,action("Убрать из заметки",async()=>{
        const current = findActiveNoteById(note.id);
        const removed=await attachmentId(dataUrlToBlob(src));
        await updateNoteField(note.id,{pictures:current.pictures.filter((_,i)=>i!==index),pictureRefs:(current.pictureRefs||[]).filter(id=>id!==removed)});
        showPictures(findActiveNoteById(note.id));
        byId("explore").close();
      }));
    });
    const thumb = element("img");
    thumb.src = src;
    thumb.alt = "Скриншот "+(index+1);
    thumb.height = 32;
    btn.append(thumb);
    box.append(btn);
  });
}

function noteExtras(box,note) {
  const remind = action(note.remindAt ? "Убрать из капсулы · "+new Date(note.remindAt).toLocaleDateString("ru") : "Капсула времени · показать в обзоре через год",async()=>{
    const date = new Date();
    date.setFullYear(date.getFullYear()+1);
    await updateNoteField(note.id,{remindAt:note.remindAt ? null : date.toISOString()});
    byId("explore").close();
  });
  box.append(remind);
  const folder = element("input");
  folder.placeholder = "Название папки";
  folder.value = note.folder || "";
  const upload = element("input");
  upload.type = "file";
  upload.accept = "image/jpeg,image/png,image/webp";
  upload.onchange = async()=>{
    const file = upload.files[0];
    if (!file) return;
    let src;
    try {src=await blobToDataUrl(await encodeLocalImage(file));}
    catch {return showToast("Не удалось обработать изображение")}
    if(!await savePendingNotes())return;
    if (!cleanPictures([src]).length) return;
    const current = findActiveNoteById(note.id);
    const id=await DriveImages.ref(src);
    if(!current||await updateNoteField(note.id,{pictures:[...(current.pictures || []),src],pictureRefs:[...new Set([...(current.pictureRefs||[]),id].filter(Boolean))]})===false)return;
    showPictures(findActiveNoteById(note.id));
    byId("explore").close();
  };
  box.append(folder,action("Сохранить папку",async()=>{
    await updateNoteField(note.id,{folder:folder.value.trim()});
    refreshFolders();
    byId("noteFolderFilter").value = folder.value.trim();
    renderNotesList();
    byId("explore").close();
  }),element("small","История хранится локально. Для переноса фото доступны JSON и Google Drive."),upload);
}

function browseSnapshot(snapshot) {
  closeSettingsModal();
  const box = panel("Восстановление из копии");
  const field = element("input");
  field.placeholder = "Поиск по названию или тексту";
  const entries = libraryKeys.flatMap(section=>(snapshot[section]||[]).filter(item=>!item.deletedAt).map(item=>({section,item})));
  const results = element("div","","entryList");
  field.oninput = ()=>{
    results.replaceChildren();
    for(const {section,item} of entries) {
      if(section==="diary"){
        if(![item.id,item.title,pageText(item.doc)].join(" ").toLowerCase().includes(field.value.trim().toLowerCase()))continue;
        results.append(action("Дневник · "+dayLabel(item.id),()=>Journal.restore(item)));continue;
      }
      if (![item.title,item.text].join(" ").toLowerCase().includes(field.value.trim().toLowerCase())) continue;
      results.append(action(sectionNames[section]+" · "+(item.title||item.text?.slice(0,50)||"Без названия"),async()=>{
        if(!window.confirm("Восстановить отдельной записью? Текущие данные сохранятся.")) return;
        const list = {games,movies,music,books,notes,finds}[section];
        const copy = {...item,id:generateId(section),updatedAt:nowIso(),deletedAt:null};
        if (!await persistPutItem(section,copy,[copy,...list])) return showToast("Ошибка восстановления");
        list.unshift(copy);
        byId("explore").close();
        renderAll();
        showToast("Копия добавлена");
      }));
    }
    if (!results.childElementCount) results.textContent = "Записей нет";
  };
  box.append(field,results);
  field.oninput();
  field.focus();
}
