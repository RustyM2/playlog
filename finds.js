let finds = [], locationId = "*", findQuery = "", findSort = "new";
const liveFinds = () => finds.filter(x=>!x.deletedAt);
const folders = () => liveFinds().filter(x=>x.kind==="folder");
function findName(link){
  const url=new URL(link), path=url.pathname.split("/").filter(Boolean);
  if(url.hostname==="github.com"&&path.length>=2)return path.slice(0,2).join(" / ");
  if(url.hostname==="store.steampowered.com"&&path[0]==="app"&&path[2])return path[2].replaceAll("_"," ");
  return url.hostname;
}
function normalizeFind(x) {
  if(x?.purged && x.deletedAt) return purgeRecord(x,x.deletedAt);
  const url = String(x.link||"").trim();
  const link = isSafeExternalUrl(url) ? url : "";
  const title = String(x.title||"").trim() || (link && findName(link));
  if(!title) throw Error("Нужно название или ссылка");
  const createdAt = toIsoTimestamp(x.createdAt,nowIso());
  return {id:String(x.id||generateId("find")), kind:x.kind==="folder"?"folder":"find",
    title, link, createdAt, updatedAt:toIsoTimestamp(x.updatedAt,createdAt),
    deletedAt:toIsoTimestamp(x.deletedAt), parent:String(x.parent||""),
    icon:String(x.icon||"◇"), color:/^#[a-f0-9]{6}$/i.test(x.color)?x.color:"#829bc8",
    pinned:!!x.pinned, tag:String(x.tag||""), description:String(x.description||""),
    review:String(x.review||""),coverRef:photoKey.test(x.coverRef)?x.coverRef:"", cover:sanitizeCoverUrl(x.cover||"")};
}
function folderPath(id, map=new Map(folders().map(f=>[f.id,f]))) {
  const seen=new Set(), path=[];
  while(map.has(id) && !seen.has(id)){
    seen.add(id);
    const f=map.get(id);
    path.push(f); id=f.parent;
  }
  return path.reverse();
}
function canNest(id,parent){
  return !parent || (folders().some(x=>x.id===parent) && !folderPath(parent).some(x=>x.id===id));
}
async function storeFind(x){
  if(!canNest(x.id,x.parent)) return showToast("Выбери другую папку");
  await DriveImages.prepare(x,finds.find(f=>f.id===x.id));
  const next=[x,...finds.filter(f=>f.id!==x.id)];
  if(!await persistPutItem("finds",x,next)) return showToast("Не удалось сохранить");
  finds=next;
  byId("explore").close();
  renderAll();
}
async function removeFind(x){
  if(!confirm(x.kind==="folder"?"Переместить папку в корзину? Содержимое останется в родительской папке.":"Переместить находку в корзину?")) return;
  const at=nowIso();
  const next=finds.map(f=>f.id===x.id?{...f,deletedAt:at,updatedAt:at}:
    f.parent===x.id?{...f,parent:x.parent,updatedAt:at}:f);
  if(!await persistAllItems("finds",next)) return showToast("Не удалось сохранить");
  finds=next;
  if(locationId===x.id) locationId=x.parent;
  byId("explore").close();renderAll();
}
function editFind(x={},folder=x.kind==="folder"){
  const box=panel(folder?"Папка":x.id?"Изменить находку":"Новая находка");
  const form=element("form","","find-form");
  box.append(form);
  function field(key,label,type="text"){
    const wrap=element("label",label,"field");
    const input=element(type==="area"?"textarea":type==="select"?"select":"input");
    input.name=key;
    if(input.tagName==="INPUT") input.type=type;
    input.value=x[key]||"";
    wrap.append(input);form.append(wrap);
    return input;
  }
  const title=field("title","Название");
  title.required=folder;
  let url,photo,preview,removeLocal;
  if(folder){
    field("icon","Значок").placeholder="◇";
    field("color","Цвет","color").value=x.color||"#829bc8";
  }else{
    url=field("link","Ссылка · можно оставить только название","url");
    preview=field("cover","Адрес превью","url");
    if(isLocalCoverValue(x.cover)){
      preview.value="";
      removeLocal=field("discardImage","Убрать сохранённое фото","checkbox");
    }
    photo=element("input");
    photo.type="file";photo.accept="image/png,image/jpeg,image/webp";
    form.append(element("small","Или фото с устройства · переносится через JSON"),photo);
    field("description","Описание","area");
    field("review","Мой комментарий","area");
    field("tag","Теги через запятую");
  }
  const parent=field("parent","Расположение","select");
  parent.add(new Option(folder?"В корне":"Неразобранное",""));
  for(const f of folders()) if(canNest(x.id,f.id))
    parent.add(new Option(folderPath(f.id).map(i=>i.title).join(" / "),f.id));
  parent.value=x.parent??locationId;
  if(parent.selectedIndex<0) parent.selectedIndex=0;
  const submit=element("button","Сохранить","btn btn-primary");
  form.append(submit);
  if(x.id) form.append(action("В корзину",()=>removeFind(x)));
  form.onsubmit=async e=>{
    e.preventDefault();
    if(!title.value.trim()&&!url?.value.trim()) return title.focus();
    if(url?.value&&!isSafeExternalUrl(url.value)) return url.focus();
    submit.disabled=true;
    try{
      const fields=Object.fromEntries(new FormData(form));
      if(photo?.files[0])fields.cover=await blobToDataUrl(await encodeLocalImage(photo.files[0],1440));
      else if(!fields.cover&&!removeLocal?.checked&&isLocalCoverValue(x.cover))fields.cover=x.cover;
      await storeFind(normalizeFind({...x,...fields,kind:folder?"folder":"find",updatedAt:nowIso()}));
    }catch{showToast("Не удалось сохранить находку. Проверь поля и файл.")}
    finally{submit.disabled=false}
  };
  title.focus();
}
function enterFolder(id){
  byId("explore").close();
  locationId=id; findQuery="";
  if(currentSection!=="finds") setCurrentSection("finds"); else renderFinds();
}
function showFind(x){
  if(x.kind==="folder") return enterFolder(x.id);
  const box=panel(x.title);
  if(x.cover) box.append(createSafeCoverImg(x.cover,x.title,"find-preview","finds",x));
  for(const value of [x.description,x.review,x.tag]) if(value) box.append(element("p",value,"recordReview"));
  const bar=element("div","","find-bar");
  if(isSafeExternalUrl(x.link)) bar.append(action("Открыть ↗",()=>window.open(x.link,"_blank","noopener,noreferrer")),
    action("Копировать ссылку",async e=>{try{await navigator.clipboard.writeText(x.link);e.target.textContent="Скопировано"}catch{prompt("Ссылка",x.link)}}));
  bar.append(action("Изменить",()=>editFind(x)),action(x.pinned?"Открепить":"Закрепить",()=>storeFind({...x,pinned:!x.pinned,updatedAt:nowIso()})));
  box.append(bar);
}
function renderFinds(){
  const root=byId("findsWorkspace"), bar=element("div","","find-bar"), list=element("div"), tree=element("div","","find-bar");
  root.replaceChildren(bar,tree,list);
  const map=new Map(folders().map(f=>[f.id,f]));
  const entries=liveFinds().filter(x=>x.kind==="find");
  dom.statsSummary.textContent=pluralizeRussian(entries.length,"находка","находки","находок")+" · "+pluralizeRussian(map.size,"папка","папки","папок");
  const input=element("input");input.type="search";input.placeholder="Поиск по находкам и тегам";input.value=findQuery;
  const sort=element("select");
  sort.add(new Option("Сначала новые","new"));sort.add(new Option("По названию","title"));sort.value=findSort;
  let visible=[];
  bar.append(input,sort,action("+ Папка",()=>editFind({},true)),action(settings.findRows?"Карточки":"Таблица",()=>{
    settings.findRows=!settings.findRows;saveSettings(settings);renderFinds();
  }),action("Случайная",()=>visible.length?showFind(visible[Math.floor(Math.random()*visible.length)]):showToast("В подборке пусто")),
  action("CSV",()=>downloadFile(visible.map(x=>[x.title,x.link,x.description,x.review,x.tag].map(escapeCsvCell).join(";")).join("\n"),"finds.csv","text/csv")));
  function crumb(id,name){tree.append(action(name,()=>enterFolder(id),locationId===id?"btn btn-primary":"btn btn-secondary"))}
  crumb("*","Все");crumb("","Неразобранное");crumb("!","Закреплённые");
  for(const f of folderPath(locationId,map)) crumb(f.id,"› "+f.title);
  function refresh(){
    const q=input.value.trim().toLowerCase();findQuery=input.value;
    list.replaceChildren();
    const match=x=>[x.title,x.link,x.review,x.description,x.tag].join(" ").toLowerCase().includes(q);
    const parent=x=>map.has(x.parent)?x.parent:"";
    const dirs=element("div","","find-dirs");
    for(const f of map.values()){
      if(q ? !match(f) : !locationId || parent(f)!==(locationId==="*"?"":locationId)) continue;
      const line=element("div","","find-bar");
      const b=action(f.icon+" "+f.title+" · "+entries.filter(x=>x.parent===f.id).length,()=>enterFolder(f.id));
      b.style.borderLeft="4px solid "+f.color;
      b.ondragover=e=>e.preventDefault();
      b.ondrop=e=>{e.preventDefault();const x=entries.find(i=>i.id===e.dataTransfer.getData("text/playlog"));if(x) storeFind({...x,parent:f.id,updatedAt:nowIso()})};
      line.append(b,action("•••",()=>editFind(f)));dirs.append(line);
    }
    visible=entries.filter(x=>match(x)&&(locationId==="*"||(locationId==="!"?x.pinned:parent(x)===locationId)))
      .sort((a,b)=>b.pinned-a.pinned||(findSort==="new"?b.createdAt.localeCompare(a.createdAt):a.title.localeCompare(b.title,"ru")));
    const grid=element("div","",settings.findRows?"find-rows":"find-grid");
    list.append(dirs,grid);
    if(!visible.length) grid.append(element("p",q?"Ничего не найдено":"Здесь пока нет находок"));
    renderBatch(grid,visible,x=>{
      const b=action("",()=>showFind(x),"find-card");
      b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData("text/playlog",x.id);
      if(!settings.findRows) b.append(createSafeCoverImg(x.cover,x.title,"find-preview","finds",x));
      b.append(element("strong",(x.pinned?"★ ":"")+x.title),element("small",[map.get(x.parent)?.title,x.tag,x.review||x.description||x.link].filter(Boolean).join(" · ")));
      return b;
    });
  }
  input.oninput=refresh;sort.onchange=()=>{findSort=sort.value;refresh()};refresh();
}
