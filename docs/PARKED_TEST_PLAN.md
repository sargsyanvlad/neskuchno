# Neskuchno - parked test plan / План проверки на стоящей машине

Part 1 is Russian (for the owner), part 2 is English. Both have the same steps and the same numbers.
Nothing in this project has ever run on the car: this plan is the first run. Do it **parked**, the car in P with the parking brake on, in a place
with fresh air (engine on in steps 6 to 9), ideally with a second person who can take photos. Do not drive during parts A to I.

---

# Часть 1. По-русски

Приложение ни разу не запускалось на машине. Всё, что написано «проверено», проверено только на стенде (макет cluster-render и программный WebGL).
Этот план - первый запуск. Делать **на месте**: P, ручник, свежий воздух (шаги 6-9 с работающим мотором). Лучше с помощником для фото.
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
Версия 0.2.0 рисует ленты тяжёлым шейдером (`dial.glsl`), которого на панели ещё никто не запускал: следите, нет ли рывков и перезапуска приборки (KOMBI) при первом Show и при смене режима (за ~1 с). Если приборка перезапустилась или анимация заметно рвётся: Hide, остановиться, написать, какой был режим.

**4. ГЛАВНАЯ ПРОВЕРКА: родные лампы и сообщения BMW поверх Neskuchno.** Пока Neskuchno показан:
 a) откройте дверь водителя (сообщение «дверь открыта»);
 b) расстегните и застегните ремень водителя (лампа ремня внизу, на (587-626, 663-700) px);
 c) включите и выключите ручной тормоз и дальний свет (если лампа загорается);
 d) переключите P -> D -> P с ногой на тормозе (родное окно передачи справа, нужно видеть и его);
 e) любое другое родное сообщение, которое удобно вызвать.
Каждое родное сообщение/лампа должно быть **полностью видно**: не закрыто, не затемнено нашими слоями. Фото каждого.
Если хоть одно закрыто или затемнено: нажать Hide, остановиться, прислать фото. С такими слоями ездить нельзя.

**5. Hide.** Нажмите **Hide**: родная приборка должна вернуться **примерно за 1 с**. Снимите видео. Повторите Show / Hide 3 раза.
Потом Show, затем остановите приложение целиком в mgu Store: слои тоже должны исчезнуть сразу.

**6. Мотор запущен (на улице).** Нажмите Show. Проверьте: стрелка оборотов идёт на холостых (~600-800), без рывков; рычаг P/R/N/D меняет символ передачи
и совпадает с родным окном; температуры охлаждающей жидкости и масла похожи на правду (сравните с родными, если где-то видны). Чуть добавьте
газ в P (не выше ~3000): стрелка следует без заметной задержки (больше 0.3 с - запишите). На холостых подсказки переключения быть не должно.

**7. Режимы.** По очереди включайте режимы движения, какие есть на машине (Comfort, Sport, Eco Pro, Individual, ...).
Для каждого: фото экрана приложения (в строке сигналов `drive mode N`: **запишите пары режим -> N**), смотрите, как Neskuchno меняет вид (около секунды),
и что ничего не «пролетает» через родное окно передачи. Потом кнопкой **Mode** пройдите все шесть режимов вручную
(AUTO, COMFORT, SPORT, MOTORSPORT, EFFICIENCY, STEALTH, INDIVIDUAL) и сфотографируйте каждый: яркость, цвет, читаемость на настоящей панели.
Ночь: включите габариты / выберите в настройках «Day / night -> Always night»: всё должно потемнеть, родные элементы остаться читаемыми.

**8. Пропадание данных.** Это нельзя вызвать по желанию, поэтому смотрим на естественные случаи:
 a) При работающем Neskuchno выключите зажигание: Neskuchno должен сам исчезнуть (на странице `OFF (fail-safe): the car is switching off`), приборка родная.
    Включите зажигание снова: Neskuchno остаётся выключенным, пока вы не нажмёте Show (так и задумано).
 b) Запуск и остановка мотора при включённом Neskuchno: обороты на секунду могут стать `--` / пустая шкала; **замороженного числа быть не должно**.
 c) Необязательно, только на месте и с помощником, если умеете по SSH: `kill -STOP` процесса приложения при показанных слоях: примерно через 5 с слои сами
    должны плавно исчезнуть («сторож»); потом `kill -CONT` и Hide. Если слои остались: это важная находка, пришлите.

**9. Долгая работа.** 10-15 минут с мотором на холостых (или машина на зарядке): слои не мигают, не пропадают и не возвращаются, приборка не
перезагружается, головное устройство не тормозит. Периодически смотрите на строку состояния. Если есть SSH: одна строка `top` для процесса приложения (CPU и память).

**10. Что прислать.** Версии (шаг 1); фото/видео шагов 3-9; таблицу «режим -> N» (шаг 7); строки лога (если доступен: ищите `NSK1`; важны `hello`,
`vehicle state`, `layer ... shown/waiting/stalled`, `FAIL-SAFE`, `deadman`); заметки, что отличалось от ожидаемого.

