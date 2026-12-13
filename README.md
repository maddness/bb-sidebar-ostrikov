# Биби Сайдбар Остриков

Личный форк [BB Sidebar 0.3.11](https://github.com/yusuf8834/bb-sidebar). Свайп вправо переводит тред в Settled. После Park или Settle открытого треда форма нового треда появляется за боковой панелью и оставляет фокус в списке.

Активные чаты собраны по проектам. Группа появляется с первым активным чатом и скрывается, когда в ней не остаётся чатов. Нажмите на заголовок, чтобы свернуть группу, или перетащите его, чтобы изменить порядок проектов. Меню сортировки в первом заголовке меняет порядок чатов внутри каждого проекта.

Слева в карточке заголовок набран обычным шрифтом. Под ним после короткого тире курсивом указан текущий шаг агента. Справа вверху показано время непрерывной работы агента, а после ответа — сколько прошло с момента ответа. После возобновления работы отсчёт начинается заново. Под временем показан расход треда в процентах недельной квоты Codex. Следом идёт статус ревью. В Аркадии это PR после создания пул-реквеста, LGTM после одобрения и Merged после слияния. Кнопка раскрытия дочерних тредов находится в правом нижнем углу независимо от наличия метки ревью. Если индикаторов мало, тексту достаётся больше места. Название ветки остаётся в деталях по наведению. Сайдбар запрашивает сводку для видимых работающих тредов раз в минуту, а при завершении запоминает итог до следующего запуска. Скрытая вкладка, Parked, Snoozed и Settled пропускаются. Ожидание ответа и ошибки отображаются сразу.

По умолчанию подписи формируются локально. Переключатель **Sidebar layout → AI progress summaries** разрешает отправлять короткие фрагменты ответов агента и тип действия сервису, выбранному в **AI services → Thread titles**. Это может расходовать платную квоту. Из маркетплейса доступна интеграция с BB Cloud. Локальная сборка с зависимостями для разработки также поддерживает провайдер Codex из установленного пакета bb-app. Когда выбранный сервис недоступен или отключён, остаются локальные подписи. Заголовки при этом не меняются.

После отсрочки тред возвращается в список без метки Woke. Статус лимита и расписание доступны в деталях треда. Назначить или отменить продолжение можно в контекстном меню треда.

Время отображается в минутах, часах или днях. До первой минуты видно `<1m`. Время последнего ответа или вопроса берётся из событий, уже загружаемых для сводки. Если метка недоступна, используется время смены состояния BB. Открытие и переименование треда не сбрасывают счётчик.

Процент передаёт отдельный плагин `sidebar-thread-badges`. Это накопленная оценка расхода треда, которая сохраняется при сбросе недельного лимита. Если плагин отключён или оценки пока нет, остальные плитки сдвигаются вверх.

В **Automations** попадают только треды включённых регулярных автоматизаций. Это могут быть новые треды отдельных запусков или один тред, в который агент пишет по расписанию. Когда расписание выключают, треды возвращаются к обычной группировке. Список обновляется раз в минуту и при возвращении на вкладку. Закрепление, Park, Snooze и Settle имеют приоритет.

Группа по умолчанию свёрнута и запоминает выбор. Команда `bb sidebar list --all --state automations` показывает её содержимое. Чтобы оставить отдельный тред в обычном списке при включённом расписании, добавьте его ID в массив `automationExcludedThreadIds` через RPC `updateSidebarSettings`.

![Панель с закреплённым тредом и группой проекта](docs/screenshots/ostrikov.png)

## Установка

Выберите **Биби Сайдбар Остриков** в каталоге сообщества BB и назначьте плагин списком тредов. Если вы переходите с оригинального BB Sidebar, отключите его перед установкой. Обе версии используют команду `bb sidebar` и общие ключи настроек браузера. Серверные данные плагинов хранятся отдельно.

Для статусов GitHub нужен включённый GitHub PR Status. Для рабочих копий Arcanum по пути `arcadia-wt/users/…` плагин запрашивает статус через локальную команду `ya tool arcanum`. При её отсутствии эти метки не отображаются.

## Features

- Manual ordering plus Recent activity, Waiting longest, Date created, and Project sort modes
- Independent collapsible groups for every project with active threads
- Optional worktree grouping in Project sort: threads that share a worktree get collapsible groups
- Pinned, project groups, Working, Automations, Inactive, Snoozed, Parked, and Settled shelves
- Full cards, compact working threads, or compact all threads, with options to keep pinned or woken threads full
- Searchable multi-project filtering, remembered per window across reloads
- Optional project colors with per-project color selection. Names stay colored in every mode; show stripes in full and collapsed mode, full mode only, grouped projects only, or not at all
- Automatic project icons with custom overrides
- Expandable child-thread indicators with running and attention states, on shelf rows too
- Live status, pull request, and provider details, plus statuses set by other plugins
- Command palette commands that snooze or unsnooze the thread in view
- A `bb sidebar` command so agents can list, snooze, settle, park, resume, pin, and re-parent threads
- Provider-limit details, scheduled Continue after reset and cancellation in the thread menu
- Workspace port discovery, hover-card details, and optional browser links
- A Clean button in Settled that previews and closes live terminals and verified thread-owned listening ports, while protecting Active and Working threads
- Configurable inactive-thread and automatic cleanup rules
- Native bb navigation, split, rename, archive, and delete flows
- Project submenu on thread cards for settings, rename, local paths, and removal
- Regenerate a thread title with bb's title generation and the AI service selected for thread titles
- Name threads bb left untitled, such as those whose first prompt is shorter than five words, with up to three background attempts

Park threads while waiting on someone else. Use **Park thread** in the context menu and **Resume** when ready. Parked threads have no timer and are excluded from automatic cleanup. Opening one leaves it parked; new thread activity brings it back to Active.

Use **Parent** in a thread's context menu to search threads in the same project, choose a parent, or select **None** to remove it. The current parent is checked; the thread itself and its descendants are excluded.

## Local build

```sh
npm ci
bb plugin build .
bb plugin install path:.
bb settings ui set sidebar.threadListProvider bb-sidebar-ostrikov/inbox
```

Requires bb 0.51.0 or later. Pull request badges and automatic settling read pull request status from bb's bundled GitHub PR Status plugin. When it is disabled, GitHub badges are hidden and threads with a workspace are not settled automatically.

## Development

```sh
npm run check
bb plugin dev .
```

## Credits

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for details.
