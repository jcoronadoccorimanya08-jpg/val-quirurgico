# Val quirúrgico — guía para Claude

PWA personal de hábitos (ciclo de 90 días, núcleo de 5, porcentaje diario y fondo de premios). Se usa a diario en un Android Samsung, instalada desde Chrome.
Es la "App 1". Existe otra app separada y privada (Bitácora); no mezcles código ni datos entre ambas. Única excepción acordada: los porcentajes semanales de la semana victoriosa (ver abajo).

## Reglas del producto

- Interfaz en **español de Bolivia**, con tono directo e informal pero respetuoso. **Sin culpa**: un día fallado es información, no un fracaso.
- **Núcleo de 5:** dormir (a la cama a las 23:00; día malo, antes de las 00:00, porque igual se levanta a las 6), rutina de la mañana (3 pasos guiados), gym, bloque profundo y lectura 30 min (su libro, no de la U; día malo: 15 min; en modo examen vale la de la U). La versión mínima cuenta como cumplida. Un hábito agregado con el ciclo en marcha lleva `since`: cuenta desde esa fecha y los días anteriores no cambian (`habitActive`). Secundarios (8): incluyen «Lectura de la U 15 min» y «Rutina de la noche».
- **Rutina guiada** (`Habit.guide`, `src/lib/routine.ts`, `src/components/Routine.tsx`): un paso a la vez y solo «Listo» (con otra opción si el paso la tiene, como «Solo cara y aseo»). Si se pasa del tiempo, igual cuenta. Se guarda en `DayLog.routines` (inicio, cada «Listo», fin) y al terminar marca el hábito y muestra «Completada en X min · fecha · 6:04 → 6:35»; en Avance se ve a qué hora la hizo. Los pasos se editan en Ajustes.
- **Mi sueño** (`DayLog.sleep`, `src/lib/sleep.ts`, `src/components/SleepCard.tsx`): va en el día en que se levanta (hora de dormir de la noche anterior, hora de levantarse y siestas). Con 3 toques. Si se acostó hasta las 00:00, «Dormir» se marca solo (nunca se desmarca). En Avance: horas por noche, lo que faltó para 7 h y su % según cuánto durmió. En la mañana de hoy, «Mi sueño» y la rutina salen arriba de todo; desde las 20:00, la rutina de la noche.
- **Sueño automático y avisos** (3.12, con Rachas 3.13; `src/lib/autoSleep.ts`): Rachas manda por el canal `{kind:'sueno', acceso, noches, siestas}` (solo horas). Val Q solo **propone** («📱 Rachas calculó…», «☕ ¿Fue siesta?») y la persona confirma con un toque; lo que rechaza queda en `settings.sleepSeen`. Si Rachas no tiene el permiso, «Activar» abre `rachas://sueno`. Val Q manda a Rachas `{kind:'avisos', manana, noche, cama}` (solo horas, de `settings.avisos`; por defecto 06:05, 23:00 y 23:30; se cambian en Ajustes).
- **Porcentaje del día:** `coreWeight` (60 %) repartido en el núcleo y el resto en los secundarios. Se gana el día con `dayGoal` (65 %) o más. Un comodín gana el día.
- **Modo enfermo** (`DayLog.sick`, `SICK_ITEMS` en `config.ts`): un botón en Hoy, también para días pasados. Ese día solo cuentan 4 mínimos (recuperarte; agradecimiento y afirmaciones + ajedrez, leer, sudoku, podcast o diario; académico 25 min; pantalla limpia) y se gana con los 4. Máximo 3 días seguidos (`canSetSick`). Tus marcas normales no se borran. Sin señales de alarma (pedido de la persona).
- **Modo examen** (`exam`): esos días solo cuenta el núcleo (cada hábito vale igual).
- **Modo viaje** (`trip`, opcional): esas fechas solo cuentan los hábitos elegidos, con su propia meta (`trip.dayGoal`); los demás ni suman ni restan. Las fechas se escriben en la app.
- **Semanas** desde el inicio del ciclo, de 7 días; se gana con `weeklyGoal` (6) días ganados. El tramo final es más corto y su meta baja.
- **Fondo:** `fundPerWeek` (Bs 100) por semana ganada + bonos de cofres − canjes. Un comodín cada 2 semanas ganadas.
- Hábitos con `levels` cambian solos por semana (Meditar 10 → 15 min).
- **Semana victoriosa** (`src/lib/team.ts`): el promedio de la semana de Val Q y de Bitácora llega a 80 %. El **gran premio compartido** (`settings.grand`) pide N semanas victoriosas (9 de 13) y se reclama en Bitácora; en Hoy aparece después del premio especial.
- **Insignias** (`src/lib/badges.ts`): cada bloque de 2 semanas con `weeklyGoal × 2` días ganados sube un nivel (Bronce, Plata, Oro, Platino, Diamante, Leyenda). Un bloque perdido no quita nada.
- **Ánimo del día** (`DayLog.mood`, 1 a 5): un toque en Hoy; en Avance se ve tu porcentaje según tu ánimo.
- **Historial** (`history`, `src/lib/history.ts`): al empezar un ciclo nuevo se guarda un resumen del que termina; se ve en Avance → Ciclos anteriores.
- Marcar un día completo debe tomar menos de 30 segundos; los botones miden 48 px o más.

