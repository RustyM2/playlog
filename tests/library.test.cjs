// Run from any directory with node --test tests/library.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const context = vm.createContext({URL,Blob, console, setTimeout, clearTimeout});
for (const name of ["data","storage","library","finds","media","explore","backup","sync"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,"..",name+".js"),"utf8"),context);
}

test("Частичный импорт не меняет игры",async()=>{
  const original = [{id:"g",title:"Game"}];
  Object.assign(context,{
    games:original, movies:[], music:[], books:[], notes:[], dom:{importFileSummary:{}},
    FileReader:class { readAsText(file){this.result=file;this.onload();} },
    openModalWithFocus(){}, closeModalAndRestoreFocus(){}, renderAll(){}, showToast(){},
    closeSettingsModal(){}, savePendingNotes:async()=>true, saveSnapshot:async()=>true, persistLibrary:async()=>true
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
      get:async key=>({data:()=>key==="games"?{items:[{id:"remote",title:"Other"}]}:undefined}),
      set:(key,value)=>writes[key]=value
    })
  };
  await context.commitCloudLibrary({},api,"test",{
    games:[{id:"local",title:"Mine"}],music:[],movies:[],books:[],notes:[],musicFolders:[]
  });
  assert.equal(writes.games.items.length,2);
  assert.equal(Object.keys(writes).length,7);
});

test("Позиция и зум обложки сохраняются и безопасно нормализуются",()=>{
  assert.equal(context.normalizeCoverPos("50% 50%"), "");
  assert.equal(context.normalizeCoverPos("25.4% 80%"), "25.4% 80%");
  assert.equal(context.normalizeCoverPos("invalid"), "");
  assert.equal(context.normalizeCoverZoom(1), 1);
  assert.equal(context.normalizeCoverZoom(5), 2.5);
  assert.equal(context.normalizeCoverZoom("bad"), 1);

  const game = context.normalizeGameRecord({title:"G", coverPos:"30% 20%", coverZoom:1.5});
  const movie = context.normalizeMovieRecord({title:"M", coverPos:"10% 90%", coverZoom:2});
  const music = context.normalizeMusicRecord({title:"Mu", coverPos:"70% 40%", coverZoom:1.25});
  const book = context.normalizeBookRecord({title:"B", coverPos:"50% 10%", coverZoom:1.8});

  for (const [rec, pos, zoom] of [[game,"30% 20%",1.5],[movie,"10% 90%",2],[music,"70% 40%",1.25],[book,"50% 10%",1.8]]) {
    assert.equal(rec.coverPos, pos);
    assert.equal(rec.coverZoom, zoom);
  }
});

