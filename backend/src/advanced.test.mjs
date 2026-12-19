import {test} from 'node:test';import assert from 'node:assert/strict';import {addBusinessMinutes} from './calendar.mjs';import {deadlines} from './sla.mjs';import {analytics} from './analytics.mjs';
test('weekend and holiday',()=>assert.equal(addBusinessMinutes('2026-01-02T17:00:00Z',120,{holidays:['2026-01-05']}),'2026-01-06T10:00:00.000Z'));
test('critical remains 24/7',()=>assert.equal(deadlines({created:'2026-01-02T17:00:00Z',priority:'Критический',calendar:{}}).resolutionDue,'2026-01-02T21:00:00.000Z'));
test('analytics empty',()=>assert.equal(analytics([]).meanResponseMinutes,null));
test('analytics aggregation',()=>{const t={created:'2026-01-01T00:00:00Z',firstResponse:'2026-01-01T00:10:00Z',resolvedAt:'2026-01-01T01:00:00Z',priority:'Критический',status:'Решена',type:'Инцидент'};const a=analytics([t]);assert.equal(a.meanResponseMinutes,10);assert.equal(a.breached,0);assert.equal(a.byType['Инцидент'],1);});
