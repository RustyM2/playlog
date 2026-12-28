let games = [];
let movies = [];
let music = [];
let books = [];
let notes = [];
let settings = loadSettings();

let currentSection = ["movies", "music", "books", "notes", "finds", "diary"].includes(settings.lastSection) ? settings.lastSection : "games";
let currentGameMode = settings.lastMode === "session" ? "session" : "story";
let currentMovieMode = settings.lastMovieMode === "series" ? "series" : "movie";
let currentMusicFolder = "all";
let currentFilter = "all";
let currentPlatform = "all";
let currentBookAuthor = "all";
let currentMovieYear = "all";
let currentGenre = "all";
let currentUniverse = "all";
let currentExtraFilter = "all";
let currentSearch = "";
let currentSort = settings.lastSort || "newest";
let currentView = settings.viewMode || "grid";

let modalGameType = "story";
let modalMovieType = "movie";
let bulkPrimaryType = "story";
let modalGameRating = 0;
let modalMovieRating = 0;
let modalMusicRating = 0;
let modalBookRating = 0;

let uploadedGameBlob = null;
let uploadedGamePreviewUrl = "";
let uploadedMovieBlob = null;
let uploadedMoviePreviewUrl = "";
let uploadedMusicBlob = null;
let uploadedMusicPreviewUrl = "";
let uploadedBookBlob = null;
let uploadedBookPreviewUrl = "";

let pendingImportPayload = null;
let pendingConfirmAction = null;
let activeRatingPopover = null;
let gameRatingController = null;
let movieRatingController = null;
let musicRatingController = null;
let bookRatingController = null;
let lastFocusedBeforeModal = null;
let lastFocusedBeforeSidebar = null;
let lastRandomItemId = null;

validateSortForCurrentMode();
applyTheme(settings.theme || "dark");

const dom = {};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

async function init() {
  cacheElements();
  disableBrowserAutofill();
  dom.rawgKeyInput.value = settings.rawgKey || "";
  dom.tmdbKeyInput.value = settings.tmdbKey || "";
  dom.sortSelect.value = currentSort;
  updateThemeLabels();
  updateBackupWarningDots();
  updateViewButtons();
  initRatingWidgets();
  initAllCoverCropControls();
  bindEvents();
  updateSyncStatusUi();

  registerServiceWorker();

  const result = await initializeStorage();
  games = result.games;
  movies = result.movies;
  music = result.music || [];
  books = result.books || [];
  diary=result.diary||[];
  await Journal.init();
  finds = result.finds || [];
  notes = result.notes || [];
  if (typeof initNotesWorkspace === "function") initNotesWorkspace();
  initExplore();
  initMedia();
  DriveImages.bind();
  byId("randomMemory").onclick=()=>{closeRandomModal();memoryMenu()};
  if (usingIndexedDB) {
    CloudSyncAdapter.initAuthListener();
    saveSnapshot("Автокопия", true);
  } else showToast("Основная база недоступна. Облачная синхронизация отключена");
  if (result.migratedCount > 0) {
    showToast("Перенесено игр в IndexedDB: " + result.migratedCount);
  }
  renderAll();
}

function disableBrowserAutofill() {
  document.querySelectorAll("form").forEach((form) => {
    if (form.id === "syncAuthForm") return;
    form.setAttribute("autocomplete", "off");
  });
  document.querySelectorAll("input, textarea").forEach((el) => {
    if (el.closest("#syncAuthForm")) return;
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (type === "hidden" || type === "checkbox" || type === "file" || type === "radio") return;
    el.setAttribute("autocomplete", "off");
    if (type === "url") {
      el.setAttribute("spellcheck", "false");
    }
  });
}

function registerServiceWorker() {
  const isPwaOrigin =
    location.protocol === "https:" ||
    location.hostname === "localhost" ||
    location.hostname === "127.0.0.1";
  if (!isPwaOrigin) return;

  if (!document.querySelector('link[rel="manifest"]')) {
    const manifestLink = document.createElement("link");
    manifestLink.rel = "manifest";
    manifestLink.href = "manifest.json";
    document.head.appendChild(manifestLink);
  }

  if ("serviceWorker" in navigator) {
    setupUpdates();
  }
}

