export const statuses=['Новая','В работе','Ожидание','Решена'];
export const types=['Инцидент','Запрос на обслуживание','Проблема','Изменение'];
export function validate(data){if(!data.subject?.trim()||!data.description?.trim()||!types.includes(data.type))throw Error('Заполните тему, описание и тип заявки');}
export function create(data,id){validate(data);return {id,subject:data.subject.trim(),description:data.description.trim(),type:data.type,priority:'Средний',status:'Новая',customer:'Демо-клиент',assignee:'Не назначен',created:new Date().toISOString(),messages:[]};}
