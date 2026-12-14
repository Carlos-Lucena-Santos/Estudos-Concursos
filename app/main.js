import {buscarQuestoes,provasDisponiveis} from './servicos/busca.js';
import {montarTentativa,formatarTempo} from './servicos/tentativas.js';
import {classifiedCollection} from './servicos/acervo.js';
import {confirmedSubjectIds,thematicSummary} from './servicos/tematica.js';
import {loadClippings,clippingURL} from './servicos/recortes.js';
import {fetchIFRSCatalog,ifrsCatalog,applyCatalog,subjectFrequency} from './servicos/ifrs.js';
import {uid,initial,validate,merge,parseCSV,filteredQuestions,chronological} from './servicos/model.js';
import {load,save} from './servicos/storage.js';
const pages=['Início','Concursos','Disciplinas','Assuntos','Questões','Caderno de assuntos','Diário de questões','Histórico de aprendizagem','Backup e importação'];
const $=s=>document.querySelector(s),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state,publicCatalog=null,page=0,editing=null,selectedSubject='',clippings=new Map(),pendingAttempt='',questionFilters={};
let studyQuery='',studyFilters={prova:'',materia:'',assunto:''},searched=false;
const questionParams=new URLSearchParams(window.location.search);
const questionViewId=questionParams.get('questao');
let timer={phase:'idle',startedAt:null,endedAt:null,accumulated:0,segmentStarted:0,pauseStarted:0,pauseMs:0,pauseCount:0};
let timerInterval=null;
function timerElapsed(){return timer.accumulated+(timer.phase==='running'?Math.max(0,Date.now()-timer.segmentStarted):0);}
function timerPauseSeconds(){return Math.round((timer.pauseMs+(timer.phase==='paused'?Date.now()-timer.pauseStarted:0))/1000);}
function timerStart(){if(timer.phase==='idle'||timer.phase==='ended'){timer={phase:'running',startedAt:new Date().toISOString(),endedAt:null,accumulated:0,segmentStarted:Date.now(),pauseStarted:0,pauseMs:0,pauseCount:0};}
 else if(timer.phase==='paused'){timer.pauseMs+=Date.now()-timer.pauseStarted;timer.segmentStarted=Date.now();timer.phase='running';}
 showTimer();}
function timerPause(){if(timer.phase!=='running')return;timer.accumulated=timerElapsed();timer.pauseStarted=Date.now();timer.pauseCount++;timer.phase='paused';showTimer();}
function timerEnd(){if(!['paused','running'].includes(timer.phase))return;if(timer.phase==='running')timer.accumulated=timerElapsed();else timer.pauseMs+=Date.now()-timer.pauseStarted;timer.endedAt=new Date().toISOString();timer.phase='ended';showTimer();}
function showTimer(){
 const counter=$('#timer-counter'),phase=$('#timer-phase');if(!counter)return;
 counter.textContent=formatarTempo(Math.floor(timerElapsed()/1000));
 phase.textContent=({idle:'Não iniciado',running:'Em andamento',paused:'Pausado',ended:'Encerrado'})[timer.phase];
 const start=$('[data-timer="start"]'),pause=$('[data-timer="pause"]'),end=$('[data-timer="end"]'),reset=$('[data-timer="reset"]');
 if(start){start.hidden=timer.phase==='running'||timer.phase==='ended';start.textContent=timer.phase==='paused'?'Retomar':'Iniciar';}
 if(pause)pause.hidden=timer.phase!=='running';
 if(end)end.disabled=!['running','paused'].includes(timer.phase);
 if(reset)reset.hidden=timer.phase==='idle';
}

