let dbInstance = null;
let usingIndexedDB = false;
const coverObjectUrlCache = new Map();

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("snapshots")) db.createObjectStore("snapshots", { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(MOVIES_STORE_NAME)) {
        db.createObjectStore(MOVIES_STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(MUSIC_STORE_NAME)) {
        db.createObjectStore(MUSIC_STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(BOOKS_STORE_NAME)) {
        db.createObjectStore(BOOKS_STORE_NAME, { keyPath: "id" });
      }
      for(const name of ["diary","attachments"]) if(!db.objectStoreNames.contains(name)) db.createObjectStore(name,{keyPath:"id"});
      if (!db.objectStoreNames.contains("finds")) db.createObjectStore("finds", {keyPath:"id"});
      if (!db.objectStoreNames.contains(NOTES_STORE_NAME)) {
        db.createObjectStore(NOTES_STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = (e) => {
      const db = e.target.result;
      db.onversionchange = () => {
        db.close();
        if (dbInstance === db) dbInstance = null;
      };
      resolve(db);
    };
    request.onblocked = () => {
      showToast("Закрой другие вкладки PlayLog, чтобы завершить обновление базы.");
    };
    request.onerror = () => {
      console.error("[PlayLog IDB] openDatabase error:", request.error);
      reject(request.error || new Error("IndexedDB open failed"));
    };
  });
}

function idbGetAll(db, storeName) {
  return new Promise((resolve, reject) => {
    if (!db.objectStoreNames.contains(storeName)) {
      reject(new Error(`Object store "${storeName}" not found`));
      return;
    }
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
    req.onerror = () => reject(req.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB read aborted"));
  });
}

function idbPutItem(db, storeName, item) {
  return new Promise((resolve, reject) => {
    if (!db.objectStoreNames.contains(storeName)) {
      reject(new Error(`Object store "${storeName}" not found`));
      return;
    }
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB put aborted"));
  });
}

function idbSaveAll(db, storeName, list) {
  return new Promise((resolve, reject) => {
    if (!db.objectStoreNames.contains(storeName)) {
      reject(new Error(`Object store "${storeName}" not found`));
      return;
    }
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    try {
      store.clear();
      list.forEach(item => store.put(item));
    } catch (error) {
      tx.abort();
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("IndexedDB saveAll aborted"));
  });
}

function readLocalStorageList(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    console.error(`[PlayLog Storage] readLocalStorageList(${key}) error:`, err);
    return null;
  }
}

async function initializeStorage() {
  const legacyGames = readLocalStorageList(STORAGE_KEY);
  const legacyMovies = readLocalStorageList(MOVIES_STORAGE_KEY);
  const legacyMusic = readLocalStorageList(MUSIC_STORAGE_KEY);
  const legacyBooks = readLocalStorageList(BOOKS_STORAGE_KEY);
  const legacyNotes = readLocalStorageList(NOTES_STORAGE_KEY);
  const gamesMigrated = getLsFlag(IDB_MIGRATED_KEY) === "1";
  const moviesSeeded = getLsFlag(MOVIES_SEEDED_KEY) === "1";

  try {
    dbInstance = await openDatabase();
    usingIndexedDB = true;

    for (const key of libraryKeys) {
      const lsKey = getLsKeyForSection(key);
      if (!getLsFlag(lsKey + "_pending")) continue;
      const fallback = readLocalStorageList(lsKey);
      if (!fallback) continue;
      const normalizer = {games: normalizeGameRecord, movies: normalizeMovieRecord, music: normalizeMusicRecord, books: normalizeBookRecord, diary: normalizeDiary, finds: normalizeFind, notes: normalizeNoteRecord}[key];
      const current = await idbGetAll(dbInstance,key);
      await idbSaveAll(dbInstance,key,key==="diary"?mergeDiary(current,fallback):mergeRecords(current,fallback,normalizer));
      setLsFlag(lsKey + "_pending","");
    }
    let loadedGames = [];
    let migratedCount = 0;
    const idbGames = await idbGetAll(dbInstance, STORE_NAME);

    if (idbGames.length > 0) {
      setLsFlag(IDB_MIGRATED_KEY, "1");
      let needsSave = false;
      loadedGames = idbGames.map((item) => {
        const next = normalizeGameRecord(item);
        if (
          (next.cover instanceof Blob && !(item.cover instanceof Blob)) ||
          item.status === "endless" ||
          item.gameType === "endless" ||
          item.type === "endless" ||
          item.gameType === undefined ||
          item.deletedAt === undefined
        ) {
          needsSave = true;
        }
        return next;
      });
      if (needsSave) {
        await idbSaveAll(dbInstance, STORE_NAME, loadedGames);
      }
    } else if (!gamesMigrated && legacyGames && legacyGames.length > 0) {
      loadedGames = legacyGames.map((item) => normalizeGameRecord(item, true));
      await idbSaveAll(dbInstance, STORE_NAME, loadedGames);
      setLsFlag(IDB_MIGRATED_KEY, "1");
      migratedCount = loadedGames.length;
    } else if (!gamesMigrated) {
      loadedGames = cloneList(DEFAULT_GAMES);
      await idbSaveAll(dbInstance, STORE_NAME, loadedGames);
      setLsFlag(IDB_MIGRATED_KEY, "1");
    }

    let loadedMovies = [];
    const idbMovies = await idbGetAll(dbInstance, MOVIES_STORE_NAME);
    if (idbMovies.length > 0) {
      setLsFlag(MOVIES_SEEDED_KEY, "1");
      loadedMovies = idbMovies.map((item) => normalizeMovieRecord(item));
    } else if (!moviesSeeded && legacyMovies && legacyMovies.length > 0) {
      loadedMovies = legacyMovies.map((item) => normalizeMovieRecord(item));
      await idbSaveAll(dbInstance, MOVIES_STORE_NAME, loadedMovies);
      setLsFlag(MOVIES_SEEDED_KEY, "1");
    } else if (!moviesSeeded) {
      loadedMovies = cloneList(DEFAULT_MOVIES);
      await idbSaveAll(dbInstance, MOVIES_STORE_NAME, loadedMovies);
      setLsFlag(MOVIES_SEEDED_KEY, "1");
    }

    let loadedMusic = [];
    const idbMusic = await idbGetAll(dbInstance, MUSIC_STORE_NAME);
    if (idbMusic.length > 0) {
      loadedMusic = idbMusic.map((item) => normalizeMusicRecord(item));
    } else if (!getLsFlag("music_migrated") && legacyMusic && legacyMusic.length > 0) {
      loadedMusic = legacyMusic.map((item) => normalizeMusicRecord(item));
      await idbSaveAll(dbInstance, MUSIC_STORE_NAME, loadedMusic);
    }

    let loadedBooks = [];
    const idbBooks = await idbGetAll(dbInstance, BOOKS_STORE_NAME);
    if (idbBooks.length > 0) {
      loadedBooks = idbBooks.map((item) => normalizeBookRecord(item));
    } else if (!getLsFlag("books_migrated") && legacyBooks && legacyBooks.length > 0) {
      loadedBooks = legacyBooks.map((item) => normalizeBookRecord(item));
      await idbSaveAll(dbInstance, BOOKS_STORE_NAME, loadedBooks);
    }

    let loadedNotes = [];
    const idbNotes = await idbGetAll(dbInstance, NOTES_STORE_NAME);
    if (idbNotes.length > 0) {
      loadedNotes = idbNotes.map((item) => normalizeNoteRecord(item));
    } else if (!getLsFlag("notes_migrated") && legacyNotes && legacyNotes.length > 0) {
      loadedNotes = legacyNotes.map((item) => normalizeNoteRecord(item));
      await idbSaveAll(dbInstance, NOTES_STORE_NAME, loadedNotes);
    }

    setLsFlag("music_migrated", "1");
    setLsFlag("books_migrated", "1");
    setLsFlag("notes_migrated", "1");
    return { games: loadedGames, movies: loadedMovies, music: loadedMusic, books: loadedBooks, diary: (await idbGetAll(dbInstance,"diary")).map(normalizeDiary), finds: (await idbGetAll(dbInstance,"finds")).map(normalizeFind), notes: loadedNotes, migratedCount };
  } catch (err) {
    console.error("[PlayLog IDB] initializeStorage failed, falling back to localStorage:", err);
    usingIndexedDB = false;
    return {
      games: legacyGames ? legacyGames.map((item) => normalizeGameRecord(item)) : cloneList(DEFAULT_GAMES),
      movies: legacyMovies ? legacyMovies.map((item) => normalizeMovieRecord(item)) : cloneList(DEFAULT_MOVIES),
      music: legacyMusic ? legacyMusic.map((item) => normalizeMusicRecord(item)) : [],
      books: legacyBooks ? legacyBooks.map((item) => normalizeBookRecord(item)) : [],
      diary: (readLocalStorageList("playlog_diary_v1")||[]).map(normalizeDiary), finds: (readLocalStorageList("playlog_finds_v1")||[]).map(normalizeFind), notes: legacyNotes ? legacyNotes.map((item) => normalizeNoteRecord(item)) : [],
      migratedCount: 0
    };
  }
}

async function serializeListForStorage(list) {
  const out = [];
  for (const item of list) {
    if (item.cover instanceof Blob) {
      const dataUrl = await blobToDataUrl(item.cover);
      out.push({ ...item, cover: dataUrl });
    } else {
      out.push(item);
    }
  }
  return out;
}

function getStoreNameForSection(section) {
  if (section === "movies") return MOVIES_STORE_NAME;
  if (section === "music") return MUSIC_STORE_NAME;
  if (section === "books") return BOOKS_STORE_NAME;
  if(section==="diary") return "diary";
  if(section==="finds") return "finds";
  if (section === "notes") return NOTES_STORE_NAME;
  return STORE_NAME;
}

function getLsKeyForSection(section) {
  if (section === "movies") return MOVIES_STORAGE_KEY;
  if (section === "music") return MUSIC_STORAGE_KEY;
  if (section === "books") return BOOKS_STORAGE_KEY;
  if(section==="diary") return "playlog_diary_v1";
  if(section==="finds") return "playlog_finds_v1";
  if (section === "notes") return NOTES_STORAGE_KEY;
  return STORAGE_KEY;
}

async function persistPutItem(section, item, allSectionItems, options = {}) {
  const storeName = getStoreNameForSection(section);
  let saved = false;
  if (usingIndexedDB) {
    try {
      if (!dbInstance) dbInstance = await openDatabase();
      await idbPutItem(dbInstance, storeName, item);
      if (section === "movies") setLsFlag(MOVIES_SEEDED_KEY, "1");
      else if (section === "games") setLsFlag(IDB_MIGRATED_KEY, "1");
      saved = true;
    } catch (err) {
      console.error(`[PlayLog IDB] persistPutItem(${section}) failed:`, err);
    }
  }
  if (!usingIndexedDB) {
    saved = await saveListToLocalStorage(getLsKeyForSection(section), allSectionItems);
  }
  if (saved && !options.skipCloudSync && typeof scheduleCloudPush === "function") {
    scheduleCloudPush();
  }
  return saved;
}

async function persistAllItems(section, allSectionItems, options = {}) {
  const storeName = getStoreNameForSection(section);
  let saved = false;
  if (usingIndexedDB) {
    try {
      if (!dbInstance) dbInstance = await openDatabase();
      await idbSaveAll(dbInstance, storeName, allSectionItems);
      setLsFlag(section === "movies" ? MOVIES_SEEDED_KEY : IDB_MIGRATED_KEY, "1");
      saved = true;
    } catch (err) {
      console.error(`[PlayLog IDB] persistAllItems(${section}) failed:`, err);
    }
  }
  if (!usingIndexedDB) {
    saved = await saveListToLocalStorage(getLsKeyForSection(section), allSectionItems);
  }
  if (saved && !options.skipCloudSync && typeof scheduleCloudPush === "function") {
    scheduleCloudPush();
  }
  return saved;
}

async function saveListToLocalStorage(lsKey, list) {
  try {
    const serialized = await serializeListForStorage(list);
    localStorage.setItem(lsKey, JSON.stringify(serialized));
    localStorage.setItem(lsKey + "_pending","1");
    return true;
  } catch (err) {
    console.error(`[PlayLog Storage] saveListToLocalStorage(${lsKey}) failed:`, err);
    return false;
  }
}

function getLsFlag(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setLsFlag(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Игнорируем в приватном режиме
  }
}

function loadSettings() {
  const defaults = {
    viewMode: "grid",
    rawgKey: "",
    tmdbKey: "",
    theme: "dark",
    lastBackupAt: 0,
    lastSection: "games",
    lastMode: "story",
    lastMovieMode: "movie",
    lastSort: "newest",
    musicFolders: []
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const merged = { ...defaults, ...JSON.parse(raw) };
    merged.musicFolders = normalizeMusicFolders(merged.musicFolders);
    return merged;
  } catch {
    return defaults;
  }
}

function normalizeMusicFolders(rawFolders) {
  if (!Array.isArray(rawFolders)) return [];
  const seen = new Set();
  const out = [];
  rawFolders.forEach((f) => {
    if (!f || typeof f !== "object") return;
    const name = String(f.name || "").trim();
    const id = String(f.id || "").trim();
    if (!name || !id || seen.has(id)) return;
    seen.add(id);
    out.push({ id, name, updatedAt:toIsoTimestamp(f.updatedAt), deletedAt:toIsoTimestamp(f.deletedAt) });
  });
  return out;
}

function saveSettings(settingsObj) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settingsObj));
  } catch {
    // Игнорируем в приватном режиме
  }
}

