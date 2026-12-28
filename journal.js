// Local calendar keys double as primary keys. Never interpret them as UTC timestamps.
let diary = [];
const diaryDate = id => new Date(id+"T12:00:00");
function shiftDay(id,n) {
  const d=diaryDate(id);
  d.setDate(d.getDate()+n);
  return getLocalIsoDate(d);
}
function dayLabel(id,options={day:"numeric",month:"long",year:"numeric"}) {
  return diaryDate(id).toLocaleDateString("ru-RU",options);
}
const emptyPage=()=>({type:"doc",content:[{type:"paragraph"}]});
const photoKey = /^[a-f0-9]{64}$/;
function safeJournalLink(value) {
  try {
    const u=new URL(value);
    return ["https:","http:"].includes(u.protocol) ? u.href : "";
  } catch {return ""}
}

// Rebuild from a small schema, never render markup from imports or the clipboard.
function cleanPage(node,depth=0) {
  if (!node || depth>48 || (!depth && node.type!=="doc")) throw Error("Некорректная запись");
  const type=node.type;
  if(type==="text" && typeof node.text==="string" && node.text) {
    const marks=[];
    for(const mark of node.marks||[]) {
      if(["bold","italic","strike"].includes(mark.type)) marks.push({type:mark.type});
      if(mark.type==="link") {
        const href=safeJournalLink(mark.attrs?.href);
        if(href) marks.push({type:"link",attrs:{href}});
      }
    }
    return {type,text:node.text,...(marks.length?{marks}:{})};
  }
  if(type==="photo" && photoKey.test(node.attrs?.id)) return {type,attrs:{id:String(node.attrs.id),caption:String(node.attrs.caption||"")}};
  if(type==="hardBreak") return {type};
  const children=(node.content||[]).map(x=>cleanPage(x,depth+1));
  const blocks=["paragraph","heading","blockquote","bulletList","orderedList","photo"];
  const allowed=type==="paragraph"||type==="heading"?["text","hardBreak"]:
    type==="orderedList"||type==="bulletList"?["listItem"]:
    ["doc","blockquote","listItem"].includes(type)?blocks:null;
  if(!allowed || children.some(x=>!allowed.includes(x.type)) ||
    (!children.length&&!["paragraph","heading"].includes(type)) ||
    (type==="listItem"&&children[0]?.type!=="paragraph")) throw Error("Неподдерживаемый формат дневника");
  return {type,...(type==="heading"?{attrs:{level:2}}:{}),...(children.length?{content:children}:{})};
}
function pageText(node) {
  if(node.type==="photo") return node.attrs.caption;
  if(node.type==="hardBreak") return "\n";
  return node.text || (node.content||[]).map(pageText).join(["paragraph","heading"].includes(node.type)?"":"\n");
}
function pagePhotos(node,out=new Set()) {
  if(node?.type==="photo") out.add(node.attrs.id);
  node?.content?.forEach(c=>pagePhotos(c,out));
  return out;
}
function diaryVersion(x) {
  if(typeof x.rev!=="string"||!x.rev)throw Error("Нет номера редакции");
  return {rev:x.rev,updatedAt:toIsoTimestamp(x.updatedAt,x.createdAt),title:String(x.title||""),
    favorite:!!x.favorite,doc:cleanPage(x.doc),deletedAt:toIsoTimestamp(x.deletedAt)};
}
function normalizeDiary(x) {
  if(typeof x?.id!=="string"||!/^\d{4}-\d\d-\d\d$/.test(x.id)||shiftDay(x.id,0)!==x.id)throw Error("Неверная дата дневника");
  if(x.purged && toIsoTimestamp(x.deletedAt))return purgeRecord(x,toIsoTimestamp(x.deletedAt));
  const v=diaryVersion(x);
  return {id:x.id,...v,createdAt:toIsoTimestamp(x.createdAt,v.updatedAt),
    ancestors:(x.ancestors||[]).filter(s=>typeof s==="string").slice(0,100),
    history:(x.history||[]).slice(0,8).map(diaryVersion),conflicts:(x.conflicts||[]).map(diaryVersion)};
}
function reviseDay(old,patch,checkpoint=false) {
  const stamp=nowIso(), base=old&&!old.purged?old:null;
  const history=[...(base?.history||[])];
  if(base && (checkpoint || !history.length || Date.now()-Date.parse(history[0].updatedAt)>300000)) history.unshift(diaryVersion(base));
  return normalizeDiary({createdAt:stamp,...base,...patch,updatedAt:stamp,rev:generateId("day"),
    ancestors:base?[base.rev,...base.ancestors]:[],history});
}
function mergeDiary(a=[],b=[]) {
  const map=new Map();
  for(const raw of [...(a||[]),...(b||[])]) {
    const x=normalizeDiary(raw), y=map.get(x.id);
    if(!y){map.set(x.id,x);continue}
    if(x.purged||y.purged) {
      // Revive a purged calendar key only for a newly created day, not a late edit of an old copy.
      const marker=x.purged?x:y, record=x.purged?y:x;
      if(record.purged)map.set(x.id,x.updatedAt>y.updatedAt?x:y);
      else map.set(x.id,record.createdAt>marker.deletedAt?record:marker);
      continue;
    }
    const descendant=x.ancestors.includes(y.rev), ancestor=y.ancestors.includes(x.rev);
    const newer=descendant||(!ancestor && x.updatedAt+x.rev>y.updatedAt+y.rev);
    const [top,other]=newer?[x,y]:[y,x];
    const alternatives=[...top.conflicts,...other.conflicts];
    if(!descendant&&!ancestor && top.rev!==other.rev)alternatives.push(diaryVersion(other));
    const unique=new Map(alternatives.filter(v=>v.rev!==top.rev).map(v=>[v.rev,v]));
    map.set(x.id,{...top,conflicts:[...unique.values()].sort((a,b)=>a.rev.localeCompare(b.rev))});
  }
  return Array.from(map.values()).sort((a,b)=>a.id.localeCompare(b.id));
}
// Store plain strings in Firestore to avoid nested arrays/depth limits. Long days
// span multiple documents. Reject incomplete sets before merging any section.
function packDiary(rows) {
  return rows.flatMap(row=>{
    const text=JSON.stringify(row), result=[];
    for(let i=0;i<text.length;){
      let end=Math.min(text.length,i+100000);
      if(end<text.length && /[\uD800-\uDBFF]/.test(text[end-1]))end--;
      result.push({id:row.id,part:result.length,text:text.slice(i,end)});
      i=end;
    }
    for(const part of result)part.total=result.length;
    return result;
  });
}
function unpackDiary(parts) {
  const rows=[];
  for(let i=0;i<parts.length;) {
    const {id,total}=parts[i];
    if(!Number.isInteger(total)||total<1||total>parts.length-i)throw Error("Неполная запись");
    let text="";
    for(let p=0;p<total;p++) {
      const part=parts[i++];
      if(part.part!==p||part.id!==id||part.total!==total)throw Error("Неполная запись");
      text+=part.text;
    }
    const row=normalizeDiary(JSON.parse(text));
    if(row.id!==id)throw Error("Ошибка даты");
    rows.push(row);
  }
  return rows;
}

