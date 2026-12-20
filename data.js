const STORAGE_KEY = "playlog_games_v1";
const MOVIES_STORAGE_KEY = "playlog_movies_v1";
const MUSIC_STORAGE_KEY = "playlog_music_v1";
const NOTES_STORAGE_KEY = "playlog_notes_v1";
const SETTINGS_KEY = "playlog_settings_v1";
const IDB_MIGRATED_KEY = "playlog_idb_migrated_v1";
const MOVIES_SEEDED_KEY = "playlog_movies_seeded_v1";

const DB_NAME = "playlog_db";
const DB_VERSION = 5;
const STORE_NAME = "games";
const MOVIES_STORE_NAME = "movies";
const MUSIC_STORE_NAME = "music";
const NOTES_STORE_NAME = "notes";

const STATUS_ORDER = ["playing", "completed", "planned", "paused", "waiting", "dropped"];

const STATUS_META = {
  all: { label: "Все" },
  playing: { label: "Играю" },
  completed: { label: "Пройдено" },
  planned: { label: "В планах" },
  paused: { label: "На паузе" },
  waiting: { label: "Жду выхода" },
  dropped: { label: "Дропнул" }
};

const MOVIE_STATUS_ORDER = ["watching", "completed", "planned", "paused", "waiting", "dropped"];

const MOVIE_STATUS_META = {
  all: { label: "Все" },
  watching: { label: "Смотрю" },
  completed: { label: "Посмотрел" },
  planned: { label: "В планах" },
  paused: { label: "На паузе" },
  waiting: { label: "Жду выхода" },
  dropped: { label: "Дропнул" }
};

const POPULAR_GENRES = [
  "RPG",
  "Экшен",
  "Шутер",
  "Рогалик",
  "Метроидвания",
  "Инди",
  "Стратегия",
  "Головоломка",
  "Хоррор",
  "Приключения"
];

const POPULAR_MOVIE_GENRES = [
  "Драма",
  "Фантастика",
  "Триллер",
  "Комедия",
  "Боевик",
  "Детектив",
  "Хоррор",
  "Аниме",
  "Мультфильм",
  "Приключения"
];

const POPULAR_MUSIC_GENRES = [
  "Рок",
  "Электроника",
  "Хип-хоп",
  "Инди",
  "Метал",
  "Поп",
  "Джаз",
  "Классика",
  "Эмбиент",
  "Саундтрек"
];

const POPULAR_NOTE_TAGS = [
  "Идеи",
  "Игры",
  "Музыка",
  "Фильмы",
  "Личное",
  "Важное"
];

const STEAM_CATALOG = [
  { name: "The Witcher 3: Wild Hunt", aliases: ["witcher 3", "ведьмак 3"], appId: 292030 },
  { name: "Roboquest", aliases: ["roboquest", "робоквест"], appId: 692890 },
  { name: "MORDHAU", aliases: ["mordhau", "мордхау"], appId: 629760 },
  { name: "Elden Ring", aliases: ["elden ring", "элден ринг"], appId: 1245620 },
  { name: "Hollow Knight", aliases: ["hollow knight", "полый рыцарь"], appId: 367520 },
  { name: "Hades", aliases: ["hades", "аид"], appId: 1145360 },
  { name: "Cyberpunk 2077", aliases: ["cyberpunk", "киберпанк"], appId: 1091500 },
  { name: "Baldur's Gate 3", aliases: ["baldurs gate", "baldur's gate", "bg3", "балдурс"], appId: 1086940 },
  { name: "Red Dead Redemption 2", aliases: ["red dead", "rdr2", "рдр 2"], appId: 1174180 },
  { name: "Portal 2", aliases: ["portal 2", "портал 2"], appId: 620 },
  { name: "Sekiro: Shadows Die Twice", aliases: ["sekiro", "секиро"], appId: 814380 },
  { name: "Disco Elysium", aliases: ["disco elysium", "диско элизиум"], appId: 632470 },
  { name: "Balatro", aliases: ["balatro", "балатро"], appId: 2379780 },
  { name: "Celeste", aliases: ["celeste", "селеста"], appId: 504230 },
  { name: "Stardew Valley", aliases: ["stardew", "стардью"], appId: 413150 },
  { name: "Terraria", aliases: ["terraria", "террария"], appId: 105600 },
  { name: "Factorio", aliases: ["factorio", "факторио"], appId: 427520 },
  { name: "Dead Cells", aliases: ["dead cells", "дед селлс"], appId: 588650 },
  { name: "Slay the Spire", aliases: ["slay the spire"], appId: 646570 },
  { name: "Risk of Rain 2", aliases: ["risk of rain", "ror2"], appId: 632360 },
  { name: "ULTRAKILL", aliases: ["ultrakill", "ультракилл"], appId: 1229490 },
  { name: "Outer Wilds", aliases: ["outer wilds"], appId: 753640 },
  { name: "Subnautica", aliases: ["subnautica", "сабнатика"], appId: 264710 },
  { name: "DOOM Eternal", aliases: ["doom eternal", "дум"], appId: 782330 },
  { name: "God of War", aliases: ["god of war", "бог войны"], appId: 1593500 },
  { name: "Marvel's Spider-Man Remastered", aliases: ["spider-man", "spider man", "человек паук"], appId: 1817070 },
  { name: "Lies of P", aliases: ["lies of p"], appId: 1627720 },
  { name: "The Elder Scrolls V: Skyrim", aliases: ["skyrim", "скайрим"], appId: 489830 },
  { name: "Fallout: New Vegas", aliases: ["new vegas", "нью вегас", "fallout"], appId: 22380 },
  { name: "Control Ultimate Edition", aliases: ["control", "контрол"], appId: 870780 },
  { name: "Persona 5 Royal", aliases: ["persona 5", "персона 5"], appId: 1687950 },
  { name: "Metro Exodus", aliases: ["metro exodus", "метро исход"], appId: 412020 },
  { name: "Resident Evil 4", aliases: ["resident evil 4", "re4"], appId: 2050650 }
];

