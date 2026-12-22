# HORIZON · Окно карты

Версия 0.19.0 в ветке `codex/carplay-cluster`. По умолчанию карта выключена. Интеграцию проверяли на стенде. Работа на автомобиле требует отдельной проверки.

## Проверка на стоянке

1. Оставьте автоматический показ выключенным. Нажмите **Hide**. Для проверки отдельного потока выключите Mirror. В BMW выберите **Instrument cluster → Central display area → Map view**. Подключите CarPlay и запустите маршрут Яндекса.
2. Проверьте отдельно другую страницу CarPlay и меню BMW по 90 секунд каждую. Измените пункт назначения на стоянке. Нужна новая картинка на штатной приборке. Запишите время каждого перехода и сохраните **Maps on cluster → Logs → Save logs**. Статус **Not supported — this CarPlay version** означает, что оригинальное приложение не может добавить карту на этой сборке.
3. Для проверки встраивания без отдельного потока используйте [CarPlay Map Mirror 0.1.4](https://github.com/sargsyanvlad/vlad-mgu-apps/tree/codex/carplay-cluster) на видимом Dashboard. При выходе с Dashboard вернётся обычная карточка. Для независимого потока достаточно совместимого [Maps on cluster](https://github.com/robertnisipeanu/idrive-apps/tree/f2b4eabf3da09078a88ea79749768a125cdb5192/native/waze-on-cluster).
4. Выберите HORIZON, включите блок информации и **HORIZON map** в настройках. Нажмите **Show**. Карта должна занять место Trip слева. Проверьте скорость, передачу, знаки и виджет BC справа. Откройте **Log** для строк `map window`.
5. Проверьте смену темы, возврат в HORIZON, потерю связи с телефоном, повторное подключение и **Hide**. При пропаже важных показаний прекратите испытание и верните штатную панель. Не переключайте экраны за рулём в движении.

## Что значит статус

| Строка | Значение |
|---|---|
| `hosting unavailable` | Нужны iDrive 7, `panel:1920x720`, `map:1088x480`, текст, `host_layers` и `host_hide`. Для приложения нужен cluster-render 0.8.18 или новее |
| `waiting for host` | Служба ещё не выделила место или его занимает другая тема |
| `waiting for map video` | Служба не сообщает об одном распознанном видеослое на panel. Проверьте подключение и источник |
| `waiting for frames` | Слой найден. Нужен рост счётчика отправленных кадров |
| `open` | Видео прошло проверку. Актуальность маршрута на телефоне проверяют отдельно |
| `hide` | Панель уступает место штатному сообщению или ассистенту |

## Renderer contract and bench checks

The panel hosts `map` at (168, 220, 408, 180) only in a settled HORIZON. The panel stays at 64 layers. The source owns the video. The background and dawn shaders clear just the card. The right widget stays independent.

The host accepts a single panel video from `waze-on-cluster` or `vlad_carplay_map`. It checks [layer status](https://github.com/robertnisipeanu/idrive-apps/blob/f2b4eabf3da09078a88ea79749768a125cdb5192/native/cluster-render/src/server.cpp#L2653-L2686) and [video counters](https://github.com/robertnisipeanu/idrive-apps/blob/f2b4eabf3da09078a88ea79749768a125cdb5192/native/cluster-render/src/video_layer.cpp#L1206-L1224) on the existing 500 ms poll. A live host alone never opens the aperture. A stopped counter for over three seconds, a gap in reports over 1750 ms, an ambiguous source or an unsupported format restores the turn or Trip. A stationary, unchanged map can also trigger this fallback. Advancing sent counts reopen it. No new vehicle permissions.

Run `node test/run_all.js`. For a dedicated WebGL check run `python3 -I tools/map_check.py` with Chromium via `NSK_CHROME`, Playwright, NumPy and Pillow. Four HORIZON scenes alternate black and white input and verify all 73,440 pixels plus the rest of the panel. These test frames do not simulate an iPhone.
