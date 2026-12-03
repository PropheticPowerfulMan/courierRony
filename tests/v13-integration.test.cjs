const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const roster=require('../assets/attendance-roster.js');
test('v13 attendance source preserves all four lists, stable numbering and its distinct identity',()=>{
  assert.equal(roster.rows.length,115);assert.equal(new Set(roster.rows.map(p=>p.id)).size,115);
  assert.deepEqual(Object.fromEntries(roster.scopes.map(s=>[s.key,roster.rows.filter(p=>p.scopeKey===s.key).length])),{documentation:33,applications:36,reseaux:34,secretariat:12});
  assert.equal(roster.rows.some(p=>p.scopeKey==='applications'&&Number(p.number)===22),false);
  assert.equal(roster.rows.some(p=>p.scopeKey==='applications'&&Number(p.number)===37),true);
  assert.equal(roster.source,'DANTIC_SIGA_prototype_v13.html');
});
test('attendance navigation stays Secretariat-only without changing financial access or restoring Absences',()=>{
  const source=fs.readFileSync(path.join(__dirname,'../assets/siga-shell.js'),'utf8');
  const start=source.indexOf('function sigaAvailableModules()'),end=source.indexOf('const sigaInitials',start);
  for(const role of ['agent','hier','sec','dir']){
    const modules=vm.runInNewContext(source.slice(start,end)+';sigaAvailableModules()',{U:{role}});
    assert.equal(modules.includes('attendance'),role==='sec');assert.equal(modules.filter(x=>x==='attendance').length,role==='sec'?1:0);
    assert.equal(modules.includes('finance'),role!=='agent');assert.equal(modules.includes('absences'),false);
  }
});