function dataUrlToBlob(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) return null;
  try {
    const parts = dataUrl.split(",");
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => reader.result ? resolve(reader.result) : reject(Error("Не удалось прочитать обложку"));
    reader.onerror = reader.onabort = () => reject(Error("Не удалось прочитать обложку"));
    reader.readAsDataURL(blob);
  });
}

function resolveCoverDisplaySrc(item) {
  if (!item || !item.cover) return "";
  if (item.cover instanceof Blob) {
    let url = coverObjectUrlCache.get(item.id);
    if (!url) {
      url = URL.createObjectURL(item.cover);
      coverObjectUrlCache.set(item.id, url);
    }
    return url;
  }
  return isAllowedCoverSrc(item.cover) ? item.cover : "";
}

function revokeCoverObjectUrl(itemId) {
  const existing = coverObjectUrlCache.get(itemId);
  if (existing) {
    URL.revokeObjectURL(existing);
    coverObjectUrlCache.delete(itemId);
  }
}

function revokeAllCoverObjectUrls() {
  coverObjectUrlCache.forEach((url) => URL.revokeObjectURL(url));
  coverObjectUrlCache.clear();
}

function normalizeRating(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const clamped = Math.min(10, Math.max(0, num));
  return Math.round(clamped * 2) / 2;
}

