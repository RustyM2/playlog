// ==========================================
// Облачная синхронизация (Firebase Auth + Firestore)
// ==========================================

const SYNC_CONFIG = {
  provider: "firebase", // "none" | "firebase" | "supabase"
  firebase: {
    apiKey: "AIzaSyA84NFJP9-DVFcXILQAWm5iaVRVZubvYKY",
    authDomain: "playlog48.firebaseapp.com",
    projectId: "playlog48",
    storageBucket: "playlog48.firebasestorage.app",
    messagingSenderId: "778842882561",
    appId: "1:778842882561:web:09f556d32bcf085631f600"
  },
  supabase: {
    url: "",
    anonKey: ""
  }
};

/**
 * Правила доступа Firestore (вставить в Firebase Console -> Firestore -> Rules):
 *
 * rules_version = '2';
 * service cloud.firestore {
 *   match /databases/{database}/documents {
 *     match /users/{userId}/data/{docId} {
 *       allow read, write: if request.auth != null && request.auth.uid == userId;
 *     }
 *   }
 * }
 */

const FIREBASE_SDK_VERSION = "11.1.0";
const SYNC_META_KEY = "playlog_sync_meta_v1";

let firebaseContextPromise = null;
let currentFirebaseUser = null;
let authListenerInitialized = false;
let pendingSyncRemotePayload = null;
let syncInProgress = false;
let syncPushTimer = null;

function loadSyncMeta() {
  try {
    const raw = localStorage.getItem(SYNC_META_KEY);
    if (!raw) return { lastSyncAt: null, initialized: false, userEmail: "" };
    const parsed = JSON.parse(raw);
    return {
      lastSyncAt: parsed.lastSyncAt || null,
      uid: parsed.uid || "",
      initialized: Boolean(parsed.initialized),
      userEmail: typeof parsed.userEmail === "string" ? parsed.userEmail : ""
    };
  } catch {
    return { lastSyncAt: null, initialized: false, userEmail: "" };
  }
}

function saveSyncMeta(meta) {
  try {
    localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // Игнорируем ошибку записи
  }
}

