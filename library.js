const libraryKeys = ["games", "movies", "music", "books", "notes", "finds", "diary"];

function purgeRecord(item, time = nowIso()) {
  return {id: item.id, purged: true, deletedAt: time, updatedAt: time};
}

function recordKey(item) {
  return JSON.stringify([item.title.trim().toLowerCase(), item.gameType, item.mediaType,
    item.releaseYear, item.platform, item.era, item.folderId, item.link || ""]);
}

function cleanSeasons(list) {
  return Array.isArray(list) ? list.slice(0,99).map(s => ({
    done: Boolean(s?.done), rating: normalizeRating(s?.rating)
  })) : [];
}

function cleanHistory(list) {
  return Array.isArray(list) ? list.filter(h => typeof h?.text === "string")
    .slice(0,5).map(({text, at}) => ({text, at: toIsoTimestamp(at, nowIso())})) : [];
}

// Legacy documents are the first page. Always read all pages before writing.
function cloudPages(items,limit=720000){
  const pages=[[]];
  let bytes=0;
  for(const item of items){
    const size=new Blob([JSON.stringify(item)]).size+32;
    if(size>limit)throw Error("Запись слишком велика для облака. Сохрани JSON.");
    if(bytes+size>limit){pages.push([]);bytes=0}
    pages.at(-1).push(item);bytes+=size;
  }
  if(pages.length>100)throw Error("Раздел слишком большой для облака");
  return pages;
}
async function readCloudLibrary(tx,ref){
  const snaps=await Promise.all([...libraryKeys,"meta","pagination"].map(key=>tx.get(ref(key))));
  // A legacy client can rewrite the head without its page count.
  const pagination=snaps.pop().data() || {};
  const meta=snaps.pop().data(), data={};
  await Promise.all(libraryKeys.map(async(key,i)=>{
    const head=snaps[i].data(), count=head?.pages??pagination[key]??1;
    if(!head && count>1) throw Error("Отсутствует начало раздела в облаке");
    if(!Number.isInteger(count)||count<1||count>100)throw Error("Повреждён индекс облака");
    const rest=await Promise.all(Array.from({length:count-1},(_,n)=>tx.get(ref(key+"-"+(n+1)))));
    const parts=[head||{items:[]},...rest.map(s=>s.data())];
    if(parts.some(p=>!Array.isArray(p?.items)))throw Error("Неполная копия в облаке");
    const items=parts.flatMap(p=>p.items);
    if(items.some(x=>!x?.id)) throw Error("В облачной записи нет идентификатора");
    data[key]={items:key==="diary"?unpackDiary(items):items,count,present:!!head,parts};
  }));
  return {data,meta,pagination};
}
async function commitCloudLibrary(db,api,uid,payload){
  const ref=key=>api.doc(db,"users",uid,"data",key);
  await api.runTransaction(db,async tx=>{
    const {data,meta,pagination}=await readCloudLibrary(tx,ref);
    const index={};
    const normalizers=[normalizeGameRecord,normalizeMovieRecord,normalizeMusicRecord,normalizeBookRecord,normalizeNoteRecord,normalizeFind];
    libraryKeys.forEach((key,i)=>{
      const items=key==="diary"?packDiary(mergeDiary(payload.diary,data.diary.items)):mergeRecords(payload[key],data[key].items,normalizers[i]);
      const safe=sanitizeForFirestore(key==="notes"?items.map(cloudNote):stripLocalCoversForCloud(items));
      const pages=cloudPages(safe);
      if (pages.length>1) index[key]=pages.length;
      pages.forEach((rows,n)=>{
        const page=n ? {items:rows} : {items:rows,pages:pages.length};
        const old=data[key].parts[n];
        if (data[key].present && old && old.pages===page.pages &&
            JSON.stringify(old.items)===JSON.stringify(rows)) return;
        tx.set(ref(n?key+"-"+n:key),page);
      });
      for(let n=pages.length;n<data[key].count;n++)tx.delete(ref(key+"-"+n));
    });
    if (JSON.stringify(index)!==JSON.stringify(pagination)) tx.set(ref("pagination"),index);
    tx.set(ref("meta"),sanitizeForFirestore({version:payload.version,updatedAt:payload.updatedAt,
      musicFolders:mergeMusicFolders(payload.musicFolders,meta?.musicFolders)}));
  });
}

function writeTransaction(keys, write) {
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(keys, "readwrite");
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
    try { write(tx); } catch (e) { tx.abort(); reject(e); }
  });
}

async function persistLibrary(skipCloud = false) {
  try {
    const data = {games, movies, music, books, notes, finds, diary};
    await writeTransaction(libraryKeys, tx => {
      for (const key of libraryKeys) {
        const store = tx.objectStore(key);
        store.clear();
        data[key].forEach(item => store.put(item));
      }
    });
    if (!skipCloud) scheduleCloudPush();
    return true;
  } catch (e) {
    console.error(e);
    showToast("Не удалось записать коллекцию. Проверь свободное место");
    return false;
  }
}