function cacheElements() {
  dom.themeColorMeta = document.getElementById("themeColorMeta");
  dom.statsSummary = document.getElementById("statsSummary");
  dom.sidebarToggleBtn = document.getElementById("sidebarToggleBtn");
  dom.sidebarBackdrop = document.getElementById("sidebarBackdrop");
  dom.appSidebar = document.getElementById("appSidebar");
  dom.closeSidebarBtn = document.getElementById("closeSidebarBtn");
  dom.sidebarNav = document.getElementById("sidebarNav");
  dom.sidebarGamesCount = document.getElementById("sidebarGamesCount");
  dom.sidebarMoviesCount = document.getElementById("sidebarMoviesCount");
  dom.sidebarMusicCount = document.getElementById("sidebarMusicCount");
  dom.sidebarBooksCount = document.getElementById("sidebarBooksCount");
  dom.sidebarNotesCount = document.getElementById("sidebarNotesCount");
  dom.topbarBackupDot = document.getElementById("topbarBackupDot");
  dom.sidebarBackupDot = document.getElementById("sidebarBackupDot");
  dom.sidebarTrashCount = document.getElementById("sidebarTrashCount");
  dom.themeSwitcher = document.getElementById("themeSwitcher");
  dom.sidebarSyncBtn = document.getElementById("sidebarSyncBtn");
  dom.sidebarSyncDot = document.getElementById("sidebarSyncDot");
  dom.sidebarSyncLabel = document.getElementById("sidebarSyncLabel");
  dom.sidebarSyncRefreshBtn = document.getElementById("sidebarSyncRefreshBtn");
  dom.openAddLabel = document.getElementById("openAddLabel");

  dom.gameModeSwitcher = document.getElementById("gameModeSwitcher");
  dom.storyModeCount = document.getElementById("storyModeCount");
  dom.sessionModeCount = document.getElementById("sessionModeCount");
  dom.movieModeSwitcher = document.getElementById("movieModeSwitcher");
  dom.movieModeCount = document.getElementById("movieModeCount");
  dom.seriesModeCount = document.getElementById("seriesModeCount");
  dom.musicFolderBar = document.getElementById("musicFolderBar");
  dom.musicFolderTabs = document.getElementById("musicFolderTabs");
  dom.musicFolderActions = document.getElementById("musicFolderActions");

  dom.notesWorkspace = document.getElementById("notesWorkspace");
  dom.notesSidebar = document.getElementById("notesSidebar");
  dom.notesSearchInput = document.getElementById("notesSearchInput");
  dom.notesNewBtn = document.getElementById("notesNewBtn");
  dom.notesTagFilter = document.getElementById("notesTagFilter");
  dom.notesSortSelect = document.getElementById("notesSortSelect");
  dom.notesList = document.getElementById("notesList");
  dom.notesEditorPane = document.getElementById("notesEditorPane");
  dom.notesEmptyState = document.getElementById("notesEmptyState");
  dom.notesEmptyNewBtn = document.getElementById("notesEmptyNewBtn");
  dom.notesEditorShell = document.getElementById("notesEditorShell");
  dom.notesBackBtn = document.getElementById("notesBackBtn");
  dom.notesModeSwitch = document.getElementById("notesModeSwitch");
  dom.notesSaveStatus = document.getElementById("notesSaveStatus");
  dom.notesFindToggleBtn = document.getElementById("notesFindToggleBtn");
  dom.notesPinBtn = document.getElementById("notesPinBtn");
  dom.notesCopyBtn = document.getElementById("notesCopyBtn");
  dom.notesExportMdBtn = document.getElementById("notesExportMdBtn");
  dom.notesDeleteBtn = document.getElementById("notesDeleteBtn");
  dom.notesFindBar = document.getElementById("notesFindBar");
  dom.notesFindInput = document.getElementById("notesFindInput");
  dom.notesFindCount = document.getElementById("notesFindCount");
  dom.notesFindPrevBtn = document.getElementById("notesFindPrevBtn");
  dom.notesFindNextBtn = document.getElementById("notesFindNextBtn");
  dom.notesFindCloseBtn = document.getElementById("notesFindCloseBtn");
  dom.notesTitleInput = document.getElementById("notesTitleInput");
  dom.notesTagInput = document.getElementById("notesTagInput");
  dom.notesTagsToggleBtn = document.getElementById("notesTagsToggleBtn");
  dom.notesTagsPopover = document.getElementById("notesTagsPopover");
  dom.notesQuickTagChips = document.getElementById("notesQuickTagChips");
  dom.notesMdToolbar = document.getElementById("notesMdToolbar");
  dom.notesEditorBody = document.getElementById("notesEditorBody");
  dom.notesTextareaWrap = document.getElementById("notesTextareaWrap");
  dom.notesTextArea = document.getElementById("notesTextArea");
  dom.notesPreviewWrap = document.getElementById("notesPreviewWrap");
  dom.notesPreviewContent = document.getElementById("notesPreviewContent");
  dom.notesFooterProgress = document.getElementById("notesFooterProgress");
  dom.notesProgressLabel = document.getElementById("notesProgressLabel");
  dom.notesProgressFill = document.getElementById("notesProgressFill");
  dom.notesFooterStats = document.getElementById("notesFooterStats");
  dom.noteTagSuggestions = document.getElementById("noteTagSuggestions");
  dom.toolbar = document.querySelector(".toolbar");

  dom.statusTabs = document.getElementById("statusTabs");
  dom.searchInput = document.getElementById("searchInput");
  dom.resetFiltersBtn = document.getElementById("resetFiltersBtn");
  dom.platformFilterSelect = document.getElementById("platformFilterSelect");
  dom.bookAuthorFilterSelect = document.getElementById("bookAuthorFilterSelect");
  dom.movieYearFilterSelect = document.getElementById("movieYearFilterSelect");
  dom.genreFilterSelect = document.getElementById("genreFilterSelect");
  dom.universeFilterSelect = document.getElementById("universeFilterSelect");
  dom.extraFilterSelect = document.getElementById("extraFilterSelect");
  dom.sortSelect = document.getElementById("sortSelect");
  dom.randomItemBtn = document.getElementById("randomItemBtn");
  dom.viewGridBtn = document.getElementById("viewGridBtn");
  dom.viewTableBtn = document.getElementById("viewTableBtn");
  dom.viewSwitchGroup = document.getElementById("viewSwitchGroup");
  dom.itemsContainer = document.getElementById("itemsContainer");

  // Модалка игр
  dom.gameModal = document.getElementById("gameModal");
  dom.gameModalDialog = document.getElementById("gameModalDialog");
  dom.gameModalTitle = document.getElementById("gameModalTitle");
  dom.gameForm = document.getElementById("gameForm");
  dom.gameIdInput = document.getElementById("gameIdInput");
  dom.gameTitleInput = document.getElementById("gameTitleInput");
  dom.searchCoverBtn = document.getElementById("searchCoverBtn");
  dom.coverSearchStatus = document.getElementById("coverSearchStatus");
  dom.coverResults = document.getElementById("coverResults");
  dom.coverSearchLinks = document.getElementById("coverSearchLinks");
  dom.coverPreviewBox = document.getElementById("coverPreviewBox");
  dom.coverPreviewImg = document.getElementById("coverPreviewImg");
  dom.coverPlaceholder = document.getElementById("coverPlaceholder");
  dom.coverUrlInput = document.getElementById("coverUrlInput");
  dom.coverFileInput = document.getElementById("coverFileInput");
  dom.clearCoverBtn = document.getElementById("clearCoverBtn");
  dom.gameTypeSwitch = document.getElementById("gameTypeSwitch");
  dom.statusFieldWrapper = document.getElementById("statusFieldWrapper");
  dom.hoursFieldWrapper = document.getElementById("hoursFieldWrapper");
  dom.storyMetaFields = document.getElementById("storyMetaFields");
  dom.gameStatusSelect = document.getElementById("gameStatusSelect");
  dom.gamePlatformInput = document.getElementById("gamePlatformInput");
  dom.gameHoursInput = document.getElementById("gameHoursInput");
  dom.gameGenreInput = document.getElementById("gameGenreInput");
  dom.genreSuggestions = document.getElementById("genreSuggestions");
  dom.genreQuickTags = document.getElementById("genreQuickTags");
  dom.gameLinkInput = document.getElementById("gameLinkInput");
  dom.gamePlaythroughsInput = document.getElementById("gamePlaythroughsInput");
  dom.gamePlatinumInput = document.getElementById("gamePlatinumInput");
  dom.modalRatingWidget = document.getElementById("modalRatingWidget");
  dom.modalRatingInput = document.getElementById("modalRatingInput");
  dom.ratingMinusBtn = document.getElementById("ratingMinusBtn");
  dom.ratingPlusBtn = document.getElementById("ratingPlusBtn");
  dom.ratingTextLabel = document.getElementById("ratingTextLabel");
  dom.gameReviewInput = document.getElementById("gameReviewInput");
  dom.deleteGameBtn = document.getElementById("deleteGameBtn");

  // Модалка кино
  dom.movieModal = document.getElementById("movieModal");
  dom.movieModalDialog = document.getElementById("movieModalDialog");
  dom.movieModalTitle = document.getElementById("movieModalTitle");
  dom.movieForm = document.getElementById("movieForm");
  dom.movieIdInput = document.getElementById("movieIdInput");
  dom.movieTitleInput = document.getElementById("movieTitleInput");
  dom.searchPosterBtn = document.getElementById("searchPosterBtn");
  dom.posterSearchStatus = document.getElementById("posterSearchStatus");
  dom.posterResults = document.getElementById("posterResults");
  dom.posterSearchLinks = document.getElementById("posterSearchLinks");
  dom.posterPreviewBox = document.getElementById("posterPreviewBox");
  dom.posterPreviewImg = document.getElementById("posterPreviewImg");
  dom.posterPlaceholder = document.getElementById("posterPlaceholder");
  dom.posterUrlInput = document.getElementById("posterUrlInput");
  dom.posterFileInput = document.getElementById("posterFileInput");
  dom.clearPosterBtn = document.getElementById("clearPosterBtn");
  dom.movieTypeSwitch = document.getElementById("movieTypeSwitch");
  dom.movieStatusSelect = document.getElementById("movieStatusSelect");
  dom.movieYearInput = document.getElementById("movieYearInput");
  dom.seriesProgressFields = document.getElementById("seriesProgressFields");
  dom.movieSeasonInput = document.getElementById("movieSeasonInput");
  dom.movieEpisodeInput = document.getElementById("movieEpisodeInput");
  dom.movieTotalEpisodesInput = document.getElementById("movieTotalEpisodesInput");
  dom.movieGenreInput = document.getElementById("movieGenreInput");
  dom.movieGenreSuggestions = document.getElementById("movieGenreSuggestions");
  dom.movieGenreQuickTags = document.getElementById("movieGenreQuickTags");
  dom.movieLinkInput = document.getElementById("movieLinkInput");
  dom.movieModalRatingWidget = document.getElementById("movieModalRatingWidget");
  dom.movieModalRatingInput = document.getElementById("movieModalRatingInput");
  dom.movieRatingMinusBtn = document.getElementById("movieRatingMinusBtn");
  dom.movieRatingPlusBtn = document.getElementById("movieRatingPlusBtn");
  dom.movieRatingTextLabel = document.getElementById("movieRatingTextLabel");
  dom.movieReviewInput = document.getElementById("movieReviewInput");
  dom.deleteMovieBtn = document.getElementById("deleteMovieBtn");

  // Модалка музыки и папок
  dom.musicModal = document.getElementById("musicModal");
  dom.musicModalDialog = document.getElementById("musicModalDialog");
  dom.musicForm = document.getElementById("musicForm");
  dom.musicModalTitle = document.getElementById("musicModalTitle");
  dom.musicIdInput = document.getElementById("musicIdInput");
  dom.musicTitleInput = document.getElementById("musicTitleInput");
  dom.searchMusicCoverBtn = document.getElementById("searchMusicCoverBtn");
  dom.musicCoverSearchStatus = document.getElementById("musicCoverSearchStatus");
  dom.musicCoverSearchLinks = document.getElementById("musicCoverSearchLinks");
  dom.musicCoverResults = document.getElementById("musicCoverResults");
  dom.musicCoverPreviewBox = document.getElementById("musicCoverPreviewBox");
  dom.musicCoverPreviewImg = document.getElementById("musicCoverPreviewImg");
  dom.musicCoverPlaceholder = document.getElementById("musicCoverPlaceholder");
  dom.musicCoverUrlInput = document.getElementById("musicCoverUrlInput");
  dom.musicCoverFileInput = document.getElementById("musicCoverFileInput");
  dom.clearMusicCoverBtn = document.getElementById("clearMusicCoverBtn");
  dom.musicFolderSelect = document.getElementById("musicFolderSelect");
  dom.musicEraInput = document.getElementById("musicEraInput");
  dom.musicGenreInput = document.getElementById("musicGenreInput");
  dom.musicGenreSuggestions = document.getElementById("musicGenreSuggestions");
  dom.musicGenreQuickTags = document.getElementById("musicGenreQuickTags");
  dom.musicLinkInput = document.getElementById("musicLinkInput");
  dom.musicModalRatingWidget = document.getElementById("musicModalRatingWidget");
  dom.musicModalRatingInput = document.getElementById("musicModalRatingInput");
  dom.musicRatingMinusBtn = document.getElementById("musicRatingMinusBtn");
  dom.musicRatingPlusBtn = document.getElementById("musicRatingPlusBtn");
  dom.musicRatingTextLabel = document.getElementById("musicRatingTextLabel");
  dom.musicReviewInput = document.getElementById("musicReviewInput");
  dom.deleteMusicBtn = document.getElementById("deleteMusicBtn");

  dom.musicFolderModal = document.getElementById("musicFolderModal");
  dom.musicFolderForm = document.getElementById("musicFolderForm");
  dom.musicFolderModalTitle = document.getElementById("musicFolderModalTitle");
  dom.musicFolderIdInput = document.getElementById("musicFolderIdInput");
  dom.musicFolderNameInput = document.getElementById("musicFolderNameInput");

  // Модалка книг
  dom.bookModal = document.getElementById("bookModal");
  dom.bookModalDialog = document.getElementById("bookModalDialog");
  dom.bookForm = document.getElementById("bookForm");
  dom.bookModalTitle = document.getElementById("bookModalTitle");
  dom.bookIdInput = document.getElementById("bookIdInput");
  dom.bookTitleInput = document.getElementById("bookTitleInput");
  dom.searchBookCoverBtn = document.getElementById("searchBookCoverBtn");
  dom.bookCoverSearchStatus = document.getElementById("bookCoverSearchStatus");
  dom.bookCoverSearchLinks = document.getElementById("bookCoverSearchLinks");
  dom.bookCoverResults = document.getElementById("bookCoverResults");
  dom.bookCoverPreviewBox = document.getElementById("bookCoverPreviewBox");
  dom.bookCoverPreviewImg = document.getElementById("bookCoverPreviewImg");
  dom.bookCoverPlaceholder = document.getElementById("bookCoverPlaceholder");
  dom.bookCoverUrlInput = document.getElementById("bookCoverUrlInput");
  dom.bookCoverFileInput = document.getElementById("bookCoverFileInput");
  dom.clearBookCoverBtn = document.getElementById("clearBookCoverBtn");
  dom.bookAuthorInput = document.getElementById("bookAuthorInput");
  dom.bookAuthorSuggestions = document.getElementById("bookAuthorSuggestions");
  dom.bookYearInput = document.getElementById("bookYearInput");
  dom.bookStatusSelect = document.getElementById("bookStatusSelect");
  dom.bookCategorySelect = document.getElementById("bookCategorySelect");
  dom.bookCurrentPageInput = document.getElementById("bookCurrentPageInput");
  dom.bookTotalPagesInput = document.getElementById("bookTotalPagesInput");
  dom.bookGenreInput = document.getElementById("bookGenreInput");
  dom.bookGenreSuggestions = document.getElementById("bookGenreSuggestions");
  dom.bookGenreQuickTags = document.getElementById("bookGenreQuickTags");
  dom.bookLinkInput = document.getElementById("bookLinkInput");
  dom.bookModalRatingWidget = document.getElementById("bookModalRatingWidget");
  dom.bookModalRatingInput = document.getElementById("bookModalRatingInput");
  dom.bookRatingMinusBtn = document.getElementById("bookRatingMinusBtn");
  dom.bookRatingPlusBtn = document.getElementById("bookRatingPlusBtn");
  dom.bookRatingTextLabel = document.getElementById("bookRatingTextLabel");
  dom.bookReviewInput = document.getElementById("bookReviewInput");
  dom.deleteBookBtn = document.getElementById("deleteBookBtn");

  // Остальные модалки
  dom.randomModal = document.getElementById("randomModal");
  dom.randomModalBody = document.getElementById("randomModalBody");

  dom.bulkAddModal = document.getElementById("bulkAddModal");
  dom.bulkAddForm = document.getElementById("bulkAddForm");
  dom.bulkTypeSwitch = document.getElementById("bulkTypeSwitch");
  dom.bulkStatusField = document.getElementById("bulkStatusField");
  dom.bulkPlatformField = document.getElementById("bulkPlatformField");
  dom.bulkStatusSelect = document.getElementById("bulkStatusSelect");
  dom.bulkPlatformInput = document.getElementById("bulkPlatformInput");
  dom.bulkTitlesInput = document.getElementById("bulkTitlesInput");

  dom.statsModal = document.getElementById("statsModal");
  dom.statsModalBody = document.getElementById("statsModalBody");

  dom.settingsModal = document.getElementById("settingsModal");
  dom.shareJsonBtn = document.getElementById("shareJsonBtn");
  dom.storageMeterText = document.getElementById("storageMeterText");
  dom.storageMeterBar = document.getElementById("storageMeterBar");
  dom.lastBackupText = document.getElementById("lastBackupText");
  dom.rawgKeyInput = document.getElementById("rawgKeyInput");
  dom.toggleRawgKeyBtn = document.getElementById("toggleRawgKeyBtn");
  dom.tmdbKeyInput = document.getElementById("tmdbKeyInput");
  dom.toggleTmdbKeyBtn = document.getElementById("toggleTmdbKeyBtn");

  dom.importModeModal = document.getElementById("importModeModal");
  dom.importFileSummary = document.getElementById("importFileSummary");

  dom.trashModal = document.getElementById("trashModal");
  dom.trashToolbar = document.getElementById("trashToolbar");
  dom.trashCountHint = document.getElementById("trashCountHint");
  dom.trashList = document.getElementById("trashList");

  dom.confirmModal = document.getElementById("confirmModal");
  dom.confirmModalTitle = document.getElementById("confirmModalTitle");
  dom.confirmModalText = document.getElementById("confirmModalText");
  dom.confirmAcceptBtn = document.getElementById("confirmAcceptBtn");

  dom.syncModal = document.getElementById("syncModal");
  dom.syncModalStatusText = document.getElementById("syncModalStatusText");
  dom.syncProviderHint = document.getElementById("syncProviderHint");
  dom.syncAuthSection = document.getElementById("syncAuthForm");
  dom.syncEmailInput = document.getElementById("syncEmailInput");
  dom.syncPasswordInput = document.getElementById("syncPasswordInput");
  dom.syncSignedInSection = document.getElementById("syncSignedInSection");
  dom.syncSignedInEmail = document.getElementById("syncSignedInEmail");
  dom.syncConflictModal = document.getElementById("syncConflictModal");

  dom.toastContainer = document.getElementById("toastContainer");
}

