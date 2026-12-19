import {sla} from './sla.mjs';
export function analytics(tickets,now=Date.now()){
 const byStatus={},byType={},byPriority={}; let breached=0,answered=0,responseTotal=0,resolved=0,resolutionTotal=0;
 for(const t of tickets){for(const [map,key] of [[byStatus,t.status],[byType,t.type],[byPriority,t.priority]])map[key]=(map[key]||0)+1;const s=sla(t,now);if(s.responseBreached||s.resolutionBreached)breached++;if(t.firstResponse){answered++;responseTotal+=Date.parse(t.firstResponse)-Date.parse(t.created);}if(t.resolvedAt){resolved++;resolutionTotal+=Date.parse(t.resolvedAt)-Date.parse(t.created);}}
 return {total:tickets.length,byStatus,byType,byPriority,breached,answered,resolved,meanResponseMinutes:answered?Math.round(responseTotal/answered/60000):null,meanResolutionMinutes:resolved?Math.round(resolutionTotal/resolved/60000):null};
}
