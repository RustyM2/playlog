// Run from any directory with node --test tests/library.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function makeContext() {
  const ctx = vm.createContext({Blob, console, setTimeout, clearTimeout});
  for (const name of ["data","storage","library","explore","backup","sync"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname,"..",name+".js"),"utf8"),ctx);
  }
  return ctx;
}

function makeLocalStorage() {
  const store = new Map();
  return {
    store,
    api: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    }
  };
}

function makeFakeSnapshotDb() {
  const snapshots = new Map();
  return {
    snapshots,
    transaction(stores, mode) {
      const tx = { oncomplete: null, onabort: null };
      tx.objectStore = () => ({
        openCursor() {
          const req = {};
          const values = Array.from(snapshots.values());
          let index = 0;
          const next = () => {
            if (index < values.length) {
              req.result = { value: values[index++], continue: next };
            } else {
              req.result = null;
            }
            if (typeof req.onsuccess === "function") req.onsuccess();
          };
          Promise.resolve().then(next);
          return req;
        },
        put(value) { snapshots.set(value.id, value); },
        delete(id) { snapshots.delete(id); }
      });
      if (mode === "readwrite") setTimeout(() => tx.oncomplete && tx.oncomplete(), 0);
      return tx;
    }
  };
}

const context = makeContext();

test("Частичный импорт не меняет игры",async()=>{
  const original = [{id:"g",title:"Game"}];
  Object.assign(context,{
    games:original, movies:[], music:[], books:[], notes:[], dom:{importFileSummary:{}},
    FileReader:class { readAsText(file){this.result=file;this.onload();} },
    openModalWithFocus(){}, closeModalAndRestoreFocus(){}, renderAll(){}, showToast(){},
    closeSettingsModal(){}, saveSnapshot:async()=>true, persistLibrary:async()=>true
  });
  context.handleImportJsonFile({target:{files:[JSON.stringify({notes:[{title:"Note"}]})]}});
  await context.applyPendingImport("replace");
  assert.equal(context.games, original);
  assert.equal(context.notes[0].title,"Note");
});

test("Повторный импорт отличает одноимённые фильмы разных лет",()=>{
  const a = {id:"a",title:"Дюна",releaseYear:1984};
  const b = {id:"b",title:"Дюна",releaseYear:2021};
  assert.equal(context.combineSection([a],[b,{...b,id:"c"}]).length,2);
});

test("После очистки корзины старая копия не возвращает содержание",()=>{
  const old = {id:"x",title:"Game",updatedAt:"2021-01-01"};
  const [marker] = context.replacementRecords([old],[]);
  for (const [a,b] of [[old,marker],[marker,old]]) {
    const [merged] = context.mergeRecords([a],[b],context.normalizeGameRecord);
    assert.ok(merged.purged);
    assert.equal(merged.title,undefined);
  }
});

test("Прогресс сезонов и новые статусы сохраняются",()=>{
  const series = context.normalizeMovieRecord({mediaType:"series",status:"waiting",seasons:[{done:true,rating:8.5}]});
  assert.equal(series.seasons[0].rating,8.5);
  assert.equal(series.status,"waiting");
  assert.equal(context.normalizeGameRecord({status:"paused"}).status,"paused");
  assert.equal(context.normalizeGameRecord({status:"completed"}).playthroughs,1);
});

test("Транзакция сохраняет параллельные изменения с другого устройства",async()=>{
  const writes = {};
  const api = {
    doc:(db,...args)=>args.at(-1),
    runTransaction:(db,fn)=>fn({
      get:async key=>({data:()=>key==="games"?{items:[{id:"remote",title:"Other"}]}:{}}),
      set:(key,value)=>writes[key]=value
    })
  };
  await context.commitCloudLibrary({},api,"test",{
    games:[{id:"local",title:"Mine"}],music:[],movies:[],books:[],notes:[],musicFolders:[]
  });
  assert.equal(writes.games.items.length,2);
  assert.equal(Object.keys(writes).length,6);
});