function bindEvents() {
  // Сайдбар
  dom.sidebarToggleBtn.addEventListener("click", openSidebar);
  dom.closeSidebarBtn.addEventListener("click", closeSidebar);
  dom.sidebarBackdrop.addEventListener("click", closeSidebar);

  dom.sidebarNav.querySelectorAll("[data-section]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!await savePendingNotes()) return;
      setCurrentSection(btn.dataset.section);
      closeSidebar();
    });
  });

  const bulkBtn = document.getElementById("sidebarBulkBtn");
  if (bulkBtn) {
    bulkBtn.addEventListener("click", () => {
      closeSidebar();
      openBulkAddModal();
    });
  }
  document.getElementById("sidebarStatsBtn").addEventListener("click", () => {
    closeSidebar();
    openStatsModal();
  });
  document.getElementById("sidebarSettingsBtn").addEventListener("click", () => {
    closeSidebar();
    openSettingsModal();
  });
  document.getElementById("sidebarTrashBtn").addEventListener("click", async () => {
    if(!await savePendingNotes())return;
    closeSidebar();
    openTrashModal();
  });
  if (dom.themeSwitcher) {
    dom.themeSwitcher.querySelectorAll("[data-theme-value]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setTheme(btn.dataset.themeValue);
      });
    });
  }
  dom.sidebarSyncBtn.addEventListener("click", () => {
    closeSidebar();
    openSyncModal();
  });
  dom.sidebarSyncRefreshBtn.addEventListener("click", () => handleSyncNow(false));

  document.getElementById("closeSyncModalBtn").addEventListener("click", closeSyncModal);
  document.getElementById("syncNowBtn").addEventListener("click", () => handleSyncNow(false));
  document.getElementById("syncOpenBackupBtn").addEventListener("click", () => {
    closeSyncModal();
    openSettingsModal();
  });
  dom.syncAuthSection.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await CloudSyncAdapter.signInWithEmail(dom.syncEmailInput.value.trim(), dom.syncPasswordInput.value);
      updateSyncStatusUi();
      showToast("Вход выполнен");
    } catch (err) {
      showToast(err && err.message ? err.message : "Ошибка входа");
    }
  });
  document.getElementById("syncRegisterBtn").addEventListener("click", async () => {
    try {
      await CloudSyncAdapter.signUpWithEmail(dom.syncEmailInput.value.trim(), dom.syncPasswordInput.value);
      updateSyncStatusUi();
      showToast("Аккаунт создан");
    } catch (err) {
      showToast(err && err.message ? err.message : "Ошибка регистрации");
    }
  });
  document.getElementById("syncGoogleBtn").addEventListener("click", async () => {
    try {
      await CloudSyncAdapter.signInWithGoogle();
      updateSyncStatusUi();
    } catch (err) {
      showToast(err && err.message ? err.message : "Ошибка Google-авторизации");
    }
  });
  document.getElementById("syncSignOutBtn").addEventListener("click", async () => {
    await CloudSyncAdapter.signOut();
    updateSyncStatusUi();
    showToast("Выход выполнен");
  });

  document.getElementById("closeSyncConflictModalBtn").addEventListener("click", closeSyncConflictModal);
  document.getElementById("syncConflictCancelBtn").addEventListener("click", closeSyncConflictModal);
  document.getElementById("syncMergeBtn").addEventListener("click", () => applySyncConflictResolution("merge"));
  document.getElementById("syncReplaceBtn").addEventListener("click", () => applySyncConflictResolution("replace"));

  window.addEventListener("online", () => { updateSyncStatusUi(); CloudSyncAdapter.initAuthListener(); scheduleCloudPush(); });
  window.addEventListener("offline", updateSyncStatusUi);

  // Шапка
  document.getElementById("openAddBtn").addEventListener("click", () => openActiveAddModal(null));

  // Закрытие модалок
  document.getElementById("closeGameModalBtn").addEventListener("click", closeGameModal);
  document.getElementById("cancelGameBtn").addEventListener("click", closeGameModal);
  document.getElementById("closeMovieModalBtn").addEventListener("click", closeMovieModal);
  document.getElementById("cancelMovieBtn").addEventListener("click", closeMovieModal);
  document.getElementById("closeMusicModalBtn").addEventListener("click", closeMusicModal);
  document.getElementById("cancelMusicBtn").addEventListener("click", closeMusicModal);
  document.getElementById("closeBookModalBtn").addEventListener("click", closeBookModal);
  document.getElementById("cancelBookBtn").addEventListener("click", closeBookModal);
  document.getElementById("closeMusicFolderModalBtn").addEventListener("click", closeMusicFolderModal);
  document.getElementById("cancelMusicFolderBtn").addEventListener("click", closeMusicFolderModal);
  document.getElementById("closeRandomModalBtn").addEventListener("click", closeRandomModal);
  document.getElementById("closeBulkAddModalBtn").addEventListener("click", closeBulkAddModal);
  document.getElementById("cancelBulkAddBtn").addEventListener("click", closeBulkAddModal);
  document.getElementById("closeStatsModalBtn").addEventListener("click", closeStatsModal);
  document.getElementById("closeSettingsModalBtn").addEventListener("click", closeSettingsModal);
  document.getElementById("closeTrashModalBtn").addEventListener("click", closeTrashModal);
  document.getElementById("emptyTrashBtn").addEventListener("click", handleEmptyTrash);
  document.getElementById("closeImportModeModalBtn").addEventListener("click", closeImportModeModal);
  document.getElementById("importCancelBtn").addEventListener("click", closeImportModeModal);
  document.getElementById("importMergeBtn").addEventListener("click", () => applyPendingImport("merge"));
  document.getElementById("importReplaceBtn").addEventListener("click", () => applyPendingImport("replace"));
  document.getElementById("closeConfirmModalBtn").addEventListener("click", closeConfirmModal);
  document.getElementById("confirmCancelBtn").addEventListener("click", closeConfirmModal);
  dom.confirmAcceptBtn.addEventListener("click", async () => {
    const action = pendingConfirmAction;
    closeConfirmModal();
    if (typeof action === "function") await action();
  });

  [
    [dom.gameModal, closeGameModal],
    [dom.movieModal, closeMovieModal],
    [dom.musicModal, closeMusicModal],
    [dom.bookModal, closeBookModal],
    [dom.musicFolderModal, closeMusicFolderModal],
    [dom.randomModal, closeRandomModal],
    [dom.bulkAddModal, closeBulkAddModal],
    [dom.statsModal, closeStatsModal],
    [dom.settingsModal, closeSettingsModal],
    [dom.trashModal, closeTrashModal],
    [dom.importModeModal, closeImportModeModal],
    [dom.confirmModal, closeConfirmModal],
    [dom.syncModal, closeSyncModal],
    [dom.syncConflictModal, closeSyncConflictModal]
  ].forEach(([backdrop, handler]) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) handler();
    });
  });

  document.getElementById("renameMusicFolderBtn").addEventListener("click", () => {
    if (currentMusicFolder !== "all") openMusicFolderModal(currentMusicFolder);
  });
  document.getElementById("deleteMusicFolderBtn").addEventListener("click", handleDeleteActiveMusicFolder);

  // Переключатели подразделов
  dom.gameModeSwitcher.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setGameMode(btn.dataset.mode));
  });
  dom.movieModeSwitcher.querySelectorAll("[data-movie-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setMovieMode(btn.dataset.movieMode));
  });

  dom.gameTypeSwitch.querySelectorAll("[data-game-type]").forEach((btn) => {
    btn.addEventListener("click", () => setModalGameType(btn.dataset.gameType));
  });
  dom.movieTypeSwitch.querySelectorAll("[data-movie-type]").forEach((btn) => {
    btn.addEventListener("click", () => setModalMovieType(btn.dataset.movieType));
  });
  dom.bulkTypeSwitch.querySelectorAll("[data-bulk-type]").forEach((btn) => {
    btn.addEventListener("click", () => setBulkType(btn.dataset.bulkType));
  });

  // Глобальные клавиши
  document.addEventListener("keydown", (e) => {
    if (byId("explore").open) return;
    const activeModal = getActiveModalBackdrop();

    if (e.key === "Escape") {
      if (activeRatingPopover) {
        closeRatingPopover();
        return;
      }
      if (!dom.confirmModal.hidden) closeConfirmModal();
      else if (!dom.importModeModal.hidden) closeImportModeModal();
      else if (!dom.trashModal.hidden) closeTrashModal();
      else if (!dom.randomModal.hidden) closeRandomModal();
      else if (!dom.bulkAddModal.hidden) closeBulkAddModal();
      else if (!dom.gameModal.hidden) closeGameModal();
      else if (!dom.movieModal.hidden) closeMovieModal();
      else if (!dom.musicModal.hidden) closeMusicModal();
      else if (dom.bookModal && !dom.bookModal.hidden) closeBookModal();
      else if (!dom.musicFolderModal.hidden) closeMusicFolderModal();
      else if (dom.noteModal && !dom.noteModal.hidden) closeNoteModal();
      else if (!dom.statsModal.hidden) closeStatsModal();
      else if (!dom.settingsModal.hidden) closeSettingsModal();
      else if (!dom.syncModal.hidden) closeSyncModal();
      else if (!dom.syncConflictModal.hidden) closeSyncConflictModal();
      else if (!dom.appSidebar.hidden) closeSidebar();
      else if (currentSection === "notes" && dom.notesTagsPopover && !dom.notesTagsPopover.hidden) {
        dom.notesTagsPopover.hidden = true;
        dom.notesTagsToggleBtn.setAttribute("aria-expanded", "false");
      } else if (currentSection === "notes" && dom.notesFindBar && !dom.notesFindBar.hidden) {
        closeNoteFindBar();
      }
      return;
    }

    if (activeModal) {
      if (e.key === "Tab") trapFocusInContainer(activeModal, e);
      return;
    }

    if (!dom.appSidebar.hidden) {
      if (e.key === "Tab") trapFocusInContainer(dom.appSidebar, e);
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const tag = document.activeElement ? document.activeElement.tagName : "";
    const isEditable = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" ||
      (document.activeElement && document.activeElement.isContentEditable);
    if (isEditable) return;

    if (e.key === "/") {
      e.preventDefault();
      if(currentSection==="diary")return Journal.focusSearch();
      if(currentSection==="finds")return byId("findsWorkspace").querySelector("input").focus();
      if (currentSection === "notes" && dom.notesSearchInput) {
        dom.notesSearchInput.focus();
        dom.notesSearchInput.select();
      } else {
        dom.searchInput.focus();
        dom.searchInput.select();
      }
    } else if (e.code === "KeyN" || e.key.toLowerCase() === "n" || e.key.toLowerCase() === "т") {
      e.preventDefault();
      openActiveAddModal(null);
    }
  });

  document.addEventListener("click", (e) => {
    if (activeRatingPopover && !activeRatingPopover.contains(e.target)) {
      closeRatingPopover();
    }
  });

  window.addEventListener("scroll", () => {
    if (activeRatingPopover) closeRatingPopover();
  }, { passive: true });

  // Фильтры и тулбар
  dom.searchInput.addEventListener("input", (e) => {
    currentSearch = e.target.value.trim().toLowerCase();
    renderItems();
  });
  dom.resetFiltersBtn.addEventListener("click", resetAllFilters);
  dom.platformFilterSelect.addEventListener("change", (e) => {
    currentPlatform = e.target.value;
    renderItems();
  });
  if (dom.bookAuthorFilterSelect) {
    dom.bookAuthorFilterSelect.addEventListener("change", (e) => {
      currentBookAuthor = e.target.value;
      renderItems();
    });
  }
  dom.movieYearFilterSelect.addEventListener("change", (e) => {
    currentMovieYear = e.target.value;
    renderItems();
  });
  dom.genreFilterSelect.addEventListener("change", (e) => {
    currentGenre = e.target.value;
    renderItems();
  });
  if (dom.universeFilterSelect) {
    dom.universeFilterSelect.addEventListener("change", (e) => {
      currentUniverse = e.target.value;
      renderItems();
    });
  }
  dom.extraFilterSelect.addEventListener("change", (e) => {
    currentExtraFilter = e.target.value;
    renderItems();
  });
  dom.sortSelect.addEventListener("change", (e) => {
    setCurrentSort(e.target.value);
    renderItems();
  });
  dom.randomItemBtn.addEventListener("click", () => openRandomModal(false));
  dom.viewGridBtn.addEventListener("click", () => setViewMode("grid"));
  dom.viewTableBtn.addEventListener("click", () => setViewMode("table"));

  // Формы
  dom.gameForm.addEventListener("submit", handleSaveGame);
  bindCtrlEnterSubmit(dom.gameForm);
  dom.deleteGameBtn.addEventListener("click", handleDeleteGame);

  dom.movieForm.addEventListener("submit", handleSaveMovie);
  bindCtrlEnterSubmit(dom.movieForm);
  dom.deleteMovieBtn.addEventListener("click", handleDeleteMovie);

  dom.musicForm.addEventListener("submit", handleSaveMusic);
  bindCtrlEnterSubmit(dom.musicForm);
  dom.deleteMusicBtn.addEventListener("click", handleDeleteMusic);

  dom.bookForm.addEventListener("submit", handleSaveBook);
  bindCtrlEnterSubmit(dom.bookForm);
  dom.deleteBookBtn.addEventListener("click", handleDeleteBook);

  dom.musicFolderForm.addEventListener("submit", handleSaveMusicFolder);

  dom.bulkAddForm.addEventListener("submit", handleBulkAddSubmit);

  dom.gameGenreInput.addEventListener("input", () => renderQuickGenreChips("games"));
  dom.movieGenreInput.addEventListener("input", () => renderQuickGenreChips("movies"));
  dom.musicGenreInput.addEventListener("input", () => renderQuickGenreChips("music"));
  dom.bookGenreInput.addEventListener("input", () => renderQuickGenreChips("books"));

  // Оценки в модалках
  dom.modalRatingInput.addEventListener("input", () => {
    setModalGameRating(normalizeRating(dom.modalRatingInput.value), true);
  });
  dom.ratingMinusBtn.addEventListener("click", () => {
    setModalGameRating(Math.max(0, normalizeRating(modalGameRating - 0.5)));
  });
  dom.ratingPlusBtn.addEventListener("click", () => {
    setModalGameRating(Math.min(10, normalizeRating(modalGameRating + 0.5)));
  });

  dom.movieModalRatingInput.addEventListener("input", () => {
    setModalMovieRating(normalizeRating(dom.movieModalRatingInput.value), true);
  });
  dom.movieRatingMinusBtn.addEventListener("click", () => {
    setModalMovieRating(Math.max(0, normalizeRating(modalMovieRating - 0.5)));
  });
  dom.movieRatingPlusBtn.addEventListener("click", () => {
    setModalMovieRating(Math.min(10, normalizeRating(modalMovieRating + 0.5)));
  });

  dom.musicModalRatingInput.addEventListener("input", () => {
    const raw = dom.musicModalRatingInput.value.trim();
    setModalMusicRating(raw === "" ? 0 : raw, true);
  });
  dom.musicRatingMinusBtn.addEventListener("click", () => {
    setModalMusicRating(Math.max(0, normalizeRating(modalMusicRating - 0.5)));
  });
  dom.musicRatingPlusBtn.addEventListener("click", () => {
    setModalMusicRating(Math.min(10, normalizeRating(modalMusicRating + 0.5)));
  });

  dom.bookModalRatingInput.addEventListener("input", () => {
    const raw = dom.bookModalRatingInput.value.trim();
    setModalBookRating(raw === "" ? 0 : raw, true);
  });
  dom.bookRatingMinusBtn.addEventListener("click", () => {
    setModalBookRating(Math.max(0, normalizeRating(modalBookRating - 0.5)));
  });
  dom.bookRatingPlusBtn.addEventListener("click", () => {
    setModalBookRating(Math.min(10, normalizeRating(modalBookRating + 0.5)));
  });

  // Обложки и постеры: поиск, URL, файл, Drag&Drop, Ctrl+V
  dom.searchCoverBtn.addEventListener("click", handleSearchGameCovers);
  dom.searchPosterBtn.addEventListener("click", handleSearchMoviePosters);
  dom.searchMusicCoverBtn.addEventListener("click", handleSearchMusicCovers);
  dom.searchBookCoverBtn.addEventListener("click", handleSearchBookCovers);
  document.getElementById("fillGameMetaBtn")?.addEventListener("click", () => handleFillMetadataByTitle("game"));
  document.getElementById("fillMovieMetaBtn")?.addEventListener("click", () => handleFillMetadataByTitle("movie"));
  document.getElementById("fillMusicMetaBtn")?.addEventListener("click", () => handleFillMetadataByTitle("music"));
  document.getElementById("fillBookMetaBtn")?.addEventListener("click", () => handleFillMetadataByTitle("book"));

  setupImageDropzone({
    urlInput: dom.coverUrlInput,
    clearBtn: dom.clearCoverBtn,
    previewBox: dom.coverPreviewBox,
    fileInput: dom.coverFileInput,
    dialogEl: dom.gameModalDialog,
    onClearPending: clearPendingGameUpload,
    onUpdatePreview: (url) => updateImagePreview(dom.coverPreviewImg, dom.coverPlaceholder, url),
    onFile: (file) => handleUploadFile(file, "games")
  });

  setupImageDropzone({
    urlInput: dom.posterUrlInput,
    clearBtn: dom.clearPosterBtn,
    previewBox: dom.posterPreviewBox,
    fileInput: dom.posterFileInput,
    dialogEl: dom.movieModalDialog,
    onClearPending: clearPendingMovieUpload,
    onUpdatePreview: (url) => updateImagePreview(dom.posterPreviewImg, dom.posterPlaceholder, url),
    onFile: (file) => handleUploadFile(file, "movies")
  });

  setupImageDropzone({
    urlInput: dom.musicCoverUrlInput,
    clearBtn: dom.clearMusicCoverBtn,
    previewBox: dom.musicCoverPreviewBox,
    fileInput: dom.musicCoverFileInput,
    dialogEl: dom.musicModalDialog,
    onClearPending: clearPendingMusicUpload,
    onUpdatePreview: (url) => updateImagePreview(dom.musicCoverPreviewImg, dom.musicCoverPlaceholder, url),
    onFile: (file) => handleUploadFile(file, "music")
  });

  setupImageDropzone({
    urlInput: dom.bookCoverUrlInput,
    clearBtn: dom.clearBookCoverBtn,
    previewBox: dom.bookCoverPreviewBox,
    fileInput: dom.bookCoverFileInput,
    dialogEl: dom.bookModalDialog,
    onClearPending: clearPendingBookUpload,
    onUpdatePreview: (url) => updateImagePreview(dom.bookCoverPreviewImg, dom.bookCoverPlaceholder, url),
    onFile: (file) => handleUploadFile(file, "books")
  });

  document.addEventListener("paste", (e) => {
    const targetSection = !dom.gameModal.hidden
      ? "games"
      : !dom.movieModal.hidden
        ? "movies"
        : !dom.musicModal.hidden
          ? "music"
          : (dom.bookModal && !dom.bookModal.hidden ? "books" : null);
    if (!targetSection) return;
    const items = e.clipboardData ? e.clipboardData.items : null;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          handleUploadFile(file, targetSection);
        }
        break;
      }
    }
  });

  // Настройки и бэкап
  document.getElementById("exportJsonBtn").addEventListener("click", handleExportJson);
  dom.shareJsonBtn.addEventListener("click", handleShareJson);
  document.getElementById("exportCsvBtn").addEventListener("click", handleExportCsv);
  document.getElementById("importJsonInput").addEventListener("change", handleImportJsonFile);

  setupPasswordToggle(dom.rawgKeyInput, dom.toggleRawgKeyBtn);
  setupPasswordToggle(dom.tmdbKeyInput, dom.toggleTmdbKeyBtn);

  document.getElementById("saveRawgKeyBtn").addEventListener("click", () => {
    settings.rawgKey = dom.rawgKeyInput.value.trim();
    saveSettings(settings);
    showToast("Ключ RAWG сохранён");
  });

  document.getElementById("saveTmdbKeyBtn").addEventListener("click", () => {
    settings.tmdbKey = dom.tmdbKeyInput.value.trim();
    saveSettings(settings);
    showToast("Ключ TMDB сохранён");
  });

  document.getElementById("resetDemoBtn").addEventListener("click", () => {
    if (currentSection === "music" || currentSection === "books" || currentSection === "notes") {
      showToast("Для этого раздела стартовых примеров нет.");
      return;
    }
    const label = currentSection === "movies" ? "фильмов и сериалов" : "игр";
    openConfirmModal(
      `Вернуть примеры (${label})?`,
      `Текущий список раздела «${label}» будет заменён стартовым набором.`,
      "Вернуть примеры",
      async () => {
        if (!await replaceSection(currentSection, cloneList(currentSection === "movies" ? DEFAULT_MOVIES : DEFAULT_GAMES))) return;
        revokeAllCoverObjectUrls();
        renderAll();
        closeSettingsModal();
        showToast("Стартовые примеры восстановлены");
      }
    );
  });

  document.getElementById("clearAllBtn").addEventListener("click", () => {
    const label = currentSection === "movies" ? "Фильмы и сериалы" : currentSection === "music" ? "Музыка" : currentSection === "books" ? "Книги" : currentSection === "notes" ? "Заметки" : "Игры";
    openConfirmModal(
      `Очистить раздел «${label}»?`,
      "Все записи, отзывы и загруженные изображения этого раздела будут удалены.",
      "Очистить раздел",
      async () => {
        if (!await replaceSection(currentSection, [])) return;
        revokeAllCoverObjectUrls();
        renderAll();
        closeSettingsModal();
        showToast("Раздел очищен");
      }
    );
  });
}

