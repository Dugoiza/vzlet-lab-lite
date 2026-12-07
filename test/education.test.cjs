"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
function context(){
  const db=new Map();
  const storage={getItem:k=>db.has(k)?db.get(k):null,setItem:(k,v)=>db.set(k,String(v)),key:i=>Array.from(db.keys())[i],get length(){return db.size;}};
  const ctx=vm.createContext({VZ:{core:{readModel:m=>m}},localStorage:storage});
  for(const file of ["app-curriculum.js","app-class.js"]){vm.runInContext(fs.readFileSync(path.join(__dirname,"../src",file),"utf8"),ctx);}
  return ctx.VZ;
}
test("5 programmes have 34 distinct results, activities, questions and offline source videos",()=>{
 const {lessons}=context().curriculum;
 for(const g of [5,6,7,8,9])assert.equal(lessons.filter(l=>l.grade===g).length,34);
 for(const f of ["id","title","practice","question"])assert.equal(new Set(lessons.map(l=>l[f])).size,170,f);
 for(const l of lessons){for(const k of ["method","materials","theory","experiment","outcome","screen"])assert.ok(l[k],k);
  assert.ok(fs.statSync(path.join(__dirname,"..",l.video)).size>10000);}
});
test("assignment packet import is repeatable and divergent records cannot overwrite the existing task",()=>{
 const VZ=context(),a={id:"a",title:"А",task:"Сдать рисунок",group:"5А",lessonId:"5-01",grade:5,due:""};
 VZ.classroom.acceptPackage({format:"vzlet-assignment/1",assignment:a});
 VZ.classroom.acceptPackage({format:"vzlet-assignment/1",assignment:a});assert.equal(VZ.edu.all("assignment").length,1);
 assert.throws(()=>VZ.classroom.acceptPackage({format:"vzlet-assignment/1",assignment:{...a,task:"другая"}}));
 assert.equal(VZ.edu.read("assignment","a").task,a.task);
 VZ.edu.write("pref",{id:"assignment",assignmentId:"a",until:Date.now()-1});assert.equal(VZ.classroom.currentAssignment(),null);
 VZ.edu.write("pref",{id:"assignment",assignmentId:"a",until:Date.now()+600000});assert.equal(VZ.classroom.currentAssignment().id,"a");
});
