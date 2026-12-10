# Neskuchno - parked test plan / План проверки на стоящей машине

Part 1 is Russian (for the owner), part 2 is English. Both have the same steps and the same numbers.
Almost nothing in this project has been verified on the car. Version 0.2.0 was started on the car once: **it blanked the whole cluster about 1.5 s after its layers appeared**.
Version 0.2.1 (a much lighter ribbon shader) ran once, parked, for about 18 s on Dec 1 2026 **without blanking the cluster**. Version 0.3.0 (this one) has not been run on the car:
it has no windows in the background, a speedometer on the right-hand ribbon, an info block (range, tyres, now playing / trip) and gives way to BMW's pop-ups; this plan is its first run. Do it **parked**, the car in P with the parking brake on, in a place
with fresh air (engine on in steps 6 to 9), ideally with a second person who can take photos. Do not drive during parts A to I.

---

# Часть 1. По-русски

Почти ничего из этого не проверено на машине. Версию 0.2.0 запускали на машине один раз: **вся приборка погасла примерно через 1,5 с после появления слоёв**.
Версия 0.2.1 (лёгкий шейдер лент) один раз проработала на стоящей машине около 18 с (1 декабря 2026) **и приборку не погасила**.
Версия 0.3.0 (эта) **на машине ещё не запускалась**: в фоне больше нет окон, правая лента - спидометр, внизу блок BC (запас хода, шины, музыка / trip), на время всплывающих окон BMW слои становятся прозрачными. Этот план - её первый запуск. Всё, что написано «проверено», проверено только на стенде (макет cluster-render и программный WebGL).
Делать **на месте**: P, ручник, свежий воздух (шаги 6-9 с работающим мотором). Лучше с помощником для фото.
Во время плана не ехать.

**Если что-то не так: нажмите Hide. Если приборка не стала обычной за секунду-две: стоп (см. «Условия остановки» внизу).**

## Что снимать
Фото экрана приложения (там строка состояния и строка сигналов) в каждом шаге, где сказано «фото». Короткое видео для шагов 5 и 7.
Записывайте всё в заметки: номер шага и что увидели.

## Шаги

**1. Версии (5 минут).** В mgu Store откройте cluster-render и mgu-deploy, сфотографируйте номера версий. Нужен **cluster-render 0.8.18 или новее**:
в старых слои приложений пропадали через ~10 с и возвращались через ~30 с. Если версия старее: сначала обновить, потом продолжать.

**2. Установка.** В mgu Store добавьте источник с этим репозиторием, установите **Neskuchno** (магазин собирает его на машине). Если сборка выдала
ошибку: фото текста ошибки, дальше не идти. Откройте приложение: должно быть **OFF**, «BMW's own cluster is showing»; приборка обычная.
После перезагрузки головного устройства приложение тоже должно оказаться в OFF (само ничего не рисует).

**3. Первый Show (зажигание вкл., мотор выключен).** Подождите ~10 с: в строке сигналов должно появиться `state N` (а не `not seen`). Нажмите **Show**.
Ожидается: через 1-2 с на приборке появляется Neskuchno, короткая заставка, на экране приложения SHOWING.
Фото приложения и приборки. Если Show отказал («car not ready» / «has not reported its vehicle state»): запишите значение `state` и повторите через 10 с.
Запишите строку `cluster-render hello` из лога, если лог доступен (иначе достаточно фото).
**Версия 0.2.0 на этом шаге погасила всю приборку примерно через 1,5 с после появления слоёв. 0.2.1 (тот же шейдер лент, но в 7 раз легче) не погасила за 18 с. В 0.3.0 добавлены блок BC (маленький слой подложек и 11 текстовых слоёв, которые рисует сам сервис) и заливка правой ленты (тот же шейдер, что слева).** На странице приложения в строке состояния не должно быть `no info block`; если есть `no info block (no text layers)` - версия cluster-render не умеет текст, запишите. Следите за первыми секундами после Show и при смене режима (~1 с): рывки, мигание, приборка гаснет.
- Если приборка **погасла или перезапустилась**: Hide, не повторять Show подряд. Запишите: через сколько секунд после Show, вернулась ли сама или только после Hide, какой был режим, что показывает страница приложения (фото), строки лога cluster-render про шейдеры / ошибки / перезапуск (если лог доступен). Это нужно, чтобы следующая сборка могла выключать ленты (самое тяжёлое) или слои по одному.
- Если приборка не гаснет, но **ленты нарисованы неправильно** (рваные края, ступеньки или «прыгающие» полосы, ленты не на месте, цифры шкалы искажены): Hide, фото приборки, написать. Шейдер лент упаковывает координаты узлов по две в одно число (шаг 0,5 px) и рассчитывает на полные 32 бита (`highp`); если GPU приборки считает с меньшей точностью, ленты будут выглядеть именно так.

**4. ГЛАВНАЯ ПРОВЕРКА: родные лампы и сообщения BMW поверх Neskuchno.** Пока Neskuchno показан:
 a) откройте дверь водителя (сообщение «дверь открыта»);
 b) расстегните и застегните ремень водителя (лампа ремня внизу, на (587-626, 663-700) px);
 c) включите и выключите ручной тормоз и дальний свет (если лампа загорается);
 d) переключите P -> D -> P с ногой на тормозе (буква передачи в нижней строке BMW, рядом с COMFORT / SPORT, должна быть видна всегда);
 e) любое другое родное сообщение, которое удобно вызвать;
 f) **всплывающие окна BMW** (новое в 0.3.0): переключите источник музыки, громкость, подогрев руля или что-то ещё, что даёт короткое окно на приборке. Пока окно BMW на экране, весь Neskuchno должен стать прозрачным (видна родная приборка с окном), а через ~1,5 с после него вернуться; в строке состояния на это время `giving way to a BMW pop-up`. Видео. Если окно BMW закрыто Neskuchno: Hide, стоп, видео.
 g) **круиз, знак, полоса** (новое в 0.9.0): нажмите на руле кнопку круиза (ON) и кнопку ассистента полосы. На родной приборке появятся их серые значки. У Neskuchno, если машина шлёт эти данные: свой серый значок круиза (с прочерком или скоростью), значок руля между двумя линиями и знак ограничения, если камера его видит. Фото. Если BMW переключает середину приборки на свой вид ассистентов (полосы, руль, машина впереди), весь Neskuchno должен стать прозрачным, как для всплывающего окна; в журнале строка `BMW assisted driving view (slot 0x111): ...`. Потом нажмите **Log** и пришлите строки `assist DisplayDataServer members: ...` (какие поля есть у этой машины), `assist DisplayDataServer: ...` (сырые значения и что из них понято) и `slot 0x111`: по ним проверяется расшифровка. Если своих значков нет: это не авария, значит машина не шлёт эти данные; пришлите журнал. Зелёный цвет круиза и номер уставки проверяются только в движении (пассажир снимает): число у Neskuchno должно совпадать с родным.
Каждое родное сообщение/лампа должно быть **полностью видно**: не закрыто, не затемнено нашими слоями. Фото каждого.
Если хоть одно закрыто или затемнено: нажать Hide, остановиться, прислать фото. С такими слоями ездить нельзя.

**5. Hide.** Нажмите **Hide**: родная приборка должна вернуться **примерно за 1 с**. Снимите видео. Повторите Show / Hide 3 раза.
Потом Show, затем остановите приложение целиком в mgu Store: слои тоже должны исчезнуть сразу.

**6. Мотор запущен (на улице).** Нажмите Show. Проверьте: стрелка оборотов идёт на холостых (~600-800), без рывков; рычаг P/R/N/D меняет символ передачи
и совпадает с родным окном; температуры охлаждающей жидкости и масла похожи на правду (сравните с родными, если где-то видны). Чуть добавьте
газ в P (не выше ~3000): стрелка следует без заметной задержки (больше 0.3 с - запишите). На холостых подсказки переключения быть не должно.