// ==========================================
// Навигация по разделам и фильтрация
// ==========================================

function getActiveGames() {
  return games.filter((g) => !g.deletedAt);
}

function getActiveMovies() {
  return movies.filter((m) => !m.deletedAt);
}

function isSessionGame(game) {
  return game && game.gameType === "session";
}

function getModeItems() {
  if (currentSection === "movies") {
    return getActiveMovies().filter((m) => m.mediaType === currentMovieMode);
  }
  if (currentSection === "music") {
    const activeM = getActiveMusic();
    return currentMusicFolder === "all"
      ? activeM
      : activeM.filter((m) => m.folderId === currentMusicFolder);
  }
  if (currentSection === "books") {
    return getActiveBooks();
  }
  if (currentSection === "notes") {
    return getActiveNotes();
  }
  const active = getActiveGames();
  return currentGameMode === "session"
    ? active.filter(isSessionGame)
    : active.filter((g) => !isSessionGame(g));
}

function validateSortForCurrentMode() {
  if (currentSection === "games") {
    if (["year_desc", "year_asc", "pages_desc", "pages_asc"].includes(currentSort)) {
      currentSort = "newest";
    }
    if (currentGameMode === "session" && (currentSort === "hours_desc" || currentSort === "hours_asc")) {
      currentSort = "newest";
    }
  } else if (currentSection === "movies") {
    if (["hours_desc", "hours_asc", "pages_desc", "pages_asc"].includes(currentSort)) {
      currentSort = "newest";
    }
  } else if (currentSection === "books") {
    if (currentSort === "hours_desc" || currentSort === "hours_asc") {
      currentSort = "newest";
    }
  } else if (currentSection === "music") {
    if (["hours_desc", "hours_asc", "year_desc", "year_asc", "pages_desc", "pages_asc"].includes(currentSort)) {
      currentSort = "newest";
    }
  } else if (currentSection === "notes") {
    if (currentSort !== "newest" && currentSort !== "title_asc" && currentSort !== "title_desc") {
      currentSort = "newest";
    }
  } else if (currentSort === "hours_desc" || currentSort === "hours_asc") {
    currentSort = "newest";
  }
}