function journalPhotoIds(rows) {
  const ids=new Set();
  for(const x of rows||[])for(const v of [x,...(x.history||[]),...(x.conflicts||[])])pagePhotos(v.doc,ids);
  return ids;
}
async function attachmentId(blob) {
  const hash=await crypto.subtle.digest("SHA-256",await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
// Compare the persisted revision inside the same read-write transaction as the put.
// A second tab may have written this day since the editor was mounted.
async function writeDayAtomic(next) {
  let result=next;
  await writeTransaction(["diary"],tx=>{
    const store=tx.objectStore("diary"), read=store.get(next.id);
    read.onsuccess=()=>{
      try{
        if(read.result)result=mergeDiary([read.result],[next])[0];
        store.put(result);
      }catch{tx.abort()}
    };
  });
  return result;
}
async function getAttachment(id) {
  if(!dbInstance)return null;
  return new Promise((resolve,reject)=>{
    const q=dbInstance.transaction("attachments").objectStore("attachments").get(id);
    q.onsuccess=()=>resolve(q.result?.blob);
    q.onerror=()=>reject(q.error);
  });
}
async function putAttachment(blob,expected) {
  const id=await attachmentId(blob);
  if(expected&&id!==expected)throw Error("Повреждено вложение");
  if(!await getAttachment(id)) await idbPutItem(dbInstance,"attachments",{id,blob,at:Date.now()});
  return id;
}
async function exportAttachments(rows) {
  const result={};
  for(const id of journalPhotoIds(rows)){
    const blob=await getAttachment(id);
    if(blob) result[id]=await blobToDataUrl(blob);
  }
  return result;
}
async function importAttachments(rows,files={}) {
  for(const id of journalPhotoIds(rows)){
    if(!Object.hasOwn(files,id))continue;
    const data=files[id];
    if(typeof data!=="string"||!/^data:image\/(webp|jpeg|png);base64,[a-z0-9+/=]+$/i.test(data))throw Error("Неверное фото");
    const bytes=Uint8Array.from(atob(data.split(",")[1]),s=>s.charCodeAt(0));
    await putAttachment(new Blob([bytes],{type:data.slice(5,data.indexOf(";"))}),id);
  }
}
// Run at startup only. Leave a grace period for other windows and in-flight imports.
async function pruneAttachments() {
  const tx=dbInstance.transaction(["diary","snapshots","attachments"],"readwrite");
  const keep=new Set();
  for(const key of ["diary","snapshots"]){
    const q=tx.objectStore(key).getAll();
    q.onsuccess=()=>{for(const row of q.result)for(const id of journalPhotoIds(key==="diary"?[row]:row.diary))keep.add(id)};
  }
  const cursor=tx.objectStore("attachments").openCursor();
  cursor.onsuccess=()=>{
    const c=cursor.result;
    if(!c)return;
    if(!keep.has(c.key)&&c.value.at<Date.now()-7*86400000)c.delete();
    c.continue();
  };
}
async function optimizePhoto(file) {
  if(!usingIndexedDB)throw Error("Для фото нужна локальная база");
  return putAttachment(await encodeLocalImage(file));
}
// Only process new uploads. Imports and previously stored images are byte-preserving.
async function encodeLocalImage(file,limit=2400) {
  if(!/^image\/(png|jpeg|webp|avif|gif)$/i.test(file.type))throw Error("Выбери JPEG, PNG, WebP, AVIF или GIF");
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement("canvas"), ratio=Math.min(1,limit/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",0.88));
    if(!blob)throw Error("Не удалось обработать фото");
    if(typeof DriveImages!=="undefined")await DriveImages.remember(blob);
    return blob;
  } finally {bitmap.close()}
}
