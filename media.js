function mediaFields(x){
  const clean=list=>Array.isArray(list)?list.filter(a=>a&&typeof a.title==="string"&&a.title.trim()).map(a=>({
    title:a.title.trim(), year:String(a.year||""),coverRef:photoKey.test(a.coverRef)?a.coverRef:"",cover:sanitizeCoverUrl(a.cover||""),link:isSafeExternalUrl(a.link)?a.link:""
  })):[];
  return {coverRef:photoKey.test(x.coverRef)?x.coverRef:"",description:String(x.description||""),plot:String(x.plot||""),creator:String(x.creator||""),
    mediaYear:String(x.mediaYear||""),albums:clean(x.albums),tracks:clean(x.tracks),
    events:Array.isArray(x.events)?x.events.filter(e=>typeof e==="string").slice(0,25):[]};
}
function recordEvent(prev,next){
  const changes=[];
  if(!prev) changes.push("Добавлено");
  else {
    if(prev.status!==next.status && next.status) changes.push((STATUS_META[next.status]||MOVIE_STATUS_META[next.status]||BOOK_STATUS_META[next.status])?.label||next.status);
    if((prev.rating||0)!==(next.rating||0)) changes.push("Оценка "+(next.rating||"снята"));
  }
  next.events=[...(prev?.events||[])];
  if(changes.length) next.events.unshift(new Date().toLocaleDateString("ru")+" · "+changes.join(" · "));
  next.events.length=Math.min(next.events.length,25);
}
function musicRow(list,x={}){
  const row=element("div","","music-row");
  const props=list.id==="albums"?{title:"Альбом",year:"Год",cover:"URL обложки",link:"Ссылка"}:{title:"Композиция",link:"Ссылка"};
  for(const [key,name] of Object.entries(props)){
    const input=element("input");
    input.placeholder=name;input.setAttribute("aria-label",name);input.dataset.prop=key;input.value=x[key]||"";
    if(key==="cover"||key==="link") input.type="url";
    if(key==="cover"){
      const file=element("input");file.type="file";file.hidden=true;file.accept="image/png,image/jpeg,image/webp";
      const pick=action("Фото",()=>file.click(),"btn btn-secondary btn-compact");
      const local=element("input");local.type="hidden";local.dataset.prop="coverRef";local.value=x.coverRef||"";
      if(isLocalCoverValue(x.cover)){input.value="";input.dataset.local=x.cover;input.placeholder="Локальная обложка"}
      input.oninput=()=>{delete input.dataset.local;local.value=""};
      file.onchange=async()=>{
        if(!file.files[0])return;
        pick.disabled=true;
        try{
          const blob=await encodeLocalImage(file.files[0],1440);
          input.dataset.local=await blobToDataUrl(blob);input.value="";input.placeholder="Фото выбрано";
          local.value=await DriveImages.ref(blob);
        }catch{showToast("Не удалось обработать фото")}finally{pick.disabled=false}
      };
      row.append(local,pick,file);
    }
    row.append(input);
  }
  row.append(action("×",()=>row.remove()));list.append(row);
}
function prepareMedia(type,item){
  const fields=mediaFields(item||{});
  const review=byId(type+"ReviewInput");
  const group=review.parentElement;
  let extra=byId(type+"Extra");
  if(!extra){
    group.querySelector("label").textContent="Мои впечатления";
    extra=element("details","","extra-fields");extra.id=type+"Extra";
    extra.append(element("summary",type==="music"?"Описание, альбомы и композиции":"Описание и сюжет"));
    group.after(extra);
    const defs={description:"Описание"};
    if(type!=="music") defs.plot="Сюжет и концовка · спойлеры";
    if(type==="game"||type==="movie") defs.creator=type==="game"?"Разработчик":"Режиссёр";
    if(type==="game") defs.mediaYear="Год выхода";
    for(const [key,name] of Object.entries(defs)){
      const label=element("label",name,"field"),input=element(["description","plot"].includes(key)?"textarea":"input");
      input.id=type+key;input.dataset.extra=key;
      label.append(input);extra.append(label);
    }
    if(type==="music"){
      for(const key of ["albums","tracks"]){
        const list=element("div");list.id=key;
        extra.append(list,action(key==="albums"?"+ Альбом":"+ Композиция",()=>musicRow(list)));
      }
      extra.append(action("Найти альбомы · MusicBrainz",async e=>{
        const artist=dom.musicTitleInput.value.trim(),b=e.currentTarget;
        if(!artist||b.disabled)return;
        b.disabled=true;
        const results=byId("albumResults");results.textContent="Поиск…";
        try{
          const query='artist:"'+artist.replaceAll('"','')+'" AND primarytype:album';
          const data=await fetchJsonWithTimeout("https://musicbrainz.org/ws/2/release-group/?fmt=json&limit=50&query="+encodeURIComponent(query));
          if(dom.musicTitleInput.value.trim()!==artist)return;
          results.replaceChildren();
          for(const r of data?.["release-groups"]||[]){
            const year=r["first-release-date"]?.slice(0,4)||"";
            results.append(action(r.title+" "+year,ev=>{
              musicRow(byId("albums"),{title:r.title,year,link:"https://musicbrainz.org/release-group/"+r.id});ev.currentTarget.disabled=true;
            }));
          }
          if(!results.children.length) results.textContent="Нет результатов. Можно добавить вручную.";
        }catch{results.textContent="Поиск недоступен. Добавь вручную."}
        finally{setTimeout(()=>b.disabled=false,1100)}
      }));
      extra.append(element("div"));extra.lastChild.id="albumResults";
    }
  }
  extra.open=false;
  extra.querySelectorAll("[data-extra]").forEach(i=>i.value=fields[i.dataset.extra]);
  if(type==="music"){
    byId("albumResults").replaceChildren();
    for(const k of ["albums","tracks"]){
      byId(k).replaceChildren();fields[k].forEach(x=>musicRow(byId(k),x));
    }
  }
}
function readMedia(type){
  const values={};
  byId(type+"Extra").querySelectorAll("[data-extra]").forEach(i=>values[i.dataset.extra]=i.value.trim());
  if(type==="music") for(const k of ["albums","tracks"])
    values[k]=Array.from(byId(k).children,row=>Object.fromEntries(Array.from(row.querySelectorAll("input[data-prop]"),i=>[i.dataset.prop,i.dataset.local||i.value])));
  return mediaFields(values);
}
const palette=new Map();
function tintHero(hero,src){
  if(!src)return;
  const apply=color=>hero.style.setProperty("--tint",color);
  if(palette.has(src))return apply(palette.get(src));
  const img=new Image();img.crossOrigin="anonymous";
  img.onload=()=>{
    try{
      const ctx=document.createElement("canvas").getContext("2d");ctx.drawImage(img,0,0,12,12);
      const data=ctx.getImageData(0,0,12,12).data, buckets=new Map();
      for(let i=0;i<data.length;i+=4){
        const rgb=Array.from(data.slice(i,i+3),v=>Math.floor(v/48)*48+18);
        if(Math.max(...rgb)<60)continue;
        const key=rgb.join(",");
        buckets.set(key,(buckets.get(key)||0)+1+(Math.max(...rgb)-Math.min(...rgb))/45);
      }
      const top=[...buckets].sort((a,b)=>b[1]-a[1])[0];
      if(!top)return;
      if(palette.size>=100)palette.delete(palette.keys().next().value);
      const color="rgba("+top[0]+",.36)";palette.set(src,color);apply(color);
    }catch{}
  };img.src=src;
}
function storyBlocks(box,x){
  for(const [label,value] of [["Описание",x.description],["Мои впечатления",x.review]])
    if(value) box.append(element("h3",label),element("p",value,"recordReview"));
  for(const [label,values] of [["Любимые альбомы",x.albums],["Любимые композиции",x.tracks]]){
    if(!values?.length) continue;
    const albums=values===x.albums, list=element("div","",albums?"album-grid":"entryList");
    box.append(element("h3",label),list);
    for(const a of values){
      const card=element(isSafeExternalUrl(a.link)?"a":"div","","music-item");
      if(card.tagName==="A"){card.href=a.link;card.target="_blank";card.rel="noopener noreferrer"}
      if(albums)card.append(createSafeCoverImg(a.cover,a.title,"","music",a));
      card.append(element("strong",a.title),element("small",a.year));list.append(card);
    }
  }
  for(const [label,value] of [["Сюжет и концовка · спойлеры",x.plot],["История изменений",x.events?.join("\n")]]){
    if(!value)continue;
    const block=element("details","","extra-fields");block.append(element("summary",label),element("p",value,"recordReview"));box.append(block);
  }
}
function memoryPool(entries,section){
  return entries.filter(e=>(!section||e.section===section)&&["games","movies","books"].includes(e.section)&&!e.item.deletedAt&&e.item.status==="completed"&&!isSessionGame(e.item));
}
const shown=new Set();
function remember(section){
  const pool=memoryPool(allEntries(),section);
  if(!pool.length){panel("Воспоминания").append(element("p","Пока нет завершённых произведений"),action("Вся коллекция",()=>remember()));return}
  let left=pool.filter(e=>!shown.has(e.item.id));
  if(!left.length){pool.forEach(e=>shown.delete(e.item.id));left=pool}
  const e=left[Math.floor(Math.random()*left.length)];shown.add(e.item.id);
  showRecord(e.section,e.item);
  byId("exploreBody").append(action("Ещё одно воспоминание",()=>remember(section),"btn btn-primary"),action("Закрыть",()=>byId("explore").close()));
}
function memoryMenu(){
  const box=panel("Что вспомнить?");
  if(["movies","games","books"].includes(currentSection)) box.append(action("Текущий раздел",()=>remember(currentSection)));
  box.append(action("Вся коллекция",()=>remember()));
}
function viewSettings(){
  settings.views??={};
  const key=currentSection+(matchMedia("(max-width:680px)").matches?"Mobile":"Desktop");
  return settings.views[key]??={mode:settings.posters?"posters":settings.viewMode||"grid",compact:!!settings.compact};
}
function syncView(){
  const v=viewSettings();
  currentView=v.mode;
  document.body.classList.toggle("posters",v.mode==="posters");
  document.body.classList.toggle("compact",v.compact);
  byId("compactToggleBtn").setAttribute("aria-checked",String(v.compact));
  byId("sizeControl").value=v.size||(v.compact?185:currentSection==="games"?260:195);
  document.body.style.setProperty("--tile",v.size?v.size+"px":"initial");
  updateViewButtons();
}
function initMedia(){
  for(const type of ["game","movie","book","music"]){
    const input=dom[type+"TitleInput"],link=dom[type+"LinkInput"];
    input?.addEventListener("paste",e=>{
      const raw=e.clipboardData?.getData("text/plain")?.trim();
      if(!link||link.value||input.value||!isSafeExternalUrl(raw))return;
      const url=new URL(raw);
      const slug=url.hostname==="store.steampowered.com"?url.pathname.match(/^\/app\/\d+\/([^/]+)/)?.[1]:
        /(^|\.)(themoviedb\.org|openlibrary\.org)$/.test(url.hostname)?url.pathname.split("/").filter(Boolean).at(-1):"";
      if(!slug)return;
      let name;
      try{name=decodeURIComponent(slug).replace(/^\d+-/,"").replace(/[-_]+/g," ")}catch{return}
      e.preventDefault();input.value=name;link.value=raw;
    });
  }
  byId("findsNav").addEventListener("click",()=>{locationId="*";findQuery="";renderFinds()});
  byId("showcase").onclick=()=>setViewMode("posters");
  byId("compactToggleBtn").onclick=()=>{const v=viewSettings();v.compact=!v.compact;delete v.size;saveSettings(settings);syncView()};
  byId("sizeControl").oninput=e=>{viewSettings().size=Number(e.target.value);saveSettings(settings);syncView()};
  byId("memories").onclick=()=>{closeSidebar();memoryMenu()};
  matchMedia("(max-width:680px)").addEventListener("change",()=>{syncView();renderAll()});
}

function chooseEntity(results){
  return new Promise(resolve=>{
    const box=panel("Уточни произведение");
    const dialog=byId("explore");
    dialog.addEventListener("close",()=>resolve(null),{once:true});
    for(const r of results) box.append(action([r.label,r.description].filter(Boolean).join(" · "),()=>{
      resolve(r); dialog.close();
    },"entryLink"));
  });
}
