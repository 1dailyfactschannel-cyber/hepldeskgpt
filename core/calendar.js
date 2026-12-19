// Calendar arithmetic uses a fixed UTC offset; no DST conversion is assumed.
export function calendarWindow(timestamp,calendar){
  const offset=calendar.offset_minutes*60000,local=new Date(timestamp+offset);
  const localDay=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate());
  const day=localDay-offset;
  const weekday=new Date(localDay).getUTCDay(),date=new Date(localDay).toISOString().slice(0,10);
  const open=calendar.weekdays.split(',').map(Number).includes(weekday)&&!calendar.holidays.split(',').includes(date);
  return {next:day+86400000,start:day+calendar.start_hour*3600000,end:day+calendar.end_hour*3600000,open};
}
export function addWorkMs(start,ms,calendar){
  if(!calendar)return start+ms;
  let time=start;
  for(let i=0;i<2000;i++){
    const w=calendarWindow(time,calendar);
    if(w.open&&time<w.end){time=Math.max(time,w.start);const available=w.end-time;if(ms<=available)return time+ms;ms-=available;}
    time=w.next;
  }
  throw Error('Календарь не содержит доступного рабочего времени');
}
export function workMsBetween(start,end,calendar){
  if(!calendar)return Math.max(0,end-start);
  let total=0,time=start;
  for(let i=0;time<end&&i<2000;i++){
    const w=calendarWindow(time,calendar);
    if(w.open)total+=Math.max(0,Math.min(end,w.end)-Math.max(time,w.start));
    time=w.next;
  }
  return total;
}
