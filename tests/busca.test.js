import test from 'node:test';
import assert from 'node:assert/strict';
import {buscarQuestoes,provasDisponiveis} from '../app/servicos/busca.js';
const catalog={contests:[{id:'ifrs',name:'IFRS Porto Alegre'}],disciplines:[{id:'mat',name:'Matemática'}],subjects:[{id:'s1',name:'Probabilidade',kind:'editalTopic'},{id:'s2',name:'Frações',kind:'editalTopic'}],questions:[
 {id:'IFRS-2016-1-Q01',institution:'IFRS',year:2016,semester:1,number:1,contestIds:['ifrs'],disciplineId:'mat',subjectId:'s1',assuntoIds:['s1','s2'],theme:'Probabilidade',text:'Texto sigiloso que não deve ser pesquisado'},
 {id:'IFRS-2017-2-Q03',institution:'IFRS',year:2017,semester:2,number:3,contestIds:['ifrs'],disciplineId:'mat',subjectId:'s2',assuntoIds:['s2'],theme:'Frações'}
]};
test('exige pesquisa e não indexa enunciado',()=>{
 assert.equal(buscarQuestoes(catalog,'').length,0);
 assert.equal(buscarQuestoes(catalog,'sigiloso').length,0);
});
test('busca por assunto, matéria e concurso, com acentos',()=>{
 assert.equal(buscarQuestoes(catalog,'probabilidade').length,1);
 assert.equal(buscarQuestoes(catalog,'fracoes').length,2);
 assert.equal(buscarQuestoes(catalog,'matematica').length,2);
 assert.equal(buscarQuestoes(catalog,'IFRS 2016').length,1);
});
test('filtro integrado concurso e prova, sem duplicar questões',()=>{
 const prova=provasDisponiveis(catalog).find(p=>p.year==='2016');
 assert.equal(buscarQuestoes(catalog,'frações',{prova:prova.key}).length,1);
 assert.equal(buscarQuestoes(catalog,'frações',{materia:'mat',assunto:'s2'}).length,2);
 assert.equal(new Set(buscarQuestoes(catalog,'frações').map(q=>q.id)).size,2);
});