**7. Режимы.** По очереди включайте режимы движения, какие есть на машине (Comfort, Sport, Eco Pro, Individual, ...).
Для каждого: фото экрана приложения (в строке сигналов `drive mode N`: **запишите пары режим -> N**), смотрите, как Neskuchno меняет вид (около секунды),
и что ничего не закрывает буквы передачи и лампы BMW. Потом на странице приложения нажимайте **картинки тем** по очереди (с 0.9.13; где нажатия до страницы не
доходят, осталась кнопка **Mode**; AUTO, M, ID8 SPORT, ID8, WHITE RING; COMFORT убран 5 декабря 2026, FIVE DIAL 6 декабря, SPORT 7 декабря) и сфотографируйте каждый: яркость, цвет, читаемость на настоящей панели.
**WHITE RING (перерисован 5 декабря 2026)**: фото на холостых в P: топливо в процентах (сравните с родным указателем: проценты считаются от бака 83 л), значение
турбо (BOOST) и дуги ОЖ / масла. Если весь вид пропал или приборка мигнула: Hide, фото, лог (это новый слой `wring`, слоёв теперь 62 из 64).
**ID8 SPORT (перерисован 6 декабря 2026 по картинке владельца)**: его показывают Comfort, Individual и Eco Pro. Фото на холостых в P и при газе в P:
синяя плашка с машиной и шинами (давление, `bar`, температура), D6 и скорость, косой столбик оборотов до 8 с подписью RPM x 1000, шкалы ОЖ (50 / 100 / 160)
и топлива (сравните с родным указателем: доля от бака 83 л). Если вид пропал или приборка мигнула: Hide, фото, лог (новый слой `isrev`, слоёв теперь 64 из 64).
Ночь: включите габариты / выберите в настройках «Day / night -> Always night»: всё должно потемнеть, родные элементы остаться читаемыми.
**M (новое в 0.6.0, перерисован 5 декабря 2026 по картинке ID7 Sport)** выберите его картинкой на странице приложения (или кнопкой Mode) и сфотографируйте отдельно, на холостых и при газе в P: «бумеранги» до 8 с рисками и красной риской оборотов, квадратные цифры передачи, скорости и шкал, угловые дуги ОЖ (слева внизу) и масла (справа внизу) со стрелками, машину сверху с давлением и температурой шин, средний расход и среднюю скорость справа. Если вместо квадратных цифр видны обычные (или цифр нет) - фото и строку версии cluster-render. Если приборка мигнёт или пропадёт - Hide, фото, лог (это новый слой `mgauge`; с 0.9.6 всего 62 слоя из 64).
**Температура шин (новое 5 декабря 2026).** В M под давлением каждой шины - её температура. Сравните с iDrive: Мой автомобиль -> Состояние автомобиля -> Контроль давления в шинах. Если в M прочерки, а iDrive температуры показывает (или наоборот), пришлите лог: строку `tyre temperature: raw` и `temperature unit:`. Шкала (сырое значение минус 40) взята из других приложений и на этой машине не проверена.
**Режим езды и турбо (новое в 0.7.0; 0.9.8: машина присылает режим словом, `COMFORT`, и до 0.9.8 вместо подписи был прочерк, а AUTO не менял вид).** Переключая режимы езды машины, проверьте подпись режима на приборке (COMFORT, INDIVIDUAL, ECO PRO, SPORT, SPORT PLUS) и что Comfort, Individual и Eco Pro показывают вид ID8 SPORT (с 5 декабря 2026; до того M, ещё раньше COMFORT), а Sport и Sport+ показывают M (с 7 декабря 2026, вид SPORT убран). Переведите рычаг в S: к подписи добавится «· S». В WHITE RING (выбрать картинкой на странице) правый круг BOOST: на холостых около 0, при газе в P должен подняться. Если там прочерк, машина давление не отдаёт: пришлите лог (строка `sport display boost`).
**Прогрев (новое в 0.8.0).** Лучше на холодном моторе (первый запуск за день). После запуска и Show под плашкой LIMIT идёт янтарная строка `WARM-UP · OIL TO 83 °C`; через 1,5-2 минуты езды она должна смениться на `WARM-UP · N MIN LEFT`. Сфотографируйте её и запишите, сколько минут она обещала и сколько прошло на самом деле. Когда масло дойдёт до 83 °C, на 8 секунд появится `READY`, и плашка LIMIT пропадёт. На полоске масла маленькая риска на 83 °C. После активной езды встаньте в P, мотор не глушите: строка `TURBO COOL-DOWN · м:сс` считает время, потом на 8 секунд `TURBO COOLED`. В логе найдите строки `engine torque: raw` и `gearbox oil (BasicDataSet)`. Если нет строки `gearbox oil: it moves`, машина температуру коробки не отдаёт и прогрев идёт только по маслу мотора. Найдите и часть `warm-up` в строках `health:`.
**Лог (новое в 0.6.0; с 0.9.8 QR-кодами; с 0.9.9 сначала ключевые строки).** В конце проверки нажмите на странице приложения **Log**. Первый экран: ключевые строки целиком, крупным текстом (плашка поворотов CarPlay, слоты KOMBI, событие cluster-render, снимок состояния, данные DisplayDataServer); сфотографируйте его, этого обычно хватает. Следующие нажатия **Log**: весь лог QR-кодами, по два на экран, самые свежие строки первыми; слева написано, какой это экран из скольких, и видно начало его самых свежих строк. Фотографируйте **весь экран целиком, горизонтально**, чтобы оба кода были в кадре и резкие (7 декабря 2026 на фото попала только левая колонка с текстом, а коды 0.9.8 к тому же уходили верхом под шапку и не читались: исправлено в 0.9.9). Фото пришлите как есть: лог из них читает `tools/read_log_qr.py`. Каждый код - обычный текст, его читает и любой сканер QR. После последнего экрана Log возвращает страницу состояния. Файл лога лежит в папке данных приложения: `neskuchno.log`.

**6а. M и дизайны (новое в 0.4.0; COMFORT убран 5 декабря 2026, SPORT 7 декабря, в Sport и Sport+ теперь M).** M: два зеркальных тахометра-«бумеранга», крупная передача в центре над тонкой линией и скоростью, слева температуры, справа блок BC. Фото. В настройках (Design) по очереди выберите Neon (по умолчанию с 0.6.0) / Bold / Classic / APEX и сфотографируйте каждый: какой лучше читается на настоящей панели. Ничто не должно налезать друг на друга - если налезает, фото.

**6б. Блок BC (новое в 0.3.0).** Внизу по центру три плашки: RANGE (запас хода и средний расход), TYRES (давление четырёх шин в единицах машины), справа NOW PLAYING (название и исполнитель) или TRIP (пробег и время поездки, средняя скорость), когда музыка не играет.
Сравните с родными данными BMW: запас хода и расход - с бортовым компьютером (на миг Hide), давление шин - с экраном iDrive (Мой автомобиль -> Состояние -> Давление в шинах). Включите песню с латинским и с русским названием: оба должны быть читаемы. Фото.
Где данных нет, должен быть прочерк, а не старое число. Запишите, совпадает ли расход (BMW показывает два бортовых компьютера; какой из них мы читаем, неизвестно).

**6в. Кнопка BC (новое в 0.9.4; на этой машине ещё не проверялась).** Пока Neskuchno показан, коротко нажмите BC на конце левого рычага. Ожидается: виджет текущего вида переходит на следующую страницу (с 0.9.12 виджет справа во всех видах: ID8 - карточка в правом шевроне; M - правое крыло; ID8 SPORT - справа от шкалы оборотов; WHITE RING - правый круг), под ним на ~3 с появляются точки страниц. Нажмите столько раз, чтобы пройти все страницы и вернуться к первой; видео.
Подержите BC дольше секунды: Neskuchno не должен листать (долгое нажатие - BMW). Запишите, меняется ли при нажатии что-то у самой BMW (страница бортового компьютера), и не мешает ли это. Если ничего не листается: в логе (кнопка Log) нужны строки `BC stalk ...` (сырые значения рычага) и `BC press ...`; пришлите их. Если строк `BC stalk` нет совсем, машина не отдаёт этот сигнал. Выключить: настройка `BC button`.

