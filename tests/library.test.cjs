// Run from any directory with node --test tests/library.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const context = vm.createContext({URL,Blob, console, setTimeout, clearTimeout});
for (const name of ["data","storage","journal","library","finds","media","explore","backup","sync"]) {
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
  assert.equal(Object.keys(writes).length,8);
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
test("JSON 8 переносит альбомы и вложенные находки, старый импорт их не удаляет",async()=>{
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

function dayRecord(text,id="2026-12-28"){
  return context.reviseDay(null,{id,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text,marks:[{type:"bold"}]}]}]}});
}
test("Облачная копия не содержит локальных изображений альбомов",()=>{
  const album={title:"А",year:"2021",cover:"data:image/png;base64,QQ=="};
  const [remote]=context.stripLocalCoversForCloud([{albums:[album]}]);
  assert.equal(remote.albums[0].cover,"");
  context.preserveAlbumImages({albums:[album]},remote);
  assert.equal(remote.albums[0].cover,album.cover);
});
test("Местные даты на границе месяца, високосного дня и года",()=>{
  assert.equal(context.shiftDay("2026-01-01",-1),"2025-12-31");
  assert.equal(context.shiftDay("2024-03-01",-1),"2024-02-29");
  assert.throws(()=>dayRecord("x","2025-02-29"));
});
test("Параллельное создание за один день не теряет вторую версию",()=>{
  const a=dayRecord("Первый"),b=dayRecord("Второй");
  const merged=context.mergeDiary([a],[b]);
  assert.equal(merged.length,1);
  assert.equal(merged[0].conflicts.length,1);
  assert.deepEqual(context.mergeDiary([b],[a]),merged);
  assert.deepEqual(context.mergeDiary([a],merged),merged);
  assert.notEqual(context.pageText(merged[0].doc),context.pageText(merged[0].conflicts[0].doc));
});
test("Обычное сохранение дня, избранное и история без ложного конфликта",()=>{
  const a=dayRecord("Начало");
  let b=context.reviseDay(a,{favorite:true,title:"Вечер"},true);
  assert.equal(context.mergeDiary([b],[a])[0].favorite,true);
  assert.equal(context.mergeDiary([a],[b])[0].conflicts.length,0);
  for(let i=0;i<11;i++)b=context.reviseDay(b,{title:"Пункт "+i},true);
  assert.equal(b.history.length,8);
  assert.equal(b.history[0].title,"Пункт 9");
});
test("При импорте не остаётся произвольной разметки, обработчиков и опасных ссылок",()=>{
  const x=dayRecord("<script>ok</script>");
  const span=x.doc.content[0].content[0];
  span.marks.push({type:"link",attrs:{href:"javascript:void(0)"}},{type:"strike",attrs:{onclick:"bad"}});
  const clean=context.normalizeDiary(x);
  assert.equal(JSON.stringify(clean).includes("javascript:"),false);
  assert.equal(JSON.stringify(clean).includes("onclick"),false);
  assert.equal(context.pageText(clean.doc),"<script>ok</script>");
  assert.throws(()=>context.cleanPage({type:"doc",content:[{type:"script"}]}));
});
test("Фото и подписи в тексте, истории и конфликтах используют одни и те же файлы",()=>{
  const x=dayRecord("Снег");
  for(let i=0;i<120;i++)x.doc.content.push({type:"photo",attrs:{id:i.toString(16).padStart(64,"0"),caption:"Парк "+i}});
  const b=context.reviseDay(x,{doc:vm.runInContext("emptyPage()",context)},true);
  assert.equal(context.journalPhotoIds([x,b]).size,120);
  assert.ok(context.pageText(b.history[0].doc).includes("Парк 119"));
  assert.throws(()=>context.cleanPage({type:"doc",content:[{type:"photo",attrs:{id:"https://example.org/"}}]}));
});
test("Длинный дневник, две независимые правки, читатель старой схемы и потерянная часть",async()=>{
  const docs=new Map();
  const tx={get:async k=>({data:()=>docs.get(k)}),set:(k,v)=>docs.set(k,v),delete:k=>docs.delete(k)};
  const api={doc:(_, ...p)=>p.at(-1),runTransaction:(_,fn)=>fn(tx)};
  const base=dayRecord("Основа");
  const a=context.reviseDay(base,{doc:dayRecord("🌲снег".repeat(93000)).doc});
  const b=context.reviseDay(base,{title:"Телефон"});
  for(const row of [a,b])await context.commitCloudLibrary({},api,"demo",{diary:[row]});
  assert.ok(docs.get("diary").pages>1);
  docs.set("pagination",{});
  const {data}=await context.readCloudLibrary(tx,k=>k);
  const day=data.diary.items[0];
  assert.equal(day.conflicts.length,1);
  assert.ok([day,...day.conflicts].some(v=>context.pageText(v.doc)===context.pageText(a.doc)));
  for(const doc of docs.values())assert.ok(Buffer.byteLength(JSON.stringify(doc))<1048576);
  docs.delete("diary-1");
  await assert.rejects(context.readCloudLibrary(tx,k=>k),/Неполная/);
});
test("Корзина и окончательное удаление дневника выдерживают старую синхронизацию",()=>{
  const x=dayRecord("Сегодня");
  const deleted=context.reviseDay(x,{deletedAt:context.nowIso()},true);
  assert.ok(context.mergeDiary([deleted],[x])[0].deletedAt);
  const restored=context.reviseDay(deleted,{deletedAt:null},true);
  assert.equal(context.mergeDiary([deleted],[restored])[0].deletedAt,null);
  const marker=context.purgeRecord(deleted);
  assert.ok(context.mergeDiary([marker],[x])[0].purged);
});
test("Дневник в JSON, импорт до версии 8 и откат записи при сбое",async()=>{
  const d=dayRecord("Тест экспорта");
  context.persistLibrary=async()=>true;
  context.diaryRows=[d];
  vm.runInContext("diary=diaryRows",context);
  const json=JSON.stringify(await context.buildJsonBackupPayload());
  assert.equal(JSON.parse(json).version,8);
  const load=async text=>{
    context.handleImportJsonFile({target:{files:[text]}});
    await context.applyPendingImport("replace");
  };
  vm.runInContext("diary=[]",context);
  await load(json);
  await load('{"version":7,"books":[{"title":"Книга"}]}');
  assert.equal(vm.runInContext("pageText(diary[0].doc)",context),"Тест экспорта");
  context.persistLibrary=async()=>false;
  assert.equal(await context.applyCloudData({diary:[dayRecord("Вчера","2026-12-27")]}),false);
  assert.equal(vm.runInContext("diary.length",context),1);
});