function setCurrentSort(sortVal) {
  currentSort = sortVal;
  settings.lastSort = sortVal;
  saveSettings(settings);
}

function setCurrentSection(section) {
  const next = ["movies", "music", "books", "notes", "finds", "diary"].includes(section) ? section : "games";
  if (currentSection === next) return;
  if(currentSection==="diary" && Journal.busy())return Journal.flush().then(ok=>{if(ok)setCurrentSection(section)});
  if (currentSection === "notes" && typeof flushNoteAutosave === "function") {
    flushNoteAutosave();
  }
  currentSection = next;
  settings.lastSection = next;
  currentFilter = "all";
  currentPlatform = "all";
  currentBookAuthor = "all";
  currentMovieYear = "all";
  currentGenre = "all";
  currentUniverse = "all";
  currentExtraFilter = "all";
  currentSearch = "";
  dom.searchInput.value = "";
  validateSortForCurrentMode();
  dom.sortSelect.value = currentSort;
  settings.lastSort = currentSort;
  saveSettings(settings);
  renderAll();
}

function setGameMode(mode) {
  const next = mode === "session" ? "session" : "story";
  if (currentGameMode === next) return;
  currentGameMode = next;
  currentFilter = "all";
  settings.lastMode = next;
  if (next === "session" && currentExtraFilter === "platinum") {
    currentExtraFilter = "all";
    dom.extraFilterSelect.value = "all";
  }
  validateSortForCurrentMode();
  dom.sortSelect.value = currentSort;
  settings.lastSort = currentSort;
  saveSettings(settings);
  renderAll();
}

function setMovieMode(mode) {
  const next = mode === "series" ? "series" : "movie";
  if (currentMovieMode === next) return;
  currentMovieMode = next;
  currentFilter = "all";
  currentMovieYear = "all";
  settings.lastMovieMode = next;
  saveSettings(settings);
  renderAll();
}

function renderAll() {
  syncView();
  const writing=currentSection==="diary";
  const finding=currentSection==="finds"||writing;
  byId("diaryWorkspace").hidden=!writing;
  byId("diaryCount").textContent=diary.filter(x=>!x.deletedAt).length;
  if(!writing)Journal.leave();
  byId("findsWorkspace").hidden=!finding||writing;
  byId("findCount").textContent=liveFinds().filter(x=>x.kind==="find").length;
  for (const id of ["resetDemoBtn","clearAllBtn","exportCsvBtn","sidebarStatsBtn","sidebarBulkBtn"]) {
    if(byId(id)) byId(id).disabled=finding;
  }
  if(finding){
    document.body.dataset.section=currentSection;
    document.body.classList.remove("is-notes-section");
    renderSidebarState();
    dom.openAddLabel.textContent=writing?"Сегодня":"Добавить находку";
    dom.statsSummary.textContent=writing?"Дневник":"Находки";
    for(const el of [dom.gameModeSwitcher,dom.movieModeSwitcher,dom.musicFolderBar,dom.notesWorkspace,dom.toolbar,dom.itemsContainer]) el.hidden=true;
    if(writing){Journal.render();return}
    renderFinds();return;
  }
  document.body.dataset.section = currentSection;
  renderStatsSummary();
  renderSidebarState();
  renderModeSwitchers();
  renderModeControls();
  renderTabs();
  renderDynamicFilterOptions();
  renderItems();
}

function renderStatsSummary() {
  if (currentSection === "movies") {
    const activeM = getActiveMovies();
    const filmsCount = activeM.filter((m) => m.mediaType === "movie").length;
    const seriesCount = activeM.length - filmsCount;
    const watched = activeM.filter((m) => m.status === "completed").length;
    dom.statsSummary.textContent = `${pluralizeRussian(activeM.length, "запись", "записи", "записей")} • ${filmsCount} фильм. • ${seriesCount} сериал. • ${watched} просмотр.`;
    return;
  }

  if (currentSection === "music") {
    const activeMu = getActiveMusic();
    const foldersCount = getMusicFolders().length;
    dom.statsSummary.textContent = `${pluralizeRussian(activeMu.length, "исполнитель", "исполнителя", "исполнителей")} • ${pluralizeRussian(foldersCount, "папка", "папки", "папок")}`;
    return;
  }

  if (currentSection === "books") {
    const activeB = getActiveBooks();
    const readCount = activeB.filter((b) => b.status === "completed").length;
    const readingCount = activeB.filter((b) => b.status === "reading").length;
    const pagesSum = Math.round(activeB.reduce((sum, b) => sum + (b.status === "completed" ? (Number(b.totalPages) || Number(b.currentPage) || 0) : (Number(b.currentPage) || 0)), 0));
    dom.statsSummary.textContent = `${pluralizeRussian(activeB.length, "книга", "книги", "книг")} • ${readCount} прочит. • ${readingCount} читаю • ${pagesSum} стр.`;
    return;
  }

  if (currentSection === "notes") {
    const activeN = getActiveNotes();
    const pinnedCount = activeN.filter((n) => n.pinned).length;
    dom.statsSummary.textContent = `${pluralizeRussian(activeN.length, "заметка", "заметки", "заметок")} • ${pinnedCount} закреплено`;
    return;
  }

  const active = getActiveGames();
  const storyGames = active.filter((g) => !isSessionGame(g));
  const sessionCount = active.length - storyGames.length;
  const completed = storyGames.filter((g) => g.status === "completed").length;
  const playing = storyGames.filter((g) => g.status === "playing").length;
  const storyHours = Math.round(storyGames.reduce((sum, g) => sum + (Number(g.hours) || 0), 0) * 10) / 10;

  dom.statsSummary.textContent = `${pluralizeGames(active.length)} • ${completed} пройдено • ${playing} играю • ${sessionCount} сессионных • ${storyHours} ч`;
}

function renderSidebarState() {
  dom.sidebarGamesCount.textContent = String(getActiveGames().length);
  dom.sidebarMoviesCount.textContent = String(getActiveMovies().length);
  if (dom.sidebarMusicCount) {
    dom.sidebarMusicCount.textContent = String(getActiveMusic().length);
  }
  if (dom.sidebarBooksCount) {
    dom.sidebarBooksCount.textContent = String(getActiveBooks().length);
  }
  if (dom.sidebarNotesCount) {
    dom.sidebarNotesCount.textContent = String(getActiveNotes().length);
  }
  if (dom.sidebarTrashCount) {
    dom.sidebarTrashCount.textContent = String(getTrashedItems().length);
  }
  dom.sidebarNav.querySelectorAll("[data-section]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.section === currentSection);
  });

  if (currentSection === "movies") {
    dom.openAddLabel.textContent = currentMovieMode === "series" ? "Добавить сериал" : "Добавить фильм";
  } else if (currentSection === "music") {
    dom.openAddLabel.textContent = "Добавить исполнителя";
  } else if (currentSection === "books") {
    dom.openAddLabel.textContent = "Добавить книгу";
  } else if (currentSection === "notes") {
    dom.openAddLabel.textContent = "Добавить заметку";
  } else {
    dom.openAddLabel.textContent = "Добавить игру";
  }
}

