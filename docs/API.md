# REST API v1

Базовый путь: /api/v1/. В закрытом Site идентификация выполняется платформой; в демонстрационной среде заголовки X-Helpdesk-Portal и X-Helpdesk-Demo-Profile задают исключительно синтетический профиль. В standalone production эти заголовки игнорируются; используются серверная сессия и права участника.

| Метод | Путь | Назначение |
|---|---|---|
| GET | /me | Профиль, роль, права, доступные страницы |
| GET | /directory | Доступные справочники назначения |
| GET / POST | /members | Список и создание пользователей (admin) |
| PATCH | /members/:id | Редактирование, отключение, группы (admin) |
| POST | /members/:id/invite | Одноразовая активация (admin, рабочий режим) |
| GET | /roles | Матрица ролей |
| GET | /access-audit | Журнал доступа |
| GET | /auth/context | Режим авторизации |
| POST | /auth/login | Email/password, сессионная cookie |
| POST | /auth/activate | Одноразовая активация |
| POST | /auth/logout | Отзыв сессии |
| GET / POST | /tickets | Список, создание |
| GET / PATCH | /tickets/:id | Карточка, параметры и статус; PATCH требует version |
| POST | /tickets/:id/messages | Ответ или внутренняя заметка |
| POST | /tickets/:id/approval | Запрос согласования с approver_id |
| GET | /approvals | Список согласований |
| POST | /approvals/:id | Решение назначенного согласующего |
| GET / POST / PATCH | /organizations, /teams, /knowledge, /catalog, /rules | Справочники; PATCH по ID |
| GET / POST / PATCH | /calendars | Рабочие календари; PATCH по ID |
| GET / PATCH | /policies | SLA/OLA по приоритету |
| GET / POST | /events | Мониторинг |
| POST | /events/:id/incident | Создать инцидент |
| GET / POST | /notifications | Уведомления; POST по ID помечает прочитанным |

Запросы с изменениями принимают JSON, ошибки имеют структуру {error: string} с HTTP-кодом. Список ограничен первыми 1000 записей; для промышленного API нужны курсорная пагинация, OpenAPI и ключи интеграции.
