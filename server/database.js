import {nowISO,DEFAULT_POLICIES} from '../core/domain.js';
export class Repository {
  constructor(db,workspace){this.db=db;this.workspace=workspace;}
  stmt(sql,...params){return this.db.prepare(sql).bind(...params);}
  async all(sql,...params){return (await this.stmt(sql,this.workspace,...params).all()).results;}
  async one(sql,...params){return this.stmt(sql,this.workspace,...params).first();}
  async run(sql,...params){return this.stmt(sql,this.workspace,...params).run();}
  batch(ops){return this.db.batch(ops.map(([sql,...args])=>this.stmt(sql,this.workspace,...args)));}
  async policies(){
    const policies=await this.all('SELECT * FROM policies WHERE workspace=?');
    const calendars=await this.all('SELECT * FROM calendars WHERE workspace=?');
    return policies.map(p=>({...p,calendar:calendars.find(c=>c.id===p.calendar_id)||null}));
  }
  ticket(id){return this.one('SELECT * FROM tickets WHERE workspace=? AND id=?',id);}
  auditOp(id,actor,action,details,at){return ['INSERT INTO audit(workspace,ticket_id,actor,action,details,created) VALUES(?,?,?,?,?,?)',id,actor,action,details,at];}
  async initialize(){
    if(await this.one('SELECT id FROM workspaces WHERE id=? AND seeded=1'))return;
    const at=nowISO(),seed=[
      ['Терминал не принимает оплату','При оплате появляется ошибка соединения с процессингом.','Инцидент','Высокий','В работе','ООО «Вектор»','Александр Волков','Иван Петров','Первая линия','Платежи',-100],
      ['Доступ для нового сотрудника','Нужен доступ к личному кабинету.','Запрос на обслуживание','Средний','Новая','ООО «Альфа»','Ольга Орлова','','Первая линия','Доступы',-24],
      ['Повторяющиеся обрывы соединения','Нужно определить основную причину сбоев.','Проблема','Высокий','Анализ причины','ООО «Вектор»','Иван Петров','Анна Смирнова','Инженеры','Сеть',-180],
      ['Обновление платёжного сервиса','Обновление версии процессинга; согласовать окно работ.','Изменение','Средний','Оценка','Сервисная служба','Иван Петров','Иван Петров','Инженеры','Платежи',-55],
      ['Настройка печати чеков','После настройки печать восстановлена.','Инцидент','Низкий','Решена','ООО «Вектор»','Александр Волков','Анна Смирнова','Первая линия','Оборудование',-900],
      ['Не работает личный кабинет','Ошибка авторизации при входе.','Инцидент','Критический','Новая','ООО «Вектор»','Александр Волков','','Первая линия','Доступы',-12],
      ['Релиз платёжного модуля 2.4','Подготовка тестовой сборки.','Релиз','Средний','Тестирование','Сервисная служба','Иван Петров','Анна Смирнова','Инженеры','Платежи',-80],
      ['Подключение нового терминала','Необходима консультация по подключению.','Запрос на обслуживание','Средний','Ожидание клиента','ООО «Вектор»','Александр Волков','Иван Петров','Первая линия','Оборудование',-360]
    ];
    const ops=[['INSERT OR IGNORE INTO workspaces(id) VALUES(?)']];
    // Each seed statement is scoped to the not-yet-initialized workspace. Batch is atomic.
    const add=(table,cols,args)=>ops.push([`INSERT INTO ${table}(workspace,${cols}) SELECT ?,${args.map(()=>'?').join(',')} WHERE (SELECT seeded FROM workspaces WHERE id=?)=0`,...args,this.workspace]);
    for(const [subject,desc,type,pri,status,org,req,assignee,team,cat,offset] of seed){
      const created=new Date(Date.now()+offset*60000).toISOString();
      add('tickets','subject,description,type,priority,status,org,requester,assignee,team,category,created,updated,first_response,resolved,pause_started',[subject,desc,type,pri,status,org,req,assignee,team,cat,created,at,status==='Новая'?null:created,status==='Решена'?at:null,status==='Ожидание клиента'?at:null]);
    }
    add('calendars','name,offset_minutes,start_hour,end_hour,weekdays,holidays',['Рабочее время (МСК)',180,9,18,'1,2,3,4,5','']);
    for(const p of DEFAULT_POLICIES)add('policies','priority,response_minutes,resolution_minutes,ola_minutes',p);
    for(const [name,contact] of [['ООО «Вектор»','Александр Волков'],['ООО «Альфа»','Ольга Орлова'],['Сервисная служба','Иван Петров']])add('organizations','name,contact',[name,contact]);
    for(const [name,lead] of [['Первая линия','Иван Петров'],['Инженеры','Анна Смирнова']])add('teams','name,lead',[name,lead]);
    for(const [title,description,team,priority] of [['Техническая поддержка','Сообщить о сбое сервиса или оборудования.','Первая линия','Высокий'],['Доступ и авторизация','Подключение сотрудника, восстановление доступа.','Первая линия','Средний'],['Консультация','Настройки, эксплуатация и подключение.','Инженеры','Низкий']])add('catalog','title,description,team,priority',[title,description,team,priority]);
    for(const [title,body,category] of [['Не проходит оплата','Проверьте интернет-соединение и состояние платёжного сервиса. Если ошибка сохраняется, создайте заявку с временем и текстом ошибки.','Платежи'],['Как восстановить доступ','Создайте запрос в категории «Доступы». Не передавайте пароли в заявке.','Доступы'],['Как отслеживать обращение','Откройте «Мои заявки» и выберите нужное обращение. В карточке доступны ответы и статус.','Общие вопросы']])add('knowledge','title,body,category,published,updated',[title,body,category,1,at]);
    add('events','title,source,severity,created',['Повышенная задержка API','Платёжный API','Высокий',at]);
    ops.push(['UPDATE workspaces SET seeded=1 WHERE id=?']);
    await this.batch(ops);
  }
}
