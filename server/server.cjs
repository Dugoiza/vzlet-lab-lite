"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {DatabaseSync} = require("node:sqlite");
const mediaRange = require("../platform/media-range.js");

const web = fs.realpathSync(path.resolve(__dirname,"../release/web"));
const folder = path.resolve(process.env.VZLET_DATA || path.join(__dirname,"data"));
const port = Number(process.env.VZLET_PORT || 4876);
const publicOrigin = process.env.VZLET_PUBLIC_ORIGIN ? new URL(process.env.VZLET_PUBLIC_ORIGIN).origin : null;
if (publicOrigin && !publicOrigin.startsWith("https://")) throw Error("Внешний адрес должен использовать HTTPS.");
fs.mkdirSync(folder,{recursive:true});
const db = new DatabaseSync(path.join(folder,"projects.sqlite"));
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA synchronous=FULL;
  PRAGMA foreign_keys=ON;
  PRAGMA max_page_count=131072;
  CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, secret BLOB NOT NULL, rev INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS revisions(
    id TEXT NOT NULL REFERENCES projects(id), rev INTEGER NOT NULL, request TEXT NOT NULL,
    digest TEXT NOT NULL, packet TEXT NOT NULL, PRIMARY KEY(id,rev), UNIQUE(id,request)
  );`);
const findProject=db.prepare("SELECT * FROM projects WHERE id=?");
const latest=db.prepare("SELECT packet FROM revisions WHERE id=? AND rev=?");
const findRequest=db.prepare("SELECT rev,digest FROM revisions WHERE id=? AND request=?");
const insertProject=db.prepare("INSERT INTO projects(id,secret,rev) VALUES (?,?,0)");
const insertRev=db.prepare("INSERT INTO revisions(id,rev,request,digest,packet) VALUES(?,?,?,?,?)");
const advance=db.prepare("UPDATE projects SET rev=? WHERE id=?");
const digest = value => crypto.createHash("sha256").update(value).digest();
const max = 16*1024*1024 + 2048;
function fail(status,message){throw Object.assign(new Error(message),{status});}
async function body(req) {
  if(Number(req.headers["content-length"])>max) fail(413,"Слишком большой пакет.");
  const chunks=[];let length=0;
  for await(const chunk of req){length+=chunk.length;if(length>max)fail(413,"Слишком большой пакет.");chunks.push(chunk);}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{fail(400,"Ошибка формата JSON.");}
}
function secretFor(req){
  const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||"");
  if(!match)fail(403,"Требуется код проекта.");
  return digest(match[1]);
}
function authorize(project,secret){
  if(!project || !crypto.timingSafeEqual(project.secret,secret))fail(404,"Копия не найдена.");
}
function json(res,status,obj){
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
  res.end(JSON.stringify(obj));
}
function commit(id,secret,input){
  if(!input || !Number.isSafeInteger(input.base)||input.base<0||!/^[a-f0-9]{32}$/.test(input.requestId||"")||
     input.packet?.format!=="vzlet-platform-packets-v1" || typeof input.packet.entries?.vzlet_lab_v2!=="string")fail(422,"Неверный пакет.");
  const packet=JSON.stringify(input.packet), hash=digest(packet).toString("hex");
  db.exec("BEGIN IMMEDIATE");
  try{
    const project=findProject.get(id);
    if(project){
      authorize(project,secret);
      const known=findRequest.get(id,input.requestId);
      if(known){
        if(known.digest!==hash)fail(409,"Идентификатор операции уже использован.");
        db.exec("COMMIT");return known.rev;
      }
    }
    if((project?.rev || 0)!==input.base)fail(409,"Базовая версия устарела.");
    if(!project)insertProject.run(id,secret);
    const rev=input.base+1;
    insertRev.run(id,rev,input.requestId,hash,packet);advance.run(rev,id);
    db.exec("COMMIT");return rev;
  }catch(error){db.exec("ROLLBACK");throw error;}
}
const mime={".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",".webmanifest":"application/manifest+json",".png":"image/png",".webp":"image/webp",".svg":"image/svg+xml",".json":"application/json",".css":"text/css",".woff2":"font/woff2",".mp4":"video/mp4",".webm":"video/webm",".vtt":"text/vtt; charset=utf-8",".jpg":"image/jpeg",".glb":"model/gltf-binary",".gltf":"model/gltf+json"};
async function serve(req,res){
  res.setHeader("X-Content-Type-Options","nosniff");
  const host=req.headers.host || "";
  if(!["localhost:"+port,"127.0.0.1:"+port,publicOrigin && new URL(publicOrigin).host].includes(host))fail(403,"Неизвестный адрес.");
  const origin=req.headers.origin;
  if(origin){
    const allow=["http://127.0.0.1:"+port,"http://localhost:"+port,"http://tauri.localhost","https://tauri.localhost",publicOrigin];
    if(!allow.includes(origin))fail(403,"Источник не разрешён.");
    res.setHeader("Access-Control-Allow-Origin",origin);res.setHeader("Vary","Origin");
  }
  const pathname=new URL(req.url,"http://127.0.0.1").pathname;
  const match=/^\/api\/projects\/([a-f0-9]{32})$/.exec(pathname);
  if(match){
    if(req.method==="OPTIONS"){res.writeHead(204,{"Access-Control-Allow-Methods":"GET, PUT, OPTIONS","Access-Control-Allow-Headers":"Authorization, Content-Type"});res.end();return;}
    const secret=secretFor(req),id=match[1];
    if(req.method==="GET"){const p=findProject.get(id);authorize(p,secret);json(res,200,{rev:p.rev,packet:JSON.parse(latest.get(id,p.rev).packet)});return;}
    if(req.method==="PUT"){const change=await body(req);json(res,200,{rev:commit(id,secret,change)});return;}
    fail(405,"Неподдерживаемый метод.");
  }
  if(!["GET","HEAD"].includes(req.method))fail(405,"Неподдерживаемый метод.");
  const decoded=decodeURIComponent(pathname);
  const relative=decoded==="/"?"index.html":decoded.slice(1);
  if(relative.split(/[\\/]/).some(p=>p===".."||p==="."||!p)||/[\x00-\x1f:\\]/.test(relative))fail(400,"Некорректный путь.");
  const filename=path.resolve(web,relative);
  let real,stat;try{real=await fs.promises.realpath(filename);stat=await fs.promises.stat(real);}catch{fail(404,"Нет файла.");}
  if(!real.startsWith(web+path.sep)||!stat.isFile())fail(404,"Нет файла.");
  const headers={"Content-Type":mime[path.extname(real)]||"application/octet-stream","Cache-Control":"no-cache","Content-Length":stat.size};
  let range;
  if(/\.(mp4|webm)$/i.test(real)){
    headers["Accept-Ranges"]="bytes";
    if(req.headers.range){
      range=mediaRange(req.headers.range, stat.size);
      if(!range){res.writeHead(416,{"Content-Range":"bytes */"+stat.size});res.end();return;}
      headers["Content-Range"]="bytes "+range.start+"-"+range.end+"/"+stat.size;
      headers["Content-Length"]=range.end-range.start+1;
    }
  }
  res.writeHead(range?206:200,headers);if(req.method==="HEAD"){res.end();return;}
  const file=fs.createReadStream(real,range);file.on("error",()=>res.destroy());res.on("close",()=>file.destroy());file.pipe(res);
}
const server=http.createServer((req,res)=>serve(req,res).catch(error=>{
  if(res.headersSent){res.destroy();return;}
  json(res,error.status||500,{error:error.status?error.message:"Не удалось выполнить запрос."});
}));
server.requestTimeout=30000;
server.listen(port,"127.0.0.1",()=>console.log("ВЗЛЁТ LAB · http://127.0.0.1:"+port));
function stop(){server.close(()=>{db.close();process.exit(0);});}
process.on("SIGINT",stop);process.on("SIGTERM",stop);
