(function(root){
  "use strict";
  const V=root.VZ;
  const formatId="vzlet-print-kit/1";
  const maxSpecimen=32*1024*1024,maxPassport=512*1024,maxArchive=maxSpecimen+maxPassport+1024;
  const asciiId=value=>typeof value==="string"&&/^[a-z][a-z0-9-]{0,55}$/i.test(value);
  const projectId=value=>typeof value==="string"&&/^[a-z0-9-]{1,80}$/i.test(value);
  const text=(value,max)=>typeof value==="string"&&value.length>0&&value.length<=max;
  const between=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;
  const specimenName=(id,format)=>"part-"+id+"."+format;
  const badArchive=()=>Error("Некорректный или повреждённый архив комплекта печати.");

  function validateReceipt(input){
    const r=input?.reference,s=input?.specimen;
    if(input?.format!==formatId||!projectId(input.project)||!asciiId(input.partId)||
       !text(input.date,40)||!Number.isFinite(Date.parse(input.date))||
       !text(input.partName,80)||!input.partName.trim()||!text(r?.partKey,72000)||
       !Array.isArray(r.sizeMm)||r.sizeMm.length!==3||!r.sizeMm.every(n=>between(n,4000.001))||
       !between(r.massG,10000000)||!text(r.material,40)||!r.material.trim()||
       !text(r.modelKey,16)||!/^[a-f0-9]{16}$/.test(r.modelKey)||
       !["stl","3mf"].includes(s?.format)||s.name!==specimenName(input.partId,s.format)||
       !Number.isSafeInteger(s.size)||s.size<1||s.size>maxSpecimen||
       !text(s.sha256,64)||!/^[a-f0-9]{64}$/.test(s.sha256))
      throw Error("Недопустимые данные в паспорте комплекта печати.");
    return {format:formatId,date:input.date,project:input.project,partId:input.partId,partName:input.partName,
      reference:{partKey:r.partKey,sizeMm:[...r.sizeMm],massG:r.massG,material:r.material,modelKey:r.modelKey},
      specimen:{name:s.name,format:s.format,size:s.size,sha256:s.sha256}};
  }

  async function hash(bytes,signal){
    signal?.throwIfAborted();
    if(!root.crypto?.subtle)throw Error("SHA-256 недоступен. Откройте приложение локально или по HTTPS.");
    const result=await root.crypto.subtle.digest("SHA-256",bytes);
    signal?.throwIfAborted();
    return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,"0")).join("");
  }
  async function create(model,part,format,signal){
    signal?.throwIfAborted();
    if(!["stl","3mf"].includes(format))throw Error("Выберите STL или 3MF.");
    const project=model.eduProjectId,source=model.parts.find(p=>p.id===part?.id);
    if(!projectId(project)||!source||!asciiId(source.id))throw Error("Откройте проект и выберите его деталь.");
    const snapshot=JSON.parse(JSON.stringify(source));
    const reference=V.workshopMeasurements.partReference(snapshot,model);
    const date=new Date().toISOString();
    const bytes=await V.cadBridge.partPrintBytes(snapshot,format,signal);
    if(bytes.length>maxSpecimen)throw Error("Файл модели превышает 32 МиБ.");
    const specimen={name:specimenName(snapshot.id,format),format,size:bytes.length,sha256:await hash(bytes,signal)};
    const receipt=validateReceipt({format:formatId,date,project,partId:snapshot.id,partName:snapshot.name,reference,specimen});
    const archive=V.zipStore([["passport.json",JSON.stringify(receipt,null,2)],[specimen.name,bytes]]);
    return {name:snapshot.id+"-print-kit.zip",bytes:archive,receipt};
  }

  // Only the two stored entries emitted by zipStore are accepted. Re-encoding
  // checks CRCs, both headers, offsets and the directory against the local data.
  function unpack(bytes){
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
    const entries=new Map();
    let pos=0;
    for(let i=0;i<2;i++){
      if(pos+30>bytes.length||view.getUint32(pos,true)!==0x04034b50)throw badArchive();
      const nameSize=view.getUint16(pos+26,true),size=view.getUint32(pos+18,true);
      const start=pos+30+nameSize,end=start+size;
      if(!nameSize||nameSize>80||view.getUint16(pos+28,true)!==0||end>bytes.length)throw badArchive();
      const name=decoder.decode(bytes.subarray(pos+30,start));
      const passport=name==="passport.json";
      if(entries.has(name)||(!passport&&!/^part-[a-z][a-z0-9-]{0,55}\.(stl|3mf)$/i.test(name))||
         !size||size>(passport?maxPassport:maxSpecimen))throw badArchive();
      entries.set(name,bytes.subarray(start,end));
      pos=end;
    }
    if(!entries.has("passport.json"))throw badArchive();
    const canonical=V.zipStore([...entries]);
    if(canonical.length!==bytes.length||!canonical.every((b,i)=>b===bytes[i]))throw badArchive();
    return entries;
  }
  async function read(file,signal){
    signal?.throwIfAborted();
    if(!Number.isSafeInteger(file?.size)||file.size<1||file.size>maxArchive)
      throw Error("Размер архива комплекта печати недопустим.");
    const bytes=new Uint8Array(await file.arrayBuffer());
    signal?.throwIfAborted();
    if(bytes.length!==file.size)throw badArchive();
    const entries=unpack(bytes);
    let data;
    try{data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(entries.get("passport.json")));}
    catch{throw Error("Не удалось прочитать паспорт комплекта печати.");}
    const receipt=validateReceipt(data),specimen=receipt.specimen,modelBytes=entries.get(specimen.name);
    if(modelBytes?.length!==specimen.size||await hash(modelBytes,signal)!==specimen.sha256)
      throw Error("Файл модели не совпадает с размером или SHA-256 в паспорте.");
    return receipt;
  }
  async function checkCurrent(model,input,signal){
    signal?.throwIfAborted();
    const receipt=validateReceipt(input);
    if(model.eduProjectId!==receipt.project)throw Error("Комплект печати относится к другому проекту.");
    const part=model.parts.find(item=>item.id===receipt.partId);
    if(!part)throw Error("Деталь из комплекта печати отсутствует в этой редакции.");
    if(part.material!==receipt.reference.material)throw Error("Материал детали изменился после экспорта.");
    const bytes=await V.cadBridge.partPrintBytes(JSON.parse(JSON.stringify(part)),receipt.specimen.format,signal);
    if(bytes.length!==receipt.specimen.size||await hash(bytes,signal)!==receipt.specimen.sha256)
      throw Error("Форма детали изменилась. Файл печати не совпадает с паспортом.");
    return receipt;
  }
  V.printKit={create,read,validateReceipt,checkCurrent};
})(globalThis);