## Privacidad y datos

- El repositorio y el sitio son **públicos**: nunca pongas datos personales en el código ni en los commits (nombre, horarios, viajes, premios con fechas personales). El premio especial se escribe **en la app**.
- Los datos se guardan **solo cifrados** (`src/lib/vault.ts`): una llave de datos al azar, envuelta por el patrón (PBKDF2) y opcionalmente por la huella (passkey con PRF). Nunca guardes el patrón ni datos en texto plano. Preferencias sin cifrar permitidas: tema y apariencia (`val-quirurgico.theme`, `val-quirurgico.look`: color y tamaño de letra, para que el bloqueo se vea igual), aviso de instalación, aviso de huella y la última versión vista (`val-quirurgico.seen-version`, para «Novedades»). Además, para la semana victoriosa, cada app publica **solo números** (el porcentaje de cada semana, por fecha) en `val-quirurgico.semanas` y lee `bitacora.semanas`: nunca nombres de hábitos ni nada más. También lee `focusflow.dias` (Focus Flow, solo números: minutos de estudio, de cada actividad y siestas por día; `src/lib/focus.ts`): en la última semana marca solos «Bloque profundo» (25 min), «Lectura» (15; en examen también la de la U), «Gym» (20), «Lectura de la U» (15), «Meditar» (10) y «Anki» (10), y anota la café-siesta en «Mi sueño»; nunca desmarca y no repite lo que quitaste a mano (`settings.focusApplied`: fecha, `fecha:hábito` o `fecha:nap:HH:MM`).
- **Cambios de una sola vez** (`src/lib/migrations.ts`): se aplican al abrir con el patrón o la huella, se guardan cifrados y quedan anotados en `settings.applied` para no repetirse (si la persona los cambia a mano, no vuelven). Nunca quitan un día ya ganado.
- Estado con `schema: 2` validado en `src/lib/sanitize.ts`. Si cambias el formato, sube `schema` y migra. Un campo nuevo opcional con valor por defecto en `sanitize.ts` (como `grand`) no lo cambia. Nunca pierdas datos.
- **Versiones viejas en el otro dispositivo** (`src/lib/compat.ts`): una versión que no conoce un campo lo borra al sincronizar. Al recibir datos, `keepNewFields` recupera de lo local `routines`, `sleep`, `guide`, `focusApplied`, `avisos` y `sleepSeen`; por eso esos campos nunca se borran (`sleep` queda vacío). Si agregas otro campo, agrégalo ahí.
- Sin analítica ni librerías externas: la única conexión a internet es la sincronización cifrada (abajo).
- **Sincronización celular ↔ tablet** (`src/lib/sync.ts`, `src/lib/syncSetup.ts`, pedido de la persona): con un código de sincronización (5 palabras + número, guardado solo dentro de los datos cifrados), el estado se cifra en el dispositivo (PBKDF2 + AES-GCM, llave derivada del código) y se guarda en Supabase (`atusufrroqtbbuffzjrw`) por funciones `put_blob`/`get_blob` que no permiten listar. El servidor solo ve texto ilegible. Un dispositivo recién vinculado nunca pisa la nube: si ya tiene datos propios, pregunta cuáles se quedan y guarda una copia cifrada para «Deshacer» (14 días). Antes de subir siempre mira la nube; si los dos cambiaron, se juntan (`src/lib/merge.ts`, con la última versión en común guardada cifrada en `<app>.sync-base`). Única llamada a internet permitida; la llave pública (publishable) puede estar en el código, la secreta nunca.
- **Widget (app «Rachas»)** (`src/lib/widget.ts`): por postMessage, solo dentro del teléfono, se manda lo que muestra el widget (racha, %, núcleo con nombre corto, frase, meta) para hoy, mañana y pasado mañana. El canal llega sin ventana de origen (`source` null) y con origen `android-app://<sitio>`: Chrome actual guarda solo el sitio, sin el paquete (`isRachasChannel`). En modo prueba se marca `test` y no se mandan días adelantados.

## Reglas técnicas

- **Fechas:** siempre en `America/La_Paz` mediante `src/lib/dates.ts` (`todayISO`, `localDateOf`). Nunca uses `toISOString().slice(0, 10)` sobre la hora actual.
- **Lógica:** reglas en `src/lib/engine.ts` y `src/lib/rewards.ts`, funciones puras con pruebas en `tests/`. Si cambias una regla, cambia o agrega la prueba.
- **Respaldo:** archivo `.txt` (Chrome Android no comparte `.json`), con opciones de compartir, guardar y copiar.
- **Estilos:** usa los tokens de `src/styles/app.css`. No uses colores sueltos.

## Antes de entregar un cambio

```bash
npm run check   # typecheck + pruebas unitarias + build + pruebas en teléfono simulado
```

El push a `main` publica automáticamente en GitHub Pages; la app instalada ofrece «Actualizar» sola.
