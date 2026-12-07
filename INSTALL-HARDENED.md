# Установка защищённого профиля

1. Установите поддерживаемый Node.js >=22.13 из официального источника https://nodejs.org/ либо используйте проверенный переносимый Node.js. Для Windows можно хранить node.exe и LICENSE в локальном подкаталоге runtime внутри навыка; не добавляйте их в Git.
2. Получите исходники тега v0.6.4-hardened.1 из этого форка и скопируйте только каталог skills/answer-me-with-html-hardened в каталог пользовательских навыков вашего агента (для Chat On Steroids — управляемый каталог навыков, для Codex — каталог Skills, поддерживаемый вашей конфигурацией). Сохраняйте структуру, лицензии и references.
3. Проверьте SHA-256 scripts/am-core.mjs: `2a290200ac883f941d3c1de7e2acfc9f382ce20fa7504f0af9ac6bbb0ea32fa1`. При каждом запуске проверка повторяется автоматически.
4. Выполните `node <absolute-path-to-skill>/scripts/am.mjs --version`; ожидается `0.6.4-hardened.1`.
5. Для приёмки из корня репозитория запустите `node --test test/hardened.test.js`. Используйте синтетические данные и отдельную локальную папку результатов. Изучите SECURITY-HARDENED.md.

Не устанавливайте исходный upstream-профиль вместо защищённого. Не запускайте am-core.mjs напрямую. npm-пакет оригинального проекта не является защищённой точкой входа. Прямой публикации в npm или сторонних каталогах навыков у этого выпуска нет.

PowerShell 7+: в выделенной папке результатов установите `$OutputEncoding = [System.Text.UTF8Encoding]::new($false)`, передайте UTF-8 черновик через `Get-Content -Raw -Encoding UTF8 .\draft.md | & node 'C:\absolute\skill\scripts\am.mjs' render - -o report.html`. Если используется переносимый Node, замените node на абсолютный путь к runtime/node.exe.
