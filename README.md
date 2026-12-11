# Referencias

Sitio web del equipo de servicios profesionales para enseñar sus referencias: qué proyectos se
han hecho, dónde y con quién. Los datos y las imágenes salen de una capa de entidades alojada
en ArcGIS Online; el sitio es estático, sin build ni dependencias que instalar.

## Páginas

| Página | Acceso | Qué hace |
|---|---|---|
| `index.html` | Abierta; los datos, solo con sesión | Portada a página completa, sin scroll: una ciudad 3D de edificios de cristal sobre un relieve de curvas de nivel, con corrientes de viento y partículas que reaccionan al puntero. Los últimos proyectos aparecen como balizas sobre la ciudad. |
| `referencias.html` | Con sesión y acceso al servicio | Galería en franjas: cada fila es un abanico de láminas que se abren al pasar por ellas. Con búsqueda, filtros, vista de lista y ficha de detalle con las imágenes adjuntas. |
| `mis-referencias.html` | Grupo de gestión (`arcgis.editorsGroupId`) y propietario del servicio | Mis referencias: las referencias que quien entra ha creado o editado (campos Creator y Editor), con indicadores clave, lista por estado y calendario. La persona propietaria ve todo el equipo y puede elegir a cualquiera |
| `insights.html` | Grupo de Insights o propietario | Insights en pestañas (Seguimiento, Tecnología, Visión IA y Calidad de los Datos), siempre sobre las referencias dadas de alta |
| `editor.html` | Propietario o grupo de edición | Alta y modificación de referencias por pasos: los campos de la capa repartidos en secciones, autocompletado con plantillas, ubicación sobre un mapa de ArcGIS, imágenes y vídeos, y el enlace de valoración para el cliente. |
| `feedback.html` | Cliente, sin sesión, con su enlace | Valoración del proyecto: nota de 0 a 10, comentario y permiso para citarlo. Se da de alta en un servicio aparte, público y solo de altas. |

## Estructura

```
├── index.html · referencias.html · insights.html · editor.html · feedback.html
├── config.json            Todo lo configurable
├── MODELO_DATOS.md        Modelo de datos propuesto para el servicio
├── scripts/
│   ├── crear_servicio.py  Crea la capa en ArcGIS Online (API de ArcGIS para Python)
│   └── esquema-capa.json  Campos, alias, dominios y descripciones de la capa
├── css/style.css          Hoja de estilos única, gobernada por variables globales
├── js/
│   ├── config.js          Lectura de config.json
│   ├── auth.js            OAuth con el SDK de ArcGIS Maps para JavaScript
│   ├── data.js            Consulta, adjuntos y edición de la capa (REST)
│   ├── demo-data.js       Proyectos ficticios para el modo demo
│   ├── app.js             Arranque común, navegación, puerta de páginas privadas
│   ├── city.js            Escena 3D de la portada (three.js)
│   ├── particles.js       Partículas 2D: fondo de referencias y globo de insights
│   ├── topo.js            Curvas de nivel generadas (fondos y portadas sin imagen)
│   ├── charts.js          Gráficos sin dependencias
│   ├── peek.js            Fichas que se abren encima de la página (Insights, Mis referencias y Atlas)
│   ├── activity.js        Altas y actualizaciones: ritmo, líneas de vida y calendario
│   ├── icons.js           Iconos animados de los indicadores (Insights y Mis referencias)
│   └── home.js · references.js · insights.js · editor.js
└── resources/
    ├── images/ · videos/ · fonts/
```

## Arrancar en local

El sitio lee `config.json` y usa módulos ES, así que hay que servirlo por HTTP (no funciona
abriendo el fichero con doble clic). Desde la carpeta del proyecto, cualquiera de estos:

```powershell
npx serve -l 5173
```

```powershell
python -m http.server 5173
```

Y abre `http://localhost:5173`.

Recién clonado funciona en **modo demo**: muestra 14 proyectos ficticios y permite entrar a
Insights y al Editor sin iniciar sesión (los cambios solo viven en la pestaña). El modo demo se
apaga solo al indicar la capa real, o poniendo `demo.enabled` a `false`.

## Configuración (`config.json`)