**11. Позже, отдельно (только если шаги 1-10 прошли чисто).** Скорость. Приложение показывает значение сигнала скорости как есть (целые км/ч).
Неизвестно, равно ли оно показанию родного спидометра (родной спидометр показывает чуть больше реальной). Сравните при 50 и при 100 км/ч
(помощник смотрит на экран, водитель на дорогу; на мгновение Hide показывает родной). Расхождение больше 2 км/ч: не полагаться на скорость Neskuchno
и написать. Подсказка переключения и «предсказанный редлайн» только справочные.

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

The app has never run on the car. Everything called "verified" was verified on the bench only (a mock cluster-render and a software WebGL
renderer). This plan is the first run. Do it **parked**: P, parking brake on, in fresh air (steps 6 to 9 have the engine running), ideally with a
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
Version 0.2.0 draws the ribbons with a heavy shader (`dial.glsl`) that nobody has run on the panel yet: watch for stutter or a restart of the cluster (KOMBI) at the first Show and at a mode change (about 1 s). If the cluster restarts or the animation visibly stutters: Hide, stop, and report which mode it was.

**4. THE MAIN CHECK: BMW's own telltales and messages above Neskuchno.** While Neskuchno is showing:
 a) open the driver's door (the "door open" message);
 b) unbuckle and buckle the driver's belt (the belt light is in the bottom strip, at about 587-626 x 663-700 px);
 c) apply and release the parking brake, and switch the high beam on and off if its telltale lights;
 d) shift P -> D -> P with the foot on the brake (BMW's own gear window on the right: you must see it too);
 e) any other factory message you can safely provoke.
Every factory message or lamp must be **fully visible**: not covered and not dimmed by our layers. Photograph each. If even one is covered or dimmed:
press Hide, stop, send the photos. Do not drive with Neskuchno in that state.

**5. Hide.** Press **Hide**: the factory cluster must be back **in about 1 s**. Record a video. Repeat Show / Hide three times. Then Show, and stop
the whole app from mgu Store: the layers must go at once as well.

**6. Engine on (outdoors).** Press Show. Check: the rpm needle follows idle (about 600-800) without jumps; the selector changes the gear symbol
(P / R / N / D) and agrees with BMW's own window; the coolant and oil temperatures look right (compare with BMW's own readout where you can see one).
Touch the throttle in P (not above about 3000): the needle follows with no obvious lag (note anything over 0.3 s). No shift cue at idle.

**7. Modes.** Select each drive mode the car has (Comfort, Sport, Eco Pro, Individual, ...) in turn. For each: a photo of the page (the signal line
shows `drive mode N`: **record the pairs mode -> N**), watch the transition (about a second), and check that nothing sweeps across BMW's gear window.
Then use the **Mode** button to go through all of Neskuchno's modes by hand (AUTO, COMFORT, SPORT, MOTORSPORT, EFFICIENCY, STEALTH, INDIVIDUAL) and
photograph each: brightness, colour, legibility on the real panel. Night: switch the lights on / set "Day / night -> Always night" in the settings:
everything dims, BMW's own elements stay readable.

**8. Data loss.** This cannot be provoked at will, so look at the natural cases:
 a) With Neskuchno showing, switch the ignition off: Neskuchno must remove itself (the page says `OFF (fail-safe): the car is switching off`) and the
    cluster is factory. Switch the ignition on again: Neskuchno stays off until you press Show (intended).
 b) Engine start and stop with Neskuchno showing: the rpm may be `--` / an empty dial for a second; **a frozen number must never stay**.
 c) Optional, parked and with a helper, only if you know how to over SSH: `kill -STOP` the app's process while layers are shown: about 5 s later the
    layers should fade out by themselves (the "deadman"); then `kill -CONT` and Hide. If the layers stay up, that is an important finding: send it.

**9. Long run.** 10-15 minutes with the engine idling (or the car on a charger): the layers do not flicker, vanish or come back, the cluster does not
restart, the head unit does not slow down. Glance at the status line now and then. If you have SSH: one `top` line for the app's process (CPU and memory).

**10. What to send.** The versions (step 1); photos / video of steps 3-9; the table mode -> N (step 7); the log lines if you can reach the log (look for
`NSK1`; the important ones are `hello`, `vehicle state`, `layer ... shown/waiting/stalled`, `FAIL-SAFE`, `deadman`); notes on anything that differed
from what is written here.

**11. Later and separately (only if steps 1-10 were clean).** Speed. The app shows the speed signal as it is (whole km/h). It is not known whether
that equals BMW's own speedometer reading (BMW's own speedometer reads a little above true speed). Compare at 50 and at 100 km/h (a passenger watches
the screen, the driver watches the road; a moment of Hide shows the factory one). More than 2 km/h apart: do not rely on Neskuchno's speed, and report it.
The shift cue and the predicted redline are advisory only.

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
