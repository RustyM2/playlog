// Run from any directory with node --test tests/library.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const context = vm.createContext({Blob, console, setTimeout, clearTimeout});
for (const name of ["data","storage","library","explore","backup","sync"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,"..",name+".js"),"utf8"),context);
}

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