**8. Пропадание данных.** Это нельзя вызвать по желанию, поэтому смотрим на естественные случаи:
 a) При работающем Neskuchno выключите зажигание: Neskuchno должен сам исчезнуть (на странице `OFF (fail-safe): the car is switching off`), приборка родная.
    Включите зажигание снова: Neskuchno остаётся выключенным, пока вы не нажмёте Show (так и задумано).
 b) Запуск и остановка мотора при включённом Neskuchno: обороты на секунду могут стать `--` / пустая шкала; **замороженного числа быть не должно**.
 c) Необязательно, только на месте и с помощником, если умеете по SSH: `kill -STOP` процесса приложения при показанных слоях: примерно через 5 с слои сами
    должны плавно исчезнуть («сторож»); потом `kill -CONT` и Hide. Если слои остались: это важная находка, пришлите.

**9. Долгая работа.** 10-15 минут с мотором на холостых (или машина на зарядке): слои не мигают, не пропадают и не возвращаются, приборка не
перезагружается, головное устройство не тормозит. Периодически смотрите на строку состояния. Если есть SSH: одна строка `top` для процесса приложения (CPU и память).

**10. Что прислать.** Версии (шаг 1); фото/видео шагов 3-9; таблицу «режим -> N» (шаг 7); строки лога (если доступен: ищите `NSK1`; важны `hello`,
`vehicle state`, `layer ... shown/waiting/stalled`, `FAIL-SAFE`, `deadman`, `info block`, `now playing (first value)`, `pressure unit`, `BMW pop-up shows`, `assist DisplayDataServer`, `BMW assisted driving view`, `target panel`, `KOMBI slots shown`, `route`); заметки, что отличалось от ожидаемого.

**11. Позже, отдельно (только если шаги 1-10 прошли чисто).** Скорость. Приложение показывает значение сигнала скорости как есть (целые км/ч): крупной цифрой, а в ID8 (левая шкала), WHITE RING (круглый спидометр) ещё и шкалой; в M и ID8 SPORT только цифра. Цифра и шкала должны меняться при езде; если стоят на 0 - Hide и написать (в 0.3.0 скорость дополнительно опрашивается каждые 2 с).
Неизвестно, равно ли оно показанию родного спидометра (родной спидометр показывает чуть больше реальной). Сравните при 50 и при 100 км/ч
(помощник смотрит на экран, водитель на дорогу; на мгновение Hide показывает родной). Расхождение больше 2 км/ч: не полагаться на скорость Neskuchno
и написать. Подсказка переключения и «предсказанный редлайн» только справочные.

**12. Навигация CarPlay (новое в 0.9.7; на этой машине ещё не проверялось).** Своих стрелок Neskuchno не рисует: повороты маршрута CarPlay должна показывать
родная плашка BMW (стрелка, расстояние, улица), поверх наших слоёв. Это и проверяем. Стоя в P: подключите iPhone, запустите в CarPlay маршрут (Apple Maps;
если пользуетесь другим приложением, то и в нём), нажмите **Show**. Фото приборки: видна ли плашка поворотов, где она и не ложится ли на что-то наше. Если её
нет: **Hide** и ещё фото, появилась ли она на родной приборке. Потом, если шаги 1-10 прошли чисто, проедьте короткий маршрут с одним-двумя поворотами
(фото делает пассажир). Из лога пришлите строки `target panel ... guide_disabled` (`1` значит, что cluster-render прячет плашку BMW; `-`, что он об этом
не сообщает) и `KOMBI slots shown` до и после начала маршрута: по ним видно, в каком слоте KOMBI плашка. Свои стрелки из CarPlay приложение не читает.
**7 декабря 2026 (0.9.6 или 0.9.7):** на родной приборке плашка была («↱ 50 m» со значком CarPlay, вверху по центру), поверх Neskuchno её не было.
С 0.9.8 в логе есть строка `CarPlay turn box (slots 0x103 / 0x105 ...)`: она пишется, даже когда приборка сняла плашку с экрана, и есть в строке `health:`
(`turn box ...`). **Вечером 7 декабря (0.9.8)** нужные строки на фото оказались обрезаны до 46 знаков, а коды не прочитать (см. «Лог»). Повторите шаг на 0.9.9:
маршрут в CarPlay, **Hide** (стрелка на родной приборке есть?), **Show**, 10 секунд, **Log** и фото первого экрана, ключевых строк.

**13. Карточка поворота (новое в 0.9.10; с 0.9.15 стрелки на машине показались, 9 декабря 2026, со слов владельца: осталось сверить поворот и расстояние с телефоном и снять Log).** Пока идёт маршрут, виджет приборки сам переходит на следующий поворот: стрелка,
что сделать (`TURN RIGHT`, `ROUNDABOUT · EXIT 2`, `EXIT RIGHT`, `DESTINATION` ...), расстояние так, как его пишет машина, полоска под ним (пустеет за
последний километр) и улица. В M это правое крыло, в ID8 карточка в правом шевроне, в ID8 SPORT справа от шкалы оборотов, в WHITE RING правый круг (с 0.9.12). Повороты Neskuchno узнаёт вопросом
`GuidanceEventList.queryContent` (раз в секунду, только пока идёт маршрут и Neskuchno показан; разрешено владельцем 8 декабря 2026), больше ничего не
спрашивает и ничего не пишет. Стоя в P: маршрут в CarPlay (Apple Maps; Waze машине поворотов не отдаёт, тогда виджет останется как был), **Show**,
10 секунд. Фото приборки: есть ли карточка, совпадают ли поворот и расстояние с телефоном. **BC**: карточка -> страница, что была до неё -> ... ->
снова карточка. Маршрут закончен: виджет возвращается на свою страницу. Сделайте это и с картой CarPlay на приборке, и без неё: без карты родная плашка BMW,
вероятно, встанет поверх панели (фото покажет, не ложится ли она на нашу карточку). Потом **Log** и фото первого экрана: строки `unit lacks` (чего в этой машине нет),
`route flags` (сырые флаги маршрута: CarPlay, BMW и с 0.9.14 `guiding provider`), `route` (увидел ли Neskuchno маршрут и по какому признаку) и `route list`
(что ответила машина, или ошибка). Если карточки нет, эти строки скажут, на каком шаге оборвалось (на 0.9.12 стрелок не было, 8 декабря 2026).
С 0.9.14 маршрут CarPlay узнаётся и по `guiding provider` = `CAR_PLAY`, флаги перечитываются раз в 2 с, а без поворотов 15 с карточка уходит.
На 0.9.12 и 0.9.13 машина отклоняла каждый вопрос: `Enum 'INCLUDE_ALONG_MAIN_ROAD' not found`. С 0.9.15 в `route list` должна появиться строка
`asking without INCLUDE_ALONG_MAIN_ROAD`, а за ней `reply events [...]` (ответ машины) и в строке здоровья `replies` больше нуля.
Если вместо этого новая ошибка `asking failed`, её текст и нужен. Если что-то мигает или приборка
перезагрузилась: **Hide** и написать. Карточку выключает настройка `Navigation: the next turn`.

**14. READY и OFF в тахометре (новое в 0.9.11; на машине не проверялось).** Как у BMW: вместо подписи тахометра (в M `1/min x 1000` у правого
тахометра, в ID8 SPORT `RPM x 1000` над полосой оборотов, в WHITE RING `x1000 r/min` в его табличке, в ID8 под передачей) Neskuchno пишет **READY**, пока
Auto Start/Stop заглушил двигатель, и **OFF** при включённом зажигании без двигателя. (а) Зажигание без двигателя (кнопка Start/Stop без тормоза),
**Show**: фото, есть ли OFF. (б) Двигатель, D, тормоз до остановки, чтобы Auto Start/Stop заглушил двигатель: фото, есть ли READY; отпустить тормоз:
двигатель заводится, READY уходит, подпись тахометра на месте. Потом **Log**: строки `tachometer word` (слово, состояние машины и обороты). Если слова
нет, эти строки скажут, какое состояние и обороты прислала машина.