function renderModeSwitchers() {
  const isMovies = currentSection === "movies";
  const isMusic = currentSection === "music";
  const isBooks = currentSection === "books";
  const isNotes = currentSection === "notes";
  dom.gameModeSwitcher.hidden = isMovies || isMusic || isBooks || isNotes;
  dom.movieModeSwitcher.hidden = !isMovies;
  dom.musicFolderBar.hidden = !isMusic;
  if (dom.notesWorkspace) dom.notesWorkspace.hidden = !isNotes;
  if (dom.toolbar) dom.toolbar.hidden = isNotes;
  if (dom.itemsContainer) dom.itemsContainer.hidden = isNotes;
  document.body.classList.toggle("is-notes-section", isNotes);

  if (isNotes || isBooks) {
    return;
  } else if (isMusic) {
    renderMusicFolderBar();
  } else if (!isMovies) {
    const active = getActiveGames();
    const storyCount = active.filter((g) => !isSessionGame(g)).length;
    dom.storyModeCount.textContent = String(storyCount);
    dom.sessionModeCount.textContent = String(active.length - storyCount);

    dom.gameModeSwitcher.querySelectorAll("[data-mode]").forEach((btn) => {
      const isActive = btn.dataset.mode === currentGameMode;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  } else {
    const activeM = getActiveMovies();
    const movieCount = activeM.filter((m) => m.mediaType === "movie").length;
    dom.movieModeCount.textContent = String(movieCount);
    dom.seriesModeCount.textContent = String(activeM.length - movieCount);

    dom.movieModeSwitcher.querySelectorAll("[data-movie-mode]").forEach((btn) => {
      const isActive = btn.dataset.movieMode === currentMovieMode;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }
}

function renderModeControls() {
  const isMovies = currentSection === "movies";
  const isMusic = currentSection === "music";
  const isBooks = currentSection === "books";
  const isNotes = currentSection === "notes";
  const isGamesSession = currentSection === "games" && currentGameMode === "session";

  dom.statusTabs.hidden = isGamesSession || isMusic || isNotes;
  dom.platformFilterSelect.hidden = isMovies || isMusic || isBooks || isNotes;
  if (dom.bookAuthorFilterSelect) dom.bookAuthorFilterSelect.hidden = !isBooks;
  dom.movieYearFilterSelect.hidden = !isMovies;
  dom.extraFilterSelect.hidden = isNotes;
  dom.randomItemBtn.hidden = isNotes;
  dom.viewSwitchGroup.hidden = isNotes;
  dom.searchInput.placeholder = isNotes
    ? "Поиск по заголовку, тексту или тегу (/)..."
    : isBooks
      ? "Поиск по названию, автору, жанру или отзыву (/)..."
      : "Поиск по названию, жанру или отзыву (/)...";

  dom.sortSelect.querySelectorAll("[data-games-story-only]").forEach((opt) => {
    opt.hidden = isMovies || isMusic || isBooks || isNotes || isGamesSession;
  });
  dom.sortSelect.querySelectorAll("[data-movies-only]").forEach((opt) => {
    opt.hidden = !isMovies && !isBooks;
  });
  dom.sortSelect.querySelectorAll("[data-books-only]").forEach((opt) => {
    opt.hidden = !isBooks;
  });
  dom.sortSelect.querySelectorAll("[data-has-rating]").forEach((opt) => {
    opt.hidden = isNotes;
  });
  dom.extraFilterSelect.querySelectorAll("[data-games-story-only]").forEach((opt) => {
    opt.hidden = isMovies || isMusic || isBooks || isNotes || isGamesSession;
  });
}

function pluralizeRussian(n, one, few, many) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return `${n} ${many}`;
  if (last === 1) return `${n} ${one}`;
  if (last >= 2 && last <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
}

function pluralizeGames(n) {
  return pluralizeRussian(n, "игра", "игры", "игр");
}

function renderTabs() {
  if (currentSection === "music" || currentSection === "notes" || (currentSection === "games" && currentGameMode === "session")) return;

  const isMovies = currentSection === "movies";
  const isBooks = currentSection === "books";
  const order = isBooks ? BOOK_STATUS_ORDER : isMovies ? MOVIE_STATUS_ORDER : STATUS_ORDER;
  const meta = isBooks ? BOOK_STATUS_META : isMovies ? MOVIE_STATUS_META : STATUS_META;
  const items = getModeItems();

  const counts = { all: items.length };
  order.forEach((key) => {
    counts[key] = 0;
  });
  items.forEach((item) => {
    if (counts[item.status] !== undefined) counts[item.status] += 1;
  });

  dom.statusTabs.innerHTML = "";
  ["all", ...order].forEach((key) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tab-btn${currentFilter === key ? " active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(currentFilter === key));
    btn.innerHTML = `${escapeHtml(isMovies && key === "waiting" ? (currentMovieMode === "series" ? "Жду новый сезон" : "Жду фильм") : meta[key].label)} <span class="tab-count">${counts[key]}</span>`;
    btn.addEventListener("click", () => {
      currentFilter = key;
      renderTabs();
      renderItems();
    });
    dom.statusTabs.appendChild(btn);
  });
}

function renderDynamicFilterOptions() {
  const modeItems = getModeItems();
  const genres = new Set();

  if (currentSection === "games") {
    const platforms = new Set();
    modeItems.forEach((g) => {
      if (g.platform && g.platform.trim()) platforms.add(g.platform.trim());
      parseGenres(g.genre).forEach((tag) => genres.add(tag));
    });
    const sortedPlatforms = Array.from(platforms).sort((a, b) => a.localeCompare(b, "ru"));
    if (currentPlatform !== "all" && !platforms.has(currentPlatform)) currentPlatform = "all";
    fillSelectOptions(dom.platformFilterSelect, "Все платформы", sortedPlatforms, currentPlatform);
  } else if (currentSection === "movies") {
    const years = new Set();
    modeItems.forEach((m) => {
      if (m.releaseYear) years.add(String(m.releaseYear));
      parseGenres(m.genre).forEach((tag) => genres.add(tag));
    });
    const sortedYears = Array.from(years).sort((a, b) => b.localeCompare(a));
    if (currentMovieYear !== "all" && !years.has(currentMovieYear)) currentMovieYear = "all";
    fillSelectOptions(dom.movieYearFilterSelect, "Все годы", sortedYears, currentMovieYear);
  } else if (currentSection === "books") {
    const authors = new Set();
    modeItems.forEach((b) => {
      if (b.author && b.author.trim()) authors.add(b.author.trim());
      parseGenres(b.genre).forEach((tag) => genres.add(tag));
    });
    const sortedAuthors = Array.from(authors).sort((a, b) => a.localeCompare(b, "ru"));
    if (currentBookAuthor !== "all" && !authors.has(currentBookAuthor)) currentBookAuthor = "all";
    if (dom.bookAuthorFilterSelect) {
      fillSelectOptions(dom.bookAuthorFilterSelect, "Все авторы", sortedAuthors, currentBookAuthor);
    }
  } else if (currentSection === "notes") {
    modeItems.forEach((n) => {
      parseGenres(n.tag).forEach((tag) => genres.add(tag));
    });
  } else {
    modeItems.forEach((m) => {
      parseGenres(m.genre).forEach((tag) => genres.add(tag));
    });
  }

  const sortedGenres = Array.from(genres).sort((a, b) => a.localeCompare(b, "ru"));
  if (currentGenre !== "all" && !genres.has(currentGenre)) currentGenre = "all";
  fillSelectOptions(dom.genreFilterSelect, currentSection === "notes" ? "Все теги" : "Все жанры", sortedGenres, currentGenre);

  if (dom.universeFilterSelect) {
    const universes = new Set();
    if (currentSection !== "notes") {
      modeItems.forEach((item) => {
        const u = String(item.universe || "").trim();
        if (u) universes.add(u);
      });
    }
    const sortedUniverses = Array.from(universes).sort((a, b) => a.localeCompare(b, "ru"));
    if (currentUniverse !== "all" && !universes.has(currentUniverse)) currentUniverse = "all";
    fillSelectOptions(dom.universeFilterSelect, "Все франшизы", sortedUniverses, currentUniverse);
    dom.universeFilterSelect.hidden = sortedUniverses.length === 0;
  }

  const allNoteTags = new Set(POPULAR_NOTE_TAGS);
  getActiveNotes().forEach((n) => parseGenres(n.tag).forEach((t) => allNoteTags.add(t)));
  dom.noteTagSuggestions.innerHTML = "";
  allNoteTags.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    dom.noteTagSuggestions.appendChild(opt);
  });

  // Подсказки жанров для игр, кино и музыки
  const allGameGenres = new Set(POPULAR_GENRES);
  getActiveGames().forEach((g) => parseGenres(g.genre).forEach((t) => allGameGenres.add(t)));
  dom.genreSuggestions.innerHTML = "";
  allGameGenres.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g;
    dom.genreSuggestions.appendChild(opt);
  });

  const allMovieGenres = new Set(POPULAR_MOVIE_GENRES);
  getActiveMovies().forEach((m) => parseGenres(m.genre).forEach((t) => allMovieGenres.add(t)));
  dom.movieGenreSuggestions.innerHTML = "";
  allMovieGenres.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g;
    dom.movieGenreSuggestions.appendChild(opt);
  });

  const allMusicGenres = new Set(POPULAR_MUSIC_GENRES);
  getActiveMusic().forEach((m) => parseGenres(m.genre).forEach((t) => allMusicGenres.add(t)));
  dom.musicGenreSuggestions.innerHTML = "";
  allMusicGenres.forEach((g) => {
    const opt = document.createElement("option");
    opt.value = g;
    dom.musicGenreSuggestions.appendChild(opt);
  });

  if (dom.bookGenreSuggestions) {
    const allBookGenres = new Set(POPULAR_BOOK_GENRES);
    getActiveBooks().forEach((b) => parseGenres(b.genre).forEach((t) => allBookGenres.add(t)));
    dom.bookGenreSuggestions.innerHTML = "";
    allBookGenres.forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g;
      dom.bookGenreSuggestions.appendChild(opt);
    });
  }

  if (dom.bookAuthorSuggestions) {
    const allAuthors = new Set();
    getActiveBooks().forEach((b) => {
      if (b.author && b.author.trim()) allAuthors.add(b.author.trim());
    });
    dom.bookAuthorSuggestions.innerHTML = "";
    Array.from(allAuthors).sort((a, b) => a.localeCompare(b, "ru")).forEach((a) => {
      const opt = document.createElement("option");
      opt.value = a;
      dom.bookAuthorSuggestions.appendChild(opt);
    });
  }
}

function fillSelectOptions(selectEl, allLabel, items, selectedVal) {
  selectEl.innerHTML = "";
  const defaultOpt = document.createElement("option");
  defaultOpt.value = "all";
  defaultOpt.textContent = allLabel;
  selectEl.appendChild(defaultOpt);

  items.forEach((item) => {
    const opt = document.createElement("option");
    opt.value = item;
    opt.textContent = item;
    if (selectedVal === item) opt.selected = true;
    selectEl.appendChild(opt);
  });
}

function hasAnyActiveFilter() {
  return (
    (currentSection !== "music" && currentSection !== "notes" && !(currentSection === "games" && currentGameMode === "session") && currentFilter !== "all") ||
    (currentSection === "games" && currentPlatform !== "all") ||
    (currentSection === "books" && currentBookAuthor !== "all") ||
    (currentSection === "movies" && currentMovieYear !== "all") ||
    currentGenre !== "all" ||
    (currentSection !== "notes" && currentUniverse !== "all") ||
    (currentSection !== "notes" && currentExtraFilter !== "all") ||
    currentSearch !== ""
  );
}

function updateResetFiltersButton() {
  dom.resetFiltersBtn.hidden = !hasAnyActiveFilter();
}

function resetAllFilters() {
  currentFilter = "all";
  currentPlatform = "all";
  currentBookAuthor = "all";
  currentMovieYear = "all";
  currentGenre = "all";
  currentUniverse = "all";
  currentExtraFilter = "all";
  currentSearch = "";
  dom.searchInput.value = "";
  dom.platformFilterSelect.value = "all";
  if (dom.bookAuthorFilterSelect) dom.bookAuthorFilterSelect.value = "all";
  dom.movieYearFilterSelect.value = "all";
  dom.genreFilterSelect.value = "all";
  if (dom.universeFilterSelect) dom.universeFilterSelect.value = "all";
  dom.extraFilterSelect.value = "all";
  renderTabs();
  renderItems();
}

function getFilteredItems() {
  const isMovies = currentSection === "movies";
  const isMusic = currentSection === "music";
  const isBooks = currentSection === "books";
  const isNotes = currentSection === "notes";
  return getModeItems()
    .filter((item) => isMusic || isNotes || (!isMovies && !isBooks && currentGameMode === "session") || currentFilter === "all" || item.status === currentFilter)
    .filter((item) => isMovies || isMusic || isBooks || isNotes || currentPlatform === "all" || (item.platform || "").trim() === currentPlatform)
    .filter((item) => !isBooks || currentBookAuthor === "all" || (item.author || "").trim() === currentBookAuthor)
    .filter((item) => !isMovies || currentMovieYear === "all" || String(item.releaseYear || "") === currentMovieYear)
    .filter((item) => currentGenre === "all" || parseGenres(isNotes ? item.tag : item.genre).includes(currentGenre))
    .filter((item) => isNotes || currentUniverse === "all" || String(item.universe || "").trim() === currentUniverse)
    .filter((item) => {
      if (isNotes) return true;
      if (currentExtraFilter === "unrated") return !(item.rating > 0);
      if (currentExtraFilter === "nocover") return !item.cover;
      if (currentExtraFilter === "platinum") return currentSection === "games" && Boolean(item.platinum);
      return true;
    })
    .filter((item) => {
      if (!currentSearch) return true;
      if ([item.universe, item.category].some(x => x?.toLowerCase().includes(currentSearch))) return true;
      const haystack = isNotes
        ? `${item.title || ""} ${item.text || ""} ${item.tag || ""}`.toLowerCase()
        : `${item.title} ${item.author || ""} ${item.review || ""} ${item.platform || ""} ${item.genre || ""} ${item.releaseYear || ""} ${item.era || ""}`.toLowerCase();
      return haystack.includes(currentSearch);
    })
    .sort((a, b) => {
      const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;

      if (currentSort === "rating_desc") {
        return (b.rating || 0) - (a.rating || 0) || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "rating_asc") {
        return (a.rating || 0) - (b.rating || 0) || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "hours_desc") {
        return (Number(b.hours) || 0) - (Number(a.hours) || 0) || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "hours_asc") {
        return (Number(a.hours) || 0) - (Number(b.hours) || 0) || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "pages_desc") {
        return (Number(b.totalPages) || Number(b.currentPage) || 0) - (Number(a.totalPages) || Number(a.currentPage) || 0) || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "pages_asc") {
        const ap = Number(a.totalPages) || Number(a.currentPage) || 999999;
        const bp = Number(b.totalPages) || Number(b.currentPage) || 999999;
        return ap - bp || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "year_desc") {
        return (Number(b.releaseYear) || 0) - (Number(a.releaseYear) || 0) || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "year_asc") {
        const ay = Number(a.releaseYear) || 9999;
        const by = Number(b.releaseYear) || 9999;
        return ay - by || toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
      }
      if (currentSort === "title_asc") {
        return a.title.localeCompare(b.title, "ru");
      }
      if (currentSort === "title_desc") {
        return b.title.localeCompare(a.title, "ru");
      }
      return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
    });
}

