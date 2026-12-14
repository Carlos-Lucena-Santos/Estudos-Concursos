// Registros de resolução são acrescentados sem modificar tentativas anteriores.
export const statusesTentativa=['não iniciada','estudando','resolvida','revisar'];
export const dificuldades=['fácil','média','difícil'];
export function duracaoManual(inicio,fim){
 const a=Date.parse(inicio),b=Date.parse(fim);
 if(!Number.isFinite(a)||!Number.isFinite(b)||b<a)throw Error('Informe início e término válidos, com término posterior ao início.');
 return Math.round((b-a)/1000);
}
export function montarTentativa(questao,entrada){
 if(!questao?.id)throw Error('Questão não encontrada.');
 const {status,difficulty,observations='',mode='manual',startedAt='',endedAt='',durationSeconds=0,pauseSeconds=0,pauseCount=0,date=new Date().toISOString()}=entrada;
 if(!statusesTentativa.includes(status))throw Error('Situação da tentativa inválida.');
 if(!dificuldades.includes(difficulty))throw Error('Dificuldade inválida.');
 if(!['manual','cronometro'].includes(mode))throw Error('Modo de contagem inválido.');
 const seconds=mode==='manual'?duracaoManual(startedAt,endedAt):durationSeconds;
 if(!Number.isFinite(seconds)||seconds<0)throw Error('Tempo de resolução inválido.');
 if(mode==='cronometro'&&(!startedAt||!endedAt))throw Error('Encerre o cronômetro antes de salvar.');
 const secondsRounded=Math.round(seconds);
 const recorded=new Date(date);
 if(!Number.isFinite(recorded.getTime()))throw Error('Data de registro inválida.');
 return {questionId:questao.id,disciplineId:questao.disciplineId,subjectId:questao.subjectId,
  date:recorded.toISOString(),status,difficulty,observations:String(observations),result:'não conferido',
  timeMode:mode,startedAt:new Date(startedAt).toISOString(),endedAt:new Date(endedAt).toISOString(),
  durationSeconds:secondsRounded,duration:String(Math.round(secondsRounded/60*100)/100),
  pauseSeconds:mode==='cronometro'?Math.max(0,Math.round(pauseSeconds)):0,
  pauseCount:mode==='cronometro'?Math.max(0,Math.trunc(pauseCount)):0};
}
export function formatarTempo(segundos){
 const n=Math.max(0,Math.floor(segundos));
 return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');
}
