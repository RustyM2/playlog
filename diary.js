const Journal = (()=>{
  const $=byId;
  const today=()=>getLocalIsoDate(), yesterday=()=>shiftDay(today(),-1);
  const find=id=>diary.find(x=>x.id===id);
  const live=()=>diary.filter(x=>!x.deletedAt).sort((a,b)=>b.id.localeCompare(a.id));
  const draftPrefix="playlog-diary-draft-";
  const draftKey=draftPrefix+generateId("tab");
  let day,month,base,editor,editing,favorite,starOnly=false,dirty=false,checkpoint=true;
  let timer,pending,change=0,uploads=0,initialized=false;
  const busy=()=>!!(dirty||pending||uploads);
  const status=text=>{$("jStatus").textContent=text};
  const matches=(x,q)=>!q||[x.id,x.id.split("-").reverse().join("."),dayLabel(x.id),x.title,pageText(x.doc)]
    .join(" ").toLowerCase().includes(q.trim().toLowerCase());
  const search=q=>live().filter(x=>matches(x,q));
  const button=(text,title,fn)=>{
    const b=action(text,fn,"j-btn");
    b.title=title;b.setAttribute("aria-label",title);
    return b;
  };
  function sidebar(){
    const entries=live(), ids=new Map(entries.map(x=>[x.id,x]));
    $("diaryCount").textContent=entries.length;
    dom.statsSummary.textContent="Дневник";
    const first=diaryDate(month+"-01"), cells=$("jDays");
    $("jMonth").value=month.slice(-2);
    $("jYear").value=month.slice(0,4);
    cells.replaceChildren();
    for(const weekday of ["Пн","Вт","Ср","Чт","Пт","Сб","Вс"])cells.append(element("small",weekday));
    for(let i=0;i<(first.getDay()+6)%7;i++)cells.append(element("span"));
    for(let d=first;getLocalIsoDate(d).startsWith(month);d.setDate(d.getDate()+1)){
      const key=getLocalIsoDate(d), x=ids.get(key);
      const b=button(d.getDate(),dayLabel(key),()=>go(key));
      b.classList.toggle("j-current",key===today());
      b.classList.toggle("j-picked",key===day);
      b.classList.toggle("j-mark",!!x);
      b.classList.toggle("j-gold",!!x?.favorite);
      b.disabled=key>today();
      cells.append(b);
    }
    $("jNextMonth").disabled=month>=today().slice(0,7);
    $("jPrevMonth").disabled=month==="1000-01";
    const older=entries.find(x=>x.id<day), newer=entries.filter(x=>x.id>day).at(-1);
    $("jPrev").disabled=!older;$("jNext").disabled=!newer;
    $("jPrev").onclick=()=>go(older.id,false);
    $("jNext").onclick=()=>go(newer.id,false);
    $("jToday").classList.toggle("j-on",day===today());
    $("jYesterday").classList.toggle("j-on",day===yesterday());
    list();
  }
  function list(){
    const q=$("jQuery").value, items=search(q).filter(x=>!starOnly||x.favorite);
    $("jListLabel").textContent=starOnly?"Избранное":q?"Результаты":"Последние записи";
    $("jFilter").setAttribute("aria-pressed",String(starOnly));
    const box=$("jList");box.replaceChildren();
    if(!items.length)box.append(element("small",q?"Ничего не найдено":starOnly?"Здесь появятся отмеченные дни":"Здесь появятся твои записи"));
    let index=0;
    function more(){
      for(const x of items.slice(index,index+30)){
        const b=button("",dayLabel(x.id)+" · открыть",()=>go(x.id));
        b.classList.toggle("j-on",x.id===day);
        b.append(element("small",dayLabel(x.id,{day:"numeric",month:"short",...(x.id.slice(0,4)!==today().slice(0,4)?{year:"numeric"}:{})})),
          element("span",(x.favorite?"★ ":"")+(x.title.trim()||pageText(x.doc).trim().slice(0,80)||"Фотография")));
        box.append(b);
      }
      index+=30;
      if(index<items.length)box.append(button("Ещё","Показать ещё",e=>{e.currentTarget.remove();more()}));
    }
    more();
  }
  function moveMonth(n){
    const start=diaryDate(month+"-01");
    start.setMonth(start.getMonth()+n);
    month=getLocalIsoDate(start).slice(0,7);sidebar();
  }
  async function write(next){
    if(usingIndexedDB){
      next=await writeDayAtomic(next);
      scheduleCloudPush();
    }else{
      const updated=diary.filter(x=>x.id!==next.id).concat(next);
      if(!await persistPutItem("diary",next,updated))throw Error("Не удалось сохранить");
    }
    const index=diary.findIndex(x=>x.id===next.id);
    if(index<0)diary.push(next);else diary[index]=next;
    return next;
  }
  function snapshot(){
    const doc=editor.getJSON(), title=$("jTitle").value;
    if(!title.trim()&&!pageText(doc).trim()&&!pagePhotos(doc).size) {
      if(!base||base.deletedAt)return null;
      return reviseDay(base,{deletedAt:nowIso()},true);
    }
    return reviseDay(base,{id:day,title,doc,favorite,deletedAt:null},checkpoint);
  }
  function changed(){
    if(!editing)return;
    dirty=true;change++;
    $("jMode").disabled=false;
    clearTimeout(timer);
    status("Сохраняется…");
    try{
      const draft=snapshot();
      if(draft)localStorage.setItem(draftKey,JSON.stringify(draft));
      else localStorage.removeItem(draftKey);
    }catch{status("Черновик недоступен · сохраняем в базу")}
    timer=setTimeout(flush,450);
  }
  async function save(){
    while(dirty){
      const token=change;
      try{
        let next=snapshot();
        if(next){
          const stored=find(day);
          if(stored && stored.rev!==base?.rev)next=mergeDiary([stored],[next])[0];
          base=await write(next);checkpoint=false;
        }
        if(token!==change)continue;
        dirty=false;
        try{localStorage.removeItem(draftKey)}catch{}
        status(next?.deletedAt?"В корзине":next?"✓ Сохранено":"");
        sidebar();controls();renderSidebarState();
      }catch(e){
        status("Ошибка · повторить");
        showToast("Не удалось сохранить дневник. Проверь свободное место и нажми «Повторить».");
        return false;
      }
    }
    return true;
  }
  async function flush(){
    if(uploads){showToast("Дождись обработки фото");return false}
    clearTimeout(timer);
    if(!dirty&&!pending)return true;
    if(!pending)pending=save().finally(()=>{pending=null});
    return await pending && !dirty && !uploads;
  }
  async function init(){
    let keys;
    try{keys=Object.keys(localStorage).filter(k=>k.startsWith(draftPrefix))}catch{return}
    for(const key of keys){
      try{
        const raw=localStorage.getItem(key), saved=normalizeDiary(JSON.parse(raw));
        const old=find(saved.id);
        const result=mergeDiary(old?[old]:[],[saved])[0];
        if(!old||JSON.stringify(old)!==JSON.stringify(result)){
          await write(result);
          showToast("Восстановлен черновик дневника · "+dayLabel(saved.id));
        }
        if(localStorage.getItem(key)===raw)localStorage.removeItem(key);
      }catch{showToast("Не удалось прочитать черновик дневника. Копия оставлена на устройстве.")}
    }
    if(usingIndexedDB&&!keys.length)pruneAttachments().catch(()=>{});
    window.addEventListener("pagehide",()=>{if(dirty)flush()});
    document.addEventListener("visibilitychange",()=>{
      if(document.hidden&&dirty)flush();
      if(!document.hidden&&day)sidebar();
    });
  }
  function controls(){
    const active=base&&!base.deletedAt;
    $("jTitle").readOnly=!editing;
    $("jTitle").hidden=!editing&&!$("jTitle").value;
    $("jToolbar").hidden=!editing;
    $("jMode").textContent=editing?"Читать":active?"Изменить":"Написать";
    $("jMode").disabled=!active&&!dirty&&editing;
    $("jFavorite").textContent=favorite?"★":"☆";
    $("jFavorite").setAttribute("aria-pressed",String(favorite));
    $("jFavorite").disabled=!active&&!dirty;
    $("jHistory").disabled=!base?.history?.length&&!base?.conflicts?.length;
    $("jDelete").disabled=!active;
    $("jConflict").hidden=!base?.conflicts?.length;
    $("jTrash").hidden=!base?.deletedAt||base.purged;
    $("jPage").classList.toggle("j-reading",!editing);
  }

  function inputDialog(title,value,apply){
    const box=panel(title), form=element("form","","find-form");
    const input=element("input");
    input.value=value;
    input.setAttribute("aria-label",title);
    const ok=element("button","Применить","btn btn-primary");
    ok.type="submit";
    form.append(input,ok);
    form.onsubmit=e=>{
      e.preventDefault();
      $("explore").close();
      apply(input.value);
    };
    box.append(form);
    input.focus();input.select();
  }
  // Photos are atomic, draggable document nodes. Only local Blob URLs reach img.src.
  function photoView({node,getPos,editor:ed}){
    const {id,caption}=node.attrs;
    const dom=element("figure"), img=element("img"), label=element("figcaption",caption);
    let url,removed=false;
    dom.contentEditable="false";dom.draggable=true;
    img.alt=caption||"Фото на другом устройстве · импортируй JSON с фотографией";
    img.loading="lazy";img.draggable=false;
    const load=async()=>{
      const blob=await getAttachment(id).catch(()=>null);
      if(!blob||removed)return;
      if(url)URL.revokeObjectURL(url);
      url=URL.createObjectURL(blob);img.alt=caption||"Фото в дневнике";img.src=url;
    };
    load();
    const onPhoto=e=>{if(e.detail===id&&!url)load()};
    window.addEventListener("journal-photo",onPhoto);
    const tools=element("div","","j-photo-tools");
    tools.append(button("Подпись","Изменить подпись",()=>{
      inputDialog("Подпись к фото",caption,value=>{
        if(!removed&&editing)ed.view.dispatch(ed.state.tr.setNodeMarkup(getPos(),undefined,{id,caption:value}));
      });
    }),button("×","Удалить фото",()=>ed.commands.deleteRange({from:getPos(),to:getPos()+1})));
    img.onclick=()=>{
      if(!url)return load();
      const box=panel(caption||"Фотография");
      const large=element("img","","j-large");large.src=url;large.alt=caption;box.append(large);
    };
    dom.append(img,label,tools);
    return {dom,stopEvent:e=>!!e.target.closest("button"),destroy(){window.removeEventListener("journal-photo",onPhoto);removed=true;if(url)URL.revokeObjectURL(url)}};
  }
  async function insert(files,pos){
    if(!editing||!files.length)return;
    uploads++;status("Обработка фото…");
    const ed=editor;
    try{
      for(const file of files){
        const id=await optimizePhoto(file);
        if(editor!==ed)break;
        const photo={type:"photo",attrs:{id,caption:""}};
        const chain=ed.chain().focus();
        if(!(pos==null?chain.insertContent(photo):chain.insertContentAt(pos,photo)).run())throw Error("Выбери другой абзац");
        pos=null;
      }
    }catch(e){showToast("Фото не добавлено. "+e.message)}
    finally{uploads--;if(!uploads){status("");await flush()}}
  }
  function mount(doc){
    editor?.destroy();
    const photo=PlayEditor.Node.create({
      name:"photo",group:"block",atom:true,draggable:true,
      addAttributes:()=>({id:{default:""},caption:{default:""}}),
      renderHTML:({node})=>["figure",{"data-photo":node.attrs.id},node.attrs.caption],
      addNodeView:()=>photoView
    });
    editor=new PlayEditor.Editor({
      element:$("jEditor"),editable:editing,content:doc,injectCSS:true,
      extensions:[PlayEditor.StarterKit.configure({heading:{levels:[2]},code:false,codeBlock:false,horizontalRule:false,underline:false,
        link:{openOnClick:false,autolink:false,linkOnPaste:false,isAllowedUri:url=>!!safeJournalLink(url),HTMLAttributes:{rel:"noopener noreferrer",target:"_blank"}}}),photo],
      editorProps:{
        attributes:{"aria-label":"Текст дневника",role:"textbox","aria-multiline":"true",spellcheck:"true"},
        handleDOMEvents:{paste(view,e){
          if(!e.clipboardData||!editing)return false;
          e.preventDefault();
          if(e.clipboardData.files.length){insert([...e.clipboardData.files]);return true}
          const text=e.clipboardData.getData("text/plain");
          if(text)view.pasteText(text);
          return true;
        }},
        handleDrop(view,e,slice,moved){
          if(moved)return false;
          const pos=view.posAtCoords({left:e.clientX,top:e.clientY})?.pos;
          if(e.dataTransfer.files.length)insert([...e.dataTransfer.files],pos);
          else if(e.dataTransfer.getData("text/plain"))view.dispatch(view.state.tr.insertText(e.dataTransfer.getData("text/plain"),pos));
          return true;
        }
      },
      onUpdate:changed,onTransaction:()=>refreshTools()
    });
    refreshTools();
  }
  function refreshTools(){
    if(!editor||editor.isDestroyed)return;
    $("jEditor").classList.toggle("j-empty",editor.isEmpty);
    for(const b of $("jToolbar").querySelectorAll("[data-mark]"))b.setAttribute("aria-pressed",String(editor.isActive(b.dataset.mark)));
  }
  function toolbar(){
    const bar=$("jToolbar");
    const tool=(text,title,fn,mark)=>{
      const b=button(text,title,fn);
      if(mark)b.dataset.mark=mark;
      b.onmousedown=e=>e.preventDefault();
      bar.append(b);
    };
    for(const [text,title,mark,command] of [
      ["B","Жирный · Ctrl+B","bold","toggleBold"],["I","Курсив · Ctrl+I","italic","toggleItalic"],
      ["S","Зачёркивание","strike","toggleStrike"],["H₂","Подзаголовок","heading","toggleHeading"],
      ["• ≡","Маркированный список","bulletList","toggleBulletList"],["1 ≡","Нумерованный список","orderedList","toggleOrderedList"],
      ["❞","Цитата","blockquote","toggleBlockquote"]
    ])tool(text,title,()=>editor.chain().focus()[command]({level:2}).run(),mark);
    tool("↗","Ссылка",()=>{
      inputDialog("Ссылка · оставь пустой, чтобы убрать",editor.getAttributes("link").href||"https://",url=>{
      const chain=editor.chain().focus().extendMarkRange("link");
      if(!url)return chain.unsetLink().run();
      const href=safeJournalLink(url);
      if(!href)return showToast("Введи адрес с https:// или http://");
      if(editor.state.selection.empty&&!editor.isActive("link"))chain.insertContent({type:"text",text:href,marks:[{type:"link",attrs:{href}}]}).run();
      else chain.setLink({href}).run();
      });
    },"link");
    tool("Фото","Вставить фото",()=>$("jFiles").click());
    tool("T×","Очистить форматирование",()=>editor.chain().focus().unsetAllMarks().clearNodes().run());
    tool("↶","Отменить",()=>editor.chain().focus().undo().run());
    tool("↷","Повторить",()=>editor.chain().focus().redo().run());
  }
  function load(id,edit){
    day=id;month=id.slice(0,7);
    base=find(id);
    const row=base?.deletedAt?null:base;
    editing=edit??(!row||id===today());
    checkpoint=true;
    favorite=!!row?.favorite;
    $("jTitle").value=row?.title||"";
    $("jDate").textContent=dayLabel(id);
    $("jWeek").textContent=dayLabel(id,{weekday:"long"});
    status(row?"✓ Сохранено":"");
    mount(row?.doc||emptyPage());
    sidebar();controls();
  }
  function calendarOnly(on){
    const root=$("diaryWorkspace");
    root.classList.toggle("j-calendar",on);
    if(on){
      month=day.slice(0,7);sidebar();
      window.scrollTo(0,0);
      $("jSide").scrollTop=0;
      $("jDays").querySelector(".j-picked")?.focus({preventScroll:true});
    }else $("jCalendar").focus({preventScroll:true});
  }
  async function go(id,edit){
    if(!await flush())return;
    if($("diaryWorkspace").classList.contains("j-browsing"))$("jBrowse").click();
    $("jMenu").open=false;
    if($("diaryWorkspace").classList.contains("j-calendar"))calendarOnly(false);
    if(day!==id)load(id,edit??(editing?undefined:false));
    else if(edit&&!editing)toggleMode();
    window.scrollTo(0,0);
  }
  async function open(id){
    if(!await savePendingNotes())return;
    $("explore").close();setCurrentSection("diary");await go(id);
  }
  async function toggleMode(){
    if(!await flush()||(!base&&editing))return;
    editing=!editing;editor.setEditable(editing,false);
    controls();
    if(editing)editor.commands.focus(undefined,{scrollIntoView:false});
  }
  function immerse(){
    const before=$("jEditor").getBoundingClientRect().top;
    document.body.classList.toggle("j-focus");
    const active=document.body.classList.contains("j-focus");
    $("jFocus").querySelector("path").setAttribute("d",active?"M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6":"M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5");
    $("jFocus").title=active?"Выйти из погружения · Esc":"Режим погружения";
    $("jFocus").setAttribute("aria-label",active?"Выйти из погружения":"Режим погружения");
    if(window.scrollY>0)window.scrollBy(0,$("jEditor").getBoundingClientRect().top-before);
  }
  async function restore(version){
    if(!await savePendingNotes())return;
    const id=version.id||day;
    const current=find(id);
    if(current&&!current.purged){
      const box=panel("Восстановить запись за "+dayLabel(id)+"?");
      box.append(element("p","Текущий текст останется в истории."),action("Восстановить",()=>commitRestore(current,version,id)));
      return;
    }
    await commitRestore(current,version,id);
  }
  async function commitRestore(current,version,id){
    if(find(id)?.rev!==current?.rev)return showToast("Запись уже изменилась. Открой историю заново.");
    try{
      const next=reviseDay(current,{...diaryVersion(version),id,deletedAt:null},true);
      // Keep ancestry of the current branch, even when selecting a past version.
      await write(next);
      $("explore").close();renderAll();showToast("Запись восстановлена");
    }catch{showToast("Не удалось восстановить запись")}
  }
  async function history(){
    if(!await flush())return;
    $("jMenu").open=false;
    const box=panel("История · "+dayLabel(day));
    for(const [title,rows] of [["Другие версии с устройств",base.conflicts],["Предыдущие состояния",base.history]]){
      if(!rows.length)continue;
      box.append(element("h3",title));
      for(const x of rows){
        const group=element("details","","j-version");
        const summary=element("summary",new Date(x.updatedAt).toLocaleString("ru")+" · "+(x.title||pageText(x.doc).slice(0,45)||"Фотография"));
        group.append(summary,element("p",pageText(x.doc)));
        for(const id of pagePhotos(x.doc)){
          const img=element("img");img.alt="Фото недоступно";
          group.append(img);
          getAttachment(id).then(async blob=>{if(blob&&group.isConnected)img.src=await blobToDataUrl(blob)}).catch(()=>{});
        }
        group.append(action("Восстановить эту версию",()=>restore(x)));
        box.append(group);
      }
    }
  }
  async function remove(){
    if(!await flush()||!base||base.deletedAt)return;
    $("jMenu").open=false;
    const rev=base.rev;
    openConfirmModal("Удалить запись?","Запись за "+dayLabel(day)+" переместится в корзину.","В корзину",async()=>{
      if(base?.rev!==rev)return;
      try{await write(reviseDay(base,{deletedAt:nowIso()},true));load(day);renderSidebarState()}
      catch{showToast("Удаление не сохранено")}
    });
  }
  function build(){
    initialized=true;
    const top=document.querySelector(".topbar");
    new ResizeObserver(()=>{if(!document.body.classList.contains("j-focus"))$("diaryWorkspace").style.setProperty("--j-bar",top.offsetHeight+"px")}).observe(top);
    const root=$("diaryWorkspace");
    root.innerHTML=`
    <button class="j-btn" id="jBrowse">Календарь и записи</button>
    <aside id="jSide">
      <div class="j-cal">
        <div id="jCalBar"><button id="jBack" title="Вернуться к записи · Esc">‹ К записи</button></div>
        <div class="j-row">
          <button aria-label="Предыдущий месяц" id="jPrevMonth">‹</button>
          <select id="jMonth" aria-label="Месяц"></select>
          <input id="jYear" type="number" min="1000" max="9999" aria-label="Год">
          <button aria-label="Следующий месяц" id="jNextMonth">›</button>
        </div>
        <div id="jDays"></div>
        <div class="j-row j-quick"><button id="jToday">Сегодня</button><button id="jYesterday">Вчера</button></div>
      </div>
      <div class="j-row j-search"><input type="search" placeholder="Поиск по дневнику" aria-label="Поиск по дневнику" id="jQuery"><button id="jFilter" aria-label="Только избранные" title="Только избранные">☆</button></div>
      <h3 id="jListLabel"></h3><div id="jList"></div>
    </aside>
    <article id="jPage">
      <div class="j-row j-heading">
        <div class="j-row"><button id="jCalendar" title="Только календарь" aria-label="Только календарь"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v5m8-5v5M3 11h18m-14 5h4"/></svg></button><button id="jPrev" title="Предыдущая запись" aria-label="Предыдущая запись">‹</button>
        <button id="jNext" title="Следующая запись" aria-label="Следующая запись">›</button></div>
        <button id="jStatus" aria-live="polite"></button>
        <button id="jFavorite" aria-label="Избранное" title="Избранное">☆</button>
        <button id="jMode"></button>
        <button id="jFocus" aria-label="Режим погружения" title="Режим погружения"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/></svg></button>
        <details id="jMenu"><summary aria-label="Действия с записью">•••</summary>
          <div><button id="jHistory">История изменений</button>
          <label>Размер текста<input type="range" id="jSize" min="14" max="22" aria-label="Размер текста"></label>
          <button id="jDelete">В корзину</button></div>
        </details>
      </div>
      <div class="j-paper">
        <small id="jWeek"></small><h2 id="jDate"></h2>
        <button id="jConflict">Есть другие версии · посмотреть</button>
        <button id="jTrash">Запись в корзине · восстановить</button>
        <input id="jTitle" placeholder="Заголовок" aria-label="Заголовок записи" autocomplete="off">
        <div id="jToolbar" role="toolbar" aria-label="Форматирование"></div>
        <input id="jFiles" type="file" accept="image/*" multiple hidden>
        <div id="jEditor"></div>
      </div>
    </article>`;
    for(let n=0;n<12;n++)$("jMonth").add(new Option(new Date(2020,n,1).toLocaleString("ru",{month:"long"}),String(n+1).padStart(2,"0")));
    $("jPrevMonth").onclick=()=>moveMonth(-1);$("jNextMonth").onclick=()=>moveMonth(1);
    $("jYear").onchange=$("jMonth").onchange=()=>{
      const year=$("jYear").value;
      if(/^[1-9]\d{3}$/.test(year))month=year+"-"+$("jMonth").value;
      if(month>today().slice(0,7))month=today().slice(0,7);
      sidebar();
    };
    $("jQuery").oninput=list;
    $("jBrowse").setAttribute("aria-expanded","false");
    $("jFilter").onclick=()=>{starOnly=!starOnly;list()};
    $("jBrowse").onclick=()=>{
      const on=root.classList.toggle("j-browsing");
      $("jBrowse").setAttribute("aria-expanded",String(on));
      $("jBrowse").textContent=on?"Вернуться к записи":"Календарь и записи";
      if(on)sidebar();
    };
    $("jCalendar").onclick=async()=>{if(await flush())calendarOnly(true)};
    $("jBack").onclick=()=>calendarOnly(false);
    $("jToday").onclick=()=>go(today());
    $("jYesterday").onclick=()=>go(yesterday());
    $("jFavorite").onclick=async()=>{
      if(!await flush()||!base||base.deletedAt)return;
      try{
        const next=reviseDay(base,{favorite:!favorite});
        const saved=await write(next);
        if(day!==next.id)return;
        base=saved;favorite=saved.favorite;
        controls();sidebar();
      }catch{showToast("Не удалось сохранить избранное")}
    };
    $("jStatus").onclick=flush;
    $("jStatus").title="Повторить сохранение";
    $("jMode").onclick=toggleMode;
    $("jFocus").onclick=immerse;
    $("jFocus").onmousedown=e=>e.preventDefault();
    $("jSize").value=settings.journalSize||15;
    $("jSize").oninput=()=>{
      settings.journalSize=Number($("jSize").value);saveSettings(settings);
      root.style.setProperty("--j-size",settings.journalSize+"px");
    };
    root.style.setProperty("--j-size",$("jSize").value+"px");
    $("jDelete").onclick=remove;
    $("jHistory").onclick=$("jConflict").onclick=history;
    $("jTrash").onclick=()=>restore(base);
    $("jTitle").oninput=changed;
    $("jTitle").onkeydown=e=>{if(e.key==="Enter")editor.commands.focus("start")};
    $("jFiles").onchange=e=>{insert([...e.target.files]);e.target.value=""};
    toolbar();
    document.addEventListener("click",e=>{if(!e.target.closest("#jMenu"))$("jMenu").open=false});
    document.addEventListener("keydown",e=>{
      if(!day||$("explore").open||getActiveModalBackdrop())return;
      if(e.key==="Escape"){
        if($("jMenu").open)$("jMenu").open=false;
        else if(root.classList.contains("j-calendar"))calendarOnly(false);
        else if(document.body.classList.contains("j-focus"))immerse();
        else if(root.classList.contains("j-browsing"))$("jBrowse").click();
      }
      if((e.ctrlKey||e.metaKey)&&e.code==="KeyS"){e.preventDefault();flush()}
    });
  }
  function render(){
    if(!initialized)build();
    if(!day)load(today());
    else if(!busy()&&base?.rev!==find(day)?.rev)load(day,editing);
    else {
      if(!busy())base=find(day);
      sidebar();controls();
    }
  }
  function leave(){
    if(!day)return;
    if($("diaryWorkspace").classList.contains("j-calendar"))calendarOnly(false);
    if(document.body.classList.contains("j-focus"))immerse();
    if($("diaryWorkspace").classList.contains("j-browsing"))$("jBrowse").click();
    editor?.destroy();editor=null;day=null;
    $("jList").replaceChildren();$("jQuery").value="";starOnly=false;
    $("jEditor").replaceChildren();$("jTitle").value="";
  }
  function focusSearch(){
    if($("diaryWorkspace").classList.contains("j-calendar"))calendarOnly(false);
    if(document.body.classList.contains("j-focus"))immerse();
    if(matchMedia("(max-width:790px)").matches&&!$("diaryWorkspace").classList.contains("j-browsing"))$("jBrowse").click();
    $("jQuery").focus();
  }
  return {init,render,leave,flush,busy,go,open,restore,search,focusSearch};
})();