async function handleCopyFilteredList() {
  const list = getFilteredItems();
  if (list.length === 0) {
    showToast("Список пуст — нечего копировать");
    return;
  }

  const lines = list.map((item) => {
    if (currentSection === "notes") {
      const tagPart = item.tag ? ` [${item.tag}]` : "";
      const head = item.title ? `${item.title}${tagPart}` : `Заметка${tagPart}`;
      return item.text ? `${head}\n${item.text}` : head;
    }
    const ratingPart = item.rating > 0 ? `${formatRating(item.rating)}/10` : "Без оценки";
    if (currentSection === "music") {
      const eraPart = item.era ? ` (${item.era})` : "";
      const folderName = getMusicFolderName(item.folderId);
      const folderPart = folderName ? ` • ${folderName}` : "";
      return `${item.title}${eraPart} — ${ratingPart}${folderPart}`;
    }
    if (currentSection === "books") {
      const authorPart = item.author ? ` — ${item.author}` : "";
      const yearPart = item.releaseYear ? ` (${item.releaseYear})` : "";
      const statusLabel = BOOK_STATUS_META[item.status] ? BOOK_STATUS_META[item.status].label : item.status;
      const pagesPart = formatBookPages(item) ? ` • ${formatBookPages(item)}` : "";
      return `${item.title}${authorPart}${yearPart} — ${ratingPart} — ${statusLabel}${pagesPart}`;
    }
    if (currentSection === "movies") {
      const yearPart = item.releaseYear ? ` (${item.releaseYear})` : "";
      const statusLabel = MOVIE_STATUS_META[item.status] ? MOVIE_STATUS_META[item.status].label : item.status;
      const epPart = item.mediaType === "series" && (item.season || item.episode)
        ? ` • ${formatSeriesProgress(item)}`
        : "";
      return `${item.title}${yearPart} — ${ratingPart} — ${statusLabel}${epPart}`;
    }
    if (isSessionGame(item)) {
      const plat = item.platform ? ` • ${item.platform}` : "";
      return `${item.title} — ${ratingPart} — Сессионная${plat}`;
    }
    const statusLabel = STATUS_META[item.status] ? STATUS_META[item.status].label : item.status;
    const hoursPart = Number(item.hours) > 0 ? ` (${item.hours} ч)` : "";
    return `${item.title} — ${ratingPart} — ${statusLabel}${hoursPart}`;
  });

  const text = lines.join("\n");
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast(`Скопировано записей: ${list.length}`);
  } catch {
    showToast("Не удалось скопировать в буфер обмена");
  }
}

function getRandomPool() {
  const modeItems = getModeItems();
  if (hasAnyActiveFilter()) {
    const filtered = getFilteredItems();
    if (filtered.length > 0) return filtered;
  }
  if (currentSection === "movies" || currentGameMode === "story") {
    const planned = modeItems.filter((item) => item.status === "planned");
    if (planned.length > 0) return planned;
  }
  return modeItems;
}

function openRandomModal(avoidRepeat = false) {
  closeRatingPopover();
  const pool = getRandomPool();
  if (pool.length === 0) {
    showToast("В этом разделе пока нет записей для выбора");
    return;
  }

  let candidates = pool;
  if (avoidRepeat && pool.length > 1 && lastRandomItemId) {
    candidates = pool.filter((item) => item.id !== lastRandomItemId);
  }
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  lastRandomItemId = pick.id;

  dom.randomModalBody.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.className = "random-card";

  const coverBox = document.createElement("div");
  coverBox.className = "random-cover-wrap";
  const img = createSafeCoverImg(resolveCoverDisplaySrc(pick), pick.title, "random-cover", currentSection, pick);
  coverBox.appendChild(img);
  const title = document.createElement("h3");
  title.className = "random-title";
  title.textContent = pick.title;

  const isMovies = currentSection === "movies";
  const isMusic = currentSection === "music";
  const isBooks = currentSection === "books";
  const statusText = isMusic
    ? (getMusicFolderName(pick.folderId) || "Без папки")
    : isBooks
      ? BOOK_STATUS_META[pick.status].label
      : isMovies
        ? MOVIE_STATUS_META[pick.status].label
        : (isSessionGame(pick) ? "Сессионная" : STATUS_META[pick.status].label);

  const metaParts = [statusText];
  if (isBooks && pick.author) metaParts.push(pick.author);
  if (isMusic && pick.era) metaParts.push(pick.era);
  if ((isMovies || isBooks) && pick.releaseYear) metaParts.push(String(pick.releaseYear));
  if (!isMovies && !isMusic && !isBooks && pick.platform) metaParts.push(pick.platform);
  if (pick.genre) metaParts.push(pick.genre);
  if (!isMovies && !isMusic && !isBooks && !isSessionGame(pick) && Number(pick.hours) > 0) metaParts.push(`${pick.hours} ч`);

  const meta = document.createElement("p");
  meta.className = "random-meta";
  meta.textContent = metaParts.join(" • ");

  const actions = document.createElement("div");
  actions.className = "random-actions";

  const activeStatus = isBooks ? "reading" : isMovies ? "watching" : "playing";
  if (!isMusic && (isMovies || isBooks || !isSessionGame(pick)) && pick.status !== activeStatus) {
    const startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.className = "btn btn-primary";
    startBtn.textContent = isBooks ? "Начать читать" : isMovies ? "Начать смотреть" : "Начать играть";
    startBtn.addEventListener("click", async () => {
      if (isBooks) {
        await updateBookField(pick.id, { status: "reading" });
      } else if (isMovies) {
        await updateMovieField(pick.id, { status: "watching" });
      } else {
        await updateGameField(pick.id, { status: "playing" });
      }
      closeRandomModal();
      showToast(`«${pick.title}» теперь в «${isBooks ? "Читаю" : isMovies ? "Смотрю" : "Играю"}»`);
    });
    actions.appendChild(startBtn);
  }

  const rerollBtn = document.createElement("button");
  rerollBtn.type = "button";
  rerollBtn.className = "btn btn-secondary";
  rerollBtn.textContent = "Перекрутить";
  rerollBtn.addEventListener("click", () => openRandomModal(true));

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "btn btn-ghost";
  editBtn.textContent = "Редактировать";
  editBtn.addEventListener("click", () => {
    closeRandomModal();
    openActiveAddModal(pick.id);
  });

  actions.append(rerollBtn, editBtn);
  wrap.append(coverBox, title, meta, actions);
  dom.randomModalBody.appendChild(wrap);
  spinChoice(pool, pick);

  if (dom.randomModal.hidden) {
    openModalWithFocus(dom.randomModal, rerollBtn);
  }
}

function closeRandomModal() {
  closeModalAndRestoreFocus(dom.randomModal);
}

// ==========================================
// Массовое добавление (Игры / Кино)
// ==========================================

function setBulkType(type) {
  bulkPrimaryType = type === "secondary" ? "secondary" : "primary";
  dom.bulkTypeSwitch.querySelectorAll("[data-bulk-type]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.bulkType === bulkPrimaryType);
  });

  if (currentSection === "movies") {
    dom.bulkStatusField.hidden = false;
    dom.bulkPlatformField.hidden = true;
  } else {
    dom.bulkStatusField.hidden = bulkPrimaryType === "secondary";
    dom.bulkPlatformField.hidden = false;
  }
}

function openBulkAddModal() {
  if (currentSection === "music" || currentSection === "notes") {
    showToast("Массовое добавление доступно для разделов «Игры» и «Фильмы и сериалы».");
    return;
  }
  closeRatingPopover();
  dom.bulkTitlesInput.value = "";

  const isMovies = currentSection === "movies";
  const btns = dom.bulkTypeSwitch.querySelectorAll("[data-bulk-type]");
  btns[0].textContent = isMovies ? "Фильмы" : "Сюжетные";
  btns[1].textContent = isMovies ? "Сериалы" : "Сессионные";

  const order = isMovies ? MOVIE_STATUS_ORDER : STATUS_ORDER;
  const meta = isMovies ? MOVIE_STATUS_META : STATUS_META;
  dom.bulkStatusSelect.innerHTML = "";
  order.forEach((key) => {
    const opt = document.createElement("option");
    opt.value = key;
    opt.textContent = meta[key].label;
    dom.bulkStatusSelect.appendChild(opt);
  });

  if (isMovies) {
    setBulkType(currentMovieMode === "series" ? "secondary" : "primary");
    dom.bulkTitlesInput.placeholder = "Интерстеллар\nДюна\nНачало";
  } else {
    setBulkType(currentGameMode === "session" ? "secondary" : "primary");
    dom.bulkTitlesInput.placeholder = "Hades II\nOuter Wilds\nDisco Elysium";
  }

  dom.bulkStatusSelect.value = currentFilter !== "all" ? currentFilter : "planned";
  openModalWithFocus(dom.bulkAddModal, dom.bulkTitlesInput);
}

function closeBulkAddModal() {
  closeModalAndRestoreFocus(dom.bulkAddModal);
}

async function handleBulkAddSubmit(e) {
  e.preventDefault();
  const lines = dom.bulkTitlesInput.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return;

  const isMovies = currentSection === "movies";
  const existingTitles = new Set(
    (isMovies ? getActiveMovies() : getActiveGames()).map((i) => i.title.trim().toLowerCase())
  );
  const nowMs = Date.now();
  let added = 0;
  let failed = false;

  for (let i = 0; i < lines.length; i++) {
    const title = lines[i];
    const norm = title.toLowerCase();
    if (existingTitles.has(norm)) continue;
    const itemIso = new Date(nowMs + (lines.length - i)).toISOString();

    if (isMovies) {
      const mediaType = bulkPrimaryType === "secondary" ? "series" : "movie";
      const entry = {
        id: generateId("movie"),
        title,
        cover: "",
        mediaType,
        status: dom.bulkStatusSelect.value,
        releaseYear: "",
        genre: "",
        season: mediaType === "series" ? 1 : 0,
        episode: 0,
        rating: 0,
        ratingScale: 10,
        link: "",
        createdAt: itemIso,
        updatedAt: itemIso,
        deletedAt: null,
        review: ""
      };
      if (!await persistPutItem("movies", entry, [entry,...movies])) {failed=true;break;}
      movies.unshift(entry);
    } else {
      const gameType = bulkPrimaryType === "secondary" ? "session" : "story";
      const status = gameType === "session" ? "playing" : dom.bulkStatusSelect.value;
      const entry = {
        id: generateId("game"),
        title,
        cover: "",
        gameType,
        status,
        platform: dom.bulkPlatformInput.value.trim(),
        genre: "",
        hours: 0,
        rating: 0,
        ratingScale: 10,
        link: "",
        platinum: false,
        playthroughs: gameType === "story" && status === "completed" ? 1 : 0,
        createdAt: itemIso,
        updatedAt: itemIso,
        deletedAt: null,
        review: ""
      };
      if (!await persistPutItem("games", entry, [entry,...games])) {failed=true;break;}
      games.unshift(entry);
    }

    existingTitles.add(norm);
    added += 1;
  }

  renderAll();
  if (failed) { showToast("Добавлено: "+added+". Запись прервана. Проверь свободное место."); return; }
  closeBulkAddModal();
  const skipped = lines.length - added;
  showToast(
    skipped > 0
      ? `Добавлено: ${added}, пропущено дублей: ${skipped}`
      : `Добавлено: ${added}`
  );
}

// ==========================================
// Рендер карточек и таблицы (Игры + Кино)
// ==========================================

function renderItems() {
  if(currentSection==="diary")return Journal.render();
  if(currentSection==="finds")return renderFinds();
  updateResetFiltersButton();
  closeRatingPopover();

  if (currentSection === "notes") {
    renderNotesWorkspace();
    return;
  }

  const modeItems = getModeItems();
  const list = getFilteredItems();
  dom.itemsContainer.innerHTML = "";

  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const emptyLabel = currentSection === "movies"
      ? (currentMovieMode === "series" ? "В разделе сериалов пока пусто." : "В разделе фильмов пока пусто.")
      : currentSection === "music"
        ? "В разделе музыки пока пусто."
        : currentSection === "books"
          ? "В разделе книг пока пусто."
          : currentSection === "notes"
          ? "Заметок пока нет — напиши первую в форме выше."
          : (currentGameMode === "session" ? "В разделе сессионных игр пока пусто." : "В разделе сюжетных игр пока пусто.");
    const msg = modeItems.length === 0 ? emptyLabel : "По текущему фильтру ничего не нашлось.";
    empty.innerHTML = `<p>${escapeHtml(msg)}</p>`;

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "btn btn-primary";
    if (modeItems.length === 0) {
      actionBtn.textContent = "+ Добавить";
      actionBtn.addEventListener("click", () => openActiveAddModal(null));
    } else {
      actionBtn.textContent = "Сбросить фильтры";
      actionBtn.addEventListener("click", resetAllFilters);
    }
    empty.appendChild(actionBtn);
    dom.itemsContainer.appendChild(empty);
    return;
  }

  if (currentSection === "notes") {
    const grid = document.createElement("div");
    grid.className = "notes-grid";
    list.forEach((item) => {
      grid.appendChild(buildNoteCardElement(item));
    });
    dom.itemsContainer.appendChild(grid);
    return;
  }

  if (currentView === "table") {
    renderTableView(list);
  } else {
    renderGridView(list);
  }
}