function formatRating(val) {
  const rounded = normalizeRating(val);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function parseGenres(raw) {
  if (!raw || typeof raw !== "string") return [];
  const seen = new Set();
  const result = [];
  raw.split(",").forEach((part) => {
    const cleaned = part.trim();
    const key = cleaned.toLowerCase();
    if (cleaned && !seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  });
  return result;
}

function normalizeGenreString(raw) {
  return parseGenres(raw).join(", ");
}

function isSafeExternalUrl(url) {
  if (!url || typeof url !== "string") return false;
  try { return /^https?:\/\//i.test(url) && Boolean(new URL(url).hostname); } catch { return false; }
}

function sanitizeCoverUrl(url) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  if (trimmed.startsWith("http://")) {
    return `https://${trimmed.slice(7)}`;
  }
  return isAllowedCoverSrc(trimmed) ? trimmed : "";
}

function isAllowedCoverSrc(url) {
  if (!url || typeof url !== "string") return false;
  return url.startsWith("https://") || url.startsWith("data:image/");
}

function normalizeCoverValue(rawCover) {
  if (rawCover instanceof Blob) {
    return rawCover;
  }
  if (typeof rawCover === "string" && rawCover.startsWith("data:image/")) {
    const convertedBlob = usingIndexedDB ? dataUrlToBlob(rawCover) : null;
    return convertedBlob || rawCover;
  }
  if (typeof rawCover === "string") {
    return sanitizeCoverUrl(rawCover);
  }
  return "";
}

function normalizeCoverPos(rawPos) {
  if (typeof rawPos !== "string") return "";
  const m = rawPos.trim().match(/^(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/);
  if (!m) return "";
  const x = Math.max(0, Math.min(100, Math.round(Number(m[1]) * 10) / 10));
  const y = Math.max(0, Math.min(100, Math.round(Number(m[2]) * 10) / 10));
  if (Math.abs(x - 50) < 0.5 && Math.abs(y - 50) < 0.5) return "";
  return `${x}% ${y}%`;
}

function normalizeCoverZoom(rawZoom) {
  const num = Number(rawZoom);
  if (!Number.isFinite(num) || num <= 1.01) return 1;
  return Math.max(1, Math.min(2.5, Math.round(num * 20) / 20));
}

function normalizeGameRecord(item, forceLegacyScale = false) {
  if (item?.purged && item.deletedAt) return purgeRecord(item, item.deletedAt);
  const isLegacy = forceLegacyScale || item.ratingScale !== 10;
  let ratingNum = Number(item.rating) || 0;
  if (isLegacy && ratingNum > 0 && ratingNum <= 5) {
    ratingNum = ratingNum * 2;
  }
  ratingNum = normalizeRating(ratingNum);

  const createdAt = toIsoTimestamp(item.createdAt, toIsoTimestamp(item.updatedAt, nowIso()));
  const updatedAt = toIsoTimestamp(item.updatedAt, createdAt);
  const deletedAt = item.deletedAt ? toIsoTimestamp(item.deletedAt, null) : null;

  let gameType = item.gameType === "session" ? "session" : "story";
  let status = item.status;

  if (status === "endless" || item.gameType === "endless" || item.type === "endless") {
    gameType = "session";
    if (status === "endless") status = "playing";
  }

  if (!STATUS_META[status] || status === "all") {
    status = gameType === "session" ? "playing" : "planned";
  }

  const rawLink = typeof item.link === "string" ? item.link.trim() : "";
  const safeLink = isSafeExternalUrl(rawLink) ? rawLink : "";
  const rawPlaythroughs = Math.max(0, Math.floor(Number(item.playthroughs) || 0));

  return {
    id: String(item.id || generateId("game")),
    title: String(item.title || "").trim(),
    cover: normalizeCoverValue(item.cover),
    coverPos: normalizeCoverPos(item.coverPos),
    coverZoom: normalizeCoverZoom(item.coverZoom),
    gameType,
    status,
    platform: typeof item.platform === "string" ? item.platform.trim() : "",
    genre: typeof item.genre === "string" ? normalizeGenreString(item.genre) : "",
    hours: gameType === "session" ? 0 : Math.max(0, Number(item.hours) || 0),
    rating: ratingNum,
    ratingScale: 10,
    link: safeLink,
    platinum: gameType === "session" ? false : Boolean(item.platinum),
    playthroughs: gameType === "session" ? 0 : Math.max(status === "completed" ? 1 : 0, rawPlaythroughs),
    pinned: Boolean(item.pinned),
    createdAt,
    updatedAt,
    deletedAt,
    universe: String(item.universe || "").trim(),
    ...mediaFields(item),
    review: typeof item.review === "string" ? item.review.trim() : ""
  };
}

function normalizeMovieRecord(item) {
  if (item?.purged && item.deletedAt) return purgeRecord(item, item.deletedAt);
  const createdAt = toIsoTimestamp(item.createdAt, toIsoTimestamp(item.updatedAt, nowIso()));
  const updatedAt = toIsoTimestamp(item.updatedAt, createdAt);
  const deletedAt = item.deletedAt ? toIsoTimestamp(item.deletedAt, null) : null;

  const mediaType = item.mediaType === "series" ? "series" : "movie";
  const status = MOVIE_STATUS_META[item.status] && item.status !== "all" ? item.status : "planned";
  const rawYear = Math.floor(Number(item.releaseYear) || 0);
  const releaseYear = rawYear >= 1900 && rawYear <= 2100 ? rawYear : "";

  const season = mediaType === "series" ? Math.max(0, Math.floor(Number(item.season) || 0)) : 0;
  const episode = mediaType === "series" ? Math.max(0, Math.floor(Number(item.episode) || 0)) : 0;
  const totalEpisodes = mediaType === "series" ? Math.max(0, Math.floor(Number(item.totalEpisodes) || 0)) : 0;

  const rawLink = typeof item.link === "string" ? item.link.trim() : "";
  const safeLink = isSafeExternalUrl(rawLink) ? rawLink : "";

  return {
    id: String(item.id || generateId("movie")),
    title: String(item.title || "").trim(),
    cover: normalizeCoverValue(item.cover),
    coverPos: normalizeCoverPos(item.coverPos),
    coverZoom: normalizeCoverZoom(item.coverZoom),
    mediaType,
    category: String(item.category || ""),
    seasons: mediaType === "series" ? cleanSeasons(item.seasons) : [],
    status,
    releaseYear,
    genre: typeof item.genre === "string" ? normalizeGenreString(item.genre) : "",
    season,
    episode,
    totalEpisodes,
    rating: normalizeRating(item.rating),
    ratingScale: 10,
    link: safeLink,
    pinned: Boolean(item.pinned),
    createdAt,
    updatedAt,
    deletedAt,
    universe: String(item.universe || "").trim(),
    ...mediaFields(item),
    review: typeof item.review === "string" ? item.review.trim() : ""
  };
}

function normalizeMusicRecord(item) {
  if (item?.purged && item.deletedAt) return purgeRecord(item, item.deletedAt);
  const createdAt = toIsoTimestamp(item.createdAt, toIsoTimestamp(item.updatedAt, nowIso()));
  const updatedAt = toIsoTimestamp(item.updatedAt, createdAt);
  const deletedAt = item.deletedAt ? toIsoTimestamp(item.deletedAt, null) : null;

  const rawLink = typeof item.link === "string" ? item.link.trim() : "";
  const safeLink = isSafeExternalUrl(rawLink) ? rawLink : "";

  return {
    id: String(item.id || generateId("music")),
    title: String(item.title || "").trim(),
    cover: normalizeCoverValue(item.cover),
    coverPos: normalizeCoverPos(item.coverPos),
    coverZoom: normalizeCoverZoom(item.coverZoom),
    folderId: typeof item.folderId === "string" ? item.folderId.trim() : "",
    era: typeof item.era === "string" ? item.era.trim() : "",
    genre: typeof item.genre === "string" ? normalizeGenreString(item.genre) : "",
    rating: normalizeRating(item.rating),
    ratingScale: 10,
    link: safeLink,
    pinned: Boolean(item.pinned),
    createdAt,
    updatedAt,
    deletedAt,
    universe: String(item.universe || "").trim(),
    ...mediaFields(item),
    review: typeof item.review === "string" ? item.review.trim() : ""
  };
}

function normalizeBookRecord(item) {
  if (item?.purged && item.deletedAt) return purgeRecord(item, item.deletedAt);
  const createdAt = toIsoTimestamp(item.createdAt, toIsoTimestamp(item.updatedAt, nowIso()));
  const updatedAt = toIsoTimestamp(item.updatedAt, createdAt);
  const deletedAt = item.deletedAt ? toIsoTimestamp(item.deletedAt, null) : null;

  const status = BOOK_STATUS_META[item.status] && item.status !== "all" ? item.status : "completed";
  const rawYear = Number(item.releaseYear);
  const releaseYear = Number.isInteger(rawYear) && rawYear >= 1000 && rawYear <= 2100 ? rawYear : 0;

  const rawTotal = Number(item.totalPages);
  const totalPages = Number.isFinite(rawTotal) && rawTotal > 0 ? Math.min(99999, Math.round(rawTotal)) : 0;
  const rawCurrent = Number(item.currentPage);
  let currentPage = Number.isFinite(rawCurrent) && rawCurrent > 0 ? Math.min(99999, Math.round(rawCurrent)) : 0;
  if (totalPages > 0 && currentPage > totalPages) currentPage = totalPages;

  const rawLink = typeof item.link === "string" ? item.link.trim() : "";
  const safeLink = isSafeExternalUrl(rawLink) ? rawLink : "";

  return {
    id: String(item.id || generateId("book")),
    title: String(item.title || "").trim(),
    author: typeof item.author === "string" ? item.author.trim() : "",
    releaseYear,
    category: typeof item.category === "string" ? item.category.trim() : "",
    status,
    currentPage,
    totalPages,
    genre: typeof item.genre === "string" ? normalizeGenreString(item.genre) : "",
    universe: String(item.universe || "").trim(),
    link: safeLink,
    rating: normalizeRating(item.rating),
    ratingScale: 10,
    ...mediaFields(item),
    review: typeof item.review === "string" ? item.review.trim() : "",
    cover: normalizeCoverValue(item.cover),
    coverPos: normalizeCoverPos(item.coverPos),
    coverZoom: normalizeCoverZoom(item.coverZoom),
    pinned: Boolean(item.pinned),
    createdAt,
    updatedAt,
    deletedAt
  };
}

function normalizeNoteRecord(item) {
  if (item?.purged && item.deletedAt) return purgeRecord(item, item.deletedAt);
  const safe = item && typeof item === "object" ? item : {};
  const fallbackNow = nowIso();
  const createdAt = toIsoTimestamp(safe.createdAt, toIsoTimestamp(safe.updatedAt, fallbackNow)) || fallbackNow;
  const updatedAt = toIsoTimestamp(safe.updatedAt, createdAt) || createdAt;
  const deletedAt = safe.deletedAt ? toIsoTimestamp(safe.deletedAt, null) : null;

  return {
    id: String(safe.id || generateId("note")),
    title: typeof safe.title === "string" ? safe.title.trim() : "",
    text: typeof safe.text === "string" ? safe.text : "",
    remindAt: toIsoTimestamp(safe.remindAt),
    folder: String(safe.folder || ""),
    pictures: cleanPictures(safe.pictures),
    pictureRefs:Array.isArray(safe.pictureRefs)?safe.pictureRefs.filter(id=>photoKey.test(id)):[],
    history: cleanHistory(safe.history),
    tag: typeof safe.tag === "string" ? normalizeGenreString(safe.tag) : "",
    pinned: Boolean(safe.pinned),
    createdAt,
    updatedAt,
    deletedAt
  };
}

function nowIso() {
  return new Date().toISOString();
}

function toTimestampMs(val) {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d+$/.test(trimmed)) return Number(trimmed) || 0;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function toIsoTimestamp(val, fallback = null) {
  const ms = toTimestampMs(val);
  return ms > 0 ? new Date(ms).toISOString() : fallback;
}

function cloneList(list) {
  return list.map((item) => ({ ...item }));
}

function generateId(prefix = "item") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function getLocalIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateRu(isoDate) {
  if (!isoDate || typeof isoDate !== "string") return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return "";
  return `${match[3]}.${match[2]}.${match[1]}`;
}

function escapeCsvCell(value) {
  const str = String(value === null || value === undefined ? "" : value);
  const prefix=/^[=+@\t\r-]/.test(str)?String.fromCharCode(39):"";
  return `"${prefix}${str.replaceAll('"', '""')}"`;
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}