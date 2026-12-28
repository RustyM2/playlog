// Google Drive appDataFolder. Bearer credentials exist only in this page's memory.
const DriveImages=(()=>{
  const scope="https://www.googleapis.com/auth/drive.appdata";
  const api="https://www.googleapis.com/drive/v3/files";
  let session, running=false, message="", rerun=false;
  const uid=()=>currentFirebaseUser?.uid;
  const key=()=> "playlog-drive-"+uid();
  const enabled=()=>!!uid()&&getLsFlag(key())==="on";
  const approved=id=>enabled()&&getLsFlag(key()+"-"+id)==="1";
  const active=()=>session&&session.uid===uid()&&enabled();
  const valid=id=>typeof id==="string"&&photoKey.test(id);
  function refresh(){
    if(session&&session.uid!==uid()){session=null;message=""}
    const button=byId("driveConnect");
    if(!button)return;
    button.disabled=running||!uid();
    button.textContent=active()?"Сверить фото":enabled()?"Возобновить доступ":"Подключить Google Drive";
    byId("driveStop").hidden=!enabled();
    byId("driveStatus").textContent=message||(enabled()?"Нужен доступ Google для передачи фото.":"Фото остаются на устройстве.");
  }
  function report(text){message=text;refresh()}
  async function connect(){
    if(running)return;
    if(active())return run();
    const account=uid();
    try{
      const {auth,authMod}=await ensureFirebase();
      if(!account||auth.currentUser?.uid!==account)return;
      const provider=new authMod.GoogleAuthProvider();
      provider.addScope(scope);
      provider.setCustomParameters({login_hint:auth.currentUser.email||""});
      const result=await authMod.reauthenticateWithPopup(auth.currentUser,provider);
      const token=authMod.GoogleAuthProvider.credentialFromResult(result)?.accessToken;
      if(!token||account!==uid()||result.user.uid!==account)throw Error();
      session={uid:account,token};
      setLsFlag(key(),"on");
      await run();
    }catch{session=null;report("Вход не завершён. Проверь аккаунт Google и разрешение Drive.")}
  }
  function bind(){
    byId("driveConnect").onclick=connect;
    byId("driveStop").onclick=()=>{
      setLsFlag(key(),"off");session=null;
      report("Отключено на этом устройстве. Файлы в Drive сохранены.");
    };
    refresh();
  }
  // Eligibility is recorded at image creation, never inferred from existing data.
  async function remember(blob){
    if(!enabled())return;
    const owner=uid(), id=await attachmentId(blob);
    if(owner===uid()&&enabled())setLsFlag(key()+"-"+id,"1");
  }
  async function ref(value,old=""){
    if(!isLocalCoverValue(value))return value?"":old;
    if(!old&&!enabled())return "";
    const blob=value instanceof Blob?value:dataUrlToBlob(value);
    if(!blob)return "";
    const hash=await attachmentId(blob);
    return approved(hash)||hash===old?hash:"";
  }
  async function prepare(item,previous){
    item.coverRef=await ref(item.cover,previous?.cover&&!item.cover?"":previous?.coverRef);
    for(const a of item.albums||[]){
      const old=previous?.albums?.find(b=>a.title===b.title&&a.year===b.year);
      a.coverRef=await ref(a.cover,a.coverRef||old?.coverRef);
    }
  }
  async function request(s,url,opts={}){
    if(!active()||session!==s)throw Error("Доступ закрыт");
    const r=await fetch(url,{...opts,headers:{...opts.headers,Authorization:"Bearer "+s.token},signal:AbortSignal.timeout(45000)});
    if(session!==s||!active())throw Error("Аккаунт изменился");
    if(r.status===401){session=null;throw Error("Срок доступа истёк. Возобнови доступ к Drive.")}
    if(r.status===403){session=null;throw Error("Проверь Drive API, разрешения и свободное место Google. Затем возобнови доступ.")}
    if(!r.ok)throw Error("Drive недоступен ("+r.status+"). Повтори позже.");
    return r;
  }
  async function catalog(s){
    const map=new Map();
    let token;
    do{
      const query=new URLSearchParams({spaces:"appDataFolder",fields:"nextPageToken,files(id,name)",pageSize:"1000",q:"trashed = false"});
      if(token)query.set("pageToken",token);
      const data=await (await request(s,api+"?"+query)).json();
      for(const file of data.files||[])if(/^pl-[a-f0-9]{64}$/.test(file.name))map.set(file.name.slice(3),file.id);
      token=data.nextPageToken;
    }while(token);
    return map;
  }
  async function upload(s,id,blob){
    if(blob.size>5000000)throw Error("Фото больше 5 МБ. Оно осталось локальным.");
    const boundary="playlog-"+crypto.randomUUID();
    const meta=JSON.stringify({name:"pl-"+id,mimeType:blob.type,parents:["appDataFolder"]});
    const body=new Blob(["--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n",meta,
      "\r\n--"+boundary+"\r\nContent-Type: "+blob.type+"\r\n\r\n",blob,"\r\n--"+boundary+"--\r\n"]);
    await request(s,"https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart",{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body});
  }
  async function run(){
    if(!active()||!navigator.onLine)return;
    if(running){rerun=true;return}
    if(syncInProgress){setTimeout(run,1500);return}
    running=true;
    const s=session;
    report("Сверяем фото…");
    let sent=0,received=0,missing=0;
    try{
      const remote=await catalog(s), done=new Set(), blobs=new Map();
      async function transfer(id,value){
        if(!valid(id))return;
        let blob=value instanceof Blob?value:dataUrlToBlob(value);
        if(blob&&await attachmentId(blob)!==id)blob=null;
        if(blob){
          if(!remote.has(id)&&!done.has(id)&&approved(id)){
            await upload(s,id,blob);sent++;done.add(id);
          }
          return;
        }
        if(!remote.has(id)){missing++;return}
        if(!blobs.has(id)){
          const file=await (await request(s,api+"/"+encodeURIComponent(remote.get(id))+"?alt=media")).blob();
          if(!/^image\/(webp|jpeg|png)$/.test(file.type)||await attachmentId(file)!==id)throw Error("Повреждено фото в Drive.");
          blobs.set(id,file);received++;
        }
        return blobs.get(id);
      }
      for(const id of journalPhotoIds(diary.filter(d=>!d.deletedAt))){
        const blob=await transfer(id,await getAttachment(id));
        if(blob&&active()&&session===s){await putAttachment(blob,id);window.dispatchEvent(new CustomEvent("journal-photo",{detail:id}))}
      }
      for(const [section,list] of Object.entries({games,movies,music,books,finds,notes})){
        for(const row of list){
          if(row.deletedAt)continue;
          const patch={};
          if(section==="notes"){
            const pictures=[...(row.pictures||[])];
            for(const id of row.pictureRefs||[]){
              let local;
              for(const src of pictures)if(await ref(src,id)===id){local=src;break}
              const blob=await transfer(id,local);
              if(blob){pictures.push(await blobToDataUrl(blob));patch.pictures=pictures}
            }
          }else{
            const cover=await transfer(row.coverRef,row.cover);
            if(cover)patch.cover=section==="finds"?await blobToDataUrl(cover):cover;
            for(const [i,a] of (row.albums||[]).entries()){
              const file=await transfer(a.coverRef,a.cover);
              if(file){
                patch.albums??=[...row.albums];
                patch.albums[i]={...a,cover:await blobToDataUrl(file)};
              }
            }
          }
          if(!Object.keys(patch).length)continue;
          if(!active()||s!==session)return;
          const index=list.indexOf(row);
          if(index<0||syncInProgress||list!==({games,movies,music,books,finds,notes})[section]){rerun=true;continue}
          const next={...row,...patch};
          if(!await persistPutItem(section,next,list,{skipCloudSync:true}))throw Error("Нет места для фото.");
          if(list[index]===row)list[index]=next;
          revokeCoverObjectUrl(row.id);
        }
      }
      if(received&&currentSection==="notes"&&typeof activeNoteId!=="undefined"&&findActiveNoteById(activeNoteId))showPictures(findActiveNoteById(activeNoteId));
      if(received&&currentSection!=="diary"&&currentSection!=="notes"&&!getActiveModalBackdrop())renderAll();
      report("Отправлено "+sent+" · получено "+received+(missing?" · недоступно "+missing:""));
    }catch(e){if(s===session||!session&&enabled())report(e.message||"Не удалось передать фото.")}
    finally{running=false;refresh();if(rerun){rerun=false;setTimeout(run,1500)}}
  }
  return {bind,refresh,remember,prepare,ref,run};
})();
