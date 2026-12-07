"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const folder=path.join(__dirname,"../assets/teacher-videos"),window={};
vm.runInNewContext(fs.readFileSync(path.join(folder,"course.js"),"utf8"),{window});
const catalog=window.VZ_TEACHER_VIDEO_CATALOG,script=require("../tools/teacher-record/course.cjs");
function boxes(buffer,start,end){
  const items=[];
  for(let i=start;i+8<=end;){
    const size=buffer.readUInt32BE(i);assert.ok(size>=8 && i+size<=end);
    items.push({type:buffer.toString("ascii",i+4,i+8),start:i+8,end:i+size});i+=size;
  }
  return items;
}
test("all five teacher screencasts include offline H.264 video, AAC voice, chapters and original Russian captions",()=>{
  assert.equal(catalog.length,5);
  for(const l of catalog){
    const plan=script.find(v=>v.id===l.id);assert.equal(l.title,plan.title);assert.equal(l.chapters.length,5);
    assert.ok(l.duration>=120&&l.duration<181);assert.ok(l.subtitles.length>=25);
    let time=0;
    l.chapters.forEach((ch,i)=>{assert.equal(ch.start,time);assert.ok(ch.end>ch.start+10);time=ch.end;
      assert.equal(ch.title,plan.chapters[i].title);
      ch.cues.forEach((q,j)=>assert.equal(q.text,plan.chapters[i].cues[j].text));
    });assert.equal(time,l.duration);
    const vtt=fs.readFileSync(path.join(folder,l.id+".vtt"),"utf8");assert.ok(vtt.startsWith("WEBVTT"));
    time=0;l.subtitles.forEach(s=>{assert.equal(s.start,time);assert.ok(s.end>s.start&&vtt.includes(s.text));time=s.end;});
    assert.equal(time,l.duration);assert.equal(vtt.split(" --> ").length-1,l.subtitles.length);
    const mp4=fs.readFileSync(path.join(folder,l.id+".mp4"));
    const top=boxes(mp4,0,mp4.length),moov=top.find(b=>b.type==="moov");
    assert.ok(moov && top.some(b=>b.type==="mdat"));const tracks=boxes(mp4,moov.start,moov.end).filter(b=>b.type==="trak");
    assert.ok(tracks.some(t=>mp4.subarray(t.start,t.end).includes(Buffer.from("avc1"))));
    assert.ok(tracks.some(t=>mp4.subarray(t.start,t.end).includes(Buffer.from("mp4a"))));
    assert.ok(fs.statSync(path.join(folder,l.id+".jpg")).size>8000);
  }
});
