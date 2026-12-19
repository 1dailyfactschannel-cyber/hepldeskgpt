// Fixed UTC business calendar; weekends and explicit holidays excluded.
export function addBusinessMinutes(start,minutes,{startHour=9,endHour=18,holidays=[]}={}){
 if(!Number.isInteger(minutes)||minutes<0||!Number.isInteger(startHour)||!Number.isInteger(endHour)||startHour<0||endHour>24||startHour>=endHour)throw Error('Invalid calendar');
 let t=new Date(start);if(!Number.isFinite(+t))throw Error('Invalid date');const excluded=new Set(holidays);
 while(minutes>0){const day=new Date(t);day.setUTCHours(0,0,0,0);const open=+day+startHour*3600000,close=+day+endHour*3600000;
 if(day.getUTCDay()===0||day.getUTCDay()===6||excluded.has(day.toISOString().slice(0,10))||+t>=close){t=new Date(+day+86400000);continue;}
 if(+t<open)t=new Date(open);const available=(close-+t)/60000;if(minutes<=available)return new Date(+t+minutes*60000).toISOString();minutes-=available;t=new Date(+day+86400000);
 }return t.toISOString();
}
