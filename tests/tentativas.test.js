import test from 'node:test';
import assert from 'node:assert/strict';
import {montarTentativa,duracaoManual,formatarTempo} from '../app/servicos/tentativas.js';
import {validate,initial} from '../app/servicos/model.js';
const q={id:'q1',disciplineId:'matematica',subjectId:'s1'};
const entrada={status:'estudando',difficulty:'média',observations:'Revisar frações',mode:'manual',startedAt:'2026-12-14T12:00',endedAt:'2026-12-14T12:25'};
test('registro manual e histórico preservados',()=>{
 const a=montarTentativa(q,entrada);
 assert.equal(a.durationSeconds,1500);
 assert.equal(a.duration,'25');
 assert.equal(a.result,'não conferido');
 const state=initial();
 state.subjects.push({id:'s1',disciplineId:'matematica',name:'Probabilidade'});
 state.questions.push({...q,number:1,year:2016,semester:1});
 state.attempts.push({id:'anterior',questionId:q.id,date:'2025-01-01T00:00:00.000Z',status:'resolvida'});
 state.attempts.push({id:'novo',...a});
 assert.equal(validate(state).attempts.length,2);
 assert.equal(state.attempts[0].id,'anterior');
});
test('cronômetro desconta pausas e registra horários',()=>{
 const a=montarTentativa(q,{status:'resolvida',difficulty:'fácil',mode:'cronometro',startedAt:'2026-12-14T12:00:00Z',endedAt:'2026-12-14T12:01:20Z',durationSeconds:60,pauseSeconds:20,pauseCount:1});
 assert.equal(a.durationSeconds,60);
 assert.equal(a.pauseCount,1);
 assert.equal(a.pauseSeconds,20);
 assert.equal(formatarTempo(a.durationSeconds),'00:01:00');
});
test('rejeita horários invertidos, dados inválidos e cronômetro não encerrado',()=>{
 assert.throws(()=>duracaoManual('2026-12-14T12:15','2026-12-14T12:00'),/posterior/);
 assert.throws(()=>montarTentativa(q,{...entrada,status:'inválido'}),/Situação/);
 assert.throws(()=>montarTentativa(q,{...entrada,mode:'cronometro',startedAt:'',endedAt:''}),/Encerre/);
});
