import test from 'node:test';
import assert from 'node:assert/strict';
import {addWorkMs,workMsBetween} from '../core/calendar.js';
import {slaInfo,transition} from '../core/domain.js';
const cal={offset_minutes:180,start_hour:9,end_hour:18,weekdays:'1,2,3,4,5',holidays:'2026-12-21'};
test('working calendar skips weekends and configured holidays',()=>{
 const start=Date.parse('2026-12-18T14:00:00Z');
 assert.equal(new Date(addWorkMs(start,2*3600000,cal)).toISOString(),'2026-12-22T07:00:00.000Z');
 assert.equal(workMsBetween(start,Date.parse('2026-12-22T07:00:00Z'),cal),2*3600000);
});
test('resolution clock paused during client wait and resumes on working time',()=>{
 const created='2026-12-18T13:00:00Z',t={type:'Инцидент',status:'В работе',priority:'Средний',created,paused_ms:0,paused_work_ms:0};
 transition(t,'Ожидание клиента',null,'2026-12-18T14:00:00Z',cal);
 transition(t,'В работе',null,'2026-12-22T07:00:00Z',cal);
 assert.equal(t.paused_work_ms,2*3600000);
 const s=slaInfo(t,{response_minutes:60,resolution_minutes:120,ola_minutes:60,calendar:cal},Date.parse('2026-12-22T07:00:00Z'));
 assert.equal(s.resolutionDue,'2026-12-22T08:00:00.000Z');
});