async function ensureFirebase() {
  if (SYNC_CONFIG.provider !== "firebase") {
    throw new Error("Облачный провайдер не настроен.");
  }
  if (!firebaseContextPromise) {
    firebaseContextPromise = (async () => {
      const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${base}/firebase-app.js`),
        import(`${base}/firebase-auth.js`),
        import(`${base}/firebase-firestore.js`)
      ]);

      const app = appMod.getApps().length
        ? appMod.getApp()
        : appMod.initializeApp(SYNC_CONFIG.firebase);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);

      return { app, auth, db, authMod, fsMod };
    })().catch((err) => {
      firebaseContextPromise = null;
      throw err;
    });
  }
  return firebaseContextPromise;
}

// ==========================================
// Адаптер облачного провайдера
// ==========================================

function sanitizeForFirestore(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : sanitizeForFirestore(item)));
  }
  const clean = {};
  Object.keys(value).forEach((key) => {
    const val = value[key];
    if (val !== undefined) {
      clean[key] = sanitizeForFirestore(val);
    }
  });
  return clean;
}

const CloudSyncAdapter = {
  isConfigured() {
    if (SYNC_CONFIG.provider === "firebase") {
      return Boolean(SYNC_CONFIG.firebase.apiKey && SYNC_CONFIG.firebase.projectId);
    }
    if (SYNC_CONFIG.provider === "supabase") {
      return Boolean(SYNC_CONFIG.supabase.url && SYNC_CONFIG.supabase.anonKey);
    }
    return false;
  },

  getAuthState() {
    if (currentFirebaseUser) {
      return {
        signedIn: true,
        uid: currentFirebaseUser.uid,
        email: currentFirebaseUser.email || currentFirebaseUser.displayName || "Аккаунт"
      };
    }
    const meta = loadSyncMeta();
    return {
      signedIn: false,
      uid: "",
      email: meta.userEmail || ""
    };
  },

  async initAuthListener() {
    if (!usingIndexedDB || !this.isConfigured() || authListenerInitialized) return;
    authListenerInitialized = true;
    try {
      const { auth, authMod } = await ensureFirebase();
      authMod.onAuthStateChanged(auth, async (user) => {
        const wasSignedOut = !currentFirebaseUser;
        if (pendingSyncRemotePayload && currentFirebaseUser?.uid !== user?.uid) closeSyncConflictModal();
        currentFirebaseUser = user || null;

        const meta = loadSyncMeta();
        if (user) {
          if (meta.uid !== user.uid) {meta.initialized = false; meta.lastSyncAt=null;}
          meta.uid = user.uid;
          meta.userEmail = user.email || user.displayName || "";
        } else {
          meta.userEmail = "";
          meta.initialized = false;
        }
        saveSyncMeta(meta);
        updateSyncStatusUi();

        if (user && (wasSignedOut || !meta.initialized) && typeof navigator !== "undefined" && navigator.onLine) {
          await handleSyncNow(true);
        }
      });
    } catch (err) {
      authListenerInitialized = false;
      console.error("[PlayLog Sync] initAuthListener failed:", err);
      updateSyncStatusUi();
    }
  },

  async signInWithEmail(email, password) {
    const { auth, authMod } = await ensureFirebase();
    const cred = await authMod.signInWithEmailAndPassword(auth, email, password);
    // The auth listener owns account changes and initiates the first sync.
    return cred.user;
  },

  async signUpWithEmail(email, password) {
    const { auth, authMod } = await ensureFirebase();
    const cred = await authMod.createUserWithEmailAndPassword(auth, email, password);
    // The auth listener owns account changes and initiates the first sync.
    return cred.user;
  },

  async signInWithGoogle() {
    const { auth, authMod } = await ensureFirebase();
    const provider = new authMod.GoogleAuthProvider();
    const cred = await authMod.signInWithPopup(auth, provider);
    // The auth listener owns account changes and initiates the first sync.
    return cred.user;
  },

  async signOut() {
    if (syncPushTimer) {
      clearTimeout(syncPushTimer);
      syncPushTimer = null;
    }
    const { auth, authMod } = await ensureFirebase();
    await authMod.signOut(auth);
    currentFirebaseUser = null;
    const meta = loadSyncMeta();
    meta.userEmail = "";
    meta.initialized = false;
    saveSyncMeta(meta);
  },

  async pullSnapshot() {
    if (!currentFirebaseUser) return null;
    const uid = currentFirebaseUser.uid;
    const { db, fsMod } = await ensureFirebase();
    if (uid !== currentFirebaseUser?.uid) throw Error("Аккаунт изменился");
    const ref=key=>fsMod.doc(db,"users",uid,"data",key);
    const {data,meta}=await fsMod.runTransaction(db,tx=>readCloudLibrary(tx,ref));
    if(!meta&&!libraryKeys.some(key=>data[key].present))return null;
    const result={version:meta?.version||4,updatedAt:meta?.updatedAt||nowIso(),
      musicFolders:normalizeMusicFolders(meta?.musicFolders)};
    for(const key of libraryKeys)if(data[key].present)result[key]=data[key].items;
    return result;
  },

  async pushSnapshot(payload) {
    if (!currentFirebaseUser) return false;
    const uid = currentFirebaseUser.uid;
    const { db, fsMod } = await ensureFirebase();
    if (uid !== currentFirebaseUser?.uid) throw Error("Аккаунт изменился");

    await commitCloudLibrary(db, fsMod, uid, payload);
    setTimeout(()=>DriveImages.run(),0);
    return true;
  }
};

// ==========================================
// Подготовка снимка и разрешение конфликтов
// ==========================================

function stripLocalCoversForCloud(list) {
  return list.map((item) => {
    if(item.albums?.length)item={...item,albums:item.albums.map(x=>isLocalCoverValue(x.cover)?{...x,cover:""}:x)};
    const isLocalBlob = item.cover instanceof Blob;
    const isDataUrl = typeof item.cover === "string" && item.cover.startsWith("data:image/");
    if (isLocalBlob || isDataUrl) {
      return { ...item, cover: "" };
    }
    return { ...item };
  });
}

function preserveAlbumImages(local,remote) {
  if(!local.albums?.length||!remote.albums?.length)return;
  for(const album of remote.albums){
    const old=local.albums.find(a=>a.title===album.title&&a.year===album.year);
    if(!album.cover&&isLocalCoverValue(old?.cover))album.cover=old.cover;
  }
}
function isLocalCoverValue(cover) {
  return cover instanceof Blob || (typeof cover === "string" && cover.startsWith("data:image/"));
}

/**
 * В облако уходят ТОЛЬКО пользовательские данные (без локальных Blob/dataURL обложек) и папки музыки.
 * Локальные настройки (theme, viewMode, lastSection, lastMode, lastMovieMode, lastSort, API-ключи)
 * НЕ синхронизируются и НЕ перезаписываются облаком.
 */
async function buildSyncedPayload() {
  return {
    version: 8,
    updatedAt: nowIso(),
    games: stripLocalCoversForCloud(games),
    movies: stripLocalCoversForCloud(movies),
    music: stripLocalCoversForCloud(music),
    books: stripLocalCoversForCloud(books),
    diary,
    finds: stripLocalCoversForCloud(finds),
    notes: notes.map((n) => sanitizeForFirestore(cloudNote(n))),
    musicFolders: getMusicFolders(true)
  };
}

/**
 * Разрешение конфликтов по id и более свежему updatedAt.
 * Учитывает deletedAt: если более свежая запись помечена удалённой,
 * она остаётся удалённой и не «воскресает».
 * Локальные обложки (Blob / dataURL) на текущем устройстве сохраняются, если в облаке cover пустой.
 */
function mergeRecords(localItems, remoteItems, normalizer) {
  const map = new Map();

  (Array.isArray(localItems) ? localItems : []).forEach((raw) => {
    const item = typeof normalizer === "function" ? normalizer(raw) : raw;
    if (item && item.id) map.set(item.id, item);
  });

  (Array.isArray(remoteItems) ? remoteItems : []).forEach((raw) => {
    const remote = typeof normalizer === "function" ? normalizer(raw) : raw;
    if (!remote || !remote.id) return;

    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, remote);
      return;
    }

    const localUpdated = Math.max(toTimestampMs(local.updatedAt), toTimestampMs(local.deletedAt));
    const remoteUpdated = Math.max(toTimestampMs(remote.updatedAt), toTimestampMs(remote.deletedAt));

    if (remote.purged || local.purged) {
      if (remoteUpdated > localUpdated || (remoteUpdated === localUpdated && remote.purged)) map.set(remote.id, remote);
    } else if (remoteUpdated > localUpdated || (remoteUpdated === localUpdated && (!local.deletedAt || remote.deletedAt))) {
      // An older app cannot deliberately clear fields it never sent.
      for (const field of ["description","plot","events","creator","mediaYear","albums","tracks","coverRef","pictureRefs"]) {
        if (!(field in raw) && field in local) remote[field] = local[field];
      }
      preserveAlbumImages(local,remote);
      const preservedCover = !remote.cover && isLocalCoverValue(local.cover) ? local.cover : remote.cover;
      if ("text" in remote) map.set(remote.id, {...remote, pictures:local.pictures, history:local.history});
      else map.set(remote.id, { ...remote, cover: preservedCover, ...(preservedCover && !remote.cover ? {coverPos:local.coverPos,coverZoom:local.coverZoom}: {}) });
    }
  });

  return Array.from(map.values());
}

function mergeMusicFolders(localFolders, remoteFolders) {
  const map = new Map();
  normalizeMusicFolders(localFolders).forEach((f) => map.set(f.id, f));
  normalizeMusicFolders(remoteFolders).forEach((f) => {
    const old=map.get(f.id);
    if (!old || toTimestampMs(f.updatedAt)>toTimestampMs(old.updatedAt) ||
        (f.deletedAt && toTimestampMs(f.deletedAt)>=toTimestampMs(old.updatedAt))) map.set(f.id,f);
  });
  return Array.from(map.values());
}

// ==========================================
// Применение удалённого снимка и модалка конфликта
// ==========================================

function openSyncConflictModal(remotePayload) {
  pendingSyncRemotePayload = remotePayload;
  openModalWithFocus(dom.syncConflictModal);
}

function closeSyncConflictModal() {
  pendingSyncRemotePayload = null;
  closeModalAndRestoreFocus(dom.syncConflictModal);
}

function mergeCloudData(remote, replace) {
  const local={games,movies,music,books,notes,finds,diary};
  const normalize={games:normalizeGameRecord,movies:normalizeMovieRecord,books:normalizeBookRecord,
    music:normalizeMusicRecord,notes:normalizeNoteRecord,finds:normalizeFind};
  const next={};
  for (const key of libraryKeys) {
    if (!Array.isArray(remote[key])) { next[key]=replace&&key==="diary"?[]:local[key]; continue; }
    if(key==="diary"){next[key]=mergeDiary(replace?[]:local.diary,remote.diary);continue}
    if (!replace) {
      next[key]=mergeRecords(local[key],remote[key],normalize[key]);
      continue;
    }
    const originals=new Map(local[key].map(x=>[x.id,x]));
    next[key]=remote[key].map(raw=>{
      const item=normalize[key](raw);
      const old=originals.get(item.id);
      if (!old || item.purged) return item;
      preserveAlbumImages(old,item);
      if (key==="notes") Object.assign(item,{pictures:old.pictures,history:old.history});
      else if (!item.cover && isLocalCoverValue(old.cover)) {
        Object.assign(item,{cover:old.cover,coverZoom:old.coverZoom,coverPos:old.coverPos});
      }
      return item;
    });
  }
  return next;
}

async function applyCloudData(remote,replace=false) {
  const previous={games,movies,music,books,notes,finds,diary};
  // Compute the whole next state before touching any section.
  const next=mergeCloudData(remote,replace);
  ({games,movies,music,books,notes,finds,diary}=next);
  if (!await persistLibrary(true)) {
    ({games,movies,music,books,notes,finds,diary}=previous);
    return false;
  }
  if (Array.isArray(remote.musicFolders)) {
    settings.musicFolders=replace ? normalizeMusicFolders(remote.musicFolders)
      : mergeMusicFolders(getMusicFolders(true),remote.musicFolders);
    if (!getMusicFolders().some(f=>f.id===currentMusicFolder)) currentMusicFolder="all";
    saveSettings(settings);
  }
  if (replace) revokeAllCoverObjectUrls();
  if (currentSection!=="notes" || !noteHasUnsavedChanges) renderAll();
  return true;
}

async function applySyncConflictResolution(mode) {
  const remote=pendingSyncRemotePayload;
  const uid=currentFirebaseUser?.uid;
  if (!remote || !uid || syncInProgress) return;
  syncInProgress=true;
  try {
    if (!await savePendingNotes()) return;
    if (mode==="replace" && !await saveSnapshot("Перед загрузкой из облака")) return;
    if (remote!==pendingSyncRemotePayload || uid!==currentFirebaseUser?.uid) return;
    if (!await applyCloudData(remote,mode==="replace")) return;
    if (mode==="merge") {
      const payload=await buildSyncedPayload();
      if (uid!==currentFirebaseUser?.uid || !await CloudSyncAdapter.pushSnapshot(payload)) return;
    }
    if (uid!==currentFirebaseUser?.uid) return;
    saveSyncMeta({...loadSyncMeta(),uid,initialized:true,lastSyncAt:nowIso()});
    closeSyncConflictModal();
    updateSyncStatusUi();
    showToast(mode==="replace" ? "Локальные данные заменены облачными" : "Данные объединены с облаком");
  } catch (error) {
    showToast(error?.message || "Ошибка синхронизации");
  } finally {
    syncInProgress=false;
  }
}

// ==========================================
// Дебаунс-пуш, UI статуса и модалка
// ==========================================

function scheduleCloudPush() {
  if (!CloudSyncAdapter.isConfigured() || !CloudSyncAdapter.getAuthState().signedIn) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;

  if (syncPushTimer) clearTimeout(syncPushTimer);
  syncPushTimer = setTimeout(async () => {
    syncPushTimer = null;
    if (syncInProgress) return scheduleCloudPush();
    if (!dom.syncConflictModal.hidden || !navigator.onLine) return;
    await handleSyncNow(true);
  }, 2500);
}

function formatShortTime(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

function updateSyncStatusUi() {
  if(typeof DriveImages!=="undefined")DriveImages.refresh();
  if (!dom.sidebarSyncDot || !dom.sidebarSyncLabel) return;
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  const configured = CloudSyncAdapter.isConfigured();
  const auth = CloudSyncAdapter.getAuthState();
  const meta = loadSyncMeta();

  dom.sidebarSyncDot.classList.remove("is-local", "is-online", "is-offline");

  if (!isOnline) {
    dom.sidebarSyncDot.classList.add("is-offline");
    dom.sidebarSyncLabel.textContent = "Офлайн";
  } else if (configured && auth.signedIn) {
    dom.sidebarSyncDot.classList.add("is-online");
    const timeStr = formatShortTime(meta.lastSyncAt);
    dom.sidebarSyncLabel.textContent = timeStr ? `Синхр.: ${timeStr}` : "В сети";
  } else {
    dom.sidebarSyncDot.classList.add("is-local");
    dom.sidebarSyncLabel.textContent = "Локально";
  }

  if (dom.syncModalStatusText) {
    const stateLabel = !isOnline
      ? "Нет подключения к интернету (офлайн)"
      : configured && auth.signedIn
        ? `В сети (${auth.email})`
        : configured
          ? "Облако подключено — войди в аккаунт"
          : "Локальный режим (облако не подключено)";
    const timeStr = formatShortTime(meta.lastSyncAt);
    dom.syncModalStatusText.textContent = timeStr
      ? `${stateLabel} • Последняя синхр.: ${timeStr}`
      : stateLabel;
  }

  if (dom.syncAuthSection && dom.syncSignedInSection) {
    dom.syncAuthSection.hidden = !configured || auth.signedIn;
    dom.syncSignedInSection.hidden = !configured || !auth.signedIn;
    if (dom.syncProviderHint) {
      dom.syncProviderHint.hidden = configured;
    }
    if (dom.syncSignedInEmail) {
      dom.syncSignedInEmail.textContent = auth.email || "";
    }
  }
}

function openSyncModal() {
  closeRatingPopover();
  updateSyncStatusUi();
  openModalWithFocus(dom.syncModal);
}

function closeSyncModal() {
  closeModalAndRestoreFocus(dom.syncModal);
}

async function handleSyncNow(isAuto = false) {
  if (!usingIndexedDB) return;
  if (syncInProgress || pendingSyncRemotePayload) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    if (!isAuto) showToast("Нет интернета — изменения сохраняются локально.");
    updateSyncStatusUi();
    return;
  }
  if (!CloudSyncAdapter.isConfigured()) {
    if (!isAuto) {
      showToast("Облако пока не подключено — данные хранятся локально.");
      if (dom.syncModal.hidden) openSyncModal();
    }
    return;
  }
  const auth = CloudSyncAdapter.getAuthState();
  if (!auth.signedIn) {
    if (!isAuto) {
      showToast("Войди в аккаунт для синхронизации.");
      if (dom.syncModal.hidden) openSyncModal();
    }
    return;
  }

  syncInProgress = true;
  if (dom.sidebarSyncRefreshBtn) dom.sidebarSyncRefreshBtn.classList.add("spinning");

  try {
    const account = currentFirebaseUser?.uid;
    const remote = await CloudSyncAdapter.pullSnapshot();
    if (!account || account !== currentFirebaseUser?.uid) return;
    if (!await savePendingNotes() || account !== currentFirebaseUser?.uid) return;
    const meta = loadSyncMeta();
    const hasLocalData =
      games.some((g) => !g.deletedAt) ||
      movies.some((m) => !m.deletedAt) ||
      music.some((m) => !m.deletedAt) ||
      books.some((b) => !b.deletedAt) ||
      diary.length > 0 || finds.length > 0 || notes.some((n) => !n.deletedAt);

    if (remote && (!meta.initialized || meta.uid!==account) && hasLocalData) {
      openSyncConflictModal(remote);
      return;
    }

    if (remote && !await applyCloudData(remote)) return;

    const payload = await buildSyncedPayload();
    if (account !== currentFirebaseUser?.uid || !await CloudSyncAdapter.pushSnapshot(payload)) return;
    if (account !== currentFirebaseUser?.uid) return;

    meta.uid = account;
    meta.initialized = true;
    meta.lastSyncAt = nowIso();
    saveSyncMeta(meta);
    updateSyncStatusUi();
    if (!isAuto) showToast("Синхронизация завершена");
  } catch (err) {
    console.error("[PlayLog Sync] sync failed:", err);
    if (isAuto) showToast("Синхронизация не удалась. Повтори позже");
    if (!isAuto) showToast(err && err.message ? err.message : "Ошибка синхронизации");
  } finally {
    syncInProgress = false;
    if (dom.sidebarSyncRefreshBtn) dom.sidebarSyncRefreshBtn.classList.remove("spinning");
  }
}
