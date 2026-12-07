(function (root) {
  "use strict";
  const VZ=root.VZ, E=VZ.edu, course=VZ.curriculum;
  const esc=E.escape;
  let tab="assignments",activeId=null,planGrade=5,planLesson="5-01",journalId=null,assignmentGrade=5;
  let deckGrade="5",deckTopic="all",deckQuery="";
  const tabs={assignments:"Задания",presentations:"Презентации",plan:"КТП и календарь",journal:"Журнал работ",media:"Видео для класса",contest:"Соревнования"};
  const labels={draft:"Черновик",sent:"Сдано",revise:"На доработку",accepted:"Принято"};
  
  const list=type=>E.all(type).sort((a,b)=>(b.updated||"").localeCompare(a.updated||""));
  function planFor(id){return E.read("plan",id);}
  function currentAssignment(){
    const manual=E.read("pref","assignment");
    if(!manual?.assignmentId || !Number.isFinite(manual.until) || Date.now()>=manual.until)return null;
    return E.read("assignment",manual.assignmentId);
  }
  function lessonOptions(grade,selected){return course.lessons.filter(l=>!grade||l.grade===grade).map(l=>'<option value="'+l.id+'" '+(l.id===selected?"selected":"")+'>'+l.grade+' класс · '+l.number+' · '+esc(planFor(l.id)?.title||l.title)+'</option>').join("");}
  function button(text,attrs,primary=false){return '<button type="button" class="btn '+(primary?"btn-primary":"btn-ghost")+'" '+attrs+'>'+text+'</button>';}
  function summaryRecord(s){return '<b>'+esc(s.alias)+'</b><small>'+esc(s.projectName)+' · '+labels[s.status]+(s.score?' · '+s.score+'/5':'')+'</small>';}
  function history(action,note=""){return {id:E.uid(),action,note,date:new Date().toISOString()};}
  function assignmentPanel(){
    const records=list("assignment"),a=activeId?E.read("assignment",activeId):currentAssignment();
    return '<div class="edu-columns"><section><h2>Задания класса</h2>'+(records.length?records.map(r=>'<button class="edu-list-row" type="button" data-assignment="'+esc(r.id)+'" aria-pressed="'+(r.id===a?.id)+'"><strong>'+esc(r.title)+'</strong><small>'+esc(r.group)+' · '+(r.due?esc(r.due):'Без срока')+'</small></button>').join(""):'<p>Создайте задание для группы или загрузите пакет с устройства учителя.</p>')+
      '<details class="edu-fold" '+(records.length?"":"open")+'><summary>Новое задание</summary><form class="edu-form" id="cl-create"><div class="edu-fields"><label>Класс<select id="cl-assignment-grade">'+[5,6,7,8,9].map(g=>'<option '+(g===assignmentGrade?'selected':'')+'>'+g+'</option>').join("")+'</select></label><label>Урок<select name="lesson">'+lessonOptions(assignmentGrade,planLesson)+'</select></label></div><label>Название<input required maxlength="100" name="title" placeholder="Например, сравнить два крыла"></label><div class="edu-fields"><label>Группа<input required name="group" maxlength="40" placeholder="7А или Экипаж 2"></label><label>Сдать до<input type="date" name="due"></label></div><label>Что сдать<textarea name="task" required maxlength="1800" rows="2"></textarea></label><button class="btn btn-primary">Создать задание</button></form></details>'+
      '<label class="edu-file">Импорт пакета задания или работы<input type="file" accept=".json,application/json" id="cl-import"></label></section><section>'+(a?'<p class="edu-mono">'+esc(a.group)+' · '+esc(course.find(a.lessonId)?.title||a.lessonId)+'</p><h2>'+esc(a.title)+'</h2><p>'+esc(a.task)+'</p><div class="edu-actions">'+button("Открыть урок",'data-open-lesson="'+esc(a.lessonId)+'"',true)+button("Презентация на доску",'data-open-deck="'+esc(a.lessonId)+'"')+button(currentAssignment()?.id===a.id?"Завершить урок":"Начать урок · "+(planFor(a.lessonId)?.minutes||45)+" мин",'data-pin="'+esc(a.id)+'"')+button("Выгрузить задание",'data-send-assignment="'+esc(a.id)+'"')+'</div>'+submissionForm(a):'<div class="edu-class-start"><p class="edu-mono">Планирование курса</p><h2>Начало программы</h2><p>Выберите дату урока, откройте готовый конспект или запустите интерактивную презентацию на доску.</p><div class="edu-actions">'+button("Каталог презентаций ("+(VZ.teacherDeck?.listDecks?.().length||182)+")",'data-tab="presentations"',true)+'</div>'+course.lessons.filter(l=>l.grade===planGrade).slice(0,3).map(l=>'<button class="edu-list-row" data-kstart="'+l.id+'"><strong>'+esc(l.title)+'</strong><small>'+l.grade+' класс · занятие '+l.number+'</small></button>').join("")+'</div>')+'</section></div>';
  }
  function presentationsPanel(){
    const all=VZ.teacherDeck?.listDecks?VZ.teacherDeck.listDecks():[];
    const q=deckQuery.trim().toLowerCase();
    const filtered=all.filter(d=>{
      if(deckGrade!=="all" && String(d.grade)!==String(deckGrade))return false;
      if(deckTopic!=="all" && d.topic!==deckTopic)return false;
      if(q && !(d.title+" "+d.label+" "+d.labBadge).toLowerCase().includes(q))return false;
      return true;
    });
    const topicOpts=Object.entries(course.topics).map(([k,t])=>'<option value="'+k+'" '+(deckTopic===k?"selected":"")+'>'+esc(t[0])+'</option>').join("");
    const storyCount=all.filter(d=>d.kind==="story").length;
    const rescueCount=all.filter(d=>d.kind==="rescue").length;
    return '<section><h2>Интерактивные презентации для учителя</h2>'+
      '<p>Готовые 7-слайдовые презентации для всех 170 уроков 5–9 классов, 8 вводных практикумов, '+storyCount+' секретных досье (СССР/США/NASA) и '+rescueCount+' реальных случаев спасения (включая Гудзон, Гимли, Ижму, Су-Сити, Азоры и 11.09.2001 Гандер): живые стенды, голосование класса, маркер, суфлёр, таймер и печать А4.</p>'+
      '<div class="td-catalog-controls">'+
        '<label>Раздел<select id="cl-deck-grade">'+
          '<option value="5" '+(deckGrade==="5"?"selected":"")+'>5 класс · 34 урока</option>'+
          '<option value="6" '+(deckGrade==="6"?"selected":"")+'>6 класс · 34 урока</option>'+
          '<option value="7" '+(deckGrade==="7"?"selected":"")+'>7 класс · 34 урока</option>'+
          '<option value="8" '+(deckGrade==="8"?"selected":"")+'>8 класс · 34 урока</option>'+
          '<option value="9" '+(deckGrade==="9"?"selected":"")+'>9 класс · 34 урока</option>'+
          '<option value="0" '+(deckGrade==="0"?"selected":"")+'>Вводный практикум · 8 уроков</option>'+
          '<option value="-1" '+(deckGrade==="-1"?"selected":"")+'>Секретные досье СССР/США/NASA · '+storyCount+'</option>'+
          '<option value="-2" '+(deckGrade==="-2"?"selected":"")+'>Случаи спасения на карте · '+rescueCount+'</option>'+
          '<option value="all" '+(deckGrade==="all"?"selected":"")+'>Все презентации ('+all.length+')</option>'+
        '</select></label>'+
        '<label>Тема<select id="cl-deck-topic"><option value="all">Все темы</option>'+topicOpts+'</select></label>'+
        '<label>Поиск по названию<input type="search" id="cl-deck-query" value="'+esc(deckQuery)+'" placeholder="Например, крыло, срыв, ЦМ..."></label>'+
      '</div>'+
      '<p class="edu-mono">Найдено презентаций: '+filtered.length+' · каждая содержит живой стенд, опрос класса и печатный лист</p>'+
      '<div class="td-catalog-grid">'+
        (filtered.length?filtered.map(d=>{
          const hasNote=!!E.read("deckNote",d.id)?.text;
          const badge=d.kind==="story"?"Секретное досье":d.kind==="rescue"?"Спаси борт!":d.kind==="intro"?"Практикум №"+d.number:d.grade+" кл. · №"+String(d.number).padStart(2,"0");
          return '<article class="td-deck-card">'+
            '<div><div class="td-deck-card-top"><span class="llab-badge">'+esc(badge)+'</span><span class="edu-mono">'+esc(d.labBadge)+' · '+d.slideCount+' сл.</span></div>'+
            '<h3 style="margin-top:8px">'+esc(d.title)+'</h3>'+
            '<p>'+esc(d.label)+' · '+d.minutes+' мин'+(hasNote?' · есть заметка учителя':'')+'</p></div>'+
            '<div class="td-deck-card-actions">'+
              '<button type="button" class="btn btn-primary btn-sm" data-open-deck="'+esc(d.id)+'">На доску</button>'+
              '<button type="button" class="btn btn-ghost btn-sm" data-open-deck-notes="'+esc(d.id)+'">С суфлёром</button>'+
              '<button type="button" class="btn btn-ghost btn-sm" data-print-deck="'+esc(d.id)+'">Раздатка А4</button>'+
            '</div></article>';
        }).join(""):'<p>По вашему фильтру презентаций не найдено. Сбросьте поиск или выберите другой класс.</p>')+
      '</div></section>';
  }
  function submissionForm(a){
    return '<h2>Сдать проект</h2><form class="edu-form" id="cl-submit" data-id="'+esc(a.id)+'"><label>Позывной ученика<input required maxlength="50" name="alias" placeholder="Например, Экипаж 07"></label><label>Вывод и подтверждающие данные<textarea name="conclusion" required maxlength="2500" rows="3"></textarea></label><small>К работе прикладываются текущая версия модели, чертёж, измерения и последнее фото проекта. Фамилия и контакты не нужны.</small><div class="edu-actions"><button class="btn btn-ghost" value="draft">Сохранить черновик</button><button class="btn btn-primary" value="sent">Сдать версию</button></div></form>';
  }
  function planPanel(){
    const l=course.find(planLesson)||course.find(planGrade+"-01"),p=planFor(l.id)||{};
    const all=course.lessons.filter(l=>l.grade===planGrade);
    const total=all.reduce((v,l)=>v+(planFor(l.id)?.minutes||l.minutes),0);
    const scheduledCount=all.filter(x=>planFor(x.id)?.date).length;
    const templates=list("template");
    const quarters=[
      ["I четверть · Введение и устройство", all.slice(0,8)],
      ["II четверть · Геометрия, баланс и каркас", all.slice(8,16)],
      ["III четверть · Поток, силы и полёт", all.slice(16,26)],
      ["IV четверть · Испытания и защита проекта", all.slice(26,34)]
    ];
    const showMap=VZ.lessons?.TOPIC_SHOWCASE||{};
    const xrayLabel=id=>VZ.xray?.getAircraft?.(id)?.name||"";
    const rescueLabel=id=>VZ.rescueSim?.getScenario?.(id)?.short||"";
    return '<div class="edu-ktp-top"><div><h2>Календарно-тематический план · '+planGrade+' класс</h2><p class="edu-mono">34 урока (всего 170 по 5–9 классам) · '+VZ.core.F.d1(total/45)+' ак. ч · с датой: '+scheduledCount+'/34</p></div>'+
      '<div class="edu-actions">'+
        '<div class="llab-toggle-group" role="group" aria-label="Выбор класса КТП">'+[5,6,7,8,9].map(g=>'<button type="button" class="llab-seg" data-ktp-grade="'+g+'" aria-pressed="'+(planGrade===g)+'">'+g+' класс</button>').join("")+'</div>'+
        button("Автодаты (с 1 сент.)",'id="cl-autofill-plan"')+
        button("Экспорт КТП",'id="cl-export-plan"')+
        button("Печать КТП",'id="cl-print-plan"',true)+
      '</div></div>'+
      '<div class="edu-columns"><section><h3>Редактор выбранного урока</h3>'+
      '<div class="edu-fields"><label>Класс<select id="cl-grade">'+[5,6,7,8,9].map(g=>'<option '+(planGrade===g?"selected":"")+'>'+g+'</option>').join("")+'</select></label><label>Занятие<select id="cl-plan-lesson">'+lessonOptions(planGrade,l.id)+'</select></label></div>'+
      '<form class="edu-form" id="cl-plan"><label>Тема<input name="title" required maxlength="120" value="'+esc(p.title||l.title)+'"></label><div class="edu-fields"><label>Минуты<input name="minutes" required type="number" min="5" max="360" value="'+(p.minutes||l.minutes)+'"></label><label>Дата занятия<input type="date" name="date" value="'+esc(p.date||"")+'"></label></div><label>Конспект и адаптации<textarea name="notes" maxlength="4500" rows="3">'+esc(p.notes??l.method)+'</textarea></label><div class="edu-actions"><button class="btn btn-primary" value="save">Сохранить план</button><button class="btn btn-ghost" value="template">Как шаблон</button>'+button("Презентация",'data-open-deck="'+esc(l.id)+'"')+button("Открыть урок",'data-open-lesson="'+esc(l.id)+'"')+'</div></form>'+
      (templates.length?'<label>Шаблон конспекта<select id="cl-template"><option value="">Выберите шаблон</option>'+templates.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.title)+'</option>').join("")+'</select></label>':'')+
      '</section><section><h3>Программа '+planGrade+' класса по четвертям (34 урока)</h3>'+
      quarters.map(([qTitle,rows],qi)=>
        '<details class="edu-fold" '+(qi===0||rows.some(r=>r.id===l.id)?"open":"")+'><summary>'+esc(qTitle)+' ('+rows.length+' ур.)</summary>'+
        '<div class="edu-ktp-list">'+rows.map(item=>{
          const ov=planFor(item.id)||{};
          const sh=showMap[item.topic];
          return '<div class="edu-ktp-row'+(item.id===l.id?" is-active":"")+'">'+
            '<div class="edu-ktp-info"><span class="edu-mono">№'+String(item.number).padStart(2,"0")+(ov.date?' · '+esc(ov.date):'')+' · '+esc(item.label)+'</span>'+
            '<strong>'+esc(ov.title||item.title)+'</strong>'+
            '<small>'+esc(item.outcome)+(sh?' · Рентген: '+esc(xrayLabel(sh.xray))+' · '+esc(rescueLabel(sh.rescue)):'')+'</small></div>'+
            '<div class="edu-ktp-btns">'+
              '<button type="button" class="btn btn-ghost btn-sm" data-edit-plan="'+item.id+'">Правка</button>'+
              '<button type="button" class="btn btn-primary btn-sm" data-open-deck="'+item.id+'">На доску</button>'+
            '</div></div>';
        }).join("")+'</div></details>'
      ).join("")+
      '</section></div>';
  }
  function journalPanel(){
    const all=list("submission"),s=journalId?E.read("submission",journalId):all[0];
    if(!all.length)return '<section><h2>Журнал проектов</h2><p>После сохранения черновика, сдачи или импорта работы появятся проект, измерения и история проверки.</p>'+button("К заданиям",'data-tab="assignments"',true)+'</section>';
    const proof=s?.proof||{},last=proof.measurement,trial=proof.trial,learning=proof.learning,part=proof.partMeasurement;
    return '<div class="edu-columns"><section><h2>Работы · '+all.length+'</h2>'+all.map(x=>'<button class="edu-list-row" data-journal="'+esc(x.id)+'" aria-pressed="'+(x.id===s?.id)+'">'+summaryRecord(x)+'</button>').join("")+'</section><section>'+(s?
    '<p class="edu-mono">'+esc(s.alias)+' · '+labels[s.status]+'</p><h2>'+esc(s.projectName)+'</h2><p>'+esc(s.conclusion)+'</p>'+(proof.drawing?'<img class="edu-proof" alt="Чертёж сданной версии" src="data:image/svg+xml;charset=utf-8,'+esc(encodeURIComponent(proof.drawing))+'">':'')+
    (last?'<p>Измерено · '+VZ.core.F.d1(last.span)+' мм · '+VZ.core.F.d1(last.mass)+' г</p>':'')+(trial?'<p>Реальный полёт · '+VZ.core.F.d1(trial.dist)+' м за '+VZ.core.F.d1(trial.time)+' с</p>':'')+
    (part?'<p>Замер детали · '+esc(part.partName)+' · '+VZ.core.F.d2(part.massG)+' г · '+esc(part.material)+'</p>':'')+
    (learning?'<div class="edu-learning-proof"><h3>Результат занятия · '+esc(learning.lessonId)+'</h3><p>Параметр '+esc(learning.observation.kind)+': '+esc(learning.observation.baseline)+' → '+esc(learning.observation.value)+'; рассчитано '+VZ.core.F.d2(learning.observation.before)+' → '+VZ.core.F.d2(learning.observation.after)+'.</p><p>Проверка знания: '+(learning.quiz.correct?'верно':'не пройдена')+' · попыток '+Number(learning.quiz.attempts)+'.</p><p>Вывод: '+esc(learning.reflection)+'</p></div>':'')+
    (proof.photo?.image?'<figure><img class="edu-proof" src="'+esc(proof.photo.image)+'" alt="'+esc(proof.photo.caption)+'"><figcaption>'+esc(proof.photo.caption)+'</figcaption></figure>':'')+
    '<div class="edu-actions">'+button("Выгрузить работу",'data-send-work="'+esc(s.id)+'"')+button("Скачать модель",'data-model="'+esc(s.id)+'"')+'</div>'+
    (s.status==="sent"?'<form id="cl-review" data-id="'+esc(s.id)+'" class="edu-form"><h2>Проверка</h2><label>Комментарий ученику<textarea required name="note" maxlength="1500" rows="2"></textarea></label><label>Оценка<select name="score"><option value="">Без отметки</option>'+[1,2,3,4,5].map(n=>'<option>'+n+'</option>').join("")+'</select></label><div class="edu-actions"><button class="btn btn-ghost" value="revise">На доработку</button><button class="btn btn-primary" value="accepted">Принять</button></div></form>':"")+
    ((s.status==="draft"||s.status==="revise")?button("Продолжить работу",'data-resume="'+esc(s.id)+'"',true):'')+
    '<details class="edu-fold"><summary>Сданные версии · '+(s.versions||[]).length+'</summary>'+(s.versions||[]).map((v,i)=>'<p>'+esc(new Date(v.date).toLocaleString("ru-RU"))+' · '+esc(v.conclusion)+'</p>'+button("Модель версии "+(i+1),'data-archive="'+esc(s.id)+'" data-index="'+i+'"')).join("")+'</details><h2>История проверки</h2><ol class="edu-history">'+s.history.map(h=>'<li><span>'+esc(labels[h.action]||h.action)+'</span> · '+esc(new Date(h.date).toLocaleString("ru-RU"))+(h.note?'<p>'+esc(h.note)+'</p>':'')+'</li>').join("")+'</ol>':'')+'</section></div>';
  }
  function mediaPanel(){
    if (VZ.sourceProfile) return '<h2>Учебные видео</h2><p>Видео доступны в полной сборке. Текстовые уроки и задание открыты.</p>';
    return '<h2>Учебные видео</h2><p>Десять авторских схем для занятия и интерактивной доски. Текст встроен в кадр.</p><div class="edu-media">'+Object.entries(course.topics).map(([id,t])=>'<details class="edu-fold"><summary>'+esc(t[0])+' · 12 с</summary><video controls preload="none" playsinline aria-label="'+esc(t[0])+'" src="assets/lessons/'+id+'.mp4"></video></details>').join("")+'</div>';
  }
  function contestPanel(){
    const ev=list("contest"),current=ev[0],scores=current?list("score").filter(s=>s.contest===current.id).sort((a,b)=>b.value-a.value):[];
    return '<div class="edu-columns"><section><h2>Соревнование класса</h2><form class="edu-form" id="cl-contest"><label>Название<input required maxlength="100" name="title"></label><label>Единый критерий<select name="unit"><option value="м">Дальность, м</option><option value="с">Время, с</option><option value="балл.">Баллы жюри</option></select></label><label>Условия<textarea name="rules" required maxlength="1200" rows="2"></textarea></label><button class="btn btn-primary">Открыть соревнование</button></form></section><section>'+(current?'<p class="edu-mono">Текущий зачёт</p><h2>'+esc(current.title)+'</h2><p>'+esc(current.rules)+'</p><form class="edu-form" id="cl-score" data-id="'+esc(current.id)+'"><label>Команда<input required name="team" maxlength="50"></label><label>Результат, '+esc(current.unit)+'<input required type="number" min="0" max="100000" step="any" name="value"></label><button class="btn btn-ghost">Записать попытку</button></form><ol>'+scores.map(s=>'<li>'+esc(s.team)+' · '+VZ.core.F.d2(s.value)+' '+esc(current.unit)+'</li>').join("")+'</ol>':'<p>Откройте соревнование и задайте общие условия. Лучший результат показывается первым.</p>')+'</section></div>'+
    (ev.length>1?'<details class="edu-fold"><summary>Предыдущие соревнования</summary>'+ev.slice(1).map(c=>'<h3>'+esc(c.title)+'</h3><ol>'+list("score").filter(s=>s.contest===c.id).sort((a,b)=>b.value-a.value).map(s=>'<li>'+esc(s.team)+' · '+VZ.core.F.d2(s.value)+' '+esc(c.unit)+'</li>').join("")+'</ol>').join("")+'</details>':'');
  }
  function validateAssignment(a) {
    if(!a || typeof a.id!=="string" || a.id.length>80 || !course.find(a.lessonId) || !a.title?.trim() || !a.task?.trim() || !a.group?.trim() || a.title.length>100 || a.task.length>1800 || a.group.length>40)throw Error("В пакете некорректны данные задания.");
  }
  function acceptPackage(p){
    if(!p||!["vzlet-assignment/1","vzlet-submission/1"].includes(p.format))throw Error("Нужен пакет задания или работы ВЗЛЁТ LAB.");
    validateAssignment(p.assignment);
    const a=p.assignment, existing=E.read("assignment",a.id);
    if(existing && ["lessonId","title","task","group","due"].some(k=>(existing[k]||"")!==(a[k]||"")))throw Error("Другое задание уже использует этот идентификатор.");
    if(p.format==="vzlet-assignment/1"){
      if(!existing)E.write("assignment",a);
      const until=p.lessonUntil; if(Number.isFinite(until)&&until>Date.now()&&until<=Date.now()+360*60000)E.write("pref",{id:"assignment",assignmentId:a.id,until});
      activeId=a.id;tab="assignments";return;
    }
    const s=p.submission;
    if(!s || !Object.hasOwn(labels,s.status) || s.assignment!==a.id || !Array.isArray(s.history)||!s.history.length || !s.id || typeof s.id!=="string" || !s.alias?.trim() || typeof s.conclusion!=="string" || !s.model?.wing || !s.model?.fuselage || !s.history.every(e=>typeof e?.id==="string" && Object.hasOwn(labels,e.action)))throw Error("Пакет работы повреждён.");
    VZ.core.readModel(s.model);
    if(s.proof?.photo?.image && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s.proof.photo.image))throw Error("Формат фото в работе не поддерживается.");
    if(s.proof?.partMeasurement){
      const record=VZ.workshopMeasurements.validate(s.proof.partMeasurement);
      if(record.project!==s.project||s.model.eduProjectId!==s.project||
        (!VZ.workshopMeasurements.applied(s.model,record)&&
          record.reference.modelKey!==VZ.workshopMeasurements.revisionKey(s.model)))
        throw Error("Замер детали относится к другой редакции работы.");
    }
    const prior=E.read("submission",s.id);
    if(prior){
      const common=Math.min(prior.history.length,s.history.length);
      if(prior.assignment!==s.assignment||prior.alias!==s.alias||prior.history.slice(0,common).some((h,i)=>h.id!==s.history[i].id))throw Error("Истории работы разошлись. Сохраните обе версии и сверяйте их отдельно.");
      if(prior.history.length>=s.history.length){journalId=prior.id;tab="journal";return;}
    }
    if(!existing)E.write("assignment",a);
    E.write("submission",s);journalId=s.id;tab="journal";
  }
  let resumeId=null;
  function init(){
    const host=document.getElementById("scr-class");if(!host)return;
    const render={assignments:assignmentPanel,presentations:presentationsPanel,plan:planPanel,journal:journalPanel,media:mediaPanel,contest:contestPanel,teacher:()=>'<section class="teacher-course" aria-label="Видеокурс учителя"></section>'};
    host.innerHTML='<div class="edu-page"><header class="edu-header"><div><p class="edu-mono">Материалы и работы на устройстве</p><h1>Кабинет учителя</h1></div>'+button("Видеокурс учителя",'data-tab="teacher" aria-current="'+(tab==="teacher")+'"',true)+'</header><nav class="edu-tabs" aria-label="Разделы кабинета">'+Object.entries(tabs).map(([k,t])=>'<button type="button" data-tab="'+k+'" aria-current="'+(k===tab)+'">'+t+'</button>').join("")+'</nav>'+render[tab]()+'</div>';
    if(tab==="teacher")VZ.teacherVideos.mount(host.querySelector(".teacher-course"));
    const $=q=>host.querySelector(q), onchange=(sel,fn)=>{const el=$(sel);if(el)el.onchange=fn;};
    if(tab==="assignments" && resumeId){
      const work=E.read("submission",resumeId),form=$("#cl-submit");
      if(work&&form&&work.assignment===form.dataset.id){form.elements.alias.value=work.alias;form.elements.alias.readOnly=true;form.elements.conclusion.value=work.conclusion;}
      else resumeId=null;
    }
    function submit(id,fn){
      const form=$(id);if(!form)return;
      form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;try{fn(new FormData(form),e.submitter?.value,form.dataset.id);init();}catch(err){E.report(err);}};
    }
    host.onclick=event=>{
      const el=event.target.closest("button");if(!el || !host.contains(el))return;
      const v=el.dataset;
      try{
        if(v.tab){tab=v.tab;resumeId=null;}
        else if(v.assignment){activeId=v.assignment;resumeId=null;}
        else if(v.pin){const active=currentAssignment()?.id===v.pin; const a=E.read("assignment",v.pin);
          const minutes=planFor(a.lessonId)?.minutes||45;
          E.write("pref",{id:"assignment",assignmentId:active?null:v.pin,until:active?0:Date.now()+minutes*60000});
          VZ.ui.toast(active?"Урок завершён":"Начался урок · "+minutes+" мин");}
        else if(v.openLesson){VZ.lessons.open(v.openLesson);return;}
        else if(v.openDeck){VZ.teacherDeck?.open(v.openDeck);return;}
        else if(v.openDeckNotes){VZ.teacherDeck?.open(v.openDeckNotes,{notes:true});return;}
        else if(v.printDeck){VZ.teacherDeck?.printHandout(v.printDeck);return;}
        else if(v.sendAssignment){E.download("vzlet-assignment.json",{format:"vzlet-assignment/1",assignment:E.read("assignment",v.sendAssignment),lessonUntil:currentAssignment()?.id===v.sendAssignment?E.read("pref","assignment").until:null});return;}
        else if(v.sendWork){const s=E.read("submission",v.sendWork);E.download("vzlet-work.json",{format:"vzlet-submission/1",assignment:E.read("assignment",s.assignment),submission:s});return;}
        else if(v.archive){const s=E.read("submission",v.archive);const item=s.versions?.[Number(v.index)];if(item)E.download("vzlet-version-"+(Number(v.index)+1)+".json",item.model);return;}
        else if(v.model){E.download("vzlet-model.json",E.read("submission",v.model).model);return;}
        else if(v.resume){const s=E.read("submission",v.resume);resumeId=s.id;activeId=s.assignment;tab="assignments";}
        else if(v.journal){journalId=v.journal;}
        else if(v.editPlan){planLesson=v.editPlan;}
        else if(v.ktpGrade){planGrade=Number(v.ktpGrade);planLesson=planGrade+"-01";}
        else if(el.id==="cl-autofill-plan"){
          const year=new Date().getFullYear();
          const start=new Date(year,8,2); // 2 сентября
          const listAll=course.lessons.filter(x=>x.grade===planGrade);
          listAll.forEach((item,idx)=>{
            const dt=new Date(start.getTime()+idx*7*86400000);
            const iso=dt.toISOString().slice(0,10);
            const prev=planFor(item.id)||{};
            E.write("plan",{id:item.id,title:prev.title||item.title,minutes:prev.minutes||item.minutes,date:iso,notes:prev.notes??item.method,updated:new Date().toISOString()});
          });
          VZ.ui.toast("Даты КТП для "+planGrade+" класса заполнены на 34 недели");
        }
        else if(v.kstart){planLesson=v.kstart;planGrade=course.find(planLesson).grade;tab="plan";}
        else if(el.id==="cl-export-plan"){E.download("vzlet-plan-"+planGrade+".json",{format:"vzlet-plan/1",grade:planGrade,lessons:gradePlan()});return;}
        else if(el.id==="cl-print-plan"){showPrintPlan();return;}
        else return;
        init();
      }catch(err){E.report(err);}
    };
    onchange("#cl-import",async e=>{const file=e.currentTarget.files[0];if(!file)return;
      try{if(file.size>16*1024*1024)throw Error("Размер пакета превышает 16 МБ.");acceptPackage(JSON.parse(await file.text()));init();VZ.ui.toast("Пакет открыт");}catch(err){E.report(err);}
    });
    onchange("#cl-assignment-grade",e=>{assignmentGrade=Number(e.target.value);$("#cl-create").elements.lesson.innerHTML=lessonOptions(assignmentGrade);});
    onchange("#cl-grade",e=>{planGrade=Number(e.target.value);planLesson=planGrade+"-01";init();});
    onchange("#cl-deck-grade",e=>{deckGrade=e.target.value;init();});
    onchange("#cl-deck-topic",e=>{deckTopic=e.target.value;init();});
    const deckSearch=$("#cl-deck-query");
    if(deckSearch)deckSearch.oninput=e=>{deckQuery=e.target.value;const pos=e.target.selectionStart;init();const next=$("#cl-deck-query");if(next){next.focus();next.setSelectionRange(pos,pos);}};
    onchange("#cl-plan-lesson",e=>{planLesson=e.target.value;init();});
    onchange("#cl-template",e=>{const t=E.read("template",e.target.value);if(t){$("#cl-plan").elements.notes.value=t.notes;$("#cl-plan").elements.minutes.value=t.minutes;}});
    submit("#cl-create",f=>{const lesson=course.find(f.get("lesson"));const a={id:E.uid(),title:f.get("title").trim(),group:f.get("group").trim(),task:f.get("task").trim(),due:f.get("due"),grade:lesson.grade,lessonId:lesson.id,updated:new Date().toISOString()};validateAssignment(a);E.write("assignment",a);activeId=a.id;resumeId=null;VZ.ui.toast("Задание создано");});
    submit("#cl-plan",(f,action)=>{const entry={id:planLesson,title:f.get("title").trim(),minutes:Number(f.get("minutes")),date:f.get("date"),notes:f.get("notes"),updated:new Date().toISOString()};
      if(!entry.title)throw Error("Введите тему занятия.");
      if(action==="template"){E.write("template",{...entry,id:E.uid()});VZ.ui.toast("Шаблон сохранён");}else{E.write("plan",entry);VZ.ui.toast("КТП сохранён");}
    });
    submit("#cl-submit",(f,action="sent",assignment)=>{
      const alias=f.get("alias").trim(),conclusion=f.get("conclusion").trim();if(!alias||!conclusion)throw Error("Введите позывной и вывод.");
      const pid=E.projectId(),model=JSON.parse(JSON.stringify(VZ.ui.State.model));
      const candidates=list("submission").filter(r=>r.assignment===assignment&&r.alias===alias&&r.project===pid);
      const prior=resumeId?E.read("submission",resumeId):candidates[0];
      if(prior && !["draft","revise"].includes(prior.status))throw Error("Версия уже сдана. Учитель может вернуть её на доработку.");
      if(prior && prior.project!==pid)throw Error("Откройте сохранённую модель этой работы перед повторной сдачей.");
      const log=VZ.workshop.summary(pid),entry=history(action,action==="sent"?"Передана версия модели":"Сохранены промежуточные результаты");
      const assigned=E.read("assignment",assignment),learned=assigned&&E.read("learned",assigned.lessonId);
      const validLesson=assigned&&VZ.curriculum.find(assigned.lessonId),quiz=learned?.quiz;
      const learning=learned?.complete&&quiz?.correct&&validLesson&&
        quiz.modelKey===VZ.lessons.assessmentFor(validLesson,model).modelKey?
        {lessonId:assigned.lessonId,observation:learned.observation,quiz,reflection:learned.reflection}:null;
      const modelKey=VZ.workshopMeasurements.revisionKey(model);
      const forRevision=record=>record.modelKey===modelKey||(!record.modelKey&&!model.workshopRevision);
      const partProof=VZ.workshopMeasurements.evidence(model);
      const partMeasurement=partProof.find(record=>record.id===model.workshopRevision?.measurementId)||partProof[0];
      const s={id:prior?.id||E.uid(),assignment,project:pid,alias,conclusion,status:action,projectName:model.name,model,updated:entry.date,
        history:[...(prior?.history||[]),entry],versions:[...(prior?.versions||[]),...(action==="sent"?[{date:entry.date,conclusion,model,partMeasurement}]:[])],
        proof:{drawing:VZ.drawing.build(),photo:log.photos.find(forRevision),measurement:log.measurements.find(forRevision),
          trial:log.trials.find(forRevision),partMeasurement,learning}};
      E.write("submission",s);resumeId=null;journalId=s.id;tab="journal";VZ.ui.toast(action==="sent"?"Версия сдана":"Черновик сохранён");
    });
    submit("#cl-review",(f,action,id)=>{
      const s=E.read("submission",id),note=f.get("note").trim();if(!s||s.status!=="sent")throw Error("Работа уже проверена, обновите журнал.");
      if(!note)throw Error("Укажите комментарий ученику.");
      const entry=history(action,note);E.write("submission",{...s,status:action,score:f.get("score"),updated:entry.date,history:[...s.history,entry]});VZ.ui.toast("Решение сохранено");
    });
    submit("#cl-contest",f=>{const title=f.get("title").trim(),rules=f.get("rules").trim();if(!title||!rules)throw Error("Укажите название и правила.");E.write("contest",{id:E.uid(),title,rules,unit:f.get("unit"),updated:new Date().toISOString()});});
    submit("#cl-score",(f,_,id)=>{const team=f.get("team").trim();if(!team)throw Error("Введите позывной команды.");E.write("score",{id:E.uid(),team,value:Number(f.get("value")),contest:id,updated:new Date().toISOString()});});
  }
  function gradePlan(){return course.lessons.filter(l=>l.grade===planGrade).map(l=>({...l,...planFor(l.id)}));}
  function showPrintPlan(){
    const w=window.open("","_blank");if(!w)throw Error("Браузер заблокировал окно печати.");
    w.document.write('<!doctype html><html lang="ru"><meta charset="utf-8"><title>КТП · '+planGrade+' класс</title><style>body{font:13px system-ui;margin:8mm;color:#17212b}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aeb9b9;padding:5px;text-align:left}tr{break-inside:avoid}thead{display:table-header-group}</style><h1>Календарно-тематический план · '+planGrade+' класс</h1><table><thead><tr><th>№</th><th>Дата</th><th>Тема и результат</th><th>Мин</th></tr></thead><tbody>'+gradePlan().map(l=>'<tr><td>'+l.number+'</td><td>'+esc(l.date||"—")+'</td><td><b>'+esc(l.title)+'</b><br>'+esc(l.outcome)+'</td><td>'+l.minutes+'</td></tr>').join("")+'</tbody></table></html>');w.document.close();w.focus();w.print();
  }
  VZ.classroom={init,currentAssignment,planFor,acceptPackage,openTeacherCourse(id){tab="teacher";if(id)VZ.teacherVideos.select(id);VZ.ui.go("class");},openPresentations(grade){tab="presentations";if(grade!=null)deckGrade=String(grade);VZ.ui.go("class");},openAssignment(id){activeId=id;tab="assignments";VZ.ui.go("class");}};
})(typeof globalThis!=="undefined"?globalThis:this);