async function saveSnapshot(label, daily = false) {
  try {
    if (daily && getLsFlag("lastAutoSnapshot") === getLocalIsoDate()) return true;
    const list = await new Promise((resolve,reject)=>{
      const req = dbInstance.transaction("snapshots").objectStore("snapshots").openCursor();
      const summaries = [];
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return resolve(summaries);
        const {id,day,daily} = cursor.value;
        summaries.push({id,day,daily});
        cursor.continue();
      };
    });
    const group = list.filter(s => s.daily === daily).sort((a,b) => b.id.localeCompare(a.id));
    if (daily && group[0]?.day === getLocalIsoDate()) return true;
    const snapshot = {id: nowIso(), label, daily, day: getLocalIsoDate(), games, movies, music, books, notes, finds, diary, musicFolders: getMusicFolders(true)};
    await writeTransaction(["snapshots"], tx => {
      const store = tx.objectStore("snapshots");
      store.put(snapshot);
      group.slice(2).forEach(s => store.delete(s.id));
    });
    if (daily) setLsFlag("lastAutoSnapshot",getLocalIsoDate());
    return true;
  } catch (e) {
    console.error(e);
    showToast(daily ? "Не удалось создать автокопию" : "Импорт остановлен. Не удалось сохранить копию");
    return false;
  }
}

async function listSnapshots() {
  if (!usingIndexedDB) return showToast("База недоступна");
  const box = document.getElementById("snapshots");
  box.replaceChildren();
  const list = await idbGetAll(dbInstance, "snapshots");
  if (!list.length) box.textContent = "Пока нет копий";
  for (const s of list.reverse()) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-secondary";
    btn.textContent = "↓ " + s.label + " · " + new Date(s.id).toLocaleString("ru");
    btn.onclick = async () => {
      const data = {version: 8, musicFolders: s.musicFolders};
      for (const key of libraryKeys) if (Array.isArray(s[key])) data[key] = await serializeListForStorage(s[key] || []);
      data.attachments=await exportAttachments(s.diary);
      downloadFile(JSON.stringify(data), "PlayLog-" + s.day + ".json", "application/json");
    };
    box.append(btn,action("Найти запись для восстановления",()=>browseSnapshot(s)));
  }
}

function replacementRecords(old, incoming) {
  const ids = new Set(incoming.map(item => item.id));
  const now = nowIso();
  return [...incoming.map(item => ({...item, updatedAt:now})),
    ...old.filter(item => !ids.has(item.id)).map(item => item.purged ? item : purgeRecord(item, now))];
}

async function replaceSection(section, incoming) {
  if (!await saveSnapshot("Перед заменой раздела")) return false;
  const next = replacementRecords({games,movies,music,books,notes}[section], incoming);
  if (!await persistAllItems(section,next)) {
    showToast("Изменения не сохранены");
    return false;
  }
  if (section==="games") games=next;
  if (section==="movies") movies=next;
  if (section==="music") music=next;
  if (section==="books") books=next;
  if (section==="notes") {
    notes=next;
    activeNoteId=null;
    noteMobileEditorOpen=false;
  }
  return true;
}

function combineSection(list, additions) {
  const ids = new Set(list.map(i=>i.id));
  const keys = new Set(list.filter(i=>!i.deletedAt && i.title).map(recordKey));
  const result = [...list];
  for (const item of additions) {
    if (item.deletedAt || ids.has(item.id)) continue;
    const key = recordKey(item);
    if (!item.kind && !("text" in item) && keys.has(key)) continue;
    result.push(item);
    keys.add(key);
    ids.add(item.id);
  }
  return result;
}

function cloudNote(item) {
  const data = normalizeNoteRecord(item);
  delete data.pictures;
  delete data.history;
  return data;
}

async function persistRecordChange(section, list, index, item) {
  const previous = list[index];
  if (previous?.purged || previous?.id !== item.id) return false;
  list[index] = item;
  if (await persistPutItem(section, item, list)) return true;
  if (list[index] === item) list[index] = previous;
  showToast("Не удалось сохранить изменение. Проверь свободное место.");
  return false;
}

async function saveFormRecord(section, payload, list) {
  const index = list.findIndex(item => item.id === payload.id);
  if (index < 0) {
    const duplicate = list.find(item => !item.deletedAt && item.title.trim().toLowerCase() === payload.title.trim().toLowerCase());
    if (duplicate && !window.confirm("«"+duplicate.title+"» уже есть в коллекции. Добавить ещё одну запись?")) return false;
  }
  await DriveImages.prepare(payload,list[index]);
  recordEvent(list[index],payload);
  const next = [...list];
  if (index < 0) next.unshift(payload);
  else next[index] = payload;
  if (!await persistPutItem(section,payload,next)) {
    showToast("Не удалось сохранить. Проверь свободное место");
    return false;
  }
  const live = {games,movies,music,books}[section];
  const position = live.findIndex(item => item.id === payload.id);
  if (position < 0) live.unshift(payload);
  else live[position] = payload;
  showToast(index < 0 ? "Запись добавлена" : "Изменения сохранены");
  return true;
}