const statuses=['não iniciada','estudando','resolvida','revisar'];
const opts=(arr,empty=true)=>`${empty?'<option value="">Todos / não informado</option>':''}${arr.map(x=>`<option value="${esc(typeof x==='string'?x:x.id)}">${esc(typeof x==='string'?x:x.name||`Questão ${x.number} • ${x.year}/${x.semester}`)}</option>`).join('')}`;
const select=(name,title,arr,required=false)=>`<label>${title}<select name="${name}" ${required?'required':''}>${opts(arr,!required)}</select></label>`;
const input=(name,title,type='text',required=false)=>`<label>${title}<input name="${name}" type="${type}" ${required?'required':''}></label>`;
const area=(name,title)=>`<label>${title}<textarea name="${name}"></textarea></label>`;
const form=(id,body,label='Salvar')=>`<form id="${id}">${body}<button>${label}</button></form>`;
const name=(c,id)=>state[c].find(x=>x.id===id)?.name||'—';
const msg=e=>$('#notice').textContent=e instanceof Error?e.message:String(e);
async function commit(next){await save(next);state=next;render();msg('Dados salvos neste navegador.');}
function download(file,body,type='application/json'){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function pdfUrl(v){try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)?u.href:null;}catch{return null;}}
function entry(title,body){return `<article><h2>${esc(title)}</h2>${body}</article>`;}
function render(){
 $('#nav').innerHTML=(questionViewId?[]:[{i:0,p:'Início'},{i:7,p:'Desempenho'},{i:8,p:'Backup e importação'}]).map(({p,i})=>`<button data-page="${i}" ${i===page?'aria-current="page"':''}>${p}</button>`).join('');
 let html=`<h1>${page===4?'Estudar':page===7?'Desempenho':pages[page]}</h1>`;
 if(questionViewId){
  const collection=classifiedCollection(state,publicCatalog);
  const q=collection.questions.find(item=>item.id===questionViewId);
  $('#nav').innerHTML='';
  document.body.classList.add('question-view');
  if(!q){$('#view').innerHTML='<p>Questão não encontrada no catálogo.</p>';return;}
  const ids=confirmedSubjectIds(collection,q);
  const subjectNames=ids.map(id=>name('subjects',id)).join(' • ')||name('subjects',q.subjectId);
  const all=buscarQuestoes(collection,questionParams.get('busca')||'',{
   prova:questionParams.get('prova')||'',materia:questionParams.get('materia')||'',assunto:questionParams.get('assunto')||''
  });
  const group=all.some(item=>item.id===q.id)?all:collection.questions.filter(x=>x.year===q.year&&x.semester===q.semester&&x.institution===q.institution);
  const pos=group.findIndex(item=>item.id===q.id);
  const questionLink=item=>{if(!item)return '';const url=new URL(window.location.href);url.searchParams.set('questao',item.id);return esc(url.href);};
  const previous=pos>0?group[pos-1]:null,next=pos>=0?group[pos+1]:null;
  const reviewEvents=chronological(state.events.filter(x=>x.questionId===q.id&&['Marcar para revisar','Remover revisão'].includes(x.type)));
  const flagged=reviewEvents[0]?.type==='Marcar para revisar';
  const history=chronological(state.attempts.filter(x=>x.questionId===q.id));
  $('#view').innerHTML=`<a href="./" class="back-link">← Voltar à pesquisa</a>
   <article class="question-detail">
    <div class="question-heading"><h1>${esc(q.institution)} ${esc(q.year)}/${esc(q.semester)} • Questão ${esc(q.number)}</h1><p>${esc(name('disciplines',q.disciplineId))} • ${esc(subjectNames)}</p></div>
    ${clippingHTML(q)}
    <div class="question-actions"><button type="button" id="review-toggle" class="secondary" aria-pressed="${flagged}">${flagged?'✓ Marcada para revisar':'Marcar para revisar'}</button></div>
    <details id="my-annotations" class="my-annotations">
     <summary>Minhas anotações <span class="history-count">${history.length} ${history.length===1?'tentativa':'tentativas'}</span></summary>
     <form id="question-attempt" class="question-attempt">
      <label class="notes-field">1. Anotações da questão<textarea name="observations" rows="4" placeholder="Raciocínio, dúvidas, fórmulas e observações..."></textarea></label>
      <fieldset class="time-section"><legend>2. Tempo de resolução</legend>
       <div class="time-mode"><label><input type="radio" name="timeMode" value="cronometro" checked> Cronômetro</label><label><input type="radio" name="timeMode" value="manual"> Manual</label></div>
       <div id="clock-mode" class="compact-clock"><output id="timer-counter">00:00:00</output><span id="timer-phase">Não iniciado</span><button type="button" data-timer="start">Iniciar</button><button type="button" data-timer="pause" hidden>Pausar</button><button type="button" data-timer="end" disabled>Encerrar</button><button type="button" data-timer="reset" class="secondary" hidden>Reiniciar</button></div>
       <div id="manual-mode" class="manual-time" hidden><label>Início <input type="datetime-local" name="startedAt"></label><label>Término <input type="datetime-local" name="endedAt"></label></div>
      </fieldset>
      <fieldset class="choice-section"><legend>3. Situação da tentativa</legend><div class="inline-options">${statuses.map((st,i)=>`<label><input type="radio" name="status" value="${esc(st)}" ${i===1?'checked':''}> ${esc(st==='revisar'?'Preciso revisar':st.charAt(0).toLocaleUpperCase('pt-BR')+st.slice(1))}</label>`).join('')}</div></fieldset>
      <fieldset class="choice-section"><legend>4. Dificuldade encontrada</legend><div class="inline-options">${['fácil','média','difícil'].map((v,i)=>`<label><input type="radio" name="difficulty" value="${esc(v)}" ${i===1?'checked':''}> ${esc(v.charAt(0).toLocaleUpperCase('pt-BR')+v.slice(1))}</label>`).join('')}</div></fieldset>
      <div class="save-attempt"><h2>5. Salvar registro</h2><button type="submit">Salvar anotações e tentativa</button><small>Registra a data e preserva todas as tentativas anteriores neste navegador.</small></div>
     </form>
     <details class="attempt-history"><summary>6. Histórico de anotações e tentativas (${history.length})</summary>${history.length?history.map(a=>`<div class="history-entry"><strong>${esc(new Date(a.date).toLocaleString('pt-BR'))} • ${esc(a.status)}</strong><p>Dificuldade: ${esc(a.difficulty||'Não informada')} • Tempo: ${esc(a.durationSeconds!=null?formatarTempo(a.durationSeconds):a.duration?String(a.duration)+' minutos':'Não informado')}</p>${a.startedAt?`<small>Início: ${esc(new Date(a.startedAt).toLocaleString('pt-BR'))}</small>`:''}${a.endedAt?`<small> • Término: ${esc(new Date(a.endedAt).toLocaleString('pt-BR'))}</small>`:''}${a.pauseCount?`<small> • Pausas: ${esc(a.pauseCount)}</small>`:''}${['observations','reasoning','learned','doubts','concepts','materials'].filter(k=>a[k]).map(k=>`<pre>${esc(a[k])}</pre>`).join('')}</div>`).join(''):'<p>Nenhuma tentativa registrada para esta questão.</p>'}</details>
    </details>
    <nav class="question-pager" aria-label="Navegação entre questões"><span>${previous?`<a href="${questionLink(previous)}">← Questão anterior</a>`:''}</span><span>${pos>=0?pos+1:1} de ${group.length}</span><span>${next?`<a href="${questionLink(next)}">Próxima questão →</a>`:''}</span></nav>
   </article>`;
  if(timerInterval)clearInterval(timerInterval);
  timerInterval=setInterval(()=>{if(timer.phase==='running')showTimer();},250);
  showTimer();
  return;
 }
 if(page===1||page===2){const c=page===1?'contests':'disciplines';html+=state[c].map(x=>entry(x.name,`<p>${esc(x.notice?`Edital ${x.notice} • referência informada; PDF do edital não incluído`:'Biblioteca compartilhada')}</p>${x.demo?'<span class="badge">Demonstração</span>':''}`)).join('');html+=form('entity',input('name','Nome','text',true)+(page===1?input('notice','Edital')+input('institution','Instituição')+input('campus','Campus')+input('course','Curso')+input('entry','Ingresso'):''),'Cadastrar');}
 if(page===3){
  html+='<p>31 assuntos cadastrados a partir do edital. Classificação editorial aplicada automaticamente.</p><div class="filters subject-filters">'+select('subjectYear','Ano',[...new Set(state.questions.map(q=>String(q.year)))])+select('subjectSemester','Semestre',['1','2'])+select('subjectDisciplineFilter','Disciplina',state.disciplines)+input('subjectSearch','Buscar assunto')+'</div><section id="frequency" aria-label="Assuntos e frequência"></section><details id="personal-subjects"><summary>Assuntos pessoais e cadastro</summary>';
 html+= '<p>Cadastre apenas conteúdos verificados. Subassuntos compartilham a biblioteca e podem atender vários concursos.</p>'+form('subject',input('name','Nome','text',true)+select('disciplineId','Disciplina',state.disciplines,true)+select('parentId','Assunto superior (opcional)',state.subjects)+input('noticeTopic','Tópico do edital')+`<label>Concursos relacionados<select name="contestIds" multiple>${opts(state.contests,false)}</select></label>`+area('materials','Materiais e referências')+select('status','Situação de estudo',['não iniciado','estudando','concluído'],true),'Cadastrar assunto');html+=select('subjectDiscipline','Filtrar disciplina',state.disciplines)+'<div id="subjects"></div>';setTimeout(()=>{const show=()=>{$('#subjects').innerHTML=state.subjects.filter(s=>!['editalGroup','classificationTheme','editalTopic'].includes(s.kind)).filter(s=>!$('[name=subjectDiscipline]').value||s.disciplineId===$('[name=subjectDiscipline]').value).map(s=>entry(s.name,`<p>${esc(name('disciplines',s.disciplineId))} • ${esc(s.status)} ${s.demo?'• Demonstração':''}</p><p>Superior: ${esc(name('subjects',s.parentId))} • Edital: ${esc(s.noticeTopic||'não informado')}</p><p>Concursos: ${esc((s.contestIds||[]).map(id=>name('contests',id)).join(', '))}</p><pre>${esc(s.materials)}</pre><p>${esc(s.kind==='editalTopic'?'Assunto oficial — vínculos confirmados':s.kind==='classificationTheme'?'Tema da classificação fornecida':'Grupo do edital')} • ${filteredQuestions(state,s.kind==='classificationTheme'?{subsubjectId:s.id}:{subjectId:s.id}).length} questões relacionadas</p><button data-subjectquestions="${esc(s.id)}">Consultar questões relacionadas</button><label>Atualizar situação<select data-substatus="${esc(s.id)}">${opts(['não iniciado','estudando','concluído'],false)}</select></label><button data-setstatus="${esc(s.id)}">Atualizar</button>`)).join('')||'<p>Nenhum assunto cadastrado.</p>';};$('[name=subjectDiscipline]').onchange=show;show();},0);
  html+='</details>';
  setTimeout(()=>{document.querySelectorAll('.subject-filters select,.subject-filters input').forEach(field=>field.addEventListener('input',subjects));subjects();},0);
 }
 if(page===0){
  html+='<p class="page-lead">Pesquise pelo nome do concurso, matéria ou assunto do edital. As questões aparecem apenas depois da pesquisa.</p><form id="study-search" class="study-search"><label for="study-term">Pesquisar questões</label><div class="study-search-row"><input id="study-term" name="termo" type="search" placeholder="Ex.: probabilidade, frações, IFRS 2016" value="'+esc(studyQuery)+'" required><button type="submit">Pesquisar</button></div></form><details id="study-filters" class="study-filters"><summary>Filtros opcionais</summary><div class="study-filter-fields"><label>Concurso e prova<select id="study-exam"></select></label><label>Matéria<select id="study-discipline"></select></label><label>Assunto<select id="study-subject"></select></label></div></details><section id="study-results" aria-live="polite"></section><div class="related-tools"><h2>Meus registros</h2><p>Suas anotações e tentativas anteriores continuam disponíveis.</p><button type="button" data-page="5">Caderno de assuntos</button><button type="button" data-page="6">Diário de questões</button></div>';
  setTimeout(prepareStudy,0);
 }
 if(page===5){html+='<button type="button" class="secondary" data-page="0">← Voltar ao Início</button>';html+=form('note',select('subjectId','Assunto',state.subjects,true)+input('title','Título','text',true)+area('body','Anotação em Markdown (títulos, fórmulas, conceitos e links)'));html+=input('searchNotes','Pesquisar anotações')+'<div id="notes"></div>'+form('attachment',select('subjectId','Assunto',state.subjects,true)+select('questionId','Questão (opcional)',state.questions)+input('file','Documento pessoal (até 10 MB)','file',true),'Guardar anexo local');html+=state.attachments.map(a=>entry(a.name,`<p>${esc(name('subjects',a.subjectId))} • Arquivo privado neste navegador</p><button data-attachment="${esc(a.id)}">Baixar documento</button><button data-removeattachment="${esc(a.id)}">Excluir</button>${a.type==='application/pdf'&&a.questionId?`<button data-localpdf="${esc(a.id)}">Abrir PDF na página da questão</button>`:''}`)).join('');setTimeout(()=>{$('[name=searchNotes]').oninput=notes;notes();},0);}
 if(page===6){html+='<button type="button" class="secondary" data-page="7">← Voltar ao Desempenho</button>';html+=form('attempt',select('questionId','Questão',state.questions,true)+input('date','Data da tentativa','datetime-local',true)+select('status','Situação',statuses,true)+select('difficulty','Dificuldade',['fácil','média','difícil'],true)+area('observations','Observações pessoais')+area('reasoning','Raciocínio utilizado')+area('learned','Conteúdo aprendido')+area('doubts','Dúvidas identificadas')+area('concepts','Fórmulas e conceitos')+area('materials','Materiais relacionados')+input('review','Próxima revisão','date')+input('duration','Duração em minutos','number'),'Registrar nova tentativa');html+=chronological(state.attempts).map(a=>entry(`Questão ${state.questions.find(q=>q.id===a.questionId)?.number} • ${a.status}`,`<small>${esc(new Date(a.date).toLocaleString('pt-BR'))} • ${esc(a.difficulty)} • Resultado: não conferido</small>${['observations','reasoning','learned','doubts','concepts','materials'].map(k=>`<pre>${esc(a[k])}</pre>`).join('')}`)).join('');}
 if(page===7){html+='<p class="page-lead">Acompanhe seu histórico e registros de aprendizagem.</p><div class="related-tools"><button type="button" data-page="5">Ver minhas anotações</button><button type="button" data-page="6">Ver tentativas</button></div>';html+=form('event',select('type','Atividade',['Estudo teórico','Resolução de questão','Revisão','Leitura de material','Simulado','Registro de aprendizagem'],true)+input('date','Data e horário','datetime-local',true)+select('disciplineId','Disciplina',state.disciplines,true)+select('subjectId','Assunto',state.subjects)+select('questionId','Questão',state.questions)+input('duration','Duração em minutos','number')+area('observations','Observações')+area('difficulties','Dificuldades')+input('review','Próxima revisão','date'),'Adicionar evento');html+='<div class="filters">'+input('from','De','date')+input('to','Até','date')+select('subjectId','Assunto',state.subjects)+select('questionId','Questão',state.questions)+'</div><div id="events"></div>';setTimeout(()=>{document.querySelectorAll('.filters input,.filters select').forEach(e=>e.onchange=events);events();},0);}
 if(page===8){html+='<p>Backup JSON inclui seus documentos privados. Guarde-o com segurança. Mesclar preserva registros existentes com o mesmo ID; substituir exige confirmação. Importações são validadas integralmente antes da gravação.</p><button id="export">Exportar backup JSON</button><button id="markdown">Exportar cadernos Markdown</button>'+form('backup',input('file','Backup JSON','file',true)+select('mode','Importação',['mesclar','substituir'],true),'Importar backup')+'<h2>Importar catálogo de referência</h2><p>JSON: objeto com coleções contests, disciplines, subjects e questions. CSV: coleção selecionada, cabeçalho com nomes do modelo; listas separadas por |. XLSX deve ser exportado para CSV ou JSON antes da importação. Consulte docs/MODELO_DADOS.md.</p>'+form('catalog',select('collection','Coleção CSV',['contests','disciplines','subjects','questions'],true)+input('file','Catálogo JSON ou CSV','file',true),'Validar e mesclar catálogo')+'<button id="demo" class="secondary">Carregar demonstração opcional</button><p>A demonstração utiliza um concurso separado, sem conteúdo oficial do IFRS.</p>';}
 $('#view').innerHTML=html;if(page===6&&pendingAttempt){$('#attempt [name=questionId]').value=pendingAttempt;pendingAttempt='';}
}
function dashboard(){const contest=$('[name=activeContest]').value,discipline=$('[name=activeDiscipline]').value;const subjects=state.subjects.filter(s=>s.disciplineId===discipline&&(s.contestIds||[]).includes(contest));const qs=filteredQuestions(state,{contestId:contest,disciplineId:discipline});const resolved=qs.filter(q=>chronological(state.attempts.filter(a=>a.questionId===q.id))[0]?.status==='resolvida').length;const events=chronological(state.events.filter(e=>e.disciplineId===discipline&&(!e.subjectId||subjects.some(s=>s.id===e.subjectId))));$('#dashboard').innerHTML='<div class="cards">'+[['Assuntos',subjects.length],['Iniciados',subjects.filter(s=>s.status==='estudando').length],['Concluídos',subjects.filter(s=>s.status==='concluído').length],['Questões disponíveis',qs.length],['Resolvidas',resolved],['Pendentes',qs.length-resolved]].map(([t,n])=>`<div class="card">${t}<strong>${n}</strong></div>`).join('')+`</div><label>Progresso das questões<progress max="${qs.length||1}" value="${resolved}"></progress>${resolved} de ${qs.length}</label><h2>Atividades recentes</h2>${events.slice(0,5).map(e=>entry(e.type,esc(new Date(e.date).toLocaleString('pt-BR')))).join('')||'<p>Sem atividades.</p>'}<h2>Revisões previstas</h2>${events.filter(e=>e.review).sort((a,b)=>a.review.localeCompare(b.review)).map(e=>entry(e.review,esc(name('subjects',e.subjectId)))).join('')||'<p>Nenhuma revisão programada.</p>'}`;}
function clippingHTML(q){
 const crop=clippings.get(q.id);
 if(!crop)return '';
 const pdf=clippingURL(crop.pdf)+`#page=${crop.page}`;
 const image=crop.status!=='nao_extraida'&&crop.image?clippingURL(crop.image):null;
 return `<section class="question-original" aria-label="Original de ${esc(q.id)}"><p>Recorte: <b>${esc(crop.status)}</b> • Página ${crop.page}</p>${crop.status==='revisar'?'<p class="aviso">Recorte pendente de revisão. Confira a integridade no PDF.</p>':''}${image?`<img class="question-image" loading="lazy" src="${esc(image)}" width="${crop.width}" height="${crop.height}" alt="Questão ${esc(q.id)}: enunciado, alternativas e figuras originais. Consulte o PDF para o conteúdo textual."><button data-enlarge="${esc(q.id)}">Ampliar imagem</button>`:'<p>Imagem não extraída. Consulte o PDF.</p>'}<a href="${esc(pdf)}" target="_blank" rel="noopener noreferrer">Abrir PDF original na página ${crop.page}</a><p><small>Fonte: IFRS • Processo Seletivo ${esc(q.exam||`${q.year}/${q.semester}`)} • Cursos Superiores. Reprodução para fins didáticos.</small></p>${crop.text?`<details><summary>Texto extraído — conferir na imagem original</summary><p>Extração automática, com possíveis falhas em fórmulas, ordem de leitura e OCR. A imagem e o PDF são as referências.</p><pre>${esc(crop.text)}</pre></details>`:''}</section>`;
}
function thematicHTML(q,collection){
 const ids=confirmedSubjectIds(collection,q);
 return `<section aria-label="Assuntos específicos de ${esc(q.id)}"><p><b>Assuntos classificados automaticamente:</b> ${ids.length?ids.map(id=>`<a href="#assunto=${encodeURIComponent(id)}" data-related-subject="${esc(id)}">${esc(name('subjects',id))}</a>`).join('; '):'classificação ainda não disponível nos dados do acervo'}</p>${q.classificacaoPublicaJustificativa?`<p><small>Classificação editorial: ${esc(q.classificacaoPublicaJustificativa)}</small></p>`:''}</section>`;
}
function subjects(){
 const collection=classifiedCollection(state,publicCatalog);
 const filters={year:$('[name=subjectYear]').value,semester:$('[name=subjectSemester]').value,disciplineId:$('[name=subjectDisciplineFilter]').value};
 const search=$('[name=subjectSearch]').value.trim().toLocaleLowerCase('pt-BR');
 const summary=thematicSummary(collection,filters);
 $('#frequency').innerHTML=`<p>${summary.total} questões no recorte • ${summary.confirmed} classificadas automaticamente • ${summary.pending} sem classificação preparada.</p><p>Uma questão conta uma vez por assunto; a soma dos percentuais pode ultrapassar 100%. Os links abrem o acervo inteiro do assunto, de todos os anos e semestres.</p>`+subjectFrequency(collection,filters).filter(row=>row.name.toLocaleLowerCase('pt-BR').includes(search)).map(row=>`<article class="frequency-row"><h2><a href="#assunto=${encodeURIComponent(row.id)}" data-related-subject="${esc(row.id)}">${esc(row.name)}</a></h2><p>${row.count} de ${row.total} (${row.percentage.toFixed(1)}%)${row.count===0?' — sem questões neste recorte':''}</p><a href="#assunto=${encodeURIComponent(row.id)}" data-related-subject="${esc(row.id)}">Abrir questões deste assunto</a><details><summary>Situação de estudo e referências</summary><p>Edital: ${esc(state.subjects.find(s=>s.id===row.id)?.noticeTopic)}</p><pre>${esc(state.subjects.find(s=>s.id===row.id)?.materials)}</pre><label>Situação de estudo<select data-substatus="${esc(row.id)}">${['não iniciado','estudando','concluído'].map(status=>`<option ${state.subjects.find(s=>s.id===row.id)?.status===status?'selected':''}>${status}</option>`).join('')}</select></label><button data-setstatus="${esc(row.id)}">Atualizar situação de estudo</button></details></article>`).join('');
}
function openSubject(id){
 const subject=state.subjects.find(s=>s.id===id);
 studyQuery=subject?.name||'';studyFilters={prova:'',materia:'',assunto:id};searched=Boolean(studyQuery);page=0;render();
}
function prepareStudy(){
 const collection=classifiedCollection(state,publicCatalog);
 const exam=$('#study-exam'),discipline=$('#study-discipline'),subject=$('#study-subject');
 if(!exam)return;
 exam.innerHTML='<option value="">Todos os concursos e provas</option>'+provasDisponiveis(collection).map(p=>`<option value="${esc(p.key)}">${esc(p.label)}</option>`).join('');
 discipline.innerHTML='<option value="">Todas as matérias</option>'+state.disciplines.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
 subject.innerHTML='<option value="">Todos os assuntos</option>'+state.subjects.filter(s=>s.kind==='editalTopic').map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
 for(const [el,key] of [[exam,'prova'],[discipline,'materia'],[subject,'assunto']]){
  if([...el.options].some(o=>o.value===studyFilters[key]))el.value=studyFilters[key];
  el.onchange=()=>{studyFilters[key]=el.value;if(searched)renderStudyResults();};
 }
 renderStudyResults();
}
function renderStudyResults(){
 const target=$('#study-results');if(!target)return;
 if(!searched){target.innerHTML='<div class="empty-state"><h2>Encontre questões para estudar</h2><p>Digite uma palavra-chave e clique em Pesquisar. Nenhuma questão é exibida antes da busca.</p></div>';return;}
 const collection=classifiedCollection(state,publicCatalog);
 const matches=buscarQuestoes(collection,studyQuery,studyFilters);
 target.innerHTML=`<div class="result-heading"><h2>Resultados para “${esc(studyQuery)}”</h2><p>${matches.length} ${matches.length===1?'questão encontrada':'questões encontradas'}</p></div>`+(matches.length?'<div class="result-list">'+matches.map(q=>{
  const ids=confirmedSubjectIds(collection,q);
  const names=ids.map(id=>name('subjects',id)).join(' • ')||q.theme||'Assunto não informado';
  const url=new URL(window.location.href);url.search='';url.hash='';url.searchParams.set('questao',q.id);
  url.searchParams.set('busca',studyQuery);
  for(const [key,value] of Object.entries(studyFilters))if(value)url.searchParams.set(key,value);
  return `<a class="result-item" href="${esc(url.href)}" target="_blank" rel="noopener noreferrer"><strong>${esc(q.institution)} • ${esc(q.year)}/${esc(q.semester)} • Questão ${esc(q.number)}</strong><span>${esc(name('disciplines',q.disciplineId))} • ${esc(names)}</span><small>Abrir questão em nova aba ↗</small></a>`;
 }).join('')+'</div>':'<div class="empty-state"><p>Nenhuma questão corresponde à pesquisa. Tente outro assunto ou ajuste os filtros.</p></div>');
}