test("Находка без ссылки, ссылка без названия, небезопасный URL",()=>{
  assert.equal(context.normalizeFind({title:"Тест"}).link,"");
  assert.equal(context.normalizeFind({link:"https://example.org/a"}).title,"example.org");
  assert.throws(()=>context.normalizeFind({link:"javascript:alert(0)"}));
  assert.equal(context.normalizeFind({title:"Тест",link:"https://"}).link,"");
});
test("Папку нельзя переместить в саму себя или потомка",()=>{
  vm.runInContext('finds=[{kind:"folder",id:"a",title:"A"},{kind:"folder",id:"b",title:"B",parent:"a"}]',context);
  assert.equal(context.canNest("a","b"),false);
  assert.equal(context.canNest("a","a"),false);
  assert.equal(context.canNest("b","a"),true);
  assert.equal(context.folderPath("b").map(x=>x.title).join("/"),"A/B");
});
test("JSON 7 переносит альбомы и вложенные находки, старый импорт их не удаляет",async()=>{
  context.getMusicFolders=()=>[];
  context.settings={};
  context.music=[{id:"band",title:"Band",albums:[{title:"Disc"}],tracks:[{title:"Song"}],review:"Личное"}];
  const json=JSON.stringify(await context.buildJsonBackupPayload());
  vm.runInContext("finds=[]",context);
  context.music=[];
  const restore=async text=>{
    context.handleImportJsonFile({target:{files:[text]}});
    await context.applyPendingImport("replace");
  };
  await restore(json);
  assert.equal(context.music[0].albums[0].title,"Disc");
  assert.equal(context.music[0].tracks[0].title,"Song");
  assert.equal(context.music[0].review,"Личное");
  assert.equal(context.folderPath("b").length,2);
  await restore('{"version":6,"books":[{"title":"Book"}]}');
  assert.equal(context.folderPath("b").length,2);
});
test("Отзыв и сюжет разделены, история ограничена",()=>{
  const x=context.normalizeGameRecord({title:"Игра",description:"Текст",review:"Моё",plot:"Финал"});
  assert.equal(x.review,"Моё");assert.equal(x.plot,"Финал");assert.equal(x.description,"Текст");
  context.recordEvent({...x,rating:1,events:Array(25).fill("old")},x);
  assert.equal(x.events.length,25);assert.match(x.events[0],/Оценка/);
});
test("Воспоминания исключают корзину, планы и сессионные игры",()=>{
  context.isSessionGame=x=>x.gameType==="session";
  const rows=[{}, {deletedAt:1},{status:"planned"},{gameType:"session"}].map(x=>({section:"games",item:{status:"completed",...x}}));
  assert.equal(context.memoryPool(rows).length,1);
  assert.equal(context.memoryPool(rows,"movies").length,0);
});
test("Локальная обложка сохраняет кадрирование при слиянии",()=>{
  const [x]=context.mergeRecords([{id:"g",cover:new Blob(["test"]),coverZoom:1.8,coverPos:"0% 10%"}],[{id:"g",cover:"",updatedAt:123}]);
  assert.equal(x.coverZoom,1.8);assert.equal(x.coverPos,"0% 10%");assert.ok(x.cover instanceof Blob);
});
test("3000 игр проходят запись по частям, чтение и повторное слияние",async()=>{
  const docs=new Map();
  const tx={get:async key=>({data:()=>docs.get(key)}),set:(key,data)=>docs.set(key,data),delete:key=>docs.delete(key)};
  const api={doc:(db,...args)=>args.at(-1),runTransaction:(db,fn)=>fn(tx)};
  const games=Array.from({length:3000},(_,n)=>({id:"g"+n,title:"Game "+n,review:"Тест ".repeat(20)}));
  await context.commitCloudLibrary({},api,"test",{games});
  assert.ok(docs.get("games").pages>1);
  for(const doc of docs.values()) assert.ok(Buffer.byteLength(JSON.stringify(doc))<1048576);
  const {data}=await context.readCloudLibrary(tx,key=>key);
  assert.equal(data.games.items.length,3000);
  assert.equal(context.mergeRecords(games,data.games.items,context.normalizeGameRecord).length,3000);
  delete docs.get("games").pages; // Older clients do not know about pagination.
  assert.equal((await context.readCloudLibrary(tx,key=>key)).data.games.items.length,3000);
  docs.delete("games-1");
  await assert.rejects(context.readCloudLibrary(tx,key=>key),/Неполная/);
});

test("Офлайн-запрос получает сохранённый модуль, кэш содержит все сценарии",async()=>{
  const listeners={},root=path.join(__dirname,"..");
  const sw=vm.createContext({self:{location:{origin:"https://example.org"},addEventListener:(k,fn)=>listeners[k]=fn},
    URL,fetch:async()=>{throw Error("offline")},caches:{match:async req=>req.url}});
  vm.runInContext(fs.readFileSync(path.join(root,"service-worker.js"),"utf8"),sw);
  const assets=vm.runInContext("APP_SHELL",sw);
  for(const asset of assets)assert.ok(fs.existsSync(path.join(root,asset.split("?")[0])));
  for(const [,file] of fs.readFileSync(path.join(root,"index.html"),"utf8").matchAll(/<script src="([^"]+)"/g))
    assert.ok(assets.includes("./"+file));
  let response;
  const build=vm.runInContext("CACHE_NAME",sw).split("-v").at(-1);
  for (const file of assets.filter(a=>/\.(js|css)(\?|$)/.test(a))) {
    assert.ok(file.endsWith("?build="+build));
    assert.ok(fs.readFileSync(path.join(root,"index.html"),"utf8").includes(file.slice(2)));
  }
  const url="https://example.org/playlog/finds.js?build="+build;
  listeners.fetch({request:{method:"GET",url},respondWith:r=>response=r});
  assert.equal(await response,url);
});
test("Удаление папки сохраняет дочерние записи, корзина позволяет восстановить папку",async()=>{
  Object.assign(context,{confirm:()=>true,persistAllItems:async()=>true,persistPutItem:async()=>true,document:{getElementById:()=>({close(){}})},renderTrashList:()=>{}});
  vm.runInContext('finds=[{kind:"folder",id:"a",parent:"",title:"A"},{kind:"find",id:"b",title:"B",parent:"a"}]',context);
  await context.removeFind(vm.runInContext("folders()",context)[0]);
  assert.equal(vm.runInContext("liveFinds()",context)[0].parent,"");
  assert.equal(context.getTrashedItems().some(x=>x.item.id==="a"),true);
  await context.restoreTrashedItem("finds","a");
  assert.equal(vm.runInContext("folders()",context).length,1);
});

