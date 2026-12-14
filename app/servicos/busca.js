// Pesquisa somente metadados cadastrados, nunca enunciados ou alternativas.
export const normalizar = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g,' ').trim();
export const chaveProva = q => `${q.year}/${q.semester}`;
export const etiquetaProva = q => `${q.institution || 'Concurso'} • ${chaveProva(q)}`;
export function provasDisponiveis(collection) {
 const seen = new Map();
 for(const q of collection.questions)for(const id of q.contestIds || []) {
  const key = [id,q.year,q.semester].join('|');
  if(!seen.has(key))seen.set(key,{key,contestId:id,year:String(q.year),semester:String(q.semester),label:etiquetaProva(q)});
 }
 return [...seen.values()].sort((a,b)=>b.year.localeCompare(a.year)||b.semester.localeCompare(a.semester));
}
export function buscarQuestoes(collection, pesquisa, filtros={}) {
 const termos = normalizar(pesquisa).split(' ').filter(Boolean);
 if(!termos.length)return [];
 const subjects=new Map(collection.subjects.map(s=>[s.id,s.name]));
 const contests=new Map(collection.contests.map(c=>[c.id,c.name]));
 const disciplines=new Map(collection.disciplines.map(d=>[d.id,d.name]));
 return collection.questions.filter(q=>{
  if(filtros.prova && !(q.contestIds || []).some(id=>[id,q.year,q.semester].join('|')===filtros.prova))return false;
  if(filtros.materia && q.disciplineId!==filtros.materia)return false;
  const ids=[q.subjectId,q.subsubjectId,...(q.secondaryIds || []),...(q.assuntoIds || [])];
  if(filtros.assunto && !ids.includes(filtros.assunto))return false;
  const text=normalizar([
   q.id,q.institution,q.exam,q.year,q.semester,q.number,q.theme,q.originalClassification,
   q.classification,disciplines.get(q.disciplineId),
   ...(q.contestIds || []).map(id=>contests.get(id)),
   ...ids.map(id=>subjects.get(id))
  ].join(' '));
  return termos.every(t=>text.includes(t));
 });
}