function notes(){const term=$('[name=searchNotes]').value.toLocaleLowerCase();$('#notes').innerHTML=state.notes.filter(n=>(n.title+n.body).toLocaleLowerCase().includes(term)).map(n=>entry(n.title,`<small>${esc(name('subjects',n.subjectId))} • Markdown</small><pre>${esc(n.body)}</pre><button data-edit="${esc(n.id)}">Editar</button><button data-delete="${esc(n.id)}">Excluir</button><p>Questões relacionadas: ${filteredQuestions(state,{subjectId:n.subjectId}).map(q=>esc(`${q.year}/${q.semester} nº ${q.number}`)).join(', ')||'nenhuma'}</p>`)).join('');}
function events(){const f=Object.fromEntries([...document.querySelectorAll('.filters input,.filters select')].map(e=>[e.name,e.value]));$('#events').innerHTML=chronological(state.events).filter(e=>(!f.from||e.date.slice(0,10)>=f.from)&&(!f.to||e.date.slice(0,10)<=f.to)&&(!f.subjectId||e.subjectId===f.subjectId)&&(!f.questionId||e.questionId===f.questionId)).map(e=>entry(e.type,`<small>${esc(new Date(e.date).toLocaleString('pt-BR'))} • ${esc(name('subjects',e.subjectId))} • ${esc(e.duration||'—')} minutos</small><pre>${esc(e.observations)}</pre><p>Dificuldades: ${esc(e.difficulties||'—')} • Revisão: ${esc(e.review||'não programada')}</p>`)).join('')||'<p>Sem eventos neste período.</p>';}
document.addEventListener('submit',e=>{
 if(e.target.id!=='study-search')return;
 e.preventDefault();studyQuery=$('#study-term').value.trim();searched=Boolean(studyQuery);renderStudyResults();
});
document.addEventListener('submit',async e=>{if(e.target.id!=='question-attempt')return;e.preventDefault();
 try{
  const q=state.questions.find(x=>x.id===questionViewId);
  if(!q)throw Error('Questão indisponível.');
  const d=Object.fromEntries(new FormData(e.target));
  let timing;
  if(d.timeMode==='cronometro'){
   if(timer.phase!=='ended')throw Error('Encerre o cronômetro antes de salvar ou escolha o registro manual.');
   timing={mode:'cronometro',startedAt:timer.startedAt,endedAt:timer.endedAt,durationSeconds:Math.round(timer.accumulated/1000),pauseSeconds:timerPauseSeconds(),pauseCount:timer.pauseCount};
  }else timing={mode:'manual',startedAt:d.startedAt,endedAt:d.endedAt};
  const attempt=montarTentativa(q,{...d,...timing,date:new Date().toISOString()});
  const next=structuredClone(state);
  next.attempts.push({id:uid(),...attempt});
  next.events.push({id:uid(),type:'Resolução de questão',date:attempt.date,questionId:q.id,subjectId:q.subjectId,disciplineId:q.disciplineId,duration:attempt.duration,observations:attempt.observations});
  await save(next);state=next;
  timer={phase:'idle',startedAt:null,endedAt:null,accumulated:0,segmentStarted:0,pauseStarted:0,pauseMs:0,pauseCount:0};
  render();$('#my-annotations').open=true;$('#my-annotations .attempt-history').open=true;
  msg('Anotação e tentativa salvas neste navegador.');
 }catch(error){msg(error);}
});
document.addEventListener('change',e=>{if(e.target.name!=='timeMode'||!questionViewId)return;
 const manual=e.target.value==='manual';
 $('#clock-mode').hidden=manual;$('#manual-mode').hidden=!manual;
});
document.addEventListener('submit',async e=>{if(['study-search','question-attempt'].includes(e.target.id))return;e.preventDefault();
 try{const f=e.target,d=Object.fromEntries(new FormData(f)),s=structuredClone(state);if(f.id==='entity')s[page===1?'contests':'disciplines'].push({id:uid(),...d});if(f.id==='subject')s.subjects.push({id:uid(),...d,contestIds:[...f.contestIds.selectedOptions].map(o=>o.value)});if(f.id==='note'){const n={id:editing||uid(),...d};const i=s.notes.findIndex(a=>a.id===editing);if(i<0)s.notes.push(n);else s.notes[i]=n;s.events.push({id:uid(),date:new Date().toISOString(),type:'Registro de aprendizagem',subjectId:d.subjectId,disciplineId:s.subjects.find(x=>x.id===d.subjectId).disciplineId,observations:`Anotação: ${d.title}`});editing=null;}
 if(f.id==='attempt'){const q=s.questions.find(q=>q.id===d.questionId);s.attempts.push({id:uid(),...d,date:new Date(d.date).toISOString(),result:'não conferido'});s.events.push({id:uid(),...d,date:new Date(d.date).toISOString(),type:'Resolução de questão',disciplineId:q.disciplineId,subjectId:q.subjectId,difficulties:d.doubts});}
 if(f.id==='event')s.events.push({id:uid(),...d,date:new Date(d.date).toISOString()});
 if(f.id==='attachment'){if(d.file.size>10*1024*1024)throw Error('Limite de 10 MB por arquivo.');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(d.file);});s.attachments.push({id:uid(),name:d.file.name,type:d.file.type,subjectId:d.subjectId,questionId:d.questionId,data});}
 if(f.id==='backup'){const b=validate(JSON.parse(await d.file.text()));if(d.mode==='substituir'){if(!confirm('Substituir todos os dados pessoais? Exporte um backup antes de continuar.'))return;await commit(b);}else await commit(merge(s,b));return;}
 if(f.id==='catalog'){let b=initial();for(const c of ['contests','disciplines','subjects','questions'])b[c]=[];if(d.file.name.toLowerCase().endsWith('.csv')){const rows=parseCSV(await d.file.text());if(rows[0]?.ID?.startsWith('IFRS-')){const catalog=await fetchIFRSCatalog();const source={referencia:'Edital IFRS 15/2026, Anexo VIII, páginas 102-103',classificacoes:rows,conteudo_programatico:catalog.subjects.filter(s=>s.kind==='editalTopic').map(s=>({grupo:catalog.subjects.find(p=>p.id===s.parentId).name,topico:s.name}))};await commit(applyCatalog(s,ifrsCatalog(source)));return;}b[d.collection]=rows.map(x=>{for(const k of ['contestIds','secondaryIds','assuntoIds'])if(k in x)x[k]=x[k]?x[k].split('|'):[];return x;});}else{const raw=JSON.parse(await d.file.text());if(raw.classificacoes){await commit(applyCatalog(s,ifrsCatalog(raw)));return;}for(const c of ['contests','disciplines','subjects','questions'])b[c]=raw[c]||[];}const combined=structuredClone(s);for(const c of ['contests','disciplines','subjects','questions']){const ids=new Set(combined[c].map(x=>x.id));combined[c].push(...b[c].filter(x=>!ids.has(x.id)));}await commit(validate(combined));return;}
 await commit(validate(s));}catch(err){msg(err);}});
