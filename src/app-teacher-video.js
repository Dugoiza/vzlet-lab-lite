(function (root) {
  "use strict";
  const VZ=root.VZ,folder="assets/teacher-videos/";
  let loading=null,selection=null;
  const escape=value=>VZ.edu.escape(String(value));
  const clock=seconds=>Math.floor(seconds/60)+":"+String(Math.floor(seconds)%60).padStart(2,"0");
  const preference="vzlet_teacher_video_v1";
  function progress(){try{return JSON.parse(localStorage.getItem(preference))||{};}catch{return {};}}
  function store(change){try{localStorage.setItem(preference,JSON.stringify({...progress(),...change}));}catch{}}
  function catalog(){
    if (VZ.sourceProfile) return Promise.reject(Error("Видеокурс доступен в полной сборке."));
    if(root.VZ_TEACHER_VIDEO_CATALOG)return Promise.resolve(root.VZ_TEACHER_VIDEO_CATALOG);
    if(!loading)loading=new Promise((resolve,reject)=>{
      const script=document.createElement("script");script.src=folder+"course.js";
      script.onload=()=>{script.remove();resolve(root.VZ_TEACHER_VIDEO_CATALOG);};
      script.onerror=()=>{script.remove();loading=null;reject(Error("Не удалось открыть материалы видеокурса."));};
      document.head.append(script);
    });
    return loading;
  }
  function select(id){selection=id;}
  function render(host,lessons){
    if(!host.isConnected)return;
    const saved=progress(),l=lessons.find(v=>v.id===(selection||saved.last))||lessons[0];
    selection=l.id;store({last:l.id});
    const chapters=l.chapters,base=folder+l.id;
    host.innerHTML='<header class="tv-heading"><div><h2>Видеокурс учителя</h2><p>Пять практикумов с записью работы в лаборатории и русской озвучкой.</p></div><span>'+clock(lessons.reduce((n,v)=>n+v.duration,0))+' всего</span></header>'+
    '<label class="tv-mobile-list">Урок курса<select>'+lessons.map((v,i)=>'<option value="'+v.id+'" '+(v.id===l.id?"selected":"")+'>'+(i+1)+'. '+escape(v.title)+'</option>').join("")+'</select></label>'+
    '<div class="tv-layout"><div class="tv-player"><video controls playsinline preload="metadata" poster="'+base+'.jpg" aria-label="'+escape(l.title)+'" src="'+base+'.mp4"></video>'+
    '<label class="tv-captions"><input type="checkbox" '+(saved.captions?"checked":"")+'> Русские субтитры</label>'+
    '<div class="tv-info"><h3>'+escape(l.title)+'</h3><p>'+escape(l.outcome)+'</p></div>'+
    '<nav class="tv-chapters" aria-label="Главы видео">'+chapters.map((c,i)=>'<button type="button" data-tv-chapter="'+i+'"><time>'+clock(c.start)+'</time><span>'+escape(c.title)+'</span></button>').join("")+'</nav></div>'+
    '<aside class="tv-playlist"><h3>Уроки курса</h3>'+lessons.map((v,i)=>'<button type="button" data-tv-id="'+v.id+'" aria-current="'+(v.id===l.id)+'"><span class="tv-number">'+String(i+1).padStart(2,"0")+'</span><span>'+escape(v.title)+'</span><small>'+clock(v.duration)+'</small></button>').join("")+'</aside></div>'+
    '<details class="tv-notes"><summary>Текстовый конспект урока</summary>'+chapters.map(c=>'<section><h4>'+escape(c.title)+'</h4>'+c.cues.map(q=>'<p>'+escape(q.text)+'</p>').join("")+'</section>').join("")+'</details>'+
    '<div class="tv-files"><a href="'+base+'.mp4" download>Сохранить видео</a><a href="'+base+'.vtt" download>Русские субтитры · VTT</a></div><p class="tv-status" role="status"></p>';
    const video=host.querySelector("video"),status=host.querySelector(".tv-status");
    // Native cues avoid opaque-file-origin restrictions on <track src=file:>.
    // The same timed captions are included as .vtt files for external players.
    const track=video.addTextTrack("captions","Русский","ru");
    for(const cue of l.subtitles)track.addCue(new VTTCue(cue.start,cue.end,cue.text));
    track.mode=saved.captions?"showing":"hidden";
    const captionToggle=host.querySelector(".tv-captions input");
    captionToggle.onchange=()=>{track.mode=captionToggle.checked?"showing":"hidden";store({captions:captionToggle.checked});};
    video.textTracks.addEventListener?.("change",()=>{captionToggle.checked=track.mode==="showing";store({captions:captionToggle.checked});});
    let lastWrite=-1,active=-1;
    const highlight=()=>{
      const t=video.currentTime;
      let i=chapters.length-1;while(i>0&&chapters[i].start>t)i--;
      if(i===active)return;active=i;
      host.querySelectorAll("[data-tv-chapter]").forEach((b,j)=>b.setAttribute("aria-current",j===i?"step":"false"));
    };
    const remember=()=>{
      const t=Math.floor(video.currentTime);
      if(Math.abs(t-lastWrite)<4 && !video.paused)return;lastWrite=t;store({[l.id]:t});
    };
    video.addEventListener("loadedmetadata",()=>{const resume=Number(saved[l.id]);if(resume>3&&resume<l.duration-3)video.currentTime=resume;highlight();});
    video.addEventListener("timeupdate",()=>{highlight();remember();});
    video.addEventListener("pause",remember);
    video.addEventListener("error",()=>{status.textContent="Не удалось прочитать файл видео. Коснитесь «Сохранить видео», чтобы открыть его в системном проигрывателе, или разверните текстовый конспект.";});
    host.querySelectorAll("[data-tv-id]").forEach(b=>b.onclick=()=>{
      if(b.dataset.tvId===l.id)return;
      remember();selection=b.dataset.tvId;render(host,lessons);
    });
    host.querySelector(".tv-mobile-list select").onchange=e=>{remember();selection=e.target.value;render(host,lessons);};
    host.querySelectorAll("[data-tv-chapter]").forEach(b=>b.onclick=()=>{
      // The media clock can be rounded to a previous frame, especially in
      // Firefox. Seeking just inside the cue keeps chapter and captions aligned.
      const start=chapters[Number(b.dataset.tvChapter)].start+.08;
      const seek=()=>{video.currentTime=start;highlight();video.play().catch(()=>{status.textContent="Глава выбрана. Нажмите кнопку воспроизведения.";});};
      if(video.readyState>=1)seek();else{video.addEventListener("loadedmetadata",seek,{once:true});video.load();}
    });
    highlight();
  }
  function mount(host){
    host.textContent="Открываем видеокурс…";
    catalog().then(list=>render(host,list)).catch(err=>{if(host.isConnected)host.textContent=err.message;});
  }
  VZ.teacherVideos={mount,select};
})(typeof globalThis!=="undefined"?globalThis:this);