const DEFAULT_GAMES = [
  {
    id: "witcher-3",
    title: "The Witcher 3: Wild Hunt",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/292030/header.jpg",
    gameType: "story",
    status: "completed",
    platform: "PC",
    genre: "RPG, Приключения",
    hours: 118,
    rating: 10,
    ratingScale: 10,
    link: "https://store.steampowered.com/app/292030/",
    platinum: false,
    playthroughs: 1,
    createdAt: 1734134400000,
    updatedAt: 1734134400000,
    deletedAt: null,
    review: "Одна из лучших сюжетных RPG. Даже второстепенные заказы запоминаются, а дополнение «Кровь и вино» — идеальная точка."
  },
  {
    id: "roboquest",
    title: "Roboquest",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/692890/header.jpg",
    gameType: "session",
    status: "playing",
    platform: "PC",
    genre: "Шутер, Рогалик",
    hours: 0,
    rating: 8.5,
    ratingScale: 10,
    link: "https://store.steampowered.com/app/692890/",
    platinum: false,
    playthroughs: 0,
    createdAt: 1734048000000,
    updatedAt: 1734048000000,
    deletedAt: null,
    review: "Очень бодрый шутер-рогалик с крутым саундтреком и отзывчивой стрельбой. Отлично заходит на пару забегов вечером."
  },
  {
    id: "elden-ring",
    title: "Elden Ring",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg",
    gameType: "story",
    status: "playing",
    platform: "PC",
    genre: "RPG, Экшен",
    hours: 52,
    rating: 9.5,
    ratingScale: 10,
    link: "https://store.steampowered.com/app/1245620/",
    platinum: false,
    playthroughs: 0,
    createdAt: 1733961600000,
    updatedAt: 1733961600000,
    deletedAt: null,
    review: "Огромный мир, где реально интересно сворачивать с дороги. Сейчас исследую окрестности столицы."
  },
  {
    id: "hollow-knight",
    title: "Hollow Knight",
    cover: "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/header.jpg",
    gameType: "story",
    status: "planned",
    platform: "PC",
    genre: "Метроидвания, Инди",
    hours: 0,
    rating: 0,
    ratingScale: 10,
    link: "https://store.steampowered.com/app/367520/",
    platinum: false,
    playthroughs: 0,
    createdAt: 1733875200000,
    updatedAt: 1733875200000,
    deletedAt: null,
    review: ""
  }
];

const DEFAULT_MOVIES = [
  {
    id: "movie-interstellar",
    title: "Интерстеллар",
    cover: "",
    mediaType: "movie",
    status: "completed",
    releaseYear: 2014,
    genre: "Фантастика, Драма",
    season: 0,
    episode: 0,
    rating: 9.5,
    ratingScale: 10,
    link: "https://www.kinopoisk.ru/film/258687/",
    createdAt: 1734134400000,
    updatedAt: 1734134400000,
    deletedAt: null,
    review: "Невероятный саундтрек Ханса Циммера и масштабный визуал космоса."
  },
  {
    id: "series-arcane",
    title: "Аркейн",
    cover: "",
    mediaType: "series",
    status: "watching",
    releaseYear: 2021,
    genre: "Аниме, Фантастика, Драма",
    season: 2,
    episode: 4,
    rating: 9.5,
    ratingScale: 10,
    link: "",
    createdAt: 1734048000000,
    updatedAt: 1734048000000,
    deletedAt: null,
    review: "Каждый кадр как картина, отличный темп и сильные персонажи."
  }
];