**15. Выбор темы картинками (новое в 0.9.13; на машине не проверялось).** Страница приложения теперь сетка: AUTO, M, ID8 SPORT, ID8, WHITE RING
(с 0.10.0 и CURVE, сетка 4 на 2; картинка каждой темы) и карточка статуса справа внизу (SHOWING / OFF и прочее, как раньше). (а) Нажмите **Show**, потом пальцем картинку ID8: на
приборке через секунду ID8, на странице синяя рамка на ID8, метка `ON`. Так же остальные темы и AUTO. (б) То же **контроллером iDrive**: покрутить на
картинку, нажать. (в) Фото страницы: резкие ли картинки, нет ли вместо них только названий тем (тогда рендерер не принимает картинки). Если нажатие
ничего не делает, а внизу есть кнопка **Mode**, страница без рендерера: выбирайте кнопкой Mode, рамка покажет выбор. Потом **Log**: строки `look
picked on the page` и в строке здоровья `rss` (память приложения; было 113 MB).

**16. Тема CURVE (новое в 0.10.0; на машине не проверялась).** Новая тема по картинке владельца (изогнутый дисплей BMW): слева шеврон
скорости 0-220, его полоса светится от низа до скорости; крупная скорость с km/h справа от него; в середине «сейчас играет» (плитка обложки, название
янтарным, исполнитель); справа передача (`D`, в S / M `S4` / `M4`), шеврон оборотов 0-8 (красный от предела) и синяя плашка режима движения внизу.
Только вручную: картинка CURVE на странице приложения или кнопка Mode. Это 64-й слой из 64 (`curve`). (а) Стоя в P, **Show**, выбрать CURVE:
фото приборки целиком; не мигает ли, не гаснет ли приборка; читаются ли тонкие цифры шкал и скорость (шрифт как на картинке, Inter Light). (б) Режим движения Sport / Comfort / Eco Pro: надпись в синей плашке меняется.
(в) **BC**: сейчас играет -> поездка -> запас хода -> шины -> снова. (г) Позже, в поездке: скорость цифрой и полоса совпадают с родным спидометром
(фото родного после Hide). Если приборка мигнула или погасла: **Hide** и написать (тогда слой `curve` для этой приборки тяжёлый).

**17. S / M у передачи и Lane Assist (новое в 0.10.1; на машине не проверялось).** (а) В D переключить коробку влево в S, потом лепестком
в M: у передачи в любой теме должно стать `S4` / `M4` (в M и ID8 SPORT буква рядом с цифрой). Если осталось D: фото экрана журнала (Log), строки
`gearbox programme shown` в кодах. (б) Включить Lane Assist (кнопка на руле) и проехать немного с размеченными полосами: появился ли у Neskuchno значок
руля между линиями (серый / зелёный). Если нет: открыть Log и сфотографировать первый экран (ключевые строки): строки `assist DisplayDataServer: lane
keeping ...` покажут, что машина присылает.

**18. CURVE крупнее и новый виджет шин (новое в 0.11.0, сделано как 0.10.2; на машине не проверялось).** (а) CURVE: фото приборки целиком; видны ли верхние углы
шевронов (справа под козырьком остаётся 5 px), не заходит ли низ на нижнюю полосу BMW. (б) Шины в каждой теме (M слева; ID8 SPORT на плашке;
ID8, WHITE RING и CURVE: кнопка BC до страницы шин): фото; читаются ли давления и температуры, видны ли четыре колеса.

**19. LENS (новое в 0.11.0; на машине не проверялось).** На странице приложения выбрать LENS (стоя в P, потом в D). (а) Фото приборки целиком:
весь ли контур виден (верх под козырьком, низ над полосой BMW), не мигнула ли приборка (LENS рисуется в слоях `shift` и `isport`, нового слоя нет).
(б) Подсветка стекла слева идёт от 0 до скорости и совпадает с родным спидометром (фото после Hide), справа до оборотов; красный конец у предела.
(в) Строка под приборами: запас хода и ОЖ с полосами, справа шины; кнопка BC: сейчас играет, поездка. Если приборка мигнула или погасла: **Hide** и написать.

**20. AMBER (новое в 0.12.0; на машине не проверялось).** На странице приложения выбрать AMBER (стоя в P, потом в D). (а) Фото приборки
целиком: виден ли весь контур с тёмной рамкой по бокам (верх под козырьком, низ над полосой BMW), не мигнула ли приборка (AMBER рисуется в
слоях LENS `shift` и `isport`, нового слоя нет). (б) Стекло горит янтарём у значения скорости и оборотов, луч внутрь; значение сверить с
родным спидометром (фото после Hide). (в) Читаются ли мелкие риски и цифры 0, 1/2, 1 у полосы топлива. (г) Переключить LENS -> AMBER и
обратно: переход плавный. Если приборка мигнула или погасла: **Hide** и написать.

**21. AMBER и LENS 1:1 по картинкам (новое в 0.12.1; на машине не проверялось).** AMBER и LENS, каждая в P и в D. (а) Фото приборки
целиком: контур стекла, у AMBER тёмная рамка, выемка сверху как на картинке; не срезаны ли они козырьком и краями экрана. (б) Строка под циферблатами (запас хода,
топливо, ОЖ) и виджет справа (шины, музыка, поездка: кнопка BC) читаются и не залезают на полосу BMW внизу. (в) Скорость и обороты по
шкалам совпадают с заводскими. (г) Новый шрифт (Montserrat у LENS, широкий у скорости и режима AMBER) читается, буквы не рваные. (д) Линии
ровные: углы внизу плавные, у выемки сверху нет ступеньки, край подсветки без зубцов (фото вблизи); подсветка LENS тонким свечением вдоль линии, шире к скорости, а не ровной серой полосой. Если
приборка мигнула или погасла: **Hide** и написать.

**22. Виджет LENS и AMBER в правом круге (новое в 0.12.2; 10 декабря на машине показался LENS: поворот сверху и поездка справа вместе; осталось: шины и музыка в круге, BC во время маршрута, AMBER).** LENS, потом AMBER, в D. (а) Фото: виджет над передачей в правом круге (шины с температурами под давлением, музыка, поездка; кнопка BC листает), читается, не задевает цифры оборотов и передачу. (б) С маршрутом в CarPlay: поворот, стрелка, расстояние, полоска и улица в середине над дорогой, как раньше; нажать BC несколько раз: виджет листается, навигация стоит на месте. Если приборка мигнула или погасла: **Hide** и написать.

**23. ID8 и CURVE шире, AMBER как LENS (новое в 0.13.0).** В D. (а) ID8: фото; шевроны у самых краёв панели, цифры внутри шевронов, каждая на высоте своей риски, у вершины не налезают друг на друга, крайние (0 и 280, 0 и 7) внутри стекла, верх правого шеврона не под капотом, читаются, ничего не срезано сверху и снизу (капот, скошенные углы), правая цифра 3 у вершины не под лампами AUTO H / PARK; карточка справа и полосы COOLANT / OIL слева целиком. (б) CURVE: фото; шевроны ближе к краям, их верхние наружные углы видны целиком (особенно справа, под капотом), скорость и передача рядом с шевронами. (в) AMBER: фото рядом с LENS; формы, шкалы и места те же, только свет янтарный. Если приборка мигнула или погасла: **Hide** и написать.