test("Черновик переживает ошибку записи, повторный запуск сохраняет его один раз",async()=>{
  const key="playlog-diary-draft-demo";
  const storage={[key]:JSON.stringify(dayRecord("Не потерять")),getItem(k){return this[k]},removeItem(k){delete this[k]}};
  const app=vm.createContext({URL,Blob,localStorage:storage,byId(){},window:{addEventListener(){}},
    document:{addEventListener(){}},showToast(){},console});
  for(const f of ["storage","library","journal","diary"])vm.runInContext(fs.readFileSync(path.join(__dirname,"..",f+".js"),"utf8"),app);
  app.persistPutItem=async()=>false;
  await vm.runInContext("Journal.init()",app);
  assert.ok(storage[key]);
  assert.equal(vm.runInContext("diary.length",app),0);
  app.persistPutItem=async()=>true;
  await vm.runInContext("Journal.init()",app);
  assert.equal(storage[key],undefined);
  assert.equal(vm.runInContext("pageText(diary[0].doc)",app),"Не потерять");
  await vm.runInContext("Journal.init()",app);
  assert.equal(vm.runInContext("diary.length",app),1);
});

test("Поздняя правка старой копии не воскрешает окончательно удалённый день",()=>{
  const old=dayRecord("Старая версия");
  const marker=context.purgeRecord(old,"2026-12-01T00:00:00.000Z");
  old.createdAt="2026-11-01T00:00:00.000Z";
  old.updatedAt="2026-12-11T00:00:00.000Z";
  assert.ok(context.mergeDiary([old],[marker])[0].purged);
  old.createdAt=old.updatedAt;
  assert.ok(!context.mergeDiary([marker],[old])[0].purged);
});

