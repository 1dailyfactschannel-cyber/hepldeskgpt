import {addWorkMs,workMsBetween} from './calendar.js';
export const TYPES=['Инцидент','Запрос на обслуживание','Проблема','Изменение','Релиз'];
export const PRIORITIES=['Критический','Высокий','Средний','Низкий'];
export const FLOWS={
  'Инцидент':['Новая','В работе','Ожидание клиента','Решена','Закрыта'],
  'Запрос на обслуживание':['Новая','В работе','Ожидание клиента','Решена','Закрыта'],
  'Проблема':['Новая','Анализ причины','Известная ошибка','Решена','Закрыта'],
  'Изменение':['Новая','Оценка','Согласование','Запланирована','В работе','Рецензирование','Решена','Закрыта'],
  'Релиз':['Новая','Планирование','Тестирование','Запланирована','В работе','Решена','Закрыта']
};
export const DEFAULT_POLICIES=[
  ['Критический',15,240,60],['Высокий',60,480,120],['Средний',240,1440,480],['Низкий',480,4320,1440]
];
export function fail(message,status=400){throw Object.assign(new Error(message),{status});}
export function field(value,label,max=250){if(typeof value!=='string'||!value.trim()||value.trim().length>max)fail(label+' — обязательное поле (до '+max+' символов)');return value.trim();}
export function optional(value,max=250){if(value==null||value==='')return '';return field(value,'Значение',max);}
export function pick(value,allowed,label){if(!allowed.includes(value))fail('Некорректное значение: '+label);return value;}
export function isDone(t){return ['Решена','Закрыта'].includes(t.status);}
export function nextStatuses(t,approval){
  const flow=FLOWS[t.type];let i=flow.indexOf(t.status);if(i<0)return [];
  if(t.status==='Закрыта')return ['Новая'];
  if(t.status==='Решена')return ['Закрыта',t.type==='Проблема'?'Анализ причины':'В работе'].filter(x=>flow.includes(x));
  if(t.status==='Ожидание клиента')return ['В работе','Решена'];
  if(t.status==='Согласование'&&approval!=='Одобрено')return ['Оценка'];
  const options=[flow[i+1]];
  if(['Инцидент','Запрос на обслуживание'].includes(t.type)&&t.status==='В работе')options.push('Решена');
  return options.filter(Boolean);
}
export function transition(t,status,approval,now,calendar=null){
  if(status===t.status)return t;
  if(!nextStatuses(t,approval).includes(status))fail('Недопустимый переход статуса',409);
  const old=t.status;t.status=status;
  if(status==='Ожидание клиента')t.pause_started=now;
  if(old==='Ожидание клиента'&&t.pause_started){t.paused_ms+=Math.max(0,Date.parse(now)-Date.parse(t.pause_started));t.paused_work_ms=(t.paused_work_ms||0)+workMsBetween(Date.parse(t.pause_started),Date.parse(now),calendar);t.pause_started=null;}
  if(isDone(t)){t.resolved ||= now;}else t.resolved=null;
  return t;
}
export function slaInfo(t,policy,now=Date.now()){
  const start=Date.parse(t.created),cal=t.priority==='Критический'?null:policy.calendar;
  const pausing=t.pause_started?workMsBetween(Date.parse(t.pause_started),now,cal):0;
  const pause=(cal?(t.paused_work_ms||0):t.paused_ms)+pausing;
  const responseDue=addWorkMs(start,policy.response_minutes*60000,cal);
  const resolutionDue=addWorkMs(start,policy.resolution_minutes*60000+pause,cal);
  const remaining=Math.round((resolutionDue-(t.resolved?Date.parse(t.resolved):now))/60000);
  return {responseDue:new Date(responseDue).toISOString(),resolutionDue:new Date(resolutionDue).toISOString(),
    responseBreached:(t.first_response?Date.parse(t.first_response):now)>responseDue,
    resolutionBreached:remaining<0,remaining,paused:!!t.pause_started,olaDue:new Date(addWorkMs(Date.parse(t.assigned_at||t.created),policy.ola_minutes*60000,cal)).toISOString()};
}
export const nowISO=()=>new Date().toISOString();
