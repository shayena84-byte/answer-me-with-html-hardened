# Answer me with HTML — Hardened / защищённая редакция

**Версия 0.6.4-hardened.1 — первая локальная защищённая редакция.**

[Документация установки](INSTALL-HARDENED.md) · [Результаты приёмки](docs/hardened-acceptance.md) · [История версий](CHANGELOG.hardened.md) · [Upstream README](README.upstream.md)

[English] A local-only, conservative agent-skill profile for confidential HTML explainers. Use only the dedicated `answer-me-with-html-hardened` skill; the original upstream CLI remains available for upstream development. Node.js >=22.13 required. See the installation and security documents for scope and limits.

Независимый публичный GitHub-форк [QingYunA/answer-me-with-html](https://github.com/QingYunA/answer-me-with-html), ориентированный на локальные конфиденциальные отчёты, Windows, Codex и совместимые агентные среды. Лицензия MIT и история upstream сохранены. Проект не аффилирован с авторами оригинала или Chat On Steroids.

## Защищённый профиль

Новый навык: [skills/answer-me-with-html-hardened](skills/answer-me-with-html-hardened). Оригинальный профиль оставлен для совместимости и разработки; он **не является защищённой точкой входа**.

- Закреплённый upstream 0.6.4, commit `dd02b7a5bdb11f8a4fdcb611b20f81f85fb15697`. SHA-256 исходного готового рендерера проверяется перед каждым запуском.
- Node.js >=22.13, дочерний процесс с permission model, минимальным окружением, без разрешения на запуск других процессов; приватная временная папка, ограничение времени и памяти.
- Ввод только через stdin, вывод только в новый HTML-файл в выделенном каталоге, без перезаписи. Сетевые UNC-пути и произвольные пути вывода не поддерживаются.
- Запрещены необработанный HTML/SVG, автоматическое открытие, фоновое обновление, HTTP-сервер, облачная озвучка, загрузка тем, чтение фрагментов исходников и неограниченные диапазоны подсветки.
- Изображения только по явно разрешённым локальным именам, с проверкой размеров и ссылок.
- CSP: connect-src none. Ссылки только HTTPS и внутренние якоря. Скрытый исходный Markdown удаляется по умолчанию.
- Диаграммы, графики, интерактивные таблицы и браузерное меню Export оригинала сохранены. Инструкции на русском; интерфейс upstream для ru по-прежнему преимущественно английский.
- Никакой автоматической установки или обновления зависимостей.

## Использование

Для изолированной проверки запустите в локальной папке результатов, после проверки Node.js и целостности установленного навыка:

```powershell
Get-Content -Raw -Encoding UTF8 .\draft.md | & node 'C:\absolute\skill\scripts\am.mjs' render - -o report.html
```

Исходный черновик должен быть доверенным и обезличенным. В PowerShell убедитесь, что pipe использует UTF-8. Открывайте HTML и экспортируйте PDF/PNG вручную в Edge/Chrome.

Возможности компонентов: [upstream README](https://github.com/QingYunA/answer-me-with-html/tree/dd02b7a5bdb11f8a4fdcb611b20f81f85fb15697). Подробнее: [SECURITY-HARDENED.md](SECURITY-HARDENED.md).

## Проверки

`node --test test/hardened.test.js` — тесты ограничений, целостности, рендеринга и отказа при перезаписи. Исходная матрица CI Windows/Linux с Node 22/24 прошла; сведения о проверках и ограничениях — в отчёте приёмки. Пакет npm и официальный upstream Skill не заявляются как hardened.

## Происхождение

Исходный проект QingYunA и его участники — [MIT](LICENSE). Идеи строгого ограничения HTML, отказа от автооткрытия и скрытого исходника рассмотрены по мотивам [aeskod/answer-me-with-html](https://github.com/aeskod/answer-me-with-html/commit/1d350deca47c6730ed987a969e6f69f1a8ed1a3e). Эта реализация использует отдельный локальный профиль поверх закреплённого upstream-бандла; код старого форка не скопирован.
