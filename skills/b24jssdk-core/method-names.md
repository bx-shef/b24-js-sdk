# Выбор имён методов

| Задача | Метод | Версия API |
| --- | --- | --- |
| Сущности CRM (сделки, контакты, компании, лиды, смарт-процессы) | `crm.item.{list,get,add,update,delete}` с `entityTypeId` из `EnumCrmEntityTypeId` | v2 |
| Чтение/запись/список задач | `tasks.task.{add,get,update,delete,list}` | **v3** |
| Дополнительно по задачам | `tasks.task.checklistitem.*`, … | v2 |
| Диск | `disk.storage.getlist`, `disk.folder.{getchildren,addsubfolder}`, `disk.file.get` | v2 |
| Профиль / пользователи | `profile`, `user.get`, `user.current` | v2 |
| IM | `im.notify`, `im.message.add` | v2 |
| Журнал событий | `main.eventlog.{list,get,tail}` | **v3** |
| Почта | `mail.mailbox.*`, `mail.message.*`, `mail.recipient.*` | **v3** |
| Структура организации (HR) | `humanresources.node.*`, `humanresources.employee.*` | **v3** |
| Учёт рабочего времени | `timeman.record.*` (только чтение) | **v3** |

> Столбец версии — рекомендация, а не запрет: SDK больше не хранит список разрешённых методов v3, поэтому `actions.v3.*` отправит любой метод на endpoint v3 (его проверяет сервер), а `actions.v2.*` больше не предупреждает о методах, подходящих для v3. Выбирайте версию, которая даёт нужное вам представление.
