export async function request(path,method='GET',body){
 const role=location.pathname==='/customer'?'customer':'service';
 const result=await fetch('/api/v1/'+path,{method,headers:{'X-Helpdesk-Portal':role,'X-Helpdesk-Demo-Profile':sessionStorage.getItem('hd.profile.'+role)||'','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),credentials:'same-origin'});
 const data=await result.json();if(!result.ok)throw Object.assign(Error(data.error||'Ошибка запроса'),{status:result.status});return data;
}
