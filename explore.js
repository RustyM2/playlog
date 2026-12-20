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
  if (section !== "notes") button.append(createSafeCoverImg(resolveCoverDisplaySrc(item), item.title));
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

function showRecord(section,item) {
  if (section === "notes") {
    byId("explore").close();
    setCurrentSection("notes");
    selectNote(item.id);
    return;
  }
  const box = panel(item.title);
  const head = element("div","","recordHead");
  const info = element("div");
  const status = (section === "movies" ? MOVIE_STATUS_META : STATUS_META)[item.status]?.label;
  info.append(element("small",[item.category || sectionNames[section], item.releaseYear, item.era, item.platform].filter(Boolean).join(" · ")),
    element("h3",[isSessionGame(item) ? "Сессионная" : status,item.rating && item.rating+"/10",item.hours && item.hours+"\u00a0ч",item.platinum && "Платина"].filter(Boolean).join(" · ")),
    element("p",item.genre || ""));
  info.append(action("Изменить",() => {
    byId("explore").close();
    ({games:openGameModal,movies:openMovieModal,music:openMusicModal})[section](item.id);
  },"btn btn-primary"));
  if (isSafeExternalUrl(item.link || "")) info.append(action("Открыть ↗",()=>window.open(item.link,"_blank","noopener")));
  head.append(createSafeCoverImg(resolveCoverDisplaySrc(item),item.title),info);
  box.append(head);
  if (item.review) box.append(element("p",item.review,"recordReview"));
  if (item.mediaType === "series") {
    box.append(element("h3",formatSeriesProgress(item)));
    item.seasons?.forEach((s,i)=>box.append(element("div",(s.done?"✓ ":"○ ")+"Сезон "+(i+1)+(s.rating?" · "+s.rating+"/10":""))));
  }
  const all = allEntries();
  if (item.universe) box.append(action("Вселенная · "+item.universe,()=>searchEverywhere(item.universe)));
  if (item.universe) group(box,item.universe,all.filter(e=>e.item.universe===item.universe && e.item!==item));
  group(box,"Связанные заметки",all.filter(e=>e.item.text?.includes("[["+item.title+"]]")));
  box.append(action("+ Заметка",async ()=>{
    byId("explore").close();
    setCurrentSection("notes");
    await createNewNoteAndEdit();
    insertNoteText("[["+item.title+"]]\n");
  }));
}

function overview() {
  closeSidebar();
  const box = panel("Обзор");
  const all = allEntries().sort((a,b)=>toTimestampMs(b.item.updatedAt)-toTimestampMs(a.item.updatedAt));
  const tiles = element("div","","overviewTiles");
  for (const key of libraryKeys) {
    const count = all.filter(e=>e.section===key).length;
    const tile = action(sectionNames[key],()=>{ byId("explore").close(); setCurrentSection(key); },"entryLink");
    tile.prepend(element("strong",count));
    tiles.append(tile);
  }
  box.append(tiles);
  const finished = all.filter(e=>e.item.status==="completed").length;
  const awards = [1,10,25,50,100,250,500,1000].filter(n=>n<=finished);
  box.append(element("small",awards.length ? "🏆 Завершено "+finished+" · Взята отметка "+awards.at(-1) : "Первое достижение откроется после прохождения или просмотра"));
  const map = element("div","","activityMap");
  const days = new Map();
  for (const {item} of all) {
    const key = getLocalIsoDate(new Date(item.updatedAt));
    days.set(key,(days.get(key)||0)+1);
  }
  for (let i=83;i>=0;i--) {
    const date = new Date();
    date.setDate(date.getDate()-i);
    const day = getLocalIsoDate(date);
    const cell = element("span");
    const count = days.get(day)||0;
    cell.title = formatDateRu(day)+" · "+count;
    if (count) cell.style.background = "rgba(129,112,245,"+Math.min(1,.32+count*.15)+")";
    map.append(cell);
  }
  box.append(element("h3","Последние изменения · 12 недель"),map,element("small","Каждая запись учитывается по дню последней правки."));
  group(box,"Пора открыть капсулу",all.filter(e=>e.item.remindAt && Date.parse(e.item.remindAt)<=Date.now()));
  group(box,"Сейчас в процессе",all.filter(e=>!isSessionGame(e.item) && ["watching","playing"].includes(e.item.status)));
  group(box,"Жду выхода",all.filter(e=>e.item.status==="waiting"));
  group(box,"Недавно изменено",all.slice(0,6));
  const worlds = new Set(all.map(e=>e.item.universe).filter(Boolean));
  if (worlds.size) box.append(element("h3","Вселенные"));
  worlds.forEach(name=>box.append(action(name,()=>searchEverywhere(name))));
}

function fillWorld(type,item) {
  byId(type+"Universe").value = item?.universe || "";
  const worlds = new Set(allEntries().map(e=>e.item.universe).filter(Boolean));
  byId("worldNames").replaceChildren(...Array.from(worlds,name=>new Option(name,name)));
  byId(type+"Suggestion")?.remove();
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
  const nav = byId("overviewBtn");
  const compact = action("Компактные карточки",()=>{
    settings.compact = !settings.compact;
    saveSettings(settings);
    apply();
  },"sidebar-action-btn");
  const posters = action("Постеры в кино",()=>{
    settings.posters = !settings.posters;
    saveSettings(settings);
    apply();
  },"sidebar-action-btn");
  function apply(){
    document.body.classList.toggle("compact",!!settings.compact);
    document.body.classList.toggle("posters",!!settings.posters);
    compact.textContent = (settings.compact?"✓ ":"")+"Компактные карточки";
    posters.textContent = (settings.posters?"✓ ":"")+"Постеры в кино";
  }
  nav.parentElement.append(compact,posters);
  apply();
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