| Clave | Descripción |
|---|---|
| `site.team` | Nombre del equipo que aparece en la navegación, la portada y el pie. |
| `site.locale`, `site.currency` | Formato de números e importes. |
| `arcgis.portalUrl` | Portal contra el que se inicia sesión (`https://www.arcgis.com` o el de tu organización). |
| `arcgis.oauthAppId` | Identificador de cliente de la aplicación OAuth. |
| `arcgis.itemId` | Identificador del elemento del servicio en el portal. La web obtiene de él la dirección de la capa (`arcgis.layerIndex`, por defecto 0). El servicio es privado: los datos solo se leen con sesión iniciada y con una cuenta que tenga acceso a él. |
| `arcgis.editItemId` | Identificador de la capa editable y privada. Insights y Editor la usan con sesión iniciada; Referencias, portada y Atlas leen `itemId` (la vista de solo lectura, también privada). |
| `arcgis.featureLayerUrl` | Alternativa a `itemId` (tiene prioridad): URL directa de la capa, terminada en el índice: `…/FeatureServer/0`. |
| `home.latestCount` | Cuántas referencias muestra el panel «Últimas referencias» de la portada (todas, las más recientes; las destacadas llevan su marca). Las balizas de la ciudad salen de ellas. |
| `insights.ai` | Campos de la capa de los que sale toda la pestaña Visión IA de Insights: `field` (Sí/No, implica IA), `actions` (lista de acciones de IA) y `worlds` (nombre, lema y campo Sí/No de cada mundo: «IA en el GIS» y «GIS en la IA»). No se interpreta ningún texto. |
| `editor.aiBlock` | Campos que el Editor agrupa en la caja dorada «Inteligencia artificial» (los Sí/No salen como conmutadores; el primero gobierna el resto). Las opciones de `acciones_ia` salen de `insights.ai`. |
| `home.terms` | Términos que flotan sobre la ciudad de la portada (IA, gemelo digital…). Hasta 16; lista vacía para no mostrar ninguno. |
| `home.recentMonths` | Meses que cuentan como «último cuatrimestre» en las flechas de novedades de los indicadores de la portada (por defecto 4). Usa la fecha de alta del registro (`CreationDate`) si la vista pública la expone; si no, la fecha de fin del proyecto. |
| `agent.situateScale` | Escala a la que se acerca el mapa al pulsar la tarjeta de una referencia (por defecto 1:1.500.000, para no perder el contexto). |
| `agent.name`, `agent.description`, `agent.entryMessage`, `agent.suggestedPrompts`, `agent.thinking` | Textos del agente: nombre, descripción, mensaje de entrada, preguntas sugeridas y texto de espera. |
| `agent.webmapId` | Mapa web (con *embeddings*) sobre el que trabaja el agente. |
| `agent.allowedAgents` | Agentes del SDK entre los que el asistente reparte cada pregunta: `navigation`, `data-exploration`, `help`. Sin lista se usan los tres. |
| `agent.log` | `true` añade al chat el registro del asistente (qué agente se eligió y con qué parámetros). Útil para depurar; conviene apagarlo de cara a usuarios finales. |
| `agent.results` | Cómo se ven los resultados sobre el mapa: `style` (`pins` referencias, `type` valores únicos, `heat` densidad, `bins` rejilla, `cluster` clústeres), `binLevel` (tamaño de celda de la rejilla, de 1 a 9), `clusterRadius` (píxeles dentro de los que se agrupan los clústeres, que se recalculan con cada cambio de zoom), `groupBy` (campo de la vista de valores únicos: `sector`, `client`, `city` o `year`) y `links` (conexiones animadas entre resultados). |
| `insights.recentDays` | Días que cuentan como «recientes» en la variación de los indicadores. |
| `insights.quality` | Calidad de los Datos: `when`, los campos que solo se piden si se cumple otro (`{"campo": ["campo_condición", "patrón"]}`). |
| `insights.tracking` | Pestaña Seguimiento: `progress` (campo de la capa con el progreso, de 0 a 100) y `soonDays` (días para avisar de que una referencia abierta vence pronto). Las personas de la carga de trabajo salen de `editor.options.equipo`. |
| `arcgis.where`, `arcgis.orderByFields`, `arcgis.maxRecords` | Filtro, orden y tope de la consulta. |
| `arcgis.editorsGroupId` | Grupo de ArcGIS (puede ser privado) cuyas personas pueden entrar en el Editor, además de la propietaria del servicio. Insights sigue reservado a la propietaria. Para que puedan guardar, la capa editable (`arcgis.editItemId`) debe estar compartida con ese grupo con permiso de edición. |
| `editor` | Mapa de ubicación del Editor: `basemap`, `center` y `zoom` de partida y `pointZoom` al abrir una referencia. |
| `editor.sections` | Pasos del Editor: `name`, `hint` y `fields` (nombres reales de los campos, en orden). `kind: "location"` añade el mapa y `kind: "media"` los adjuntos. Los campos de la capa que no figuren en ninguna sección salen solos en «Otros datos». |
| `editor.templates` | Plantillas del autocompletado: `name`, `hint`, `keywords` (palabras que la activan al describir el proyecto) y `values` (campo → valor; en campos con lista cerrada, el nombre del valor). |
| `editor.options` | Opciones cerradas de selección múltiple por campo (hoy `tecnologias` y `servicios`): se eligen pulsando, sin escribir, para evitar duplicados por ortografía. Los valores que ya tenga una referencia y no estén en la lista se conservan y se pueden quitar. |
| `editor.hidden` | Campos de la capa que no se muestran en el Editor (hoy `codigo`). |
| `editor.copyFields` · `editor.review` | Campos que se copian al partir de otra referencia · campos que el autocompletado recuerda que quedan por rellenar. |
| `editor.defaults` | Valores con los que nace una referencia nueva, por nombre de campo de la capa (p. ej. `estado_feedback_cliente`: «Pendiente de envío»). No afecta a las ya existentes. |
| `editor.percent` | Campos numéricos de 0 a 100 (p. ej. `progreso`) que el Editor muestra con una casilla y una barra que se pulsa o se arrastra. |
| `editor.fromDates` | Autocompletado desde las fechas: `start` y `end` (campos de fecha), `year` y `months` (campos que se rellenan solos al cambiarlas) y `yearOf` (`end` o `start`: de qué fecha sale el año). |
| `editor.locate` | Capas públicas de límites (`itemId`, `layerIndex`) con las que el Editor rellena la ubicación al pulsar en el mapa: `fields` (campo de referencias ← campo de la capa), `ifEmpty` (solo si está vacío) y `values` (valor fijo si el punto cae dentro). Es una consulta espacial a capas de entidades del IGN: no usa el geocodificador ni consume créditos. |
| `feedback` | Feedback del cliente: `itemId` del servicio público de solo altas, `layerIndex`, `codeField` (campo común con referencias), `fields` (nota, comentario y permiso), `status` (campo de estado en referencias y sus tres valores) y `publicUrl`. |
| `arcgis.insightsGroupId` | Grupo de ArcGIS cuyos miembros pueden abrir Insights (además de la persona propietaria). |
| `site.logo` · `site.logoAlt` | Logotipo de la empresa que se muestra a la izquierda de la cabecera (PNG o SVG en blanco sobre transparente) y su texto alternativo. Vacío: sin logotipo. |
| `agent.nudges` | Avisos de Atlas durante la navegación (últimos proyectos y destacados): retardo, duración, cadencia y máximo por sesión. |
| `arcgis.sdkVersion` | Versión del SDK de ArcGIS Maps para JavaScript que se carga desde el CDN. Ahora, la **5.1**: con ella el asistente de IA responde bastante más rápido que con la 5.2. Antes de subirla, comprobar la velocidad de Atlas y las [notas de versión](https://developers.arcgis.com/javascript/latest/release-notes/). |
| `fields` | Asocia cada dato del sitio con el nombre real del campo en la capa. |
| `multiValueSeparator` | Separador de los campos con varios valores (tecnologías, servicios). |
| `demo.enabled` | Permite el modo demo cuando falta la capa o el OAuth. |
| `scene` | Escena 3D de la portada: URL de three.js, radio de la ciudad, tamaño de manzana y número de estelas de viento y de partículas. |
| `particles` | Partículas 2D de las páginas interiores: número máximo, densidad, distancia de enlace y velocidad. |

### La capa de referencias

Una capa de entidades (idealmente de puntos) con **adjuntos habilitados**. Los nombres de campo
son libres; se indican en `fields`, que viene relleno con los de [MODELO_DATOS.md](MODELO_DATOS.md),
donde está el modelo completo: una única capa de puntos con 63 campos, sus dominios, las vistas
y cómo explotarla en insights y con agentes. `scripts/crear_servicio.py` crea el servicio
completo (y la vista pública con `--vista`) a partir de `scripts/esquema-capa.json`.
Los que el sitio sabe usar hoy:

| Clave | Tipo recomendado | Uso |
|---|---|---|
| `title` | Texto | Nombre del proyecto (obligatorio) |
| `client`, `sector`, `status`, `country`, `city` | Texto (admite dominios) | Ficha, filtros e insights |
| `year` | Entero (o fecha) | Orden, filtros y evolución |
| `summary`, `description` | Texto largo | Ficha de detalle |
| `technologies`, `services` | Texto con valores separados por comas | Etiquetas y rankings |
| `budget`, `duration`, `team` | Numérico | Solo `duration` y `team` se muestran en público; `budget` solo en Insights |
| `url` | Texto | Enlace externo del proyecto |

Los campos que no existan en la capa simplemente no aparecen. Las imágenes del proyecto son los
adjuntos de tipo imagen de cada registro; la primera hace de portada. Si un proyecto no tiene
imágenes se le dibuja una portada de curvas de nivel propia.

### Inicio de sesión (OAuth)

1. En ArcGIS Online: **Contenido → Nuevo elemento → Credenciales de desarrollador → Credenciales OAuth 2.0**.
2. Añade como **URL de redireccionamiento** cada dirección desde la que se sirva el sitio
   (por ejemplo `http://localhost:5173` y la URL de producción).
3. Copia el **Id. de cliente** en `arcgis.oauthAppId`.

Con eso, el botón *Acceder* lleva a la pantalla de inicio de sesión de ArcGIS y devuelve al
usuario a la página en la que estaba.

### Permisos: lo que de verdad protege los datos

La puerta de Insights y del Editor vive en el navegador y es una cuestión de experiencia de
uso, no de seguridad. Quien protege los datos es ArcGIS Online:

- Ni la capa ni su vista de lectura se comparten con todo el mundo. La **vista** de solo lectura
  (`arcgis.itemId`, sin los campos sensibles) se comparte con quien deba consultar las referencias;
  la capa editable (`arcgis.editItemId`), solo con el grupo de edición.
- Quien entra con una cuenta sin acceso al servicio ve un aviso que lo explica, no datos.

## Cambiar el aspecto

Todo el diseño depende de las variables de `:root` al principio de `css/style.css`:

- **Color**: `--c-bg`, `--c-ink`, `--c-accent`, `--c-accent-2`, `--c-glass-tint`… La escena 3D
  y las partículas leen estas mismas variables, así que esas cinco deben ser hexadecimales.
- **Cristal**: `--glass`, `--glass-strong`, `--glass-blur` gobiernan paneles, botones y campos.
- **Tipografía**: `--f-display`, `--f-body`, `--f-mono`, la escala `--fs-*` y `--fw-display`.
- **Espacio, forma y movimiento**: `--sp-*`, `--gutter`, `--radius`, `--ease-*`, `--dur-*`.

Las fuentes (Sora, Manrope y JetBrains Mono) se cargan desde Google Fonts;
`resources/fonts/LEEME.md` explica cómo servirlas desde el propio proyecto. La portada carga
three.js desde un CDN (`scene.threeUrl`); si no hay WebGL o no hay red, cae a un fondo 2D.

## Publicar

Al ser estático vale cualquier alojamiento de ficheros (GitHub Pages, un bucket, IIS…). Basta
con subir la carpeta y añadir la URL final a las URL de redireccionamiento de la aplicación OAuth.

## Imágenes y vídeos

Los adjuntos de cada referencia se clasifican por su tipo: imágenes (JPG, PNG, WebP, GIF, AVIF, SVG) y vídeos (MP4, WebM, MOV, M4V, OGV). El resto de ficheros se ignora. La ficha de detalle los muestra con el visor de `js/media.js`:

- El medio ocupa toda la sección izquierda de la ficha, con los controles flotando encima. Al mover el cursor se desplaza el encuadre; «Encajar» (`A`) lo muestra entero.
- Se pasa de un medio a otro con las flechas laterales o del teclado, la rueda, deslizando o desde la tira de miniaturas. Las pestañas separan imágenes y vídeos.
- Imágenes: lupa (clic o `Z`) con zoom hacia el cursor y desplazamiento.
- Vídeos: arrancan solos y en silencio como portada viva; al pulsar se ven con sonido desde el principio (`Espacio` pausa). La línea de tiempo es una tira de fotogramas del propio vídeo: se pulsa o se arrastra sobre ella para saltar.
- `F` amplía el visor a toda la ficha; `Esc` cierra lupa, ampliación y ficha, por ese orden.

Para que un vídeo se vea en cualquier navegador conviene MP4 con H.264 o WebM. El editor admite ambos tipos de adjunto.

## Avisos de las operaciones

`toast(texto, tipo)` en `js/app.js`, para toda la web (guardar, eliminar, consolidar feedback, exportar, errores del agente…). Tarjetas de cristal arriba a la derecha, bajo el menú, con icono y tono según el tipo (`ok` hecho, `err` error, `warn` atención, `info` aviso), título y detalle (el texto antes de «: » hace de título), botón de cerrar y una línea que marca el tiempo restante: se detiene al pasar el cursor o con el foco. Los errores duran más y se anuncian como alerta para lectores de pantalla. Se ven como mucho tres; un aviso igual a otro visible no se repite, se reinicia. Admite `{title, detail, ms, action: {label, href | run}}` como tercer argumento.

## Acceso por perfiles

- **Sin sesión**: solo la portada, sin cifras ni proyectos, y la invitación a entrar. No se pide ningún dato al servicio. Abrir `referencias.html` sin sesión lleva a la portada y, al entrar, se vuelve a la referencia a la que se iba.
- **Con sesión de ArcGIS y acceso al servicio**: Referencias, los datos de la portada y Atlas (`agent_map.html`) con su lanzador flotante.
- **Grupo de Insights** (`arcgis.insightsGroupId`): además, Insights. Como Insights lee la capa editable, el grupo necesita tenerla compartida.
- **Propietario del servicio** (`arcgis.editItemId` o, si no hay, `arcgis.itemId`): Insights y Editor siempre.
- **Grupo de edición o gestión** (`arcgis.editorsGroupId`, puede ser privado): además de lo anterior con sesión, el Editor y Mis referencias (sin el grupo, el enlace del menú no aparece y la página muestra el aviso de acceso reservado). La pertenencia se lee de los grupos de la cuenta al iniciar sesión; es una barrera de interfaz, lo que de verdad autoriza a guardar es que la capa editable esté compartida con ese grupo con permiso de edición.

La web oculta los enlaces y cierra las páginas según el perfil, pero eso es solo interfaz: lo que protege de verdad los datos es que la capa editable sea privada en ArcGIS Online.

## Agente (`agent_map.html`)

Usa únicamente los componentes de IA del SDK de ArcGIS (`arcgis-assistant` con los agentes de navegación, exploración de datos y ayuda) y el LLM de Esri; no llama a modelos externos. Trabaja sobre el mapa web de `config.json → agent.webmapId`, que debe tener generados los *embeddings* (Configuración del elemento → «Manage AI vector embeddings»).

- Tres modos: solo mapa (la conversación se pliega y el mapa ocupa todo), mapa y conversación, y solo conversación. Las fichas son compactas (título a dos líneas, descripción a una, botones abajo) y, si no caben, la tira se recorre con flechas. En todos, las respuestas se convierten en fichas de las referencias que encajan (las entidades que el agente filtra en el mapa y los proyectos que nombra).
- Sobre el mapa, cada referencia encontrada lleva una baliza numerada con ondas y el resto de puntos se atenúa; en la escena, balizas elevadas con su nombre.
- El mapa no se acerca a cada resultado: al llegar la respuesta vuelve al encuadre de partida (ámbito nacional) y las balizas señalan dónde está cada referencia. Pulsar la tarjeta de una referencia la sitúa en el mapa, acercando solo hasta `agent.situateScale`.
- **Pregunta desde otra página** (lanzador flotante): el Atlas abre directamente con las curvas de nivel en movimiento sobre un velo opaco, sin enseñar antes el mapa, y así sigue mientras el agente trabaja; el mapa aparece con la respuesta. Si el asistente no llega a ponerse a trabajar en 15 segundos, el velo se retira. Al cargar, el modo guardado se aplica antes de mostrar nada y el panel de conversación espera fuera de la pantalla: entra una sola vez, ya con su ancho, deslizándose y fundiéndose mientras se retira el indicador. Con una pregunta pendiente, la conversación no arranca plegada.
- Smart mapping: los resultados se cargan en una capa en memoria y el SDK propone su simbología (`smartMapping/renderers/type` para valores únicos por el campo de `agent.results.groupBy`, `smartMapping/renderers/heatmap` para densidad); la página solo le pone los colores del sitio. Hay además rejilla de celdas (`featureReduction` de tipo `binning`, coloreada por número de referencias) y clústeres. Se elige con los botones «Referencias · Por sector · Densidad · Rejilla · Clústeres» sobre las fichas, en una sola línea con su leyenda; las capas entran y salen fundiéndose. Si la pregunta pide una vista («enséñame la densidad…», «en una rejilla…», «agrupa…»), Atlas la aplica sola. La capa se retira mientras el agente trabaja, para que solo vea las capas del mapa web.
- **Densidad calibrada**: el máximo del mapa de calor no es el punto más denso de la vista (así cada referencia aislada salía igual de intensa, con un halo), sino `agent.results.heatSaturate` referencias juntas (3 por defecto). Una referencia sola queda en azul tenue y solo las zonas donde se agrupan llegan al tono cálido. El radio (`agent.results.heatRadius`, 46 px por defecto) se fija en la escala en que se dibuja: al alejarse las cercanas se suman y al acercarse se separan.
- Conexiones: los resultados se unen por el camino más corto entre todos, con un trazo que fluye y un destello que lo recorre. Se apagan con el botón «Conexiones».
- Las respuestas se reconocen por lo que el agente filtra en el mapa y por los proyectos que nombra (título, título corto, código o identificador global).
- El asistente se viste con piezas propias en sus ranuras (*slots*): indicador de espera (`message-loading`), botón de enviar (`entry-actions-end`) y «Nueva» (`header-actions-end`); los colores se ajustan con variables de Calcite. Mientras responde, un relieve de curvas de nivel animado (`js/relief.js`) recorre el mapa y la conversación.
- Desde cualquier página, el botón flotante abre el agente con la pregunta ya escrita.
- Requisitos de Esri: usuario con sesión en una organización que tenga activadas las funciones de IA y los agentes (los componentes están en beta); los agentes solo leen capas de entidades y mapas 2D.

## Insights (`insights.html`)

- **Pestañas por concepto**: Seguimiento, Tecnología, Visión IA y Calidad de los Datos. La pestaña abierta va en la dirección (`#tab=ia`). Todos los títulos hablan de las referencias dadas de alta.
- **Seguimiento** es la vista principal: indicadores y carga de trabajo arriba y, debajo, **subpestañas** con una vista cada vez: Seguimiento, Cronograma, Listado, Horas, Equipos, Cómo son, Dónde, Mapa de calor, Qué destaca, Perfil medio, Importe y duración, y Sector y cliente. La subpestaña va en la dirección (`#tab=seguimiento&vista=pHeat`); las que no tienen datos con el filtro actual se ocultan.
- **Barra global**: filtra todas las pestañas por referencias, sector, **estado del proyecto**, «Desde» (año de la fecha de inicio; por defecto el más antiguo) y «Hasta» (año de la fecha de fin; por defecto el último).
- **Criterio temporal**: en Insights cada referencia cuenta en su **fecha de inicio** (cronograma, indicadores por año y filtros Desde/Hasta). Su año es el de esa fecha; el campo Año guardado solo se usa si no hay fecha de inicio. El cronograma muestra inicio y fin.
- **Listas acotadas** (`js/cap.js`): las listas que crecen con cada referencia (seguimiento por estado, cronograma, horas, calidad de los datos) muestran diez filas y ofrecen «Ver 10 más», «Ver todas» y «Ver menos».
- **Listado de referencias** (Seguimiento → Listado): la misma tabla de Seguimiento, con la valoración del cliente (0–10) y su barra en la última columna. Ambas tablas muestran el código (`insights.tracking.code`) y buscan por referencia, cliente, código y los campos de `insights.tracking.search` (p. ej. el de imputación).
- **Importes en indicadores**: completos hasta 999.999 € (107.400 €); desde el millón, abreviados (1,25 M €), con la cifra exacta al pasar el cursor.
- **La IA en el tiempo** (Visión IA): barras apiladas según la fecha de inicio o el fin previsto, por año, cuatrimestre, trimestre o mes, separadas por mundo (solo IA en el GIS, solo GIS en la IA, en los dos mundos y sin IA: cada proyecto cuenta una vez) o por línea de IA.
- **Línea a línea** (Visión IA): una columna por mundo y otra para las acciones globales, con sus líneas de más a menos referencias; las que aún no tienen ninguna se agrupan al pie. Pulsar una línea filtra «Las referencias con IA».
- **Sin importes en Visión IA**: la pestaña no muestra conceptos económicos.
- **Capacidades y palabras clave** (Tecnología): nube de términos, por defecto las palabras clave (o las capacidades, con los botones). Cada término cuenta una vez por referencia, sin distinguir mayúsculas ni tildes; cuanto más se repite, más grande, grueso y luminoso, los más repetidos en el centro y los tres primeros con el acento.
- **Altas y actualizaciones** (Seguimiento → Cronograma, y Mis referencias → Calendario; `js/activity.js`): con las fechas que guarda la capa (alta: `CreationDate` y `Creator`; última edición: `EditDate` y `Editor`; no hay historial de ediciones intermedias). Resumen (altas, actualizadas tras el alta, con actividad en los últimos 7 días, días con actividad y último movimiento); el ritmo de altas y actualizaciones por día, semana o mes según el periodo; una línea de vida por referencia del alta a la última actualización, con «hoy», hace cuánto y quién; y un calendario de los últimos meses con la actividad de cada día: pulsar un día resalta sus referencias. Solo la capa editable guarda la fecha de alta: con la vista se ven solo las actualizaciones.
- **Fichas sin salir de la página** (`js/peek.js`): en Insights, Mis referencias y el Atlas, los enlaces a una ficha (`referencias.html#ref=…`) la abren encima, con «← Volver». Es la ficha de Referencias en modo incrustado (`referencias.html?embed`): solo la ficha, sin menú ni paso a otras referencias. La primera tarda lo que tarda Referencias en cargar; las siguientes se abren al momento. Con Ctrl o Cmd pulsado se abre en una pestaña nueva como siempre.
- **Calidad de los Datos**: indicadores (grado general, referencias al 80 % o más, campos vacíos y campos sin ningún dato, imágenes, ubicación y feedback); **grado general** con su nota (Excelente, Bueno, Mejorable, Insuficiente) y el reparto de las referencias en Completas, Casi completas, A medias y Por completar; **cumplimentación por bloque**: cada referencia frente a los pasos del Editor (`editor.sections`; la ubicación cuenta también el punto y el último bloque, las imágenes o vídeos propios), con lo que falta al pasar el cursor; **campo a campo**: cada campo con el porcentaje de referencias que lo tienen, por bloque; y la tabla de cada referencia con su buscador.
- **Campos que dependen de otro** (`insights.quality.when`): solo se piden cuando se cumple su condición, `{"campo": ["campo_condición", "patrón"]}`. Por defecto, las acciones y los mundos de IA si implica IA, el orden si es destacada, la nota y la cita si el feedback se ha recibido, y el autor y la fecha si la cita está autorizada. Así el porcentaje no penaliza lo que no aplica, en los indicadores y en la tabla.
- **Enlace de feedback**: lleva el código de la referencia y el nombre del cliente (`?codigo=…&cliente=…`); la página guarda ese nombre en el campo `cliente` del servicio de feedback (`feedback.fields.client`). Solo identifica la respuesta: al consolidar no sobrescribe el cliente de la referencia.
- **Autorización de la cita** (feedback): si el cliente permite citar su comentario, la página pública le pide nombre y cargo (campo `feedback.fields.author`, `cita_autor`, si existe en el servicio de feedback). La página anota también el momento de la autorización en `feedback.fields.consentDate` (`fecha_autorizacion`). Al consolidar, el Editor copia a la referencia los campos que se llaman igual (nota, cita, autorización, autor y fecha); si el cliente no autoriza la cita, la fecha y el autor de la referencia se vacían.
- **Filtro global**: la barra de Insights filtra todas las pestañas por una o varias referencias (lista con buscador), además de por sector y años.
- **Seguimiento** (`js/tracking.js`): la carga de trabajo de cada persona del equipo (abiertos, con retraso y cerrados; pulsar una ficha filtra la lista) y la lista de referencias agrupada por estado (por defecto) o por cliente, a elegir con los botones «Agrupar por», con responsable, equipo, inicio, fin previsto y progreso. Se filtra por cualquier columna y se ordena pulsando su cabecera. Una referencia abierta con el fin ya pasado cuenta como «con retraso»; la marca dorada de la barra indica la parte del plazo ya transcurrida.
- **Variación reciente**: cada indicador muestra cuánto ha cambiado en los últimos `insights.recentDays` días, según la fecha de alta del registro en la capa (`CreationDate`). Si la capa no la guarda, compara con el último año.
- **Mapa de calor** (Seguimiento → Mapa de calor): filas y columnas a elegir entre los campos de la capa, con el número en cada celda.
- **Qué destaca en las referencias** (Seguimiento → Qué destaca): radar con un vértice por cada valor del campo elegido; destaca en dorado el que va primero.
- **IA**: sale únicamente de cuatro campos de la capa (ver abajo).
- Los gráficos con varias series usan la paleta `--s1`…`--s5` de `css/style.css`, validada para fondo oscuro y daltonismo; cámbiala allí.

### Cómo se decide qué es IA

Solo con datos de la capa, sin interpretar textos (`config.json → insights.ai`):

| Campo | Tipo | Uso |
|---|---|---|
| `implica_ia` | Sí / No | El proyecto cuenta como «con IA». Si no es «Sí», los otros tres se ignoran. |
| `ia_en_gis` | Sí / No | Pertenece al mundo «IA en el GIS». |
| `gis_en_ia` | Sí / No | Pertenece al mundo «GIS en la IA». Puede estar en los dos. |
| `acciones_ia` | Lista | Lo que se ha hecho con IA; son las «líneas» de los gráficos. |

En el Editor están juntos en la caja dorada «Inteligencia artificial» del paso «Tecnología y alcance»:
tres conmutadores y las acciones como selección múltiple.

La lista de acciones es única para toda la aplicación y está en `insights.ai`: `worlds → actions`
(las propias de cada mundo: sus satélites en el gráfico) y `global → actions` (acciones globales, que
cubren los dos mundos y se dibujan como línea base bajo las esferas, cada una con su contador). El
Editor ofrece la suma de las tres listas; una acción añadida a mano se trata como global.

## Desplegables

Cualquier `<select>` del sitio se muestra con un desplegable propio (`js/select.js`), acorde con el resto de la interfaz. El `<select>` nativo sigue debajo como fuente de verdad, así que el código lo usa igual que siempre (`value`, evento `change`).

## Editor por pasos y autocompletado

- **Eliminar una referencia** (solo la persona propietaria del servicio): botón «Eliminar» en la barra inferior al tener abierta una referencia guardada. Abre un diálogo con lo que se va a borrar (título, cliente, número de adjuntos) y pide escribir ELIMINAR antes de habilitar «Eliminar definitivamente». Borra con `applyEdits` (`deletes`), por POST con el token. Las capacidades del servicio no incluyen el borrado; quien es propietario puede hacerlo igualmente, y si ArcGIS lo rechaza se muestra su mensaje en el diálogo. Las valoraciones del servicio de feedback no se tocan.

El formulario se reparte en pasos (`config.json → editor.sections`); cada paso muestra cuántos campos
tiene rellenos y, al guardar, se abre solo el paso donde falte algo obligatorio. Un campo nuevo en el
servicio aparece sin tocar código en «Otros datos» hasta que se le asigne una sección.

Los pasos se dibujan como una línea de tiempo: una barra luminosa avanza del primero al actual, el
círculo de cada paso se va rellenando con sus campos completados (posición situada o al menos un
adjunto en Ubicación e Imágenes) y lleva un check al completarse. Se puede saltar a cualquier paso o ir
con Anterior/Siguiente; el contenido entra desde el lado hacia el que se avanza. Con
`prefers-reduced-motion` no hay animaciones.

El panel dorado **Atlas · Autocompletado** aparece plegado y se abre al pulsarlo. Rellena lo previsible de tres maneras: describiendo el
proyecto en una frase, pulsando una plantilla o partiendo de otra referencia. Solo escribe en campos
vacíos, marca con ✦ lo que ha puesto y se puede deshacer. Son reglas locales (plantillas, valores de
las listas cerradas y clientes, lugares y tecnologías ya usados en otras referencias): no envía nada
a ningún modelo. Para añadir una plantilla basta con otra entrada en `editor.templates`.

## Feedback del cliente

Dos servicios distintos, unidos por el campo `codigo`:

- **Referencias** (privado): cada referencia tiene su `codigo` y el campo `estado_feedback_cliente`
  (pendiente de envío, pendiente de recibir, recibido).
- **Feedback** (`feedback.itemId`): tabla **pública que solo admite altas**. Nadie sin permisos de
  administración puede consultarla ni modificarla, así que hacerla pública no expone nada.

El recorrido:

1. En el Editor, paso «Cliente y valoración», **Generar enlace** crea `feedback.html?codigo=…` con el
   código de la referencia abierta. Solo se puede generar si el campo «Código» está relleno. Al
   generarlo, el estado pasa a «pendiente de recibir» y se guarda en ese momento en referencias (si
   hay otros cambios sin guardar, viaja con ellos al pulsar Guardar). Desde entonces el enlace queda
   siempre a la vista en ese bloque.
2. El cliente abre el enlace sin sesión, puntúa y comenta. La página da de alta un registro en el
   servicio de feedback con ese código; no lee ni toca el servicio de referencias.
3. De vuelta en el Editor, **Consolidar feedback** busca la respuesta más reciente con ese código y
   copia a la referencia los campos que se llaman igual en los dos servicios (`satisfaccion`,
   `cita_cliente`, `cita_autorizada`…), deja el estado en «recibido» y confirma qué ha cargado. Si no
   hay respuesta, lo dice. Solo puede consolidar quien administra el servicio de feedback (su
   propietario o un administrador de la organización): es la única cuenta a la que el servicio deja consultar.
4. Si el feedback llega por otra vía y se rellena a mano, en cuanto la nota, el comentario y el permiso
   de cita están completos el estado pasa solo a «recibido».

En Insights → Calidad de los Datos se ve el estado del feedback de todos los proyectos y, por referencia, cuántos
campos tiene rellenos, si está situada y si tiene imágenes o vídeos.

`feedback.publicUrl` es la dirección pública del sitio con la que se construye el enlace (ahora
`https://alejandropeq.github.io/Repositorio-Referencias-ADMLsp`). Si se deja vacía, el enlace sale con
la dirección desde la que se edita (por ejemplo `localhost`).

## Cambio de página

Cualquier enlace interno (menú, logotipo, fichas, balizas de la ciudad) cambia de página con un
fundido: la que se va se apaga y la que llega entra suavemente. Lo resuelve `js/app.js` para todo el
sitio; al navegar por código hay que usar `go(url)` en lugar de `location.href` para conservarlo.

Cuando se llega a una página desde el contenido de otra (un proyecto pulsado en un gráfico de
Insights, una baliza de la portada…), la cabecera muestra **← Volver a …**. Las fichas que se abren desde Insights o el Atlas no salen de la página: se abren encima (`js/peek.js`).
Vuelve por el historial del navegador, de modo que la página de origen reaparece como estaba
(pestaña, filtros, desplazamiento) y, si el navegador la conserva en memoria, sin recargarse. Los
enlaces del menú no lo generan: son cambios de sección.

## Barra del Editor

La barra de acciones queda fija abajo, a la altura del botón de Atlas, e incluye el progreso de la
ficha: campos rellenos sobre todos los campos editables que tenga el servicio en ese momento (si se
añaden o quitan campos, el porcentaje se recalcula solo).

## Exportar gráficos como imagen

En Insights, cada panel tiene un botón (flecha de descarga, junto al título) que guarda ese gráfico
como **PNG con fondo transparente** y a triple resolución, pensado para pegarlo en una presentación
de fondo oscuro. La imagen lleva el título y el gráfico, sin controles ni tablas. No hay librerías ni
servidor: `js/export.js` clona el panel con sus estilos calculados, lo mete en un SVG con las
tipografías incrustadas y lo pinta en un lienzo.

## Mis referencias (`mis-referencias.html`)

- **Acceso**: solo el grupo de gestión de las referencias (`arcgis.editorsGroupId`, el mismo que el Editor) y la persona propietaria del servicio. Como ese grupo lee el servicio principal, siempre se tiene la fecha de alta.

- **Quién es quién**: una persona ve las referencias que ha **creado o editado**, según los campos `Creator` (alta) y `Editor` (última edición) de la capa. Esos campos guardan el usuario de ArcGIS, que se traduce a su nombre completo consultando el portal (por POST con el token). Como la capa solo guarda la última edición, una referencia deja de contar como «editada» por alguien si después la edita otra persona (salvo que la haya creado). Las personas del selector son quienes han creado o editado alguna referencia.
- **Filtros por persona**: solo para la persona propietaria. Al elegir a alguien puede ver todas sus referencias, solo las creadas o solo las editadas, y usar los filtros de la lista.
- **Propietario del servicio**: ve todas las referencias y elige a cualquier persona del selector (la lista sale de `editor.options.equipo` más los nombres que aparecen en las referencias). La persona elegida queda en la dirección (`#persona=…`).
- **Perfil** (franja bajo la barra de filtros, sobre los indicadores): avatar (la foto de ArcGIS de quien ha entrado; si no, sus iniciales en un hexágono), referencias, clientes, sectores y destacadas (las suyas marcadas en `references.featuredField`). Un hexágono con las seis tecnologías o los seis servicios más frecuentes (se cambia con los botones): cada vértice es el % de sus referencias que lo usan, y la línea discontinua, la media del equipo. Debajo, lo más frecuente de la otra dimensión con su nivel: Experto (60 % o más de sus referencias), Avanzado (30 % o más) o Iniciado.
- **Los dos mundos de la IA**: el mismo gráfico de Insights → Visión IA (`insights.ai`), con las referencias de la persona. Hay también un indicador «Con IA».
- **Visión IA en detalle**: bajo los dos mundos, un resumen (referencias con IA y su peso, por mundo, acciones distintas, abiertas y finalizadas, como responsable, clientes) y una tarjeta por referencia con IA: mundos, estado y progreso, fin previsto o retraso, acciones de IA, tecnología, equipo y «Ver ficha», que la abre encima sin salir de la página.
- **Calendario**: el cronograma de inicio y fin y, debajo, **altas y actualizaciones** (`js/activity.js`).
- **Barra superior**: solo para la persona propietaria (selector de persona y papel). El resto no la ve; el número de referencias ya está en los indicadores.
- **Vista previa** («Ver como la ve»): la persona propietaria elige a alguien y ve la página exactamente como esa persona, sin selector ni filtros por persona (`#persona=…&como=1`).
- **Horas estimadas** (`horas_estimadas`): columna de la lista (ordenable; cada estado suma las suyas) e indicador con el total y las horas de las abiertas.
- **Indicadores**: referencias, abiertas y finalizadas, con retraso y que vencen pronto (`insights.tracking.soonDays`), progreso medio, valoración media y finalizadas sin feedback.
- **Datos**: quien pertenece a Insights o Editor lee el servicio principal; el resto, la vista. Si la vista no expone `responsable` o `equipo`, la página lo explica.
- Es un filtro de interfaz, no de seguridad: quien tiene sesión puede leer la vista entera igualmente (como en Referencias).

## Referencias (`referencias.html`)

- Se enseñan **todas** las referencias dadas de alta. Destacar sirve para priorizar: las que tienen `destacado` = Sí (`config.json → references.featuredField`) van primero, en el orden de `orden_destacado` (`orderField`), sea cual sea la ordenación elegida, y llevan la marca «★ Destacada» en la lámina, en la lista, en la ficha y en «Últimas referencias» de la portada. `label` es el texto del menú («Referencias»).

## Mis referencias: últimos cambios

- Lista agrupada **por cliente** (por defecto) o **por estado**: cada grupo se despliega con animación y resume estados, progreso, retrasos, valoración y horas.
- Hexágono con tres pestañas: Tecnologías, Servicios e **IA** (todas las acciones de IA de `insights.ai`, aunque estén a cero, en tono cálido claro).
- **Indicadores**, todos sobre referencias, con su icono animado (`js/icons.js`, los mismos de Insights) y el mismo formato: cifras arriba y, al pie, una barra repartida con su leyenda en porcentajes, a la misma altura en todas las fichas. Cada ficha se adapta a su propio ancho (container queries): las etiquetas reservan dos líneas para que cifras, etiquetas y barras queden alineadas entre fichas, y la leyenda nunca se sale (en fichas estrechas usa su texto corto, por ejemplo «T1» en vez de «T1 · ene – mar», y si aun así no cabe se recorta). Mismos indicadores para todo el equipo y para una persona: con una persona, sobre las referencias que ha creado o editado; las altas, solo las que ha creado. Referencias (o referencias creadas) con su reparto en cifras y en la barra: destacadas / sin destacar; **referencias con IA**, destacadas en el tono de la IA, con las que están en los dos mundos (con IA / sin IA); **altas** en el mes, el trimestre y el año en curso, repartidas entre los cuatro trimestres del año (el actual resaltado; solo si la capa trae la fecha de alta); y **valoración media de los clientes** con la cara del robot de los listados según la nota (contento desde 8, neutro desde 5, triste por debajo) y las referencias valoradas (valoradas / sin valorar).
- Vista previa sin barra superior; el aviso de vista previa trae el botón para salir.
- **Vistas en pestañas**: Referencias, Calendario y Visión IA en un solo panel (una a la vez, sin scroll largo). La pestaña queda en la dirección (`#vista=cal`, `#vista=ai`); las que no tienen datos no aparecen.
- **Filtrar desde el perfil**: pulsar un vértice del hexágono, una de las tecnologías o servicios de la derecha, o una línea del gráfico de IA filtra las vistas a las referencias que la tienen (la de IA abre la lista). El filtro se ve junto a las pestañas y se quita con ×. Los indicadores y el perfil no cambian.
- En el gráfico de IA salen todas las acciones globales, también las que aún no tienen proyectos (atenuadas; esas no filtran).

## Vista previa al compartir enlaces

- Cada página lleva etiquetas Open Graph y Twitter con título, descripción e imagen (`resources/images/og-portada.jpg`, 1200 × 630, captura de la portada).
- Las redes no ejecutan JavaScript: la dirección pública (`https://alejandropeq.github.io/Repositorio-Referencias-ADMLsp/`) está escrita en cada `<head>`. Si cambia `feedback.publicUrl`, hay que cambiarla también ahí.
- Para regenerar la imagen: con el servidor local en marcha, `chrome --headless=new --window-size=1200,630 --virtual-time-budget=9000 --screenshot=og-portada.png http://localhost:5173/index.html` y pasarla a JPG.
- Teams, WhatsApp o LinkedIn guardan la vista previa en caché: un enlace ya compartido puede tardar en cambiar (LinkedIn la refresca con su Post Inspector).

## Ficha de referencia

El botón «Ver proyecto» (si hay `url_publica`) va arriba a la derecha de la ficha, en la línea del antetítulo. La ficha de detalle de Referencias destacadas añade, tras los datos básicos:

- **Avance** (solo en curso, según `references.inProgress` sobre el estado o un `progreso` entre 0 y 100): barra de avance y los meses que quedan hasta `fecha_fin`.
- **Innovación y complejidad** (`references.scores`, campos de 1 a 5): matriz con la innovación en horizontal y la complejidad en vertical, el proyecto como punto brillante (con guías a sus ejes) y el resto de referencias valoradas del archivo en gris; los cuadrantes se nombran en `scores.quadrants` (Punteros, Innovación ágil, Retos técnicos, Entrega estándar). Al lado, los dos valores con su nivel. Sin los dos valores no se muestra.
- **IA** (si `implica_ia` es Sí o, sin dato, si alguna tecnología cae en la capa de IA): tarjeta cálida con los dos mundos como círculos que se cruzan (GIS e IA), encendidos según sus campos, y las acciones de IA de cada uno; etiqueta «IA» junto al antetítulo.
- **Tecnología**, en dos pestañas:
  - *Huella*: hexágono grande de las seis capas (`references.techFamilies`: IA, Aplicaciones, Desarrollo, Datos y análisis, Escritorio y Plataforma). Cada eje se mide frente a la referencia que más tiene en esa capa, con la media del archivo en discontinuo; debajo, el total de herramientas, las capas cubiertas y la capa en la que más destaca.
  - *Herramientas*: el catálogo completo (`editor.options.tecnologias` más las que aparezcan en los datos) por capas, encendidas las del proyecto; la barra inferior de cada casilla es lo usada que está en todo el archivo.
  - Los duplicados («Story Maps» y «StoryMaps», «Survey123» y «Survey 123»…) cuentan una vez.
- **Servicios prestados**: aparte de la tecnología y antes que ella, en tarjetas con borde de luz, cuántos del catálogo (`editor.options.servicios`) y en cuántas referencias del archivo aparece cada uno.

El visor de imágenes no muestra el nombre del archivo. Con `prefers-reduced-motion` no hay animaciones.
