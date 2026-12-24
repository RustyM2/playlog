const libraryKeys = ["games", "movies", "music", "books", "notes"];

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

async function commitCloudLibrary(db, api, uid, payload) {
  const refs = [...libraryKeys, "meta"].map(key => api.doc(db, "users", uid, "data", key));
  await api.runTransaction(db, async tx => {
    const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
    const normalizers = [normalizeGameRecord, normalizeMovieRecord, normalizeMusicRecord, normalizeBookRecord, normalizeNoteRecord];
    normalizers.forEach((normalize, i) => {
      const items = mergeRecords(payload[libraryKeys[i]], snapshots[i].data()?.items, normalize);
      tx.set(refs[i], sanitizeForFirestore({items: libraryKeys[i]==="notes" ? items.map(cloudNote) : stripLocalCoversForCloud(items)}));
    });
    tx.set(refs[libraryKeys.length], sanitizeForFirestore({
      version: payload.version, updatedAt: payload.updatedAt, musicFolders: payload.musicFolders
    }));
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
    const data = {games, movies, music, books, notes};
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
    const snapshot = {id: nowIso(), label, daily, day: getLocalIsoDate(), games, movies, music, books, notes, musicFolders: getMusicFolders()};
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
      const data = {version: 6, musicFolders: s.musicFolders};
      for (const key of libraryKeys) data[key] = await serializeListForStorage(s[key] || []);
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
    if (!("text" in item) && keys.has(key)) continue;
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

async function saveFormRecord(section, payload, list) {
  const index = list.findIndex(item => item.id === payload.id);
  if (index < 0) {
    const duplicate = list.find(item => !item.deletedAt && item.title.trim().toLowerCase() === payload.title.trim().toLowerCase());
    if (duplicate && !window.confirm("«"+duplicate.title+"» уже есть в коллекции. Добавить ещё одну запись?")) return false;
  }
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