test("Drive · только новые фото, один файл для всех разделов, проверка скачивания и отключение",async()=>{
  const flags=new Map(),buttons={},files=new Map(),local=new Map();
  const account={uid:"test"}, image=new Blob(["demo"],{type:"image/webp"});
  let calls=0,uploads=0,scope;
  const app=vm.createContext({
    crypto:require("node:crypto").webcrypto,Blob,URL,URLSearchParams,Response,AbortSignal,console,
    setTimeout,navigator:{onLine:true},currentFirebaseUser:account,diary:[],games:[],books:[],movies:[],music:[],finds:[],notes:[],
    currentSection:"diary",syncInProgress:false,window:{dispatchEvent(){}},CustomEvent:class{},
    byId:id=>buttons[id]??={},getLsFlag:k=>flags.get(k),setLsFlag:(k,v)=>flags.set(k,v),
    ensureFirebase:async()=>({auth:{currentUser:account},authMod:{
      GoogleAuthProvider:class{addScope(x){scope=x}setCustomParameters(){}static credentialFromResult(){return {accessToken:"demo-token"}}},
      reauthenticateWithPopup:async()=>({user:account})}}),
    isLocalCoverValue:context.isLocalCoverValue,dataUrlToBlob:v=>v?image:null,blobToDataUrl:async()=>"data:image/webp;base64,ZGVtbw==",
    persistPutItem:async()=>true,revokeCoverObjectUrl(){},
    fetch:async(url,opts)=>{
      calls++;
      assert.equal(opts.headers.Authorization,"Bearer demo-token");
      if(opts.method==="POST"){
        const body=await opts.body.text();
        assert.ok(body.includes('"parents":["appDataFolder"]'));
        assert.ok(body.includes('"mimeType":"image/webp"'));
        assert.ok(!body.includes("Личная запись"));
        files.set(body.match(/pl-[a-f0-9]{64}/)[0],image);uploads++;
        return new Response("{}");
      }
      if(url.endsWith("alt=media"))return new Response(image);
      assert.ok(url.includes("spaces=appDataFolder"));
      return Response.json({files:[...files.keys()].map(name=>({id:"remote",name}))});
    }
  });
  for(const name of ["journal","drive"])vm.runInContext(fs.readFileSync(path.join(__dirname,"../"+name+".js"),"utf8"),app);
  const drive=vm.runInContext("DriveImages",app);
  app.getAttachment=async id=>local.get(id);
  app.putAttachment=async(blob,id)=>local.set(id,blob);
  drive.bind();
  await drive.remember(image);
  assert.equal(await drive.ref(image),"");
  assert.equal(calls,0);
  await buttons.driveConnect.onclick();
  assert.ok(scope.endsWith("/drive.appdata"));
  assert.equal(await drive.ref(image),"");
  await drive.remember(image);
  const id=await drive.ref(image);
  assert.equal(id.length,64);
  for(const section of ["games","books","movies","music","finds"]){
    const row={id:section,cover:image};
    await drive.prepare(row);assert.equal(row.coverRef,id);
    app[section].push(row);
  }
  app.music[0].albums=[{title:"Album",coverRef:id}];
  app.notes=[{id:"n",pictureRefs:[id],pictures:[]}];
  app.diary=[{title:"Личная запись",doc:{type:"photo",attrs:{id}}}];
  vm.runInContext("diary=globalThis.diary",app);
  local.set(id,image);
  await drive.run();
  assert.equal(uploads,1);
  local.clear();app.games[0].cover="";
  await drive.run();
  assert.equal(uploads,1);
  assert.equal(await app.games[0].cover.text(),"demo");
  assert.equal(await local.get(id).text(),"demo");
  assert.equal(app.notes[0].pictures.length,1);
  assert.ok(app.music[0].albums[0].cover.startsWith("data:image/"));
  assert.ok(![...flags.values()].includes("demo-token"));
  buttons.driveStop.onclick();const count=calls;
  await drive.run();assert.equal(calls,count);
});
