const byId = id => document.getElementById(id);
const sectionNames = {games:"Игры", movies:"Кино", music:"Музыка", notes:"Заметки"};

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
  return Object.entries({games,movies,music,notes}).flatMap(([section,list]) =>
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
  if (section !== "notes") button.append(createSafeCoverImg(resolveCoverDisplaySrc(item), item.title, "", section));
  const name = element("span",item.title || "Без названия");
  const status = (section === "movies" ? MOVIE_STATUS_META : STATUS_META)[item.status]?.label;
  name.append(element("small", [sectionNames[section],item.category,item.releaseYear,item.platform,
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
  field.oninput = () => {
    results.replaceChildren();
    const terms = field.value.trim().toLowerCase().split(/\s+/);
    const queryText = field.value.trim().toLowerCase();
    const exact = entry => entry.item.title?.toLowerCase() === queryText;
    for (const entry of [...entries].sort((a,b)=>Number(exact(b))-Number(exact(a)))) {
      const x = entry.item;
      const hay = [x.title,x.genre,x.review,x.text,x.tag,x.universe,x.platform,x.releaseYear,x.category,x.era].join(" ").toLowerCase();
      if (terms.every(t => hay.includes(t)) && (!insert || x.title)) {
        results.append(entryButton(entry, insert ? () => insertNoteText("[["+x.title+"]]") : null));
      }
    }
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
  const covers = entries
    .filter((e) => e.section !== "notes")
    .map((e) => ({ src: resolveCoverDisplaySrc(e.item), title: e.item.title, section: e.section }))
    .slice(0, 3);
  return { entries, trackable, completed, avg, gamesCount, moviesCount, musicCount, covers };
}

function formatFranchiseCounts(stats) {
  const parts = [];
  if (stats.gamesCount) parts.push(`${stats.gamesCount} игр.`);
  if (stats.moviesCount) parts.push(`${stats.moviesCount} кино`);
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
      const targetSec = currentSection === "notes" ? "games" : currentSection;
      if (targetSec !== currentSection) setCurrentSection(targetSec);
      openActiveAddModal(null);
      const map = { games: "gameUniverse", movies: "movieUniverse", music: "musicUniverse" };
      const input = byId(map[targetSec]);
      if (input) {
        input.value = cleanName;
        renderUniverseChips(targetSec === "games" ? "game" : targetSec === "movies" ? "movie" : "music");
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
  if (typeof currentUniverse === "string" && currentUniverse === oldName) {
    currentUniverse = newName;
  }
  renderAll();
}

function showRecord(section, item) {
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
  const inner = element("div", "", "record-hero-inner");
  const coverClass = section === "movies" ? "record-hero-cover is-poster" : section === "music" ? "record-hero-cover is-square" : "record-hero-cover";
  inner.append(createSafeCoverImg(coverSrc, item.title, coverClass, section));

  const info = element("div", "", "record-hero-info");
  const status = (section === "movies" ? MOVIE_STATUS_META : STATUS_META)[item.status]?.label;
  const badges = element("div", "", "record-badges");
  const pushBadge = (text, cls = "") => {
    if (!text) return;
    badges.append(element("span", text, `record-badge${cls ? ` ${cls}` : ""}`));
  };
  pushBadge(isSessionGame(item) ? "Сессионная" : status, "is-accent");
  pushBadge(item.category || sectionNames[section]);
  if (item.releaseYear) pushBadge(String(item.releaseYear));
  if (item.era) pushBadge(item.era);
  if (item.platform) pushBadge(item.platform);
  if (item.hours) pushBadge(`${item.hours} ч`);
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
    ({ games: openGameModal, movies: openMovieModal, music: openMusicModal })[section](item.id);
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

  if (item.review) box.append(element("p", item.review, "recordReview"));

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
    const count = all.filter((e) => e.section === key).length;
    const tile = action(sectionNames[key], () => { byId("explore").close(); setCurrentSection(key); }, "entryLink");
    tile.prepend(element("strong", count));
    tiles.append(tile);
  }
  box.append(tiles);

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
        stats.covers.forEach((c) => collage.append(createSafeCoverImg(c.src, c.title, "", c.section)));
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
  group(box, "Сейчас в процессе", all.filter((e) => !isSessionGame(e.item) && ["watching", "playing"].includes(e.item.status)));
  group(box, "Жду выхода", all.filter((e) => e.item.status === "waiting"));
  group(box, "Недавно изменено", all.slice(0, 6));
}

function renderUniverseChips(type) {
  const input = byId(`${type}Universe`);
  const box = byId(`${type}UniverseChips`);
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
  byId(`${type}Suggestion`)?.remove();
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

function suggestInfo(type,{label,url,info={}}) {
  byId(type+"Suggestion")?.remove();
  const steam = url.match(/apps\/(\d+)\//);
  const values = {Title:info.artist || label, Genre:info.genre, Year:info.year,
    Link:info.link || (steam && "https://store.steampowered.com/app/"+steam[1]+"/")};
  const btn = action("Заполнить по обложке · "+values.Title,()=>{
    for (const [key,value] of Object.entries(values)) {
      const input = dom[type+key+"Input"];
      if (value && input && (!input.value || key==="Title")) input.value = value;
    }
    btn.remove();
    dom[type+"TitleInput"].scrollIntoView({block:"nearest"});
  });
  btn.id = type+"Suggestion";
  ({game:dom.coverResults,movie:dom.posterResults,music:dom.musicCoverResults})[type].after(btn);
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
    if (byId("explore").open && (e.key==="Escape" || e.key==="Tab" || e.key==="/")) e.stopPropagation();
    if ((e.ctrlKey || e.metaKey) && e.code==="KeyK" && !getActiveModalBackdrop()) {
      e.preventDefault();
      closeSidebar();
      searchEverywhere();
    }
  },true);
  document.addEventListener("contextmenu",e=>{
    const row = e.target.closest("[data-item-id]");
    if (!row || e.target.closest("input,select,a")) return;
    const section = currentSection;
    const item = ({games,movies,music})[section]?.find(x=>x.id===row.dataset.itemId);
    if (!item) return;
    e.preventDefault();
    const box = panel(item.title);
    box.append(action("Подробнее",()=>showRecord(section,item)),
      action("Изменить",()=>{
        byId("explore").close();
        ({games:openGameModal,movies:openMovieModal,music:openMusicModal})[section](item.id);
      }),
      action(item.pinned?"Открепить":"Закрепить",()=>{
        byId("explore").close();
        ({games:updateGameField,movies:updateMovieField,music:updateMusicField})[section](item.id,{pinned:!item.pinned});
      }));
  });
  const compactBtn = byId("compactToggleBtn");
  const postersBtn = byId("postersToggleBtn");
  function applyViewToggles() {
    document.body.classList.toggle("compact", Boolean(settings.compact));
    document.body.classList.toggle("posters", Boolean(settings.posters));
    if (compactBtn) compactBtn.setAttribute("aria-checked", String(Boolean(settings.compact)));
    if (postersBtn) postersBtn.setAttribute("aria-checked", String(Boolean(settings.posters)));
  }
  if (compactBtn) {
    compactBtn.onclick = () => {
      settings.compact = !settings.compact;
      saveSettings(settings);
      applyViewToggles();
    };
  }
  if (postersBtn) {
    postersBtn.onclick = () => {
      settings.posters = !settings.posters;
      saveSettings(settings);
      applyViewToggles();
    };
  }
  applyViewToggles();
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
        await updateNoteField(note.id,{pictures:current.pictures.filter((_,i)=>i!==index)});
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
    const src = await blobToDataUrl(file);
    if (!cleanPictures([src]).length) return;
    const current = findActiveNoteById(note.id);
    await updateNoteField(note.id,{pictures:[...(current.pictures || []),src]});
    showPictures(findActiveNoteById(note.id));
    byId("explore").close();
  };
  box.append(folder,action("Сохранить папку",async()=>{
    await updateNoteField(note.id,{folder:folder.value.trim()});
    refreshFolders();
    byId("noteFolderFilter").value = folder.value.trim();
    renderNotesList();
    byId("explore").close();
  }),element("small","Скриншоты и история остаются на устройстве и в JSON-копиях."),upload);
}

function browseSnapshot(snapshot) {
  closeSettingsModal();
  const box = panel("Восстановление из копии");
  const field = element("input");
  field.placeholder = "Поиск по названию или тексту";
  const entries = libraryKeys.flatMap(section=>snapshot[section].filter(item=>!item.deletedAt).map(item=>({section,item})));
  const results = element("div","","entryList");
  field.oninput = ()=>{
    results.replaceChildren();
    for(const {section,item} of entries) {
      if (![item.title,item.text].join(" ").toLowerCase().includes(field.value.trim().toLowerCase())) continue;
      results.append(action(sectionNames[section]+" · "+(item.title||item.text?.slice(0,50)||"Без названия"),async()=>{
        if(!window.confirm("Восстановить отдельной записью? Текущие данные сохранятся.")) return;
        const list = {games,movies,music,notes}[section];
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