test("cleanSeasons и cleanHistory отбрасывают мусор, режут переполнение и держат границы оценки",()=>{
  assert.equal(Array.from(context.cleanSeasons("bad")).length,0);
  assert.equal(Array.from(context.cleanHistory(null)).length,0);

  const seasons = Array.from({length:120},(_,i)=>({done:i%2===0,rating:i-10}));
  const cleanedSeasons = context.cleanSeasons(seasons);
  assert.equal(cleanedSeasons.length,99);
  assert.equal(cleanedSeasons[0].rating,0);
  assert.equal(cleanedSeasons[11].done,false);
  assert.equal(cleanedSeasons[11].rating,1);
  assert.equal(cleanedSeasons[5].rating,0);
  assert.equal(cleanedSeasons[98].rating,10);
  assert.equal(context.cleanSeasons([{rating:-3}])[0].rating,0);
  assert.equal(context.cleanSeasons([{rating:4.3}])[0].rating,4.5);

  const history = context.cleanHistory([
    {text:"a",at:"2024-01-01T00:00:00.000Z"},
    {text:123},
    {nope:true},
    {text:"b"},
    {text:"c"},
    {text:"d"},
    {text:"e"},
    {text:"f"}
  ]);
  assert.equal(history.length,5);
  assert.deepEqual(Array.from(history,h=>h.text),["a","b","c","d","e"]);
  assert.equal(history[0].at,"2024-01-01T00:00:00.000Z");
  assert.match(history[1].at,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});

test("combineSection пропускает дубли id, удалённые и дубли названия, но пускает заметки",()=>{
  const list = [
    {id:"a",title:"Дюна",mediaType:"movie",releaseYear:2021},
    {id:"trashed",title:"Старое",mediaType:"movie",releaseYear:2021,deletedAt:"2024-01-01T00:00:00.000Z"}
  ];
  const additions = [
    {id:"a",title:"Другое",mediaType:"movie",releaseYear:2021},
    {id:"dup",title:" дюна ",mediaType:"movie",releaseYear:2021},
    {id:"del",title:"Удалённая кнопка",mediaType:"movie",releaseYear:2021,deletedAt:"2024-02-01T00:00:00.000Z"},
    {id:"other",title:"Дюна",mediaType:"movie",releaseYear:1984},
    {id:"n1",title:"Заметка",text:"a"},
    {id:"n2",title:"Заметка",text:"b"}
  ];
  const merged = context.combineSection(list,additions);
  assert.deepEqual(Array.from(merged,x=>x.id),["a","trashed","other","n1","n2"]);

  const restoredTitle = context.combineSection(
    [{id:"trashed",title:"Старое",mediaType:"movie",releaseYear:2021,deletedAt:"2024-01-01T00:00:00.000Z"}],
    [{id:"new",title:"Старое",mediaType:"movie",releaseYear:2021}]
  );
  assert.equal(restoredTitle.length,2);
  assert.equal(context.combineSection([],[]).length,0);
});

test("saveFormRecord спрашивает про дубль только при добавлении и без учёта регистра",async()=>{
  const ctx = makeContext();
  const persisted = [];
  let confirmCalls = 0;
  let answer = false;
  Object.assign(ctx,{
    games:[{id:"g1",title:"Hades"}], movies:[], music:[], books:[], notes:[],
    window:{confirm:()=>{confirmCalls++; return answer;}},
    persistPutItem:async(section,item,all)=>{persisted.push({section,item,all}); return true;},
    showToast:()=>{}
  });

  const duplicate = {id:"g2",title:"  hades  "};
  assert.equal(await ctx.saveFormRecord("games",duplicate,ctx.games),false);
  assert.equal(confirmCalls,1);
  assert.equal(persisted.length,0);
  assert.equal(ctx.games.length,1);

  answer = true;
  assert.equal(await ctx.saveFormRecord("games",duplicate,ctx.games),true);
  assert.equal(persisted.length,1);
  assert.equal(persisted[0].section,"games");
  assert.equal(persisted[0].item.id,"g2");
  assert.deepEqual(ctx.games.map(g=>g.id),["g2","g1"]);

  const edit = {id:"g1",title:"HADES"};
  assert.equal(await ctx.saveFormRecord("games",edit,ctx.games),true);
  assert.equal(confirmCalls,2);
  assert.equal(persisted[1].all.length,2);
  assert.equal(ctx.games.find(g=>g.id==="g1").title,"HADES");
});

test("recordKey и combineSection различают книги с одинаковым названием по автору и категории",()=>{
  const ctx = makeContext();
  const a = {id:"b1",title:"Метель",author:"Пушкин",releaseYear:1830};
  const b = {id:"b2",title:"Метель",author:"Сорокин",releaseYear:1830};
  const sameAuthorOtherCategory = {id:"b3",title:"Метель",author:"Пушкин",releaseYear:1830,category:"Повесть"};
  const sameKey = {id:"b4",title:" метель ",author:" пушкин ",releaseYear:1830};

  assert.notEqual(ctx.recordKey(a),ctx.recordKey(b));
  assert.notEqual(ctx.recordKey(a),ctx.recordKey(sameAuthorOtherCategory));
  assert.equal(ctx.recordKey(a),ctx.recordKey(sameKey));
  assert.equal(typeof ctx.recordKey({}),"string");
  assert.equal(typeof ctx.recordKey(null),"string");

  const merged = ctx.combineSection([a],[b,sameAuthorOtherCategory,sameKey]);
  assert.deepEqual(Array.from(merged,x=>x.id),["b1","b2","b3"]);
});

test("saveSnapshot в fallback-режиме не блокирует операцию и предупреждает",async()=>{
  const ctx = makeContext();
  const toasts = [];
  Object.assign(ctx,{showToast:(m)=>toasts.push(m)});
  vm.runInContext("usingIndexedDB = false; dbInstance = null;",ctx);
  assert.equal(await ctx.saveSnapshot("Перед импортом"),true);
  assert.equal(toasts.length,1);
  assert.match(toasts[0],/Резервный режим/);
});

test("saveSnapshot переоткрывает dbInstance после onversionchange и пишет копию",async()=>{
  const ctx = makeContext();
  const fakeDb = makeFakeSnapshotDb();
  const toasts = [];
  let reopenCalls = 0;
  Object.assign(ctx,{
    games:[{id:"g",title:"G"}], movies:[], music:[], books:[], notes:[],
    showToast:(m)=>toasts.push(m),
    openDatabase:async()=>{reopenCalls++; return fakeDb;},
    getMusicFolders:()=>[{id:"f",name:"Folder"}]
  });
  vm.runInContext("usingIndexedDB = true; dbInstance = null;",ctx);
  assert.equal(await ctx.saveSnapshot("Перед импортом"),true);
  assert.equal(reopenCalls,1);
  assert.equal(fakeDb.snapshots.size,1);
  const [snap] = Array.from(fakeDb.snapshots.values());
  assert.equal(snap.label,"Перед импортом");
  assert.equal(snap.games.length,1);
  assert.equal(snap.musicFolders[0].id,"f");
  assert.equal(toasts.length,0);
});

test("saveSnapshot при ошибке переоткрытия БД возвращает false и не теряет причину",async()=>{
  const ctx = makeContext();
  const toasts = [];
  Object.assign(ctx,{
    showToast:(m)=>toasts.push(m),
    openDatabase:async()=>{throw new Error("blocked");}
  });
  vm.runInContext("usingIndexedDB = true; dbInstance = null;",ctx);
  assert.equal(await ctx.saveSnapshot("Перед импортом"),false);
  assert.equal(toasts.length,1);
  assert.match(toasts[0],/Операция остановлена/);
});

test("persistLibrary в fallback-режиме пишет все 5 разделов и откатывает при ошибке",async()=>{
  const ctx = makeContext();
  const ls = makeLocalStorage();
  const toasts = [];
  Object.assign(ctx,{
    localStorage:ls.api,
    games:[{id:"g",title:"G"}], movies:[{id:"m",title:"M"}], music:[{id:"mu",title:"Mu"}],
    books:[{id:"b",title:"B"}], notes:[{id:"n",title:"N",text:"t"}],
    showToast:(m)=>toasts.push(m),
    scheduleCloudPush:()=>{}
  });
  vm.runInContext("usingIndexedDB = false; dbInstance = null;",ctx);
  assert.equal(await ctx.persistLibrary(),true);
  for (const [section,storeName] of [["games","playlog_games_v1"],["movies","playlog_movies_v1"],["music","playlog_music_v1"],["books","playlog_books_v1"],["notes","playlog_notes_v1"]]) {
    assert.ok(ls.store.has(ctx.getLsKeyForSection(section)),section);
    assert.equal(ls.store.get(ctx.getLsKeyForSection(section) + "_pending"),"1");
    assert.equal(ls.store.get(ctx.getLsKeyForSection(section)),JSON.stringify([ctx[section][0]]));
  }

  ls.store.set(ctx.getLsKeyForSection("games"),"[old]");
  ls.store.set(ctx.getLsKeyForSection("games") + "_pending","0");
  const originalSetItem = ls.api.setItem;
  ls.api.setItem = (k,v) => {
    if (k === ctx.getLsKeyForSection("notes")) throw new Error("quota");
    originalSetItem(k,v);
  };
  ctx.games = [{id:"g2",title:"New"}];
  assert.equal(await ctx.persistLibrary(),false);
  assert.equal(ls.store.get(ctx.getLsKeyForSection("games")),"[old]");
  assert.equal(ls.store.get(ctx.getLsKeyForSection("games") + "_pending"),"0");
  assert.equal(ls.store.get(ctx.getLsKeyForSection("movies")),JSON.stringify([ctx.movies[0]]));
  assert.equal(toasts.length,1);
});

test("persistPutItem и persistAllItems при сбое IndexedDB пишут в localStorage и не трогают чужие флаги",async()=>{
  const ctx = makeContext();
  const ls = makeLocalStorage();
  const pushes = [];
  Object.assign(ctx,{
    localStorage:ls.api,
    games:[], movies:[], music:[{id:"m1",title:"A"}], books:[], notes:[{id:"n1",title:"N",text:"x"}],
    showToast:()=>{},
    scheduleCloudPush:()=>pushes.push(1)
  });
  vm.runInContext("usingIndexedDB = true; dbInstance = {};",ctx);
  ctx.idbPutItem = async()=>{throw new Error("disk full");};
  ctx.idbSaveAll = async()=>{throw new Error("disk full");};

  assert.equal(await ctx.persistPutItem("music",ctx.music[0],ctx.music),true);
  assert.equal(ls.store.get(ctx.getLsKeyForSection("music") + "_pending"),"1");
  assert.equal(ls.store.get(ctx.getLsKeyForSection("music")),JSON.stringify(ctx.music));

  assert.equal(await ctx.persistAllItems("notes",ctx.notes),true);
  assert.equal(ls.store.get(ctx.getLsKeyForSection("notes") + "_pending"),"1");
  assert.equal(ls.store.get("playlog_idb_migrated_v1"),undefined);
  assert.equal(ls.store.get("playlog_movies_seeded_v1"),undefined);
  assert.equal(pushes.length,2);
});

test("persistAllItems после успешной записи в IndexedDB ставит флаг своего раздела",async()=>{
  const ctx = makeContext();
  const ls = makeLocalStorage();
  const flags = {};
  Object.assign(ctx,{
    localStorage:ls.api,
    games:[], movies:[], music:[], books:[], notes:[{id:"n1",title:"N",text:"x"}],
    showToast:()=>{},
    scheduleCloudPush:()=>{}
  });
  vm.runInContext("usingIndexedDB = true; dbInstance = {};",ctx);
  ctx.idbSaveAll = async(db, storeName) => { flags[storeName] = true; };
  assert.equal(await ctx.persistAllItems("notes",ctx.notes),true);
  assert.equal(ls.store.get("notes_migrated"),"1");
  assert.equal(ls.store.get("playlog_idb_migrated_v1"),undefined);
  assert.equal(ls.store.get("playlog_movies_seeded_v1"),undefined);
  assert.ok(flags.notes);
});

test("commitCloudLibrary сливает musicFolders с серверными внутри транзакции",async()=>{
  const ctx = makeContext();
  const writes = {};
  const api = {
    doc:(db,...args)=>args.at(-1),
    runTransaction:(db,fn)=>fn({
      get:async key=>({data:()=>key==="meta"
        ?{musicFolders:[{id:"srv",name:"Серверная"}]}
        :{items:[]}}),
      set:(key,value)=>{writes[key]=value;}
    })
  };
  await ctx.commitCloudLibrary({},api,"u",{
    version:4,updatedAt:ctx.nowIso(),
    games:[],movies:[],music:[],books:[],notes:[],
    musicFolders:[{id:"loc",name:"Локальная"}]
  });
  assert.deepEqual(Array.from(writes.meta.musicFolders,f=>f.id).sort(),["loc","srv"]);
  assert.equal(Object.keys(writes).length,6);
});
