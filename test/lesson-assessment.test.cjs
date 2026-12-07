const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadModules}=require('./load.cjs');

function app(){
  return loadModules(['app-planform','app-core','app-physics','app-part-geometry','app-render3d',
    'app-curriculum','app-lessons']).VZ;
}

test('every authored lesson has a finite, checkable experiment on the shared model',()=>{
  const V=app(),model=V.core.defaultModel();
  for(const lesson of V.curriculum.lessons){
    const quiz=V.lessons.assessmentFor(lesson,model);
    assert.equal(quiz.lessonId,lesson.id);
    assert(Number.isFinite(quiz.ma)&&Number.isFinite(quiz.mb),lesson.id);
    assert.notEqual(quiz.a,quiz.b,lesson.id);
    assert(quiz.check(String(quiz.expected)),lesson.id);
    assert(!quiz.check(quiz.comparative?'unknown':'not a number'),lesson.id);
    assert.equal(quiz.comparative,lesson.grade<=6,lesson.id);
  }
});

test('first fifth-grade lesson assesses the same two aircraft viewpoints the pupil uses',()=>{
  const V=app(),model=V.core.defaultModel();
  const quiz=V.lessons.assessmentFor(V.curriculum.find('5-01'),model);
  assert.equal(quiz.kind,'view');
  assert.equal(quiz.a,'сбоку');
  assert.equal(quiz.b,'сверху');
  assert.equal(quiz.expected,'B');
  assert(quiz.mb>quiz.ma);
  assert.match(quiz.question,/ракурса/);
  assert.equal(quiz.answerText,'вид сверху');
  assert(!quiz.check('A'));
});

test('the assessment changes when the actual CAD project changes',()=>{
  const V=app(),model=V.core.defaultModel(),lesson=V.curriculum.lessons.find(l=>l.topic==='geometry'&&l.grade===8);
  assert(lesson);
  const before=V.lessons.assessmentFor(lesson,model);
  V.core.setWingSpan(model,model.wing.span*1.3);
  const after=V.lessons.assessmentFor(lesson,model);
  assert.notEqual(before.modelKey,after.modelKey);
  assert.notEqual(before.expected,after.expected);
  assert(!after.check(String(before.expected)));
});

test('the square-speed lesson uses two reachable settings at a 1:2 ratio and measures four times the lift',()=>{
  const V=app(), model=V.core.defaultModel(), lesson=V.curriculum.find('7-17');
  const quiz=V.lessons.assessmentFor(lesson,model);
  const slider=V.lessons.experimentFor(lesson);
  for(const value of [quiz.a,quiz.b]){
    assert(value>=slider.min && value<=slider.max);
    assert(Number.isInteger((value-slider.min)/slider.step));
  }
  assert.equal(quiz.b,2*quiz.a);
  assert(Math.abs(quiz.mb/quiz.ma-4)<1e-6);
  assert(quiz.check(quiz.mb.toFixed(1)));
});

test('a grade-nine answer uses the signed change between two measured conditions',()=>{
  const V=app(),model=V.core.defaultModel();
  for(const topic of ['project','geometry','balance','flow','forces']){
    const lesson=V.curriculum.lessons.find(l=>l.grade===9&&l.topic===topic);
    assert(lesson,topic);
    const quiz=V.lessons.assessmentFor(lesson,model);
    const precision=Math.pow(10,quiz.precision);
    assert(Math.abs(quiz.expected-Math.round((quiz.mb-quiz.ma)*precision)/precision)<1e-9,topic);
    assert(quiz.check(String(quiz.expected)));
  }
});