function buildItemCardElement(item) {
  if(currentView==="posters"){
    const b=action("",()=>showRecord(currentSection,item),"showcase-card");
    const status=(currentSection==="movies"?MOVIE_STATUS_META:currentSection==="books"?BOOK_STATUS_META:STATUS_META)[item.status]?.label;
    b.append(createSafeCoverImg(resolveCoverDisplaySrc(item),item.title,"",currentSection,item),
      element("span",[item.title,status,item.rating?item.rating+"/10":""].filter(Boolean).join(" · ")));
    b.dataset.itemId=item.id;
    return b;
  }
  if (currentSection === "movies") return buildMovieCardElement(item);
  if (currentSection === "music") return buildMusicCardElement(item);
  if (currentSection === "books") return buildBookCardElement(item);
  if (currentSection === "notes") return buildNoteCardElement(item);
  return buildGameCardElement(item);
}

function renderBatch(container,list,build){
  let offset=0;
  const startScroll=window.scrollY;
  const button=action("Показать ещё",append);
  const more=container.tagName==="TBODY"?document.createElement("tr"):button;
  if(more!==button){const cell=more.insertCell();cell.colSpan=12;cell.append(button)}
  function append(){
    more.remove();
    const end=Math.min(offset+(offset?120:Math.max(120,Math.ceil(startScroll/100)*6)),list.length);
    const frag=document.createDocumentFragment();
    while(offset<end)frag.append(build(list[offset++]));
    container.insertBefore(frag,container.querySelector(".add-card-tile"));
    if(offset<list.length){
      container.insertBefore(more,container.querySelector(".add-card-tile"));
      if("IntersectionObserver" in window){
        const observer=new IntersectionObserver(entries=>{
          if(!more.isConnected){observer.disconnect();return}
          if(entries[0].isIntersecting){observer.disconnect();append()}
        },{rootMargin:"500px"});
        observer.observe(more);
        button.onclick=()=>{observer.disconnect();append()};
      }
    }
  }
  append();
}
function renderGridView(list) {
  const grid = document.createElement("div");
  grid.className = "cards-grid";

  renderBatch(grid,list,buildItemCardElement);

  const addTile = document.createElement("button");
  addTile.type = "button";
  addTile.className = "add-card-tile";
  addTile.innerHTML = "<span>+ Добавить</span>";
  addTile.addEventListener("click", () => openActiveAddModal(null));
  grid.appendChild(addTile);

  dom.itemsContainer.appendChild(grid);
}

function buildTableRowElement(item) {
  if (currentSection === "movies") return buildMovieTableRow(item);
  if (currentSection === "music") return buildMusicTableRow(item);
  if (currentSection === "books") return buildBookTableRow(item);
  return buildGameTableRow(item);
}

function renderTableView(list) {
  const isMovies = currentSection === "movies";
  const isMusic = currentSection === "music";
  const isBooks = currentSection === "books";
  const isGamesSession = currentSection === "games" && currentGameMode === "session";
  const isSeries = isMovies && currentMovieMode === "series";

  const wrap = document.createElement("div");
  wrap.className = "table-wrap";

  const table = document.createElement("table");
  table.className = `games-table${isGamesSession ? " games-table-session" : ""}`;

  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");

  let columns;
  if (isBooks) {
    columns = [
      { label: "Книга", asc: "title_asc", desc: "title_desc", defaultSort: "title_asc" },
      { label: "Статус" },
      { label: "Автор" },
      { label: "Год", asc: "year_asc", desc: "year_desc", defaultSort: "year_desc" },
      { label: "Страницы", asc: "pages_asc", desc: "pages_desc", defaultSort: "pages_desc" },
      { label: "Жанр" },
      { label: "Оценка", asc: "rating_asc", desc: "rating_desc", defaultSort: "rating_desc" },
      { label: "Отзыв" },
      { label: "", isAction: true }
    ];
  } else if (isMusic) {
    columns = [
      { label: "Исполнитель", asc: "title_asc", desc: "title_desc", defaultSort: "title_asc" },
      { label: "Папка" },
      { label: "Год / эпоха" },
      { label: "Жанр" },
      { label: "Оценка", asc: "rating_asc", desc: "rating_desc", defaultSort: "rating_desc" },
      { label: "Заметки" },
      { label: "", isAction: true }
    ];
  } else if (isMovies) {
    columns = [
      { label: isSeries ? "Сериал" : "Фильм", asc: "title_asc", desc: "title_desc", defaultSort: "title_asc" },
      { label: "Статус" },
      { label: "Год", asc: "year_asc", desc: "year_desc", defaultSort: "year_desc" },
      ...(isSeries ? [{ label: "Прогресс" }] : []),
      { label: "Жанр" },
      { label: "Оценка", asc: "rating_asc", desc: "rating_desc", defaultSort: "rating_desc" },
      { label: "Отзыв" },
      { label: "", isAction: true }
    ];
  } else if (isGamesSession) {
    columns = [
      { label: "Игра", asc: "title_asc", desc: "title_desc", defaultSort: "title_asc" },
      { label: "Платформа" },
      { label: "Жанр" },
      { label: "Оценка", asc: "rating_asc", desc: "rating_desc", defaultSort: "rating_desc" },
      { label: "Отзыв" },
      { label: "", isAction: true }
    ];
  } else {
    columns = [
      { label: "Игра", asc: "title_asc", desc: "title_desc", defaultSort: "title_asc" },
      { label: "Статус" },
      { label: "Платформа" },
      { label: "Жанр" },
      { label: "Часы", asc: "hours_asc", desc: "hours_desc", defaultSort: "hours_desc" },
      { label: "Оценка", asc: "rating_asc", desc: "rating_desc", defaultSort: "rating_desc" },
      { label: "Отзыв" },
      { label: "", isAction: true }
    ];
  }

  columns.forEach((col) => {
    const th = document.createElement("th");
    if (col.isAction) {
      th.className = "table-actions-col";
      th.setAttribute("aria-label", "Редактировать");
    } else if (col.asc) {
      const isAsc = currentSort === col.asc;
      const isDesc = currentSort === col.desc;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `table-sort-btn${isAsc || isDesc ? " active" : ""}`;
      const arrow = isAsc ? " ▲" : (isDesc ? " ▼" : "");
      btn.textContent = `${col.label}${arrow}`;
      btn.addEventListener("click", () => {
        const nextSort = isDesc ? col.asc : (isAsc ? col.desc : col.defaultSort);
        setCurrentSort(nextSort);
        dom.sortSelect.value = currentSort;
        renderItems();
      });
      th.appendChild(btn);
    } else {
      th.textContent = col.label;
    }
    headRow.appendChild(th);
  });

  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  renderBatch(tbody,list,buildTableRowElement);

  table.appendChild(tbody);
  wrap.appendChild(table);
  dom.itemsContainer.appendChild(wrap);
}

function refreshItemInUi(updated, patch, targetSection) {
  renderStatsSummary();
  renderSidebarState();
  renderTabs();
  renderDynamicFilterOptions();

  const isMovie = targetSection === true || targetSection === "movies";
  const isMusic = targetSection === "music";
  const isBook = targetSection === "books";
  const isNotes = targetSection === "notes";
  const statusChangedOut = patch.status !== undefined &&
    !isMusic &&
    !isNotes &&
    (isMovie || isBook || currentGameMode === "story") &&
    currentFilter !== "all" &&
    updated.status !== currentFilter;
  const extraMismatch = !isNotes && currentExtraFilter === "unrated" && updated.rating > 0;
  const sortDependsOnField =
    patch.pinned !== undefined ||
    (patch.rating !== undefined && (currentSort === "rating_desc" || currentSort === "rating_asc")) ||
    (patch.hours !== undefined && (currentSort === "hours_desc" || currentSort === "hours_asc")) ||
    ((patch.totalPages !== undefined || patch.currentPage !== undefined) && (currentSort === "pages_desc" || currentSort === "pages_asc")) ||
    (patch.releaseYear !== undefined && (currentSort === "year_desc" || currentSort === "year_asc")) ||
    (patch.title !== undefined && (currentSort === "title_asc" || currentSort === "title_desc"));

  if (statusChangedOut || extraMismatch || sortDependsOnField) {
    renderItems();
    return;
  }

  if (currentView === "table") {
    const existingRow = dom.itemsContainer.querySelector(`tr[data-item-id="${CSS.escape(updated.id)}"]`);
    if (existingRow) {
      existingRow.replaceWith(buildTableRowElement(updated));
      return;
    }
  } else {
    const existingCard = dom.itemsContainer.querySelector(`article[data-item-id="${CSS.escape(updated.id)}"]`);
    if (existingCard) {
      existingCard.replaceWith(buildItemCardElement(updated));
      return;
    }
  }
  renderItems();
}

function setViewMode(mode) {
  currentView = mode;
  viewSettings().mode = mode;
  syncView();
  saveSettings(settings);
  updateViewButtons();
  renderItems();
}

function updateViewButtons() {
  byId("showcase").classList.toggle("active",currentView==="posters");
  dom.viewGridBtn.classList.toggle("active", currentView === "grid");
  dom.viewTableBtn.classList.toggle("active", currentView === "table");
}

function renderQuickGenreChips(section) {
  const inputEl = section === "movies"
    ? dom.movieGenreInput
    : section === "music"
      ? dom.musicGenreInput
      : section === "books"
        ? dom.bookGenreInput
        : dom.gameGenreInput;
  const chipsEl = section === "movies"
    ? dom.movieGenreQuickTags
    : section === "music"
      ? dom.musicGenreQuickTags
      : section === "books"
        ? dom.bookGenreQuickTags
        : dom.genreQuickTags;
  const source = section === "movies"
    ? POPULAR_MOVIE_GENRES
    : section === "music"
      ? POPULAR_MUSIC_GENRES
      : section === "books"
        ? POPULAR_BOOK_GENRES
        : POPULAR_GENRES;

  const activeTags = new Set(parseGenres(inputEl.value));
  chipsEl.innerHTML = "";

  source.forEach((genre) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `genre-chip-btn${activeTags.has(genre) ? " active" : ""}`;
    btn.textContent = genre;
    btn.addEventListener("click", () => {
      const list = parseGenres(inputEl.value);
      const idx = list.indexOf(genre);
      if (idx !== -1) list.splice(idx, 1);
      else list.push(genre);
      inputEl.value = list.join(", ");
      renderQuickGenreChips(section);
    });
    chipsEl.appendChild(btn);
  });
}

// ==========================================
// Модалки добавления / редактирования
// ==========================================

function openActiveAddModal(id) {
  if(currentSection==="diary")return Journal.go(getLocalIsoDate(),true);
  if(currentSection==="finds")return editFind();
  if (currentSection === "movies") {
    openMovieModal(id);
  } else if (currentSection === "music") {
    openMusicModal(id);
  } else if (currentSection === "books") {
    openBookModal(id);
  } else if (currentSection === "notes") {
    if (id) selectNote(id);
    else createNewNoteAndEdit();
  } else {
    openGameModal(id);
  }
}