**24. ID8 SPORT: виджет в плашке, мощность и момент (новое в 0.14.0).** В D, ID8 SPORT. (а) Фото: поездка в синей плашке слева (там, где были шины), строки целиком, не под красной полосой, точки страниц под ними; справа от шкалы оборотов POWER · hp и TORQUE · Nm с числами и полосками; справа у шкалы топлива запас хода в км, такой же, как у BMW внизу. (б) Нажимать BC: поездка, запас хода, музыка, шины (машина с колёсами, давлениями и температурами только на этой странице), снова поездка; фото страницы шин. (в) Где безопасно, разгон: момент и мощность растут, полоски заполняются; на холостых числа малые; при торможении двигателем 0. Если вместо чисел всё время прочерки: машина не шлёт момент, написать. Если приборка мигнула или погасла: **Hide** и написать.

**25. HORIZON (новое в 0.15.0).** На странице приложения выбрать HORIZON (картинка внизу справа, перед карточкой статуса). (а) Стоя в D, фото: тёмно-синее небо над изогнутой линией горизонта, под ней цифры 1-7 в обе стороны от середины, RPM x 1000 под серединой; скорость крупно над серединой, KM/H над ней, справа передача (D и номер поменьше), под ней режим синим; справа виджет (музыка), внизу слева COOLANT и OIL, справа POWER и TORQUE с полосками. Всё ли видно, ничего не под капюшоном, ничего в полосе BMW внизу. (б) Обороты: на холостых свет у середины линии узкий, при разгоне расходится в стороны; где безопасно, ближе к красной зоне свет краснеет. На холодном масле красные концы и красные цифры начинаются раньше. (в) Двигатель заглушён Auto Start/Stop: READY под серединой, свет погас. (г) Во время маршрута CarPlay: карточка слева (что делать, стрелка, расстояние, улица, полоска), виджет справа остаётся на своей странице; нажать BC: музыка, поездка, шины, снова музыка. (д) Знак ограничения и круиз-контроль слева от скорости. Если приборка мигнула или погасла: **Hide** и написать.

## Условия остановки (STOP)
Остановиться, нажать Hide, не ездить с Neskuchno, прислать фото, если:
- хоть одна родная лампа или сообщение закрыты или затемнены нашими слоями;
- Hide не вернул родную приборку за ~2 с;
- приборка моргает, гаснет, перезагружается или показывает мусор после Show;
- головное устройство зависает или перезагружается;
- слои остались после остановки приложения или выключения зажигания;
- на странице написано OFF, а слои на приборке есть;
- показанные числа замёрзли, когда сигнал пропал, или не соответствуют родным;
- скорость отличается от родного спидометра больше чем на 2 км/ч.
Если Hide не помогает: остановить приложение в mgu Store; если и это не помогает: перезапустить службу cluster-render или головное устройство.
Приложение ничего не пишет в машину, поэтому удаление приложения возвращает всё как было.

---

# Part 2. English

Almost nothing here is verified on the car. Version 0.2.0 was started on the car once: **it blanked the whole cluster about 1.5 s after its layers appeared**.
Version 0.2.1 (a much lighter ribbon shader) ran once, parked, for about 18 s on Dec 1 2026 **without blanking the cluster**. Version 0.3.0 (this one) **has not been run on the
car**: no windows in the background, the right-hand ribbon is a speedometer, an info block at the bottom (range, tyres, now playing / trip), and the layers turn see-through
while a BMW pop-up shows. This plan is its first run. Everything called "verified" was verified on the bench only
(a mock cluster-render and a software WebGL renderer). Do it **parked**: P, parking brake on, in fresh air (steps 6 to 9 have the engine running), ideally with a
second person for photos. Do not drive during this plan.

**If anything looks wrong: press Hide. If the cluster is not back to factory within a second or two, stop (see "STOP conditions" below).**

## What to capture
A photo of the app page (it shows the status line and the signal line) at each step that says "photo". A short video for steps 5 and 7. Keep notes:
step number and what you saw.

## Steps

**1. Versions (5 minutes).** In mgu Store open cluster-render and mgu-deploy and photograph the version numbers. You need **cluster-render 0.8.18 or
newer**: older ones dropped app layers about 10 s after they appeared and showed them again about 30 s later. If it is older, update first.

**2. Install.** In mgu Store add the source with this repository and install **Neskuchno** (the Store builds it on the car). If the build fails,
photograph the error and stop. Open the app: it must say **OFF**, "BMW's own cluster is showing", and the cluster is factory. After a
head-unit reboot the app must also be OFF (it draws nothing by itself).

**3. First Show (ignition on, engine off).** Wait about 10 s until the signal line says `state N` (not `not seen`). Press **Show**. Expected: Neskuchno
appears on the cluster within 1-2 s with a short start-up animation, and the page says SHOWING. Photograph the page and the cluster. If Show is refused
("car not ready" / "has not reported its vehicle state"), note the `state` value and retry after 10 s. Note the `cluster-render hello` line from the
log if you can reach the log (the photo of the page is enough otherwise).
**At this step version 0.2.0 blanked the whole cluster about 1.5 s after its layers appeared. 0.2.1 (the same ribbons, about one seventh of the loop load) did not blank it in 18 s. 0.3.0 adds the info block (a small plates layer and 11 text layers the service draws itself) and lights the right-hand ribbon (the same shader as the left).** The status line on the app page must not say `no info block`; if it says `no info block (no text layers)`, this cluster-render cannot draw text: note it. Watch the first seconds after Show and every mode change (about 1 s): stutter, flicker, the cluster going dark.
- If the cluster **goes dark or restarts**: press Hide and do not repeat Show in a row. Write down: how many seconds after Show, whether it came back by itself or only after Hide, which mode it was, what the app page says (photo), and any cluster-render log lines about shaders, errors or a restart (if you can reach the log). That is what the next build needs to switch the ribbons (the heaviest piece) or the layers off one at a time.
- If the cluster does not go dark but **the ribbons are drawn wrongly** (ragged edges, steps or jumping stripes, ribbons in the wrong place, distorted scale numerals): press Hide, take a photo of the cluster and report. The ribbon shader packs two knot coordinates into one float (0.5 px steps) and assumes full 32-bit `highp`; a GPU that cannot compute at that precision would draw exactly this.

**4. THE MAIN CHECK: BMW's own telltales and messages above Neskuchno.** While Neskuchno is showing:
 a) open the driver's door (the "door open" message);
 b) unbuckle and buckle the driver's belt (the belt light is in the bottom strip, at about 587-626 x 663-700 px);
 c) apply and release the parking brake, and switch the high beam on and off if its telltale lights;
 d) shift P -> D -> P with the foot on the brake (the gear letter in BMW's bottom strip, next to COMFORT / SPORT, must always be visible);
 e) any other factory message you can safely provoke;
 f) **BMW's pop-ups** (new in 0.3.0): change the media source or the volume, switch the steering-wheel heating, anything that gives a short pop-up on the cluster. While BMW's pop-up shows, all of Neskuchno must turn see-through (BMW's cluster with its pop-up shows) and come back about 1.5 s after it; the status line says `giving way to a BMW pop-up` meanwhile. Video. If a BMW pop-up is covered by Neskuchno: Hide, stop, send the video.
 g) **cruise control, the sign, lane keeping** (new in 0.9.0): press the cruise control button (ON) and the lane keeping button on the steering wheel. BMW's cluster shows their grey symbols. Neskuchno, if the car sends that data, shows its own grey cruise control symbol (with a dash or a set speed), a steering wheel between two lane lines, and the speed limit sign if the camera sees one. Photo. If BMW switches the middle of the cluster to its assisted driving view (lanes, the steering wheel, the car ahead), all of Neskuchno must turn see-through, as for a pop-up; the log says `BMW assisted driving view (slot 0x111): ...`. Then press **Log** and send the `assist DisplayDataServer members: ...` line (which fields this car has), the `assist DisplayDataServer: ...` lines (the raw values and what was read from them) and the `slot 0x111` lines: they check the decoding. No marks of Neskuchno's own is not a failure: the car does not send that data; send the log. The green colour and the set speed's number can only be checked while driving (a passenger films): Neskuchno's number must equal BMW's.
Every factory message or lamp must be **fully visible**: not covered and not dimmed by our layers. Photograph each. If even one is covered or dimmed:
press Hide, stop, send the photos. Do not drive with Neskuchno in that state.