document.addEventListener('click',e=>{
 const link=e.target.closest('[data-related-subject]');if(!link)return;
 e.preventDefault();openSubject(link.dataset.relatedSubject);
});
document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
 if(b.dataset.timer){
  if(b.dataset.timer==='start')timerStart();
  if(b.dataset.timer==='pause')timerPause();
  if(b.dataset.timer==='end')timerEnd();
  if(b.dataset.timer==='reset'){timer={phase:'idle',startedAt:null,endedAt:null,accumulated:0,segmentStarted:0,pauseStarted:0,pauseMs:0,pauseCount:0};showTimer();}
  return;
 }
 if(b.id==='review-toggle'){
  const q=state.questions.find(x=>x.id===questionViewId);
  if(!q)throw Error('Questão indisponível.');
  const recent=chronological(state.events.filter(x=>x.questionId===q.id&&['Marcar para revisar','Remover revisão'].includes(x.type)))[0];
  const next=structuredClone(state);
  next.events.push({id:uid(),date:new Date().toISOString(),type:recent?.type==='Marcar para revisar'?'Remover revisão':'Marcar para revisar',questionId:q.id,subjectId:q.subjectId,disciplineId:q.disciplineId});
  await save(next);state=next;
  const flagged=recent?.type!=='Marcar para revisar';
  b.setAttribute('aria-pressed',String(flagged));b.textContent=flagged?'✓ Marcada para revisar':'Marcar para revisar';
  msg(flagged?'Questão marcada para revisão.':'Marcação de revisão removida.');
  return;
 }