test("Отказ записи возвращает прежнюю оценку, сохраняя более свежую правку",async()=>{
  const rows=[{id:"g",rating:8}];
  context.persistPutItem=async()=>false;
  assert.equal(await context.persistRecordChange("games",rows,0,{id:"g",rating:9}),false);
  assert.equal(rows[0].rating,8);
  context.persistPutItem=async()=>{rows[0]={id:"g",rating:10};return false};
  await context.persistRecordChange("games",rows,0,{id:"g",rating:9});
  assert.equal(rows[0].rating,10);
});

test("При ошибке в находках синхронизация не меняет остальные разделы",async()=>{
  const before=context.games;
  await assert.rejects(context.applyCloudData({games:[{id:"new",title:"New"}],finds:[{id:"bad"}]}),/название/);
  assert.equal(context.games,before);
  context.persistLibrary=async()=>false;
  assert.equal(await context.applyCloudData({games:[{id:"new",title:"New"}]}),false);
  assert.equal(context.games,before);
});

test("Переименование и удаление папки музыки не откатываются старой копией",()=>{
  const old={id:"f",name:"Old",updatedAt:"2025-01-01"};
  const renamed={...old,name:"New",updatedAt:"2025-01-02"};
  const deleted={...renamed,updatedAt:"2025-01-03",deletedAt:"2025-01-03"};
  for (const [a,b] of [[old,renamed],[renamed,old]]) assert.equal(context.mergeMusicFolders([a],[b])[0].name,"New");
  for (const [a,b] of [[deleted,renamed],[renamed,deleted]]) assert.ok(context.mergeMusicFolders([a],[b])[0].deletedAt);
});

test("Повторный выбор открытой заметки ждёт записи и сохраняет отступы",async()=>{
  const notes=[{id:"n",text:"before"}];
  let finish;
  const draft="  новая строка  не обрезается  ";
  const editor=vm.createContext({notes,dom:{notesTitleInput:{value:""},notesTextArea:{value:draft},notesTagInput:{value:""}},
    persistPutItem:()=>new Promise(resolve=>{finish=resolve}),nowIso:context.nowIso,
    noteVersions:context.noteVersions,normalizeGenreString:context.normalizeGenreString});
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../notes.js"),"utf8"),editor);
  for(const fn of ["renderStatsSummary","renderNotesTagFilterOptions","renderDynamicFilterOptions","renderNotesList",
    "clearNoteFindState","applyNoteEditorModeClasses","updateNotesMobileView"])editor[fn]=()=>{};
  let displayed=false;
  editor.renderActiveNoteEditor=()=>{displayed=true};
  vm.runInContext('activeNoteId="n";noteHasUnsavedChanges=true',editor);
  const selecting=editor.selectNote("n");
  assert.equal(displayed,false);
  finish(true);
  await selecting;
  assert.equal(displayed,true);
  assert.equal(notes[0].text,draft);
});

test("Обновление требует явного действия и успешного сохранения заметки",async()=>{
  const elements={},events={},sent=[];
  const byId=id=>elements[id]??={hidden:true};
  const registration={waiting:{postMessage:m=>sent.push(m.type)},addEventListener(){}};
  let saved=false,reloads=0;
  const app=vm.createContext({byId,dom:{},syncInProgress:false,document:{body:{},addEventListener(){}},
    navigator:{serviceWorker:{controller:{},register:async()=>registration,addEventListener:(k,fn)=>events[k]=fn}},
    getActiveModalBackdrop:()=>null,savePendingNotes:async()=>saved,window:{addEventListener(){}},
    showToast(){},location:{reload:()=>reloads++},setTimeout(){}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../updates.js"),"utf8"),app);
  await app.setupUpdates();
  assert.equal(byId("updateNotice").hidden,false);
  assert.deepEqual(sent,[]);
  await byId("installUpdate").onclick();
  assert.deepEqual(sent,[]);
  saved=true;
  await byId("checkUpdates").onclick();
  assert.deepEqual(sent,["APPLY_UPDATE"]);
  assert.equal(reloads,0);
  events.controllerchange();
  assert.equal(reloads,1);
});