**5. Hide.** Press **Hide**: the factory cluster must be back **in about 1 s**. Record a video. Repeat Show / Hide three times. Then Show, and stop
the whole app from mgu Store: the layers must go at once as well.

**6. Engine on (outdoors).** Press Show. Check: the rpm needle follows idle (about 600-800) without jumps; the selector changes the gear symbol
(P / R / N / D) and agrees with BMW's own window; the coolant and oil temperatures look right (compare with BMW's own readout where you can see one).
Touch the throttle in P (not above about 3000): the needle follows with no obvious lag (note anything over 0.3 s). No shift cue at idle.

**7. Modes.** Select each drive mode the car has (Comfort, Sport, Eco Pro, Individual, ...) in turn. For each: a photo of the page (the signal line
shows `drive mode N`: **record the pairs mode -> N**), watch the transition (about a second), and check that nothing covers BMW's gear letter or lamps.
Then tap each **look's picture** on the app page in turn (since 0.9.13; where taps do not reach the page, the **Mode** button is still there; AUTO, M, ID8 SPORT, ID8, WHITE RING; COMFORT was taken out on Dec 5 2026, FIVE DIAL on Dec 6, SPORT on Dec 7) and
photograph each: brightness, colour, legibility on the real panel.
**WHITE RING (redrawn Dec 5 2026)**: a photo at idle in P: fuel in percent (compare with BMW's own gauge: the share assumes an 83 l tank), the boost value
and the coolant / oil arcs. If the look vanishes or the cluster flickers: Hide, a photo, the log (it is a new layer, `wring`; 62 layers of the 64 now). **ID8 SPORT (redrawn Dec 6 2026 after the owner's picture)**: the car's Comfort, Individual and Eco Pro show it. A photo at idle in P and with a little throttle in P: the blue plate with the car and its tyres (pressure, `bar`, temperature), D6 and the speed, the leaning rev bar to 8 with RPM x 1000, the coolant (50 / 100 / 160) and fuel gauges (compare with BMW's own gauge: the share assumes an 83 l tank). If the look vanishes or the cluster flickers: Hide, a photo, the log (a new layer, `isrev`; 64 layers of the 64 now).
Night: switch the lights on / set "Day / night -> Always night" in the settings:
everything dims, BMW's own elements stay readable.
**M (new in 0.6.0, redrawn Dec 5 2026 after the ID7 Sport picture)**: pick it by its picture on the app page (or with Mode) and photograph it on its own, at idle and with a little throttle in P: the boomerangs to 8 with their ticks and the red rpm bar, the squared numerals of the gear, the speed and the scales, the corner arcs of the coolant (bottom left) and the oil (bottom right) with their needles, the car from above with the tyres' pressures and temperatures, the averages on the right. If plain numerals show instead of the squared ones (or none at all): a photo and the cluster-render version line. If the cluster flickers or goes: Hide, a photo, the log (it is a new layer, `mgauge`; 62 layers of the 64 since 0.9.6).
**Tyre temperatures (new Dec 5 2026).** In M each tyre's temperature is under its pressure. Compare with iDrive: My Vehicle -> Vehicle status -> Tyre Pressure Monitor. If M shows dashes while iDrive shows temperatures (or the other way round), send the log: the lines `tyre temperature: raw` and `temperature unit:`. The scaling (raw minus 40) comes from other apps and is not confirmed on this car.
**Drive mode and boost (new in 0.7.0; 0.9.8: the car sends the mode as a word, `COMFORT`, and before 0.9.8 the label was a dash and AUTO did not change the look).** Going through the car's drive modes, check the label on the cluster (COMFORT, INDIVIDUAL, ECO PRO, SPORT, SPORT PLUS), and that Comfort, Individual and Eco Pro show the ID8 SPORT look (since Dec 5 2026; M before, COMFORT before that), Sport and Sport+ M (since Dec 7 2026, when the SPORT look was taken out). Move the lever to S: the label adds `· S`. In WHITE RING (pick it by its picture on the page) the BOOST dial on the right: about 0 at idle, it should rise with throttle in P. A dash there means the car does not send it: send the log (the line `sport display boost`).
**Warm-up (new in 0.8.0).** Best on a cold engine (the first start of the day). After the start and Show, an amber line under the LIMIT chip says `WARM-UP · OIL TO 83 °C`; after 1.5-2 minutes of driving it should change to `WARM-UP · N MIN LEFT`. Photograph it and note how many minutes it promised and how long it really took. When the oil reaches 83 °C, `READY` shows for 8 s and the LIMIT chip goes. The oil bar has a small tick at 83 °C. After a hard drive stop in P with the engine running: `TURBO COOL-DOWN · m:ss` counts down, then `TURBO COOLED` for 8 s. In the log look for the lines `engine torque: raw` and `gearbox oil (BasicDataSet)`. Without a line `gearbox oil: it moves` the car does not send the gearbox oil, and the warm-up goes by the engine oil only. Also look for the `warm-up` part of the `health:` lines.
**Log (new in 0.6.0; as QR codes since 0.9.8; the key lines first since 0.9.9).** At the end press **Log** on the app page. The first screen: the key lines in full, in large text (CarPlay's turn box, the KOMBI's slots, cluster-render's target event, the snapshot, the DisplayDataServer data); photograph it, that is usually enough. The next presses of **Log**: the whole log as QR codes, two a screen, newest lines first; on the left which screen of how many and the start of its newest lines. Photograph **the whole screen, landscape**, both codes whole and sharp in the frame (on Dec 7 2026 only the left column's text was in the photos, and 0.9.8's codes went under the header at their top and could not be read: fixed in 0.9.9). Send the photos as they are: `tools/read_log_qr.py` reads the log out of them. Each code is plain text, so any QR scanner reads it too. After the last screen Log goes back to the status page. The file is `neskuchno.log` in the app's data folder.

**6a. M and the designs (new in 0.4.0; COMFORT was taken out on Dec 5 2026, SPORT on Dec 7: the car's Sport and Sport+ show M).** M: two mirrored boomerang rev counters, the gear big in the middle over a hairline and the speed, the temperatures on the left, the info block on the right. A photo. In the settings (Design) pick Neon (the default since 0.6.0) / Bold / Classic / APEX in turn and photograph each: which reads best on the real panel. Nothing may sit on anything else - if something does, photo.

**6b. The info block (new in 0.3.0).** Three plates at the bottom centre: RANGE (range and average consumption), TYRES (the four pressures in the car's unit), and on the right NOW PLAYING (title and artist) or, when nothing plays, TRIP (distance and time of the trip, average speed).
Compare with BMW's own: range and consumption with the on-board computer (a moment of Hide), the tyres with iDrive (My Vehicle -> Vehicle status -> Tyre Pressure Monitor). Play a song with a Latin and one with a Russian title: both must be readable. Photo.
Where there is no data there must be a dash, not an old number. Note whether the consumption matches (BMW has two trip computers; which one we read is not known).

**6c. The BC button (new in 0.9.4; not yet tried on this car).** While Neskuchno shows, press BC at the end of the left stalk briefly. Expected: the shown look's widget turns to its next page (since 0.9.12 the widget is on the right in every look: ID8 the card in the right chevron; M the right wing; ID8 SPORT right of the rev bar; WHITE RING the right dial), with page dots under it for about 3 s. Press until every page has shown and the first is back; video.
Hold BC longer than a second: Neskuchno must not turn a page (a long press is BMW's). Note whether BMW's own display changes with a press (its trip computer page) and whether that is in the way. If nothing turns: the log (Log button) should have `BC stalk ...` lines (the stalk's raw values) and `BC press ...` lines; send them. No `BC stalk` line at all means the car does not send this signal. To turn it off: the `BC button` setting.

**8. Data loss.** This cannot be provoked at will, so look at the natural cases:
 a) With Neskuchno showing, switch the ignition off: Neskuchno must remove itself (the page says `OFF (fail-safe): the car is switching off`) and the
    cluster is factory. Switch the ignition on again: Neskuchno stays off until you press Show (intended).
 b) Engine start and stop with Neskuchno showing: the rpm may be `--` / an empty dial for a second; **a frozen number must never stay**.
 c) Optional, parked and with a helper, only if you know how to over SSH: `kill -STOP` the app's process while layers are shown: about 5 s later the
    layers should fade out by themselves (the "deadman"); then `kill -CONT` and Hide. If the layers stay up, that is an important finding: send it.

**9. Long run.** 10-15 minutes with the engine idling (or the car on a charger): the layers do not flicker, vanish or come back, the cluster does not
restart, the head unit does not slow down. Glance at the status line now and then. If you have SSH: one `top` line for the app's process (CPU and memory).

**10. What to send.** The versions (step 1); photos / video of steps 3-9; the table mode -> N (step 7); the log lines if you can reach the log (look for
`NSK1`; the important ones are `hello`, `vehicle state`, `layer ... shown/waiting/stalled`, `FAIL-SAFE`, `deadman`, `info block`, `now playing (first value)`,
`pressure unit`, `BMW pop-up shows`, `assist DisplayDataServer`, `BMW assisted driving view`, `target panel`, `KOMBI slots shown`, `route`); notes on anything that differed from what is written here.

**11. Later and separately (only if steps 1-10 were clean).** Speed. The app shows the speed signal as it is (whole km/h): the big numeral, and in ID8 (the left scale), WHITE RING (the round speedometer) a scale too; M and ID8 SPORT show the numeral only. Both must move while driving; if they stay at 0, Hide and report it (0.3.0 also reads the speed every 2 s). It is not known whether
that equals BMW's own speedometer reading (BMW's own speedometer reads a little above true speed). Compare at 50 and at 100 km/h (a passenger watches
the screen, the driver watches the road; a moment of Hide shows the factory one). More than 2 km/h apart: do not rely on Neskuchno's speed, and report it.
The shift cue and the predicted redline are advisory only.

**12. CarPlay navigation (new in 0.9.7; not yet tried on this car).** Neskuchno draws no arrows of its own: a CarPlay route's turns should show in BMW's own
turn box (arrow, distance, street) above our layers. That is what to check. In P: connect the iPhone, start a route in CarPlay (Apple Maps; if you use another
app, that one too), press **Show**. A photo of the cluster: does the turn box show, where, and does it sit on anything of ours. If it does not show: **Hide**
and another photo, does it show on the factory cluster. Then, if steps 1-10 were clean, drive a short route with one or two turns (a passenger takes the
photos). From the log send the lines `target panel ... guide_disabled` (`1` means cluster-render holds BMW's turn box back; `-`, that it does not say) and
`KOMBI slots shown` from before and after the route started: they show which KOMBI slot the turn box takes. The app reads no turns from CarPlay itself.
**Dec 7 2026 (0.9.6 or 0.9.7):** the factory cluster showed the turn box ("↱ 50 m" with the CarPlay mark, at the top centre); over Neskuchno it did not show.
Since 0.9.8 the log has `CarPlay turn box (slots 0x103 / 0x105 ...)`: written even when the cluster took the box off screen, and in the `health:` line
(`turn box ...`). **On the evening of Dec 7 (0.9.8)** the lines needed were cut at 46 characters in the photos and the codes could not be read (see "Log").
Repeat the step on 0.9.9: a CarPlay route, **Hide** (is the arrow on the factory cluster?), **Show**, 10 seconds, **Log** and a photo of the first screen, the key lines.

**13. The route card (new in 0.9.10; with 0.9.15 the arrows showed on the car, Dec 9 2026, the owner's word: left to check are the turn and the distance against the phone, and the Log).** While a route runs, the look's widget turns by itself to the next turn: the arrow, what
to do (`TURN RIGHT`, `ROUNDABOUT · EXIT 2`, `EXIT RIGHT`, `DESTINATION` ...), the distance as the car writes it, a bar under it (it empties over the last
kilometre) and the street. In M that is the right wing, in ID8 the card in the right chevron, in ID8 SPORT right of the rev bar, in WHITE RING the right dial (since 0.9.12). Neskuchno learns the
turns by asking `GuidanceEventList.queryContent` (once a second, only while a route runs and Neskuchno shows; allowed by the owner on Dec 8 2026), asks
nothing else and writes nothing. In P: a CarPlay route (Apple Maps; Waze gives the car no turns, then the widget stays as it was), **Show**, 10 seconds.
A photo of the cluster: is the card there, do the turn and the distance match the phone. **BC**: the card -> the page shown before it -> ... -> the card
again. The route over: the widget goes back to its page. Do this with CarPlay's map on the cluster and without it: without the map BMW's own turn box will
probably show over the panel (the photo shows whether it sits on our card). Then **Log** and a photo of the first screen: the lines `unit lacks` (what this car
has not got), `route flags` (the route flags raw: CarPlay's, BMW's and since 0.9.14 `guiding provider`), `route` (whether Neskuchno saw the route and by
what) and `route list` (what the car answered, or an error). If there is no card, those lines say which link broke (0.9.12 drew no arrows, Dec 8 2026).
Since 0.9.14 a CarPlay route is also found by `guiding provider` = `CAR_PLAY`, the flags are re-read every 2 s, and 15 s without a turn the card goes.
On 0.9.12 and 0.9.13 the car refused every question: `Enum 'INCLUDE_ALONG_MAIN_ROAD' not found`. From 0.9.15 `route list` should show
`asking without INCLUDE_ALONG_MAIN_ROAD`, then `reply events [...]` (the car's answer), and the health line's `replies` above zero.
If a new `asking failed` error shows instead, its text is what is needed. If anything flickers or the
cluster restarts: **Hide** and report it. The setting `Navigation: the next turn` turns the card off.

**14. READY and OFF in the tachometer (new in 0.9.11; not yet tried on the car).** As BMW's own cluster: in place of the rev counter's unit (M:
`1/min x 1000` at the right rev counter; ID8 SPORT: `RPM x 1000` over the rev bar; WHITE RING: `x1000 r/min` in its plate; ID8: under the gear) Neskuchno
writes **READY** while Auto Start/Stop has the engine stopped, and **OFF** with the ignition on and the engine off. (a) Ignition on without the engine (the
Start/Stop button without the brake), **Show**: a photo, is OFF there. (b) The engine on, D, brake to a stop until Auto Start/Stop stops the engine: a photo,
is READY there; let the brake go: the engine starts, READY goes, the unit is back. Then **Log**: the lines `tachometer word` (the word, the car's state and
the rpm). If there is no word, those lines say what state and rpm the car sent.

**15. Picking a look by its picture (new in 0.9.13; not yet tried on the car).** The app page is now a grid: AUTO, M, ID8 SPORT, ID8, WHITE RING (since 0.10.0 CURVE too, four by two; a
picture of each look) and the status card bottom right (SHOWING / OFF and the rest, as before). (a) Press **Show**, then tap ID8's picture: ID8 on the
cluster about a second later, a blue frame on ID8 on the page, the `ON` mark. The same with the other looks and AUTO. (b) The same with the **iDrive
controller**: turn onto a picture, press. (c) A photo of the page: are the pictures sharp, or are there only the looks' names (then the renderer takes no
pictures). If a tap does nothing and the bar has a **Mode** button, the page has no renderer: pick with Mode, the frame shows the choice. Then **Log**: the
lines `look picked on the page`, and `rss` in the health line (the app's memory; 113 MB before).

**16. The CURVE look (new in 0.10.0; not yet tried on the car).** A new look after the owner's picture (BMW's curved display): the speed chevron 0-220 on
the left, its band lit from the foot to the speed; the speed big with km/h right of it; now playing in the middle (a cover tile, the title in amber, the
artist); on the right the gear (`D`; in S / M `S4` / `M4`), the rpm chevron 0-8 (red from the limit) and the drive mode in a blue box at its foot. By hand
only: CURVE's picture on the app page or the Mode button. It is the 64th layer of 64 (`curve`). (a) In P, **Show**, pick CURVE: a photo of the whole
cluster; does anything flicker, does the cluster go dark; can the thin numerals and the speed be read (the picture's type, Inter Light). (b) The drive modes Sport / Comfort / Eco Pro: the name in the blue box changes. (c) **BC**: now
playing -> trip -> range -> tyres -> back. (d) Later, driving: the speed's number and its band match the factory speedometer (a photo of it after Hide).
If the cluster flickers or goes dark: **Hide** and report it (then the `curve` layer is too heavy for this cluster).

**17. S / M by the gear and the lane assistant (new in 0.10.1; not yet tried on the car).** (a) In D, move the selector left to S, then pull a paddle
for M: by the gear every look should say `S4` / `M4` (in M and ID8 SPORT the letter beside the number). If it stays D: a photo of the Log view, the
`gearbox programme shown` lines in the codes. (b) Switch the lane assistant on (the button on the steering wheel) and drive a little where the lanes are
marked: does Neskuchno show its steering wheel between two lines (grey / green)? If not: open Log and photograph its first screen (the key lines): the
`assist DisplayDataServer: lane keeping ...` lines show what the car sends.

**18. CURVE larger and the new tyre widget (new in 0.11.0, made as 0.10.2; not yet tried on the car).** (a) CURVE: a photo of the whole cluster; are the
chevrons' top corners seen (5 px stay under the hood on the right), does the bottom stay off BMW's bottom strip. (b) The tyres in every look
(M on the left; ID8 SPORT on the plate; ID8, WHITE RING and CURVE: BC to the tyres' page): a photo; can the pressures and the temperatures be
read, are the four wheels seen.

**19. LENS (new in 0.11.0; not yet tried on the car).** Choose LENS on the app page (parked in P, then in D). (a) A photo of the whole
cluster: is the whole outline seen (its top under the hood, its foot over BMW's strip), did the cluster flicker (LENS draws in the `shift` and
`isport` layers, no new layer). (b) The glass on the left lit from 0 to the speed, against the factory speedometer (a photo after Hide); on
the right to the rpm; the red end at the limit. (c) The row under the dials: the range and the coolant over their bars, the tyres on the
right; BC: now playing, the trip. If the cluster flickers or goes dark: **Hide** and report.

**20. AMBER (new in 0.12.0; not yet tried on the car).** Choose AMBER on the app page (parked in P, then in D). (a) A photo of the whole
cluster: is the whole outline with its dark bezel on the sides seen (its top under the hood, its foot over BMW's strip), did the cluster
flicker (AMBER draws in LENS's `shift` and `isport` layers, no new layer). (b) The glass lit amber at the speed and at the rpm, the beam
inwards; the speed against the factory speedometer (a photo after Hide). (c) Do the fine ticks and the fuel bar's 0, 1/2 and 1 read.
(d) Switch LENS -> AMBER and back: a smooth change. If the cluster flickers or goes dark: **Hide** and report.

**21. AMBER and LENS 1:1 after their pictures (new in 0.12.1; not yet tried on the car).** AMBER and LENS, each in P and in D. (a) A
photo of the whole cluster: the glass's outline, AMBER's dark bezel, the notch at the top as in the picture; are they cut by the hood or the
screen's edges. (b) Are the
row under the dials (range, fuel, coolant) and the widget on the right (tyres, media, trip: the BC button) readable and clear of BMW's strip
at the bottom. (c) Do the speed and the rpm on the scales match the factory ones. (d) Does the new type (LENS's Montserrat, AMBER's wide
speed and drive mode) read well, its letters clean. (e) Are the lines smooth: the bottom corners round, no step at the notch on top, the
lit edge without teeth (a close photo); LENS's lit glass a thin glow along the line, wider toward the speed, not an even grey band. If the cluster flickers or goes dark: **Hide** and report.

**22. LENS's and AMBER's widget in the right dial (new in 0.12.2; LENS shown on the car Dec 10 2026: the turn over the road and the trip on the right together; still to see: the tyres and now playing in the dial, BC during a route, AMBER).** LENS, then AMBER, in D. (a) A photo: the widget over the gear in the right dial (the tyres with each temperature under its pressure, now playing, the trip; BC turns them), readable, clear of the rpm's numerals and the gear. (b) With a CarPlay route: the turn, the arrow, the distance, the bar and the street in the middle over the road, as before; press BC a few times: the widget turns, the route card stays in its place. If the cluster flickers or goes dark: **Hide** and report.

**23. ID8 and CURVE wider, AMBER as LENS (new in 0.13.0).** In D. (a) ID8: a photo; the chevrons at the panel's very edges, the numerals inside them, each level with its tick, not running into each other at the vertex, the end ones (0 and 280, 0 and 7) inside the glass, the right chevron's top not under the hood, readable, nothing cut at the top or the bottom (the hood, the slanted corners), the right 3 at the vertex not under the AUTO H / PARK lamps; the card on the right and the COOLANT / OIL rows on the left whole. (b) CURVE: a photo; the chevrons nearer the edges, their outer top corners whole (the right one under the hood above all), the speed and the gear beside the chevrons. (c) AMBER: a photo beside LENS; the same shapes, scales and places, only the light amber. If the cluster flickers or goes dark: **Hide** and report.

**24. ID8 SPORT: the widget in the plate, the power and the torque (new in 0.14.0).** In D, ID8 SPORT. (a) A photo: the trip in the blue plate on the left (where the tyres were), its lines whole, not under the red stripe, the page dots under them; right of the rev bar POWER · hp and TORQUE · Nm with their numbers and bars; right of the fuel gauge the range in km, the same as BMW's at the bottom. (b) Press BC: the trip, the range, now playing, the tyres (the car with its wheels, pressures and temperatures only on this page), the trip again; a photo of the tyres page. (c) Where safe, speed up: the torque and the power rise, the bars fill; at idle small numbers; with the engine braking 0. If the numbers stay dashes: the car does not send the torque, report it. If the cluster flickers or goes dark: **Hide** and report.

**25. HORIZON (new in 0.15.0).** On the app page choose HORIZON (the picture at the bottom right, before the status card). (a) Standing in D, a photo: the dark blue sky over the curved horizon, under it the numerals 1-7 either side of the middle, RPM x 1000 under the middle; the speed big over the middle, KM/H over it, the gear right of it (D and a smaller number), the drive mode in blue under it; the widget on the right (now playing), at the bottom COOLANT and OIL on the left, POWER and TORQUE on the right with their bars. Is everything readable, nothing under the hood, nothing in BMW's strip at the bottom? (b) The rpm: at idle the light at the line's middle is narrow, speeding up it spreads out; where safe, near the red it turns red. With the oil cold the red ends and the red numerals start earlier. (c) The engine stopped by Auto Start/Stop: READY under the middle, the light out. (d) During a CarPlay route: the card on the left (what to do, the arrow, the distance, the street, the bar), the widget on the right keeps its page; press BC: now playing, the trip, the tyres, now playing again. (e) The speed limit sign and the cruise control left of the speed. If the cluster flickers or goes dark: **Hide** and report.

## STOP conditions
Stop, press Hide, do not drive with Neskuchno, send photos, if:
- any factory lamp or message is covered or dimmed by our layers;
- Hide does not bring back the factory cluster within about 2 s;
- the cluster flickers, blanks, restarts or shows garbage after Show;
- the head unit freezes or restarts;
- layers stay after the app is stopped or the ignition is switched off;
- the page says OFF but layers are on the cluster;
- numbers stay frozen after a signal is lost, or do not match BMW's own;
- the speed differs from BMW's own speedometer by more than 2 km/h.
If Hide does not help: stop the app in mgu Store; if that does not help either: restart the cluster-render service or the head unit.
The app writes nothing to the car, so uninstalling it puts everything back as it was.