if(b.hasAttribute('data-close-image')){b.closest('dialog').close();}if(b.dataset.enlarge){const q=clippings.get(b.dataset.enlarge);const dialog=document.createElement('dialog');dialog.className='image-dialog';dialog.setAttribute('aria-label',`Imagem ampliada de ${q.id}`);dialog.innerHTML=`<button type="button" data-close-image>Fechar imagem</button><p>Imagem em resolução original. Role para consultar os detalhes.</p><div class="image-scroll"><img src="${esc(clippingURL(q.image))}" alt="Recorte ampliado de ${esc(q.id)}"></div>`;document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();}if(b.dataset.attempt){pendingAttempt=b.dataset.attempt;page=6;render();}if(b.dataset.subjectquestions)openSubject(b.dataset.subjectquestions);if(b.dataset.page!==undefined){page=+b.dataset.page;editing=null;render();msg('');}if(b.id==='export')download('estudos-backup.json',JSON.stringify(state,null,2));if(b.id==='markdown')download('cadernos.md',state.notes.map(n=>`# ${n.title}\n\nAssunto: ${n.subjectId}\n\n${n.body}`).join('\n\n---\n\n'),'text/markdown');if(b.dataset.edit){const n=state.notes.find(n=>n.id===b.dataset.edit);editing=n.id;const f=$('#note');for(const k of ['title','body','subjectId'])f.elements[k].value=n[k];f.scrollIntoView();}if(b.dataset.delete&&confirm('Excluir esta anotação?')){const s=structuredClone(state);s.notes=s.notes.filter(n=>n.id!==b.dataset.delete);await commit(s);}if(b.dataset.setstatus){const s=structuredClone(state);s.subjects.find(x=>x.id===b.dataset.setstatus).status=document.querySelector(`[data-substatus="${CSS.escape(b.dataset.setstatus)}"]`).value;await commit(s);}if(b.dataset.attachment||b.dataset.localpdf){const a=state.attachments.find(a=>a.id===(b.dataset.attachment||b.dataset.localpdf));const blob=await(await fetch(a.data)).blob();const url=URL.createObjectURL(blob);if(b.dataset.localpdf){const q=state.questions.find(q=>q.id===a.questionId);window.open(`${url}#page=${Math.max(1,+q.page||1)}`,'_blank','noopener');}else{const link=document.createElement('a');link.href=url;link.download=a.name;link.click();}setTimeout(()=>URL.revokeObjectURL(url),60000);}if(b.dataset.removeattachment&&confirm('Excluir documento local?')){const s=structuredClone(state);s.attachments=s.attachments.filter(a=>a.id!==b.dataset.removeattachment);await commit(s);}if(b.id==='demo'){const s=structuredClone(state);if(s.contests.some(c=>c.id==='demo-concurso'))throw Error('Demonstração já carregada.');s.contests.push({id:'demo-concurso',name:'DEMONSTRAÇÃO • Concurso fictício',demo:true});s.subjects.push({id:'demo-assunto',name:'DEMONSTRAÇÃO • Assunto de teste',disciplineId:'matematica',contestIds:['demo-concurso'],status:'não iniciado',demo:true});s.questions.push({id:'demo-questao',institution:'DEMONSTRAÇÃO',number:1,year:2026,semester:1,disciplineId:'matematica',subjectId:'demo-assunto',contestIds:['demo-concurso'],classification:'pendente de revisão',originalClassification:'Demonstração',demo:true});await commit(s);}}catch(err){msg(err);}});
try{state=await load();try{publicCatalog=await fetchIFRSCatalog();state=applyCatalog(state,publicCatalog);}catch(e){msg(`Catálogo IFRS indisponível: ${e.message} Seus dados locais foram preservados.`);}try{clippings=await loadClippings();}catch(e){msg(`${e.message} O catálogo e seus registros continuam disponíveis.`);}render();}catch(e){msg(`Não foi possível abrir o armazenamento local: ${e.message}. Verifique as permissões do navegador.`);}
