# CHISTYAKOVA DIANA — портфолио
HTML5, CSS Grid/Flexbox, JavaScript, GSAP, Supabase PostgreSQL.

## Запуск
Открыть папку в VS Code и запустить index.html через Live Server. Для GitHub Pages загрузить содержимое папки в корень репозитория, Settings → Pages → Deploy from a branch → main / (root).

## Изображения
Добавить images/content/hero-bg.webp, images/content/forest-bg.webp и images/ui/favicons/32x32.webp. Остальные работы сохранить в WebP с именами composition-2…5, orders-2…4, typography-2…4, sketch-2…4. Уже загруженные работы и фотографии проекта включены. Отсутствующие работы показываются как места для фото; после добавления файлов они появятся автоматически.

## База данных
Создать проект Supabase, выполнить database/schema.sql один раз в SQL Editor. В js/config.js указать Project URL и publishable key (не secret/service_role). Проверить отправку и таблицу orders в Table Editor. Публичный доступ разрешён только на вставку указанных полей, не на чтение. Для публичного запуска рекомендуется серверная защита от спама, политика конфиденциальности и правила хранения данных.

## Скриншот
После добавления фона и логотипа сделать скриншот сайта, сохранить как images/content/screenshot.webp и добавить сюда `![Скриншот](images/content/screenshot.webp)`.

## Проверка
Проверить W3C Validator, DevTools 400px, клавиатуру, Chrome/Firefox/Safari/Edge и отправку тестовой заявки. Эти проверки на реальных браузерах и базе ещё не выполнены.
