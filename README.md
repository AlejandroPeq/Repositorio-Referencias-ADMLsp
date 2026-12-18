# Referencias

Sitio web del equipo de servicios profesionales para enseñar sus referencias: qué proyectos se
han hecho, dónde y con quién. Los datos y las imágenes salen de una capa de entidades alojada
en ArcGIS Online; el sitio es estático, sin build ni dependencias que instalar.

## Páginas

| Página | Acceso | Qué hace |
|---|---|---|
| `index.html` | Abierta; los datos, solo con sesión | Portada a página completa, sin scroll: una ciudad 3D de edificios de cristal sobre un relieve de curvas de nivel, con corrientes de viento y partículas que reaccionan al puntero. Los últimos proyectos aparecen como balizas sobre la ciudad. |
| `referencias.html` | Con sesión y acceso al servicio | Galería en franjas: cada fila es un abanico de láminas que se abren al pasar por ellas, con sus tecnologías en una sola línea (las que caben y «+N» con el resto). Al bajar, la barra de filtros se funde con el menú superior en una sola superficie, sin huecos (igual en Mis referencias e Insights; `is-docked` en `js/app.js`). Con búsqueda, filtros, vista de lista y ficha de detalle con las imágenes adjuntas. |
| `mis-referencias.html` | Grupo de gestión (`arcgis.editorsGroupId`) y propietario del servicio | Mis referencias: las referencias que quien entra ha creado o editado (campos Creator y Editor), con indicadores clave, lista por estado y calendario. La persona propietaria ve todo el equipo y puede elegir a cualquiera |
| `insights.html` | Grupo de Insights o propietario | Insights en pestañas (Tecnología, Visión IA y Calidad de los Datos), siempre sobre las referencias dadas de alta |
| `editor.html` | Propietario o grupo de edición | Alta y modificación de referencias por pasos: los campos de la capa repartidos en secciones, autocompletado con plantillas, ubicación sobre un mapa de ArcGIS, imágenes y vídeos, y el enlace de valoración para el cliente. |
| `feedback.html` | Cliente, sin sesión, con su enlace | Valoración del proyecto: nota de 0 a 10, comentario y permiso para usar los trabajos como referencia demostrable. Se da de alta en un servicio aparte, público y solo de altas. |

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
│   ├── peek.js            Fichas que se abren encima de la página (portada, Insights, Mis referencias y Atlas)
│   ├── activity.js        Altas y actualizaciones: ritmo, líneas de vida y calendario
│   ├── icons.js           Iconos animados de los indicadores (Insights y Mis referencias)
│   ├── kpi.js             Indicadores con un mismo formato (Mis referencias e Insights → Tecnología): cifras, icono y barra repartida con leyenda
│   ├── techver.js         Versión de las tecnologías dentro del literal («ArcGIS Pro v.3.4»)
│   ├── combo.js           Desplegable con buscador para listados largos (Cliente en el Editor)
│   ├── levels.js          Niveles de contribución de Mis referencias (Bronce → Platino), logros y clasificación
│   └── home.js · references.js · insights.js · editor.js
└── resources/
    ├── images/ · videos/ · fonts/
```

## Carga de las páginas

- **Datos en paralelo a la sesión**: en Insights, Referencias, el Editor, la portada y el Atlas los datos se piden en cuanto hay token (`boot({ prefetch })` en `js/app.js`, `auth.onToken` en `js/auth.js`), a la vez que se leen el perfil y los grupos. Mis referencias espera a saber los grupos, porque de ellos depende qué capa lee.
- **Foto de perfil en segundo plano**: no retrasa la página; la cabecera la coloca cuando llega (`user.photo`).
- **Elemento del portal una sola vez**: la comprobación de propietario y la carga de la capa comparten la petición (`auth.item`).
- **Capa, registros y adjuntos a la vez** (`fromService` en `js/data.js`): los adjuntos se piden con la misma condición que los registros; si el servicio no la admite o corta la respuesta, se piden por identificadores.
- Resultado medido en local: Insights pasa de unos 2,5 s a 1,2 s hasta mostrar los datos; Mis referencias, de 2,2 s a 1,7 s.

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
| `site.locale` | Formato de los números (punto para los miles y coma para los decimales). |
| `arcgis.portalUrl` | Portal contra el que se inicia sesión (`https://www.arcgis.com` o el de tu organización). |
| `arcgis.oauthAppId` | Identificador de cliente de la aplicación OAuth. |
| `arcgis.itemId` | Identificador del elemento del servicio en el portal. La web obtiene de él la dirección de la capa (`arcgis.layerIndex`, por defecto 0). El servicio es privado: los datos solo se leen con sesión iniciada y con una cuenta que tenga acceso a él. |
| `arcgis.editItemId` | Identificador de la capa editable y privada. Insights y Editor la usan con sesión iniciada; Referencias, portada y Atlas leen `itemId` (la vista de solo lectura, también privada). |
| `arcgis.featureLayerUrl` | Alternativa a `itemId` (tiene prioridad): URL directa de la capa, terminada en el índice: `…/FeatureServer/0`. |
| `home.latestCount` | Cuántas referencias muestra el panel «Últimas referencias» de la portada (todas, las más recientes; las destacadas llevan su marca). Las balizas de la ciudad salen de ellas. |
| `insights.tech` | Para los indicadores de Tecnología: `cloud` (tecnología de la nube, «ArcGIS Online»), `onPremise` («ArcGIS Enterprise») y `dev` (lista de tecnologías que suponen desarrollo a medida: SDK, API de Python, Notebooks, ArcPy…). Se comparan sin mayúsculas, tildes ni espacios. |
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
| `insights.quality` | Calidad de los Datos: `when`, los campos que solo se piden si se cumple otro (`{"campo": ["campo_condición", "patrón"]}`). |
| `insights.tracking` | Listado de Mis referencias (y avance en la ficha de Referencias): `progress` (campo de la capa con el progreso, de 0 a 100), `soonDays` (días para avisar de que una referencia abierta vence pronto), `code` y `search` (campos por los que busca el listado). |
| `arcgis.where`, `arcgis.orderByFields`, `arcgis.maxRecords` | Filtro, orden y tope de la consulta. |
| `arcgis.editorsGroupId` | Grupo de ArcGIS (puede ser privado) cuyas personas pueden entrar en el Editor, además de la propietaria del servicio. Insights sigue reservado a la propietaria. Para que puedan guardar, la capa editable (`arcgis.editItemId`) debe estar compartida con ese grupo con permiso de edición. |
| `editor` | Mapa de ubicación del Editor: `basemap`, `center` y `zoom` de partida y `pointZoom` al abrir una referencia. |
| `editor.sections` | Pasos del Editor: `name`, `hint` y `fields` (nombres reales de los campos, en orden). `kind: "location"` añade el mapa y `kind: "media"` los adjuntos. `rows`: grupos de campos que van juntos en una sola fila (`[["campo1", "campo2"]]`); con menos ancho pasan a dos por fila y, en móvil, a uno. Los campos de la capa que no figuren en ninguna sección salen solos en «Otros datos». |
| `editor.templates` | Plantillas del autocompletado: `name`, `hint`, `keywords` (palabras que la activan al describir el proyecto) y `values` (campo → valor; en campos con lista cerrada, el nombre del valor). |
| `editor.masters` | Listados maestros del CRM por campo (hoy `client`): `itemId` (tabla alojada, no pública), `field` (columna del nombre), `noun` y `one` (textos: «clientes» / «cliente») y `strict` (por defecto `true`: solo se guarda un valor de la lista). El campo pasa a ser un desplegable con buscador. `fill` rellena otros campos al elegir el valor: `{"campo": {"field": "columna"}}`. Si el campo tiene dominio en la capa, manda el dominio. |
| `editor.versions` | Campos de `editor.options` en los que cada valor elegido admite su versión, opcional (hoy `tecnologias`). Se escribe solo el número y se guarda en el mismo literal: «ArcGIS Pro v.3.4, ArcGIS Online». |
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

## Móvil

Hasta 820 px de ancho la adaptación se hace solo con CSS (bloque «MÓVIL Y TABLETA ESTRECHA» al final de `css/style.css`):

- **Cabecera en dos filas**: arriba, el logotipo de la empresa, la marca del equipo y el acceso (avatar y campana, sin el nombre); debajo, los enlaces repartidos a todo el ancho, sin los símbolos de delante y con letra algo menor para que quepan todos a la vez (comprobado a 375 y 360 px; en pantallas aún más estrechas la tira se puede deslizar). `--nav-h` pasa a 102 px y todo lo que depende de él (márgenes de las páginas, barras fijas, avisos) se ajusta solo. La única línea de JS (`js/app.js`) centra en la tira el enlace de la página actual.
- **Portada**: sin las balizas sobre la ciudad ni los botones de capas; el texto abajo sobre un velo, los dos botones a todo el ancho, las cifras en tres columnas iguales y Atlas fijo en la esquina inferior. En pantallas bajas (≤ 700 px de alto) se omiten la entradilla y la nota de las cifras para que todo quepa sin desplazar.
- **Portada** (además): sin las cifras; «Últimas referencias» en filas compactas con imagen, año, cliente y título.
- **Referencias**: el modo lista muestra número, título con el cliente debajo y año, con el + de colección siempre visible y sin desplazamiento lateral. Al bajar más de una pantalla aparece un botón redondo para **volver arriba** (en todas las anchuras; `js/references.js`).
- **Ficha**: se desplaza entera (galería arriba y datos debajo), así los datos suben hasta arriba; al cambiar de ficha vuelve al principio. La barra superior va con iconos (editar, colección, copiar enlace, anterior, siguiente y cerrar) y el visor oculta la lupa y el contador.
- **Paneles de Mis referencias e Insights**: sin las notas junto al botón de maximizar, menos relleno, pestañas a todo el ancho con el mismo aire a cada lado y filtros del listado en dos columnas. En *Calidad de los datos · Por bloque* la tabla cabe entera: nombre corto, columnas estrechas y el título de cada bloque en vertical.
- **Atlas abierto**: ocupa el ancho de la pantalla con su margen; el campo se ajusta al hueco que deja el botón y las sugerencias van encima con el mismo ancho. La portada lleva además 12 px más de margen a cada lado.
- **Contenido de los paneles con pestañas**: usa todo el ancho (en escritorio va sangrado bajo las pestañas). El **listado de seguimiento** pasa de tabla a fichas: nombre y pendientes arriba, y responsable, equipo, fechas, horas, progreso y valoración en dos columnas con su etiqueta. En el **calendario**, la cuadrícula del mes reparte los siete días a todo el ancho, la columna de nombres es más estrecha y bajo la tira por día solo van la primera y la última fecha.
- **Botones de solo icono** (barra de la ficha, Descartar y Eliminar): el icono se dibuja ocupando todo el botón y centrado; el texto oculto ya no lo desplaza.
- **Sin botones de maximizar** en ningún panel. La cabecera de **Clasificación** (medalla del equipo, título y cifras) va centrada, y en **Visión IA** el mapa de comunidades va justo bajo su título (en escritorio se alinea con las circunferencias de al lado).
- **Listado / Cuadrante** ocupa todo el ancho, con los dos botones a partes iguales. En **Insights**, las tres pestañas se reparten el ancho (el texto largo pasa a dos líneas) y los filtros van en dos columnas con su nombre encima: Referencias a todo el ancho, luego Sector y Estado, Desde y Hasta, y el recuento centrado debajo.
- **Mis referencias**: sin la escalada; en Calendario las cifras van en dos columnas iguales y «último movimiento» a todo el ancho.
- **Editor**: la lista de referencias va en un **panel lateral** que se abre con el botón «Referencias» y se cierra al elegir una, con ✕, tocando fuera o con Esc (`js/editor.js`, clase `is-elist`). Los pasos se ven solo como círculos numerados (el nombre del paso ya encabeza los campos) y la barra inferior va en dos filas: progreso con Descartar y Eliminar como dos iconos redondos iguales, juntos a la derecha, y Anterior, Siguiente y Guardar a partes iguales. Atlas flotante no se muestra en el Editor para no tapar la barra.

## Publicar

Al ser estático vale cualquier alojamiento de ficheros (GitHub Pages, un bucket, IIS…). Basta
con subir la carpeta y añadir la URL final a las URL de redireccionamiento de la aplicación OAuth.

## Imágenes y vídeos

Los adjuntos de cada referencia se clasifican por su tipo: imágenes (JPG, PNG, WebP, GIF, AVIF, SVG) y vídeos (MP4, WebM, MOV, M4V, OGV). El resto de ficheros se ignora. La ficha de detalle los muestra con el visor de `js/media.js`:

- El medio ocupa toda la sección izquierda de la ficha, con los controles flotando encima. Al mover el cursor se desplaza el encuadre; «Encajar» (`A`) lo muestra entero.
- Se pasa de un medio a otro con las flechas laterales o del teclado, la rueda, deslizando o desde la tira de miniaturas. Las pestañas separan imágenes y vídeos.
- Imágenes: lupa (clic o `Z`) con zoom hacia el cursor y desplazamiento.
- **Copiar imagen**: el botón «Copiar» del visor (o `Ctrl+C` / `Cmd+C` si no hay texto seleccionado) lleva la imagen a la vista al portapapeles, entera y sin el recorte del visor, para pegarla en un documento, un correo o un chat. Se copia en PNG, el formato que aceptan todos los portapapeles, con 2.560 px como máximo en su lado mayor (`COPY_MAX` en `js/media.js`). No aparece en los vídeos ni en las referencias sin imágenes, y necesita HTTPS (o localhost). La imagen se descarga con el token en un POST, nunca en la dirección. En móvil es un botón de solo icono.
- Vídeos: arrancan solos, en bucle y sin sonido. «Activar sonido», abajo a la derecha (o `M`), lo pone sin cortar el vídeo y vale para los demás vídeos de esa referencia; pulsar el vídeo o `Espacio` lo pausa. Todo va en una sola barra de cristal: al ver un vídeo, su miniatura se despliega en la tira y pasa a ser la línea de tiempo, con sus fotogramas (se pulsa o se arrastra para saltar), y el resto de medios sigue a los lados.
- Con el visor ampliado, «Ocultar controles» (`H`) deja solo la imagen o el vídeo: se van la tira, los botones y la barra de la ficha. Un botón discreto arriba a la derecha, `H` o `Esc` los devuelven. Se mantiene al pasar de medio o de referencia y, al reducir el visor, vuelven solos.
- `F` amplía el visor a toda la ficha; `Esc` cierra lupa, devuelve los controles ocultos, y cierra ampliación y ficha, por ese orden.

Para que un vídeo se vea en cualquier navegador conviene MP4 con H.264 o WebM. El Editor convierte los MP4 y MOV al añadirlos (ver «Optimizar imágenes y vídeos al subir»).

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
- El mapa no se acerca a cada resultado: al llegar la respuesta vuelve al encuadre de partida (ámbito nacional) y las balizas señalan dónde está cada referencia. Pulsar la tarjeta de una referencia la sitúa en el mapa, acercando solo hasta `agent.situateScale`. Volver a pulsar la referencia seleccionada (tarjeta, baliza o clúster) la deselecciona y el mapa vuelve a encuadrar todos los resultados.
- **Pregunta desde otra página** (lanzador flotante): el Atlas abre directamente con las curvas de nivel en movimiento sobre un velo opaco, sin enseñar antes el mapa, y así sigue mientras el agente trabaja; el mapa aparece con la respuesta. Si el asistente no llega a ponerse a trabajar en 15 segundos, el velo se retira. Al cargar, el modo guardado se aplica antes de mostrar nada y el panel de conversación espera fuera de la pantalla: entra una sola vez, ya con su ancho, deslizándose y fundiéndose mientras se retira el indicador. Con una pregunta pendiente, la conversación no arranca plegada.
- Smart mapping: los resultados se cargan en una capa en memoria y el SDK propone su simbología (`smartMapping/renderers/type` para valores únicos por el campo de `agent.results.groupBy`, `smartMapping/renderers/heatmap` para densidad); la página solo le pone los colores del sitio. Hay además rejilla de celdas (`featureReduction` de tipo `binning`, coloreada por número de referencias) y clústeres. Se elige con los botones «Referencias · Por sector · Densidad · Rejilla · Clústeres» sobre las fichas, en una sola línea con su leyenda; las capas entran y salen fundiéndose. Si la pregunta pide una vista («enséñame la densidad…», «en una rejilla…», «agrupa…»), Atlas la aplica sola. La capa se retira mientras el agente trabaja, para que solo vea las capas del mapa web.
- **Densidad calibrada**: el máximo del mapa de calor no es el punto más denso de la vista (así cada referencia aislada salía igual de intensa, con un halo), sino `agent.results.heatSaturate` referencias juntas (3 por defecto). Una referencia sola queda en azul tenue y solo las zonas donde se agrupan llegan al tono cálido. El radio (`agent.results.heatRadius`, 46 px por defecto) se fija en la escala en que se dibuja: al alejarse las cercanas se suman y al acercarse se separan.
- Conexiones: se unen las referencias que comparten tecnologías (comparadas sin mayúsculas, tildes ni espacios), con un trazo que fluye y un destello que lo recorre; el trazo es más grueso cuantas más comparten. Para no llenar el mapa de líneas, cada una se une a las que más tecnologías comparte (árbol de expansión máxima; a igualdad, la más cercana) y las que no comparten ninguna quedan sueltas. Se apagan con el botón «Conexiones».
- «Ocultar fichas» (junto a «Limpiar»): esconde la tira de fichas para ver solo el mapa; quedan el contador y los botones para volver a mostrarlas. Solo existe con mapa (en «Solo conversación» las fichas son el resultado) y cada consulta nueva vuelve a mostrarlas.
- Las respuestas se reconocen por lo que el agente filtra o resalta en el mapa, por los identificadores de las tablas de su respuesta (columna OBJECTID, el campo identificador de la capa o su alias, o una cabecera traducida como «ID» o «Identificador»; solo valen números enteros, para no confundirlos con códigos de proyecto: a veces solo devuelve eso) por los proyectos que nombra (título, título corto, código o identificador global) y por los que destaca en negrita por su cliente o su lugar («**Fuenlabrada** — SAT»): cada palabra con sentido del término tiene que aparecer entera en el cliente, la ciudad o el título, y las siglas cortas sueltas («SAT», «IA», «MCP») no cuentan. Al empezar cada pregunta, Atlas retira su propio resaltado de las capas del mapa web, para que el efecto que haya al responder sea siempre el del agente (si el agente aplicaba el mismo resaltado encima del de Atlas, no se distinguía y los resultados dejaban de verse en el mapa).
- **Respuestas que solo cuentan** («Se han realizado **2 servicios de IA Boot Sprint**»): si la respuesta no nombra proyectos pero destaca en negrita un valor de categoría (servicio, tecnología, acción de IA, capacidad, tipo, sector, estado o palabra clave), se muestran las referencias que lo tienen. Si tampoco hay negrita y la pregunta pedía verlas («muéstramelos en el mapa»), se busca la categoría en la pregunta. Las siglas de dos letras («IA») no bastan por sí solas, y de dos valores que se solapan gana el más largo. Si la pregunta va de IA (IA, inteligencia artificial, GeoIA, agéntico, MCP, asistentes), de las reconocidas por categoría solo se enseñan las que implican IA (`insights.ai.field`): así una respuesta que cita «SAT» no enciende todas las referencias con SAT.
- El asistente se viste con piezas propias en sus ranuras (*slots*): indicador de espera (`message-loading`), botón de enviar (`entry-actions-end`) y «Nueva» (`header-actions-end`); los colores se ajustan con variables de Calcite. Mientras responde, un relieve de curvas de nivel animado (`js/relief.js`) recorre el mapa y la conversación.
- Desde cualquier página, el botón flotante abre el agente con la pregunta ya escrita.
- Requisitos de Esri: usuario con sesión en una organización que tenga activadas las funciones de IA y los agentes (los componentes están en beta); los agentes solo leen capas de entidades y mapas 2D.

## Insights (`insights.html`)

- **Pestañas por concepto**: Tecnología, Visión IA y Calidad de los Datos (la pestaña Seguimiento y todas sus vistas se han retirado; el seguimiento de cada persona vive en Mis referencias). La pestaña abierta va en la dirección (`#tab=ia`). Todos los títulos hablan de las referencias dadas de alta.
- **Barra global**: filtra todas las pestañas por referencias, sector, **estado del proyecto**, «Desde» (año de la fecha de inicio; por defecto el más antiguo) y «Hasta» (año de la fecha de fin; por defecto el último).
- **Criterio temporal**: en Insights cada referencia cuenta en su **fecha de inicio** (indicadores por año, la IA en el tiempo y filtros Desde/Hasta). Su año es el de esa fecha; el campo Año guardado solo se usa si no hay fecha de inicio.
- **Listas acotadas** (`js/cap.js`): las listas que crecen con cada referencia (calidad de los datos en Insights, listado y calendario de Mis referencias) muestran diez filas y ofrecen «Ver 10 más», «Ver todas» y «Ver menos».
- **Vistas en pestañas en Visión IA** (como Mis referencias y Calidad de los Datos, con la barra en la cabecera del panel): *Referencias con IA*, la vista por defecto, y *La IA en el tiempo*. Pulsar una línea en los dos mundos o en «Línea a línea» abre la pestaña de referencias filtrada por esa línea.
- **La IA en el tiempo** (Visión IA): barras apiladas según la fecha de inicio o el fin previsto, por año, cuatrimestre, trimestre o mes, separadas por mundo (solo IA en el GIS, solo GIS en la IA, en los dos mundos y sin IA: cada proyecto cuenta una vez) o por línea de IA.
- **Proyectos con IA** (Visión IA): con el mismo lenguaje que «Los dos mundos de la IA»: el anillo con el peso de la IA y sus cifras; *Dónde está la IA*, un mapa teselado de hexágonos (uno por comunidad o ciudad autónoma, según el campo región; `aiHero` y `hexmap` en `js/charts.js`, el mismo panel que en Mis referencias) cuyo relleno cálido crece con los proyectos con IA, con borde discontinuo las comunidades con referencias pero sin IA y, en el tooltip, las líneas de IA de cada una (si alguna referencia con IA no tiene región reconocible, se indica en el título).
- **Línea a línea** (Visión IA): una columna por mundo y otra para las acciones globales, con sus líneas de más a menos referencias; las que aún no tienen ninguna se agrupan al pie. Pulsar una línea filtra «Las referencias con IA».
- **Sin importes en Visión IA**: la pestaña no muestra conceptos económicos. Tampoco «Con qué la hacemos» ni «Dónde aplicamos cada línea», retirados: la tecnología se ve en la pestaña Tecnología y cada línea en «Línea a línea».
- **Indicadores de Tecnología** (`js/kpi.js`, el mismo formato que Mis referencias, todos alineados): *amplitud* (tecnologías por referencia de media y en la más amplia; la barra reparte las referencias con hasta 3 tecnologías, de 4 a 6 y 7 o más); *despliegue* (referencias con ArcGIS Online, con ArcGIS Enterprise e híbridas con las dos; la barra reparte solo Online, híbrido y solo Enterprise); *desarrollo a medida* (referencias con SDK, API de Python, Notebooks…, frente a solo configuración, y la herramienta más usada); y referencias con IA. Qué tecnología cuenta como nube, organización o desarrollo: `insights.tech`.
- **Capacidades y palabras clave** (Tecnología): nube de términos, por defecto las palabras clave (o las capacidades, con los botones). Cada término cuenta una vez por referencia, sin distinguir mayúsculas ni tildes; cuanto más se repite, más grande, grueso y luminoso, los más repetidos en el centro y los tres primeros con el acento.
- **Altas y actualizaciones** (Mis referencias → Calendario; `js/activity.js`): con las fechas que guarda la capa (alta: `CreationDate` y `Creator`; última edición: `EditDate` y `Editor`; no hay historial de ediciones intermedias). Resumen (altas, actualizadas tras el alta, con actividad en los últimos 7 días, días con actividad y último movimiento); el ritmo de altas y actualizaciones por día, semana o mes según el periodo; una línea de vida por referencia del alta a la última actualización, con «hoy», hace cuánto y quién; y un calendario de los últimos meses con la actividad de cada día: pulsar un día resalta sus referencias. Solo la capa editable guarda la fecha de alta: con la vista se ven solo las actualizaciones.
- **Fichas sin salir de la página** (`js/peek.js`): en la portada (últimas referencias y balizas, con sesión), Insights, Mis referencias y el Atlas, los enlaces a una ficha (`referencias.html#ref=…`) la abren encima, con «← Volver». Es la ficha de Referencias en modo incrustado (`referencias.html?embed`): solo la ficha, sin menú, pero con las mismas opciones que en Referencias: contador, anterior y siguiente (también con ←/→), Editar, copiar el enlace, y en el visor ampliar, ocultar controles, lupa y copiar la imagen. La primera tarda lo que tarda Referencias en cargar; las siguientes se abren al momento. Con Ctrl o Cmd pulsado se abre en una pestaña nueva como siempre.
- **Alineación bajo las pestañas (todo el sitio)**: la pastilla de la primera pestaña va al borde del panel y el contenido de debajo arranca donde su texto (el relleno interior de la pestaña): Mis referencias (todas sus vistas) y los paneles con pestañas de Insights (Visión IA y Calidad de los Datos).
- **Mismo criterio que Mis referencias en todo Insights**: vistas en pestañas dentro de la cabecera del panel; y todo buscador, filtro o control de gráfico (la IA en el tiempo) va en la misma barra: el recuento en acento arriba y, debajo, una caja con cada campo con su etiqueta encima y el mismo alto (`.trk__tools`, `.trk__fbar`, `.trk__f`; los controles de gráfico usan `.panel__tools` con ese mismo aspecto).
- **Calidad de los Datos**: sin fila de indicadores arriba; todo empieza en el panel del **grado general**, a todo el ancho: el anillo con su nota (Excelente, Bueno, Mejorable, Insuficiente), el reparto de las referencias en Completas, Casi completas, A medias y Por completar, y ocho indicadores con su barra cuando son una proporción (campos que cuentan, campos vacíos, campos completos en todas, campos sin ningún dato, referencias al 80 % o más, con imágenes o vídeo, situadas en el mapa y feedback recibido). Debajo, un panel con dos pestañas en su cabecera, como en Mis referencias, porque las dos vistas crecen con cada referencia: **Por bloque** (cada referencia frente a los pasos del Editor, `editor.sections`; la ubicación cuenta también el punto y el último bloque, las imágenes o vídeos propios; lo que falta al pasar el cursor) y **Cada referencia** (la tabla de cada referencia; se filtra con la barra global de Insights, sin buscador propio).
- **Campos que dependen de otro** (`insights.quality.when`): solo se piden cuando se cumple su condición, `{"campo": ["campo_condición", "patrón"]}`. Por defecto, las acciones y los mundos de IA si implica IA. La nota, la cita y el resto de campos de Cliente y valoración cuentan siempre. Así el porcentaje no penaliza lo que no aplica, en los indicadores y en la tabla.
- **Campos opcionales** (`insights.quality.optional`): los que puede ser correcto dejar vacíos. No cuentan nunca, rellenos o no, en ningún recuento: pasos y barra del Editor (donde llevan «· opcional» junto al nombre), Calidad de los datos, pendientes y puntos de nivel. Por defecto: `subsector`, `orden_destacado` y `url_repositorio`. El Editor aplica también `when`: un campo que no corresponde a la referencia no suma ni en lo hecho ni en el total.
- **Imágenes y vídeos** cuentan como un campo más en todos los recuentos: está completo con al menos una imagen o un vídeo propio (un PDF no basta). En el Editor, su paso muestra 0/1 o 1/1 y el número de adjuntos. El contador del menú y las notificaciones lo consultan con `queryAttachments`; si esa consulta falla, no lo tienen en cuenta.
- **Campos obligatorios** (`editor.required`): además del nombre del proyecto, los de esta lista llevan `*` y hacen falta para guardar. Por defecto, ninguno. Si al guardar falta uno, o un enlace está mal escrito, se abre su paso y el aviso sale debajo del campo con el estilo de la web; se quita al corregirlo.
- **Enlace de feedback**: lleva el código de la referencia y el nombre del cliente (`?codigo=…&cliente=…`); la página guarda ese nombre en el campo `cliente` del servicio de feedback (`feedback.fields.client`). Solo identifica la respuesta: al consolidar no sobrescribe el cliente de la referencia.
- **Fecha de registro** (feedback): cada envío guarda el momento en que se hace en `feedback.fields.sentDate` (`fecha_registro_feedback`), autorice o no el cliente. Es independiente de la fecha de autorización. Al consolidar se copia a la referencia, como día, en el campo del mismo nombre.
- **Autorización** (feedback): la página pública pregunta si se pueden utilizar los trabajos realizados en el servicio como referencia demostrable. No depende de que haya comentario. La respuesta va a `feedback.fields.consent` (`cita_autorizada`: Sí, No o Pendiente si no contesta). Si dice que sí, se pide nombre y cargo (`feedback.fields.author`, `cita_autor`) y se anota el momento en `feedback.fields.consentDate` (`fecha_autorizacion`). Los campos conservan su nombre original, de cuando se preguntaba por citar el comentario. Al consolidar, el Editor copia a la referencia los campos que se llaman igual; si el cliente no autoriza, la fecha y el autor de la referencia se vacían.
- **Filtro global**: la barra de Insights filtra todas las pestañas por una o varias referencias (lista con buscador), además de por sector y años.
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
| `servicios` | Lista | Un servicio prestado que es también una línea de IA (los de `insights.ai.worlds[].actions` y `insights.ai.global.actions`, p. ej. «IA Boot Sprint») cuenta en esa línea aunque no esté en `acciones_ia`. Sin distinguir mayúsculas ni tildes (`aiLinesOf` en `js/data.js`; lo usan Insights, Mis referencias y la ficha). |

En el Editor están juntos en la caja dorada «Inteligencia artificial» del paso «Tecnología y alcance»:
tres conmutadores y las acciones como selección múltiple.

La lista de acciones es única para toda la aplicación y está en `insights.ai`: `worlds → actions`
(las propias de cada mundo: sus satélites en el gráfico) y `global → actions` (acciones globales, que
cubren los dos mundos y se dibujan como línea base bajo las esferas, cada una con su contador). El
Editor ofrece la suma de las tres listas; una acción añadida a mano se trata como global.

## Desplegables

Cualquier `<select>` del sitio se muestra con un desplegable propio (`js/select.js`), acorde con el resto de la interfaz. El `<select>` nativo sigue debajo como fuente de verdad, así que el código lo usa igual que siempre (`value`, evento `change`).

## Listados maestros (CRM)

Los valores de Cliente deben coincidir con el maestro interno de la compañía. Están en una **tabla alojada de ArcGIS Online que no es pública** (`config.json` → `editor.masters.client.itemId`), compartida solo con el grupo de gestión. En el proyecto no hay ninguna copia del listado.

- **Seguridad**: quién puede leer la tabla lo decide cómo está compartido el elemento en ArcGIS Online, no la web. `masterValues()` (`js/data.js`) solo la pide en el Editor, con sesión, con el token por POST y pidiendo solo la columna del nombre y las de `fill`. Queda en memoria mientras la página está abierta; no se guarda en el navegador.
- **Actualizarla**: en la página del elemento, «Actualizar datos». El Editor la vuelve a leer cada vez que se abre. La columna debe seguir llamándose como diga `field`.
- **En el Editor** (`js/combo.js`): el campo es a la vez buscador y desplegable. Filtra sin tildes ni mayúsculas, con todas las palabras en cualquier orden, y resalta lo encontrado. Las opciones se pintan de 80 en 80 al desplazarse, así que admite miles de nombres. Flechas e Intro eligen, Escape cierra y Tab se queda con la opción marcada. Si lo escrito coincide con un valor salvo tildes o mayúsculas, se corrige al salir. Un valor que no está en la lista no deja guardar y el aviso lo explica.
- **Sector sale del cliente** (`fill`): al elegir el cliente se rellena con la columna `sector` de la tabla, marcado como autocompletado (✦), y sustituye al que hubiera. Abrir una referencia no cambia nada y después se puede corregir a mano. Manda el listado: los valores del dominio de Sector deben llamarse exactamente igual que los de la tabla. Mientras alguno falte en el dominio, se pone y se guarda el texto del listado tal cual, y el desplegable lo enseña aunque no esté entre sus opciones. Si el CRM no trae sector para ese cliente, se avisa debajo del campo.
- **Si el campo tiene dominio en la capa**, manda el dominio. Es el caso de Sector: sus valores se cambian en la capa.
- **Si la tabla no se puede leer** (sin permiso o sin servicio), el campo sigue como texto con sugerencias de las referencias y lo avisa debajo.

## Editor por pasos y autocompletado

- **Optimizar imágenes y vídeos al subir**. Imágenes (`js/imgopt.js`, paso de imágenes y vídeos): activado por defecto. Al añadir una imagen, el navegador la reduce al ancho máximo elegido (1.600 px recomendado, 1.920 o 2.400) y la recomprime con la calidad elegida (Equilibrada, Alta o Ligera); cada miniatura enseña el peso antes y después, y debajo se resume lo que se ahorra. Respeta la orientación de la foto y quita el resto de metadatos (también la ubicación GPS). Si la imagen tiene transparencia se queda en PNG; GIF y SVG no se tocan, y si el resultado no pesa menos se sube el original. Las opciones se recuerdan en el navegador y, al cambiarlas, se rehacen las imágenes en cola.
  - *Recortar, opcional* (`js/crop.js`): con imágenes en cola aparecen «Recortar imágenes» y un botón en cada miniatura. Se elige la parte que se sube dibujando, moviendo o ajustando un marco (ratón, dedo o teclado), libre o con proporción original, 16:9, 4:3 o 1:1; se ven los píxeles que quedan y se avisa si son pocos (menos de 800 de lado mayor). Con varias imágenes se pasa de una a otra y se aplican todas a la vez. El corte sale siempre de la imagen original y en el mismo paso que la optimización, así que se comprime una sola vez y se puede ajustar o quitar hasta guardar; a ArcGIS solo llega la parte elegida. Sin optimización también funciona: conserva el tamaño del recorte. GIF y SVG se suben enteros. Si un recorte fallara, la imagen se quita de la lista y se avisa: nunca se sube entera en su lugar.
  - *Vídeos* (`js/vidopt.js`): se vuelven a codificar a MP4 (H.264) con 720 px de lado corto (recomendado) o 1.080, y como mucho 30 imágenes por segundo. Se hace en el navegador con WebCodecs, sin bibliotecas externas y sin enviar el vídeo a ningún sitio. El peso se ajusta a la duración para quedar por debajo de 10 MB cuando se puede sin perder demasiada calidad; si aun así pesa más, se avisa. El límite de 10 MB por adjunto que indica Esri (`MAX_FILE` en `js/vidopt.js`) se explica en el propio panel, con los segundos de vídeo que caben según el tamaño elegido; lo que lo supere, también imágenes y PDF, se marca en su miniatura y en un aviso con qué hacer. No se impide guardar: si ArcGIS lo rechaza, los datos quedan guardados. El sonido AAC se copia tal cual, y se respetan el giro y los recortes del móvil. Los HEVC del iPhone pasan a verse en cualquier navegador. Van de uno en uno, con su avance en la miniatura, y mientras tanto se puede seguir rellenando la ficha.
  - *Se suben tal cual*, con el motivo debajo: WebM y otros formatos que no sean MP4 o MOV, sonido que no sea AAC, vídeos con montajes internos, navegadores sin WebCodecs y vídeos que ya eran ligeros.
  - *Subida* (`addImage` en `js/data.js`): cada miniatura muestra su avance. No hay un tiempo máximo fijo: se corta si pasa un minuto sin avanzar. Si falla un adjunto, los datos ya están guardados y volver a pulsar Guardar sube solo lo que falta, sin crear otra referencia.
- **Cambiar el autor de una referencia** (solo la persona propietaria del servicio): bajo el título, «Dada de alta por» con el nombre de quien la creó (campo `Creator` del control de editores) y el botón «Cambiar». El diálogo ofrece los miembros del grupo de gestión (`arcgis.editorsGroupId`, el que da acceso al Editor; `auth.groupMembers`) y las personas que ya aparecen como autoras o editoras, u otro usuario de ArcGIS por su nombre de usuario. ArcGIS no deja editar `Creator`, así que `reassignCreator` (en `js/data.js`) sigue el procedimiento de Esri por la API de administración del servicio (`…/rest/admin/services/…/updateDefinition`, que solo acepta a la propietaria): desactiva el control de editores, hace editable el campo, guarda el nuevo autor y lo deja todo como estaba, aunque el cambio falle. Mientras dura (unos segundos), lo que guarde otra persona no queda registrado con su nombre. Si el proceso se corta a medias, al abrir el Editor la propietaria ve un aviso con el botón «Reactivar». La referencia pasa a contar como de la persona elegida en Mis referencias, sus niveles y la clasificación.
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

### Versiones de las tecnologías

- Cada tecnología elegida lleva al lado una casilla para su versión. Es opcional y no toma el foco al elegir, así que se siguen marcando varias seguidas; Intro pasa a la casilla siguiente.
- Solo admite cifras y hasta dos puntos, con un máximo de 6 caracteres (`5`, `12.2`, `10.9.1`). La coma se convierte en punto. El «v.» se añade al guardar: `ArcGIS Pro v.3.4, ArcGIS Online`.
- `js/techver.js` separa y une nombre y versión. Al leer los datos, `technologies` lleva los nombres sin versión, para que filtros, Insights, referencias parecidas, huella y conexiones del Atlas cuenten «ArcGIS Pro v.3.4» y «ArcGIS Pro» como la misma; `techVer` lleva la versión de cada nombre y `techFull` los literales guardados.
- La versión se ve en la ficha (pestaña Herramientas y avisos de la Huella) y el buscador de Referencias la encuentra («enterprise 11.3»).
- Al partir de otra referencia se copian las tecnologías, pero no sus versiones.
- El campo de la capa admite 500 caracteres en total: si no cabe más, el Editor lo avisa al elegir.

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
   Por eso este paso solo lo ve la persona propietaria del servicio; para el resto, el flujo termina en el paso 2.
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

**Áreas de texto** (`js/grow.js`): su alto es siempre el del contenido, también al pegar, al autocompletar, al cambiar de referencia o de ancho; crecen y encogen con una transición y no hay tirador ni barra de desplazamiento. El hilo de luz del borde inferior marca cuánto del límite del campo se lleva gastado (pasa a cálido desde el 90 %) y al escribir aparecen las palabras y los caracteres que quedan. La línea que se escribe no queda nunca bajo la barra fija. El comentario del cliente y el texto de portada de las colecciones se ajustan solo con CSS (`field-sizing`).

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
- **Filtros por persona**: solo para la persona propietaria. Al elegir a alguien ve todas sus referencias (creadas o editadas, sin distinción) y puede usar los filtros de la lista.
- **Propietario del servicio**: ve todas las referencias y elige a cualquier persona del selector (la lista sale de `editor.options.equipo` más los nombres que aparecen en las referencias). La persona elegida queda en la dirección (`#persona=…`).
- **Nivel de contribución** (franja bajo la barra de filtros, `js/levels.js`, `config.json → levels`): cada persona suma puntos por las referencias que **ha creado** y escala de **Bronce → Plata → Oro → Platino** (desde 0, 700, 2.500 y 6.000 puntos: con unas 5 referencias dadas de alta se está en Plata; Oro pide unas 15 y Platino unas 30), cada nivel en tres fases (I, II, III).
  - *Puntos* (`levels.points`), por referencia creada: alta 100 · campos rellenos hasta 120, en proporción a los campos editables rellenos (los condicionados por `insights.quality.when` solo cuentan si aplican), y 80 extra si la ficha está al 100 % (`full`; desde el 95 %, por si algún campo no se puede rellenar): una referencia con todos sus campos vale 300 puntos sin contar multimedia, IA ni valoraciones · 10 por imagen o vídeo, hasta 5 · con IA 40 · valoración del cliente recibida 50, y 30 más si es de 8 o más.
  - *Retos*: cada meta de reto conseguida suma una bonificación según el nivel de la meta, una sola vez (`levels.points.bonus`: 30 en Bronce, 100 en Plata, 250 en Oro y 600 en Platino); aparece como «Retos» en el desglose de puntos.
  - *Destacar no suma*: que una referencia sea destacada no da puntos ni cuenta para ningún reto.
  - *Editar no suma por sí mismo*: los puntos salen del estado de cada referencia, no de cuántas veces se guarda, así que editar y guardar en bucle no da puntos. Mejorar una ficha (rellenar campos, añadir imágenes) sube sus puntos una sola vez, y los recibe quien la creó. Las referencias que alguien solo ha editado siguen en su lista, pero no puntúan.
  - *Retos* (`levels.goals`): ocho (Constructor, Ficha impecable, Rigor, Galería, Pionero IA, Voz del cliente, Cliente feliz y Cartera), cada uno con una meta por nivel (por ejemplo, Constructor: 2, 5, 15 y 30 altas). Rigor (media de campos rellenos: 60, 75, 85 y 95 %) pide además tantas referencias como Constructor en el mismo nivel, para que una sola ficha perfecta no cumpla las cuatro metas de golpe. Cartera cuenta los clientes distintos de las referencias que la persona ha dado de alta (2, 4, 8 y 15). Ningún reto depende del último editor: ese campo cambia cada vez que alguien guarda, y el logro podría bajar. El reto activo es el del nivel de la persona: al subir, las metas suben con ella. Se ven en la ventana *Logros*.
  - *Con una persona*, en una franja: medalla hexagonal del metal de su nivel (Platino con un borde iridiscente que gira), puntos y fase, y los botones *Cómo seguir subiendo*, *Logros* (con los retos superados, «2/7») y su puesto · el **camino** a Platino con las cuatro paradas (las pendientes con candado, la actual con una onda hexagonal), las marcas de fase y, entre el nivel actual y el siguiente, los puntos que faltan. El detalle va en ventanas, para que la franja no compita con los indicadores de debajo.
  - *Cómo seguir subiendo*: ventana con dos pestañas. **Tus puntos**: el total y de dónde sale (altas, fichas completas, multimedia, IA, voz del cliente y retos), cada apartado con su barra y su explicación. **Cómo conseguir más**, en una sola columna y con el mismo lenguaje de listas (icono, texto con su detalle y cifra a la derecha): lo que más le sube ahora, qué da puntos en dos columnas y los cuatro niveles en fila, con «Estás aquí» en el suyo. El contenido de las pestañas empieza donde empieza el texto de la primera pestaña. Las metas de cada reto por nivel están en *Logros*. La Clasificación no tiene ventana de ayuda: los indicadores del equipo van alineados a la derecha de su cabecera.
  - *Logros*: ventana con los ocho retos en una rejilla de 4 × 2, cada uno en su tarjeta (todas con las mismas filas, alineadas entre sí) con su hexágono y el anillo de avance, lo que lleva frente a la meta de su nivel, qué le falta (o la siguiente meta si ya lo superó) y una regla con las metas de los cuatro niveles, marcando las conseguidas. Primero el próximo reto (el pendiente más avanzado), luego los pendientes y al final los superados.
  - *Fotos*: las medallas de la tarjeta y de la clasificación llevan la foto de perfil de ArcGIS de cada persona si la tiene cargada (`auth.userPhotos`, pedida por POST con el token, nunca en la dirección de la imagen); si no, sus iniciales. Se piden en segundo plano después de pintar la página (primero salen las iniciales y las fotos se colocan al llegar), y cada petición espera como mucho 8 segundos.
  - *Esperas*: toda lectura del servicio (`rest` en `js/data.js`) se corta a los 20 segundos y se reintenta hasta dos veces si tarda o ArcGIS responde 502, 503 o 504; las escrituras no se reintentan, para no aplicarlas dos veces. Si aun así falla, se muestra un aviso claro en lugar de dejar la página cargando.
  - *Celebración*: al entrar en Mis referencias, si la persona ha subido de nivel o de fase desde su última visita, se abre una escena: rayos de luz del metal girando, la medalla nueva que entra girando entre hexágonos y destellos, el nombre del nivel en metal con un brillo que lo recorre, las tres fases (la nueva se enciende), sus puntos, su puesto y los retos superados del nivel, la barra hacia el siguiente nivel y dos acciones («Ver mi nivel» y «Cómo seguir subiendo»). La primera vez solo se celebra si ya está por encima de Bronce I. No salta en la vista previa «Ver como la ve».
  - *Ampliar*: el botón de la esquina de la sección de vistas (Referencias, Calendario, Visión IA, Clasificación) la amplía a toda la pantalla bajo la barra de persona; se vuelve con el mismo botón o con Esc.
  - *Nivel guardado*: el nivel propio se guarda en el navegador (`localStorage`, `refs.level.<usuario>`; `saveLevel` y `savedLevel` en `js/app.js`) para detectar subidas entre visitas.
  - *Sin referencias*: la vista aparece igual, vacía y en Bronce fase I, con todos los retos por delante.
  - *Clasificación*: arriba, las cifras del equipo (puntos entre todos, personas, referencias y media por persona) y la ayuda. A la izquierda, **La escalada**: una pared con los cuatro niveles (Bronce abajo, Platino arriba, con las líneas de sus fases) donde cada persona está a la altura de sus puntos, de menos a más de izquierda a derecha; su puesto, nombre y puntos salen al pasar por su medalla. Se adapta a la gente que haya (`layoutClimb` en `js/levels.js`): las medallas se reducen y se apartan para no taparse, los niveles sin nadie se pliegan en una franja, los demás se reparten la altura según cuántas personas tienen, y las cuerdas solo se dibujan hasta 10 personas; dentro de cada nivel la altura es proporcional a lo avanzado hacia el siguiente, y cada franja dice cuántas personas tiene. A la derecha, el **podio** con las tres primeras personas y el **listado** completo hasta 10 (puesto, persona y nivel, referencias, barra de avance hacia el siguiente nivel con «Faltan X pts para…» y puntos); si quien mira queda fuera de las 10, su fila se añade al final. Pulsar a alguien abre su vista.
- **Los dos mundos de la IA**: el mismo gráfico de Insights → Visión IA (`insights.ai`), con las referencias de la persona. A su izquierda, el mapa de hexágonos «Dónde está la IA» de Insights (`aiHero` en `js/charts.js`, compartido, con `summary: false`: sin anillo, cifras ni línea divisoria), a todo el ancho de su columna, sobre las referencias de la persona (o del equipo). Los dos bloques se reparten el ancho en proporción 5:7, arrancan bajo el texto de las pestañas y se apoyan en su borde inferior, con las dos leyendas en la misma línea y el mismo estilo; en pantallas estrechas se apilan. Ni el mapa ni los dos mundos ofrecen aquí «Ver tabla» (`table: false`); en Insights sí. El mapa se coloca con su centro a la altura del centro de las circunferencias (se recalcula al cambiar el tamaño o al mostrar la pestaña).
- **Calendario**: **altas y actualizaciones** de las referencias (`js/activity.js`); el cronograma de inicio y fin de los proyectos ya no se muestra aquí.
- **Barra superior**: solo para la persona propietaria (selector de persona y papel). El resto no la ve; el número de referencias ya está en los indicadores.
- **Vista previa** («Ver como la ve»): la persona propietaria elige a alguien y ve la página exactamente como esa persona, sin selector ni filtros por persona (`#persona=…&como=1`).
- **Horas estimadas** (`horas_estimadas`): columna de la lista (ordenable; cada estado suma las suyas) e indicador con el total y las horas de las abiertas.
- **Indicadores**: referencias, abiertas y finalizadas, con retraso y que vencen pronto (`insights.tracking.soonDays`), progreso medio, valoración media y finalizadas sin feedback.
- **Datos**: quien pertenece a Insights o Editor lee el servicio principal; el resto, la vista. Si la vista no expone `responsable` o `equipo`, la página lo explica.
- Es un filtro de interfaz, no de seguridad: quien tiene sesión puede leer la vista entera igualmente (como en Referencias).

- **Qué sabe Atlas de la capa**: el agente no lee las descripciones de los campos en directo del servicio, sino del recurso `embeddings-v01.json` del mapa web (`agent.webmapId`), que guarda alias, descripción y vector de cada campo. Si se cambian las descripciones de los campos (por ejemplo, `tecnologias` y `acciones_ia`, que indican dónde buscar las tecnologías de IA como MCP o GeoIA), hay que volver a guardar el mapa web en Map Viewer para que se regenere ese recurso.

- **Resultados de Atlas = las consultas del propio agente**: cada respuesta trae el registro de pasos del agente (`message.log`, aunque no se muestre). Si el agente ejecutó `queryFeatures`, Atlas repite esa misma consulta (su `where`, sus ids, su extensión) y muestra exactamente esas referencias, también cuando son cero; la lectura del texto (nombres, negritas, categorías) solo se usa cuando el agente responde sin consultar.
- **Reparto de preguntas** (`agent.routingHint`): el asistente elige agente solo por su descripción y rechazaba preguntas como «¿qué referencias usan MCP?» («LLM did not identify a clear intent»). Este texto se añade a la descripción del agente de datos para que sepa que la capa son referencias y que cualquier término (MCP, GeoIA…) se busca en sus campos. Usa el registro interno de agentes: si una versión del SDK lo cambia, no se añade y no rompe nada.

## Notificaciones

Campana en el menú de usuario (arriba a la derecha), para quien tiene acceso a Insights o al Editor (`js/notify.js`, `config.json → notifications`). El botón del usuario muestra la campana con el número de notificaciones sin leer; al abrir el menú se ven agrupadas y pasan a leídas (las nuevas llevan un punto la primera vez). Cada una lleva a su sitio: el Editor para completar o la ficha (encima de la página donde se abre).

- **Por completar** (de las referencias que ha dado de alta, con acceso al Editor): ficha nueva sin completar (dada de alta en los últimos `days` días y por debajo del umbral), ficha incompleta, fecha de fin pasada, feedback por pedir o sin respuesta (las reglas de `mine.pending`) y fin próximo (vence en `soonDays` días).
- **Novedades** (últimos `days` días): referencias nuevas de compañeros, compañeros que han actualizado una referencia suya y valoraciones de clientes recibidas.
- **Tu nivel**: puntos que faltan para el siguiente nivel (el guardado por Mis referencias).

Cada vez que se abre el menú, los grupos se presentan plegados y cada cabecera dice cuántas tiene y cuántas son nuevas (pastilla con punto); solo pasan a leídas las del grupo que se despliega. La sección entera también se pliega. Sin abrir el menú: la campana del botón lleva el número de avisos sin leer; ya leídos, sigue tenue mientras queden tareas; y, cuando llegan avisos nuevos, una burbuja discreta bajo el botón enseña el más importante unos segundos (se para con el cursor encima; al pulsarla se abre el menú; una vez por sesión y novedad). Las de completar abren el Editor con esa referencia activa, también si ya se está en el Editor.

El contador junto a «Mis referencias» cuenta **referencias** creadas por la persona (campo Creator) que tienen algo pendiente, no tareas: su aviso dice las dos cosas («3 referencias tuyas tienen algo pendiente (6 tareas)»).

Se calculan con una consulta a la capa editable (`editableRows` en `js/data.js`, por POST con el token), se guardan cinco minutos en la sesión y se recalculan al volver a la pestaña. Las leídas se guardan en el navegador (`refs.notif.seen.<usuario>`). La misma consulta mantiene al día el contador de pendientes junto a «Mis referencias».

## Documentos PDF

Además de imágenes y vídeos, las referencias admiten **PDF** como adjuntos: se añaden en el Editor como el resto (paso de multimedia; se ven como una miniatura con su nombre y se quitan igual) y en la ficha salen al final, debajo de las referencias parecidas, en la sección **Documentos**, con su tamaño, «Ver →» (visor dentro de la propia ficha, Esc lo cierra) y descargar. Los PDF no van al visor de imágenes ni puntúan como multimedia. Se descargan por `openDoc` (`js/data.js`) con el token en el cuerpo de una petición POST, nunca en la dirección.

## Referencias parecidas y colecciones

**El relato** (`js/tale.js`): la ficha no muestra el texto, solo el enlace «Conocer el proyecto» con los capítulos que hay. Al pulsarlo, el mismo panel de la derecha pasa a una vista con solo esa información, y «Volver a la ficha» (o Escape) devuelve los datos donde estaban. En ella, la primera frase del resumen hace de titular y, debajo, un índice de capítulos unidos por un hilo (`references.story` en `config.json`: campo de la capa y título, en orden; por defecto Reto, Solución, Resultado y En detalle, que es la descripción). Se abre uno cada vez y de los demás se ve cómo empiezan. El texto se compone solo: en una columna justificada (a la izquierda en móvil), con las palabras partidas por sílabas para que no queden huecos, y con un solo tamaño de letra, la primera frase va resaltada; las líneas cortas tras una que acaba en dos puntos, o con viñetas, como lista («Nombre: texto» pasa a ficha técnica); y las tecnologías de la referencia, resaltadas. Lo que no está escrito no sale, ni tampoco un texto de menos de 25 letras; sin nada escrito, no sale el enlace.

**Referencias parecidas** (`js/similar.js`): al pie de cada ficha, las cuatro más parecidas por lo que comparten (sector, tecnologías, servicios, IA, cliente, palabras clave y posición en la matriz innovación × complejidad), con el motivo («Mismo sector · 5 tecnologías en común»). Se abren en la misma ficha; si los filtros de la página las ocultaban, se quitan. Pesos y número en `config.json → references.similar`.

**Colecciones** (`js/collection.js`, `config.json → collections`): selecciones de referencias a medida para presentar a un cliente.

- **Elegir**: el botón **+** de cada lámina (o fila de la lista), el botón **Colección** de la ficha, «Añadir las N que dejan los filtros» y las **sugerencias** (lo más parecido a lo ya elegido).
- **Bandeja** siempre visible en Referencias (vacía, más discreta). La marca de añadida es un ✓ que se dibuja sobre el botón en cian.
- **Panel guiado** (bandeja abajo a la izquierda): pasos Elige → Ordena → Da contexto → Presenta o comparte, en el mismo orden que el panel (selección y orden, atajo y sugerencias, contexto, acciones; las guardadas al final). Cada paso cuenta solo si los anteriores lo están (Ordena se completa al reordenar o con una sola referencia) y, al pulsarlo, lleva a su parte; nombre, para quién y texto de portada; orden arrastrando o con Alt + ↑/↓; guardar en el navegador (`refs.cols.<usuario>`) y recuperar o borrar las guardadas. La colección en curso también se recuerda (`refs.col.draft.<usuario>`).
- **Enlace**: `referencias.html#col=…` lleva la colección dentro (nombre, cliente, texto y el orden de las referencias); no se guarda nada en el servicio. Quien lo abre tiene que iniciar sesión y, al entrar, vuelve a la presentación.
- **Presentación**: portada con la ciudad de la portada de la web y los títulos de la colección flotando, el nombre, para quién, el texto, el índice (cada referencia salta a su ficha) y las cifras; después, las fichas de siempre a pantalla completa, sin «Editar» ni parecidas. ←/→ para pasar (antes de la primera y tras la última, la portada), «Portada ✕» o Esc para volver a ella y avance automático (`autoplay` segundos por ficha) con su barra, que se para mientras se mueve el cursor y se reanuda 2,5 s después; Espacio lo pausa. La portada no lleva cifras.
- **Visita guiada**: sección «Colecciones» (en Referencias) con siete pasos: elegir con el +, la bandeja, los pasos del panel, ordenar, sugerencias y atajos, presentar o compartir, y cómo se navega la presentación. Abre el panel ella misma y lo cierra al terminar o salir.

## Pendientes, enlace a la ficha y buscador

- **Pendientes** (`js/pending.js`, `config.json → mine.pending`): de las referencias que cada persona ha dado de alta (Creator), se avisa de
  - una ficha por debajo de `minFill` (80 %) de campos rellenos, contando solo los campos que le aplican (`insights.quality.when`, igual que los niveles);
  - feedback del cliente por pedir («Pendiente de envío») o sin respuesta («Pendiente de recibir»);
  - fecha de fin (`endField`) ya pasada sin estar en un estado que case con `doneState` («finaliz»).

  Cada pendiente lleva su «Completar», que abre la referencia en el Editor (los de feedback, en su paso de feedback). En Mis referencias van dentro del listado: marcas en la fila de cada referencia y filtro «Pendientes» (con pendientes, por tipo, al día) en la barra de filtros; cada grupo dice cuántas tienen pendientes.
- **Pendientes en el listado**: columna «Pendientes» tras «Referencia», con una píldora corta por pendiente (Ficha 61 %, Feedback, Sin respuesta, Cerrar); el detalle va en el aviso al pasar y pulsarla abre su sitio en el Editor. El resto de columnas se estrecha para que quepa (`.trk.has-pend`).
- **Cuadrante** (`js/matrix.js`): en la pestaña Referencias de Mis referencias, el conmutador **Listado / Cuadrante** de la cabecera cambia entre el listado y la matriz de la ficha (innovación × complejidad, `references.scores`) con todas las referencias a la vez: las de la persona elegida en azul y el resto en gris como contexto (con todo el equipo, solo las del equipo). Al pasar por un punto se ven sus guías y su aviso; al pulsarlo, la ficha encima. Las tarjetas de la derecha filtran por cuadrante y listan sus referencias; las que no tienen puntuación salen aparte con «Completar →». Los filtros del listado (búsqueda, estado, responsable, fechas, progreso, feedback, pendientes) siguen visibles en el cuadrante y filtran las dos vistas. Se exporta en PNG transparente (a doble resolución) o SVG. La elección se recuerda (`refs.mine.lv`).
  - Fortalezas: fichas completas, clientes satisfechos (8 o más), IA, destacadas, bien ilustradas (3 medios o más). Debilidades: fichas incompletas, sin imágenes, terminadas sin valorar, sin progreso anotado. Oportunidades: pedir valoración, candidatas a destacar, clientes con una sola referencia, margen para la IA. Amenazas: plazo vencido, vencen pronto, feedback sin respuesta, valoración baja (menos de 6), dependencia de un cliente (la mitad o más, con 3 referencias o más).
  - Cada factor tiene una casilla por referencia, en la misma posición en los cuatro cuadrantes: al pasar por una se sigue esa referencia en todo el DAFO y al pulsarla se abre su ficha encima. Pulsar un factor (o su resumen de abajo) lista sus referencias, con «Completar» si tienen pendientes.
  - Exportación: **PNG transparente** (a doble resolución, 2400 × 1560) y **SVG**, sin fondo; el SVG lleva sus colores escritos.
- **Mis referencias es solo de quien da de alta** (Creator): lista, indicadores, calendario, Visión IA y selector de personas cuentan las referencias que cada persona ha creado; el último editor no cuenta. En el menú de todas las páginas, contador junto a «Mis referencias» con los pendientes propios: se calcula con una consulta a la capa editable (`createdBy` en `js/data.js`, por POST con el token) y se guarda 10 minutos en la sesión; Mis referencias lo recalcula al abrirse.
- **Copiar enlace a la ficha**: botón «Copiar enlace» en la barra de la ficha (y tecla C). Copia `referencias.html#ref=<id>`; quien lo abra necesita acceso a la web.
- **Buscador ampliado**: además de título, cliente, sector, lugar, resumen, tecnologías y servicios, busca en palabras clave, capacidades y código (`references.searchFields`, por defecto `palabras_clave`, `capacidades`, `codigo`).
- **Avisos de Atlas**: la cuenta atrás (y su barra) arranca cuando el aviso ya se ve, se detiene con el cursor encima, con el foco dentro o con la pestaña oculta, y sigue desde donde iba al salir. Esc retira el aviso visible sin callar los siguientes; oculto, el aviso no se alcanza con el tabulador.

## Atlas en todas las páginas y visita guiada

- **Ideas de consulta** (`js/ideas.js`, `config.json → agent.ideas`): al abrir el botón de Atlas en cualquier página aparecen `count` preguntas (4). Primero `aiCount` (2) de las preguntas escritas en `list` con `kind: "IA"` (servicios de IA, MCP, GeoIA, mapas agénticos, asistentes, IA Boot Sprint…); cada una con `needs` solo sale si alguna referencia tiene ese valor en tecnologías, servicios o acciones de IA. El resto se genera con los valores más frecuentes de los criterios de `auto` (sector, tecnología, servicio, lugar, cliente, año, estado), sin repetir criterio ni lo que ya preguntan las escritas. Se eligen al azar cada vez; el botón ↻ propone otras y pulsar una la envía a Atlas. Las de IA llevan la estrella y el tono cálido. Los avisos que asoman mientras se navega alternan referencias recientes o destacadas con estas ideas («Preguntar →»).
- **Visita guiada** (`js/tour.js`): Atlas recorre la interfaz con un foco animado que salta de una pieza a otra y una tarjeta que explica cada una (con ←/→ y Esc). Se abre solo desde el menú de usuario (arriba a la derecha, «Visita guiada»). Cada paso lleva una ilustración animada (`js/tourart.js`, estilos `.ta` en `css/style.css`): una miniatura viva de la pieza que se explica, hecha con HTML y CSS en el estilo de la web (cristal frío, cian, toques melocotón de Atlas), que respeta «reducir movimiento».
  - **Índice** (con curvas de nivel animadas, Atlas en órbita, un recorrido de puntos que marca las vistas y la siguiente, y la sección siguiente destacada con un borde que gira): secciones La portada, Referencias, Atlas, Mis referencias, Insights, Editor y Tu cuenta, con su número de pasos, un anillo de progreso y el estado de cada una (✓ Vista, Aquí, Pendiente). La visita solo existe con sesión iniciada (nunca sin sesión ni en modo demo) y solo aparecen las secciones a las que la persona tiene acceso: Mis referencias y Editor para el grupo de gestión, Insights para su grupo (la propietaria del servicio las ve todas); en modo presentación, ninguna interna. Los textos se adaptan: el menú solo nombra las páginas que la persona ve y «Tu cuenta» solo menciona el modo presentación a quien lo tiene.
  - Una sección se marca como vista al terminarla (se guarda en el navegador, `refs.tour.seen`); al final se propone la siguiente pendiente. Si está en otra página, la visita viaja a ella y sigue allí. Los pasos cuya pieza no se ve (por ejemplo, «Ver como otra persona» si no eres la propietaria) se saltan.
  - Los pasos se definen en `SECTIONS` de `js/tour.js` (selector, título, texto y fichas opcionales).

## Referencias (`referencias.html`)

- **Filtro por sector con selección múltiple**: cada chip de sector se activa o desactiva por separado y se ven las referencias de cualquiera de los marcados. «Todos» los quita; si se marcan todos o se desmarca el último, vuelve a «Todos».
- **Carga suave de las portadas** (`smooth` en `js/references.js`): la imagen de cada lámina no se enseña hasta estar descargada y decodificada entera, así que nunca se ve rellenándose a trozos; mientras, un brillo frío recorre la lámina y, al tenerla, aparece con un fundido. Las ya guardadas en caché salen al momento. Las de la primera fila se piden con prioridad alta y el resto, al acercarse a la vista. Si una falla, se pone el dibujo de respaldo.
- Se enseñan **todas** las referencias dadas de alta. Destacar sirve para priorizar: las que tienen `destacado` = Sí (`config.json → references.featuredField`) van primero, en el orden de `orden_destacado` (`orderField`), sea cual sea la ordenación elegida, y llevan la marca «★ Destacada» en la lámina, en la lista, en la ficha y en «Últimas referencias» de la portada. `label` es el texto del menú («Referencias»).

## Mis referencias: últimos cambios

- Lista agrupada **por cliente** (por defecto) o **por estado**: cada grupo se despliega con animación y resume estados, progreso, retrasos, valoración y horas. Si se pulsa la agrupación activa, se desactiva y la lista se ve entera, sin grupos (con el mismo orden por columnas y los mismos filtros).
- Hexágono con tres pestañas: Tecnologías, Servicios e **IA** (todas las acciones de IA de `insights.ai`, aunque estén a cero, en tono cálido claro).
- **Indicadores**, todos sobre referencias, con su icono animado (`js/icons.js`, los mismos de Insights) y el mismo formato: cifras arriba y, al pie, una barra repartida con su leyenda en porcentajes, a la misma altura en todas las fichas. Cada ficha se adapta a su propio ancho (container queries): las etiquetas reservan dos líneas para que cifras, etiquetas y barras queden alineadas entre fichas, y la leyenda nunca se sale (en fichas estrechas usa su texto corto, por ejemplo «T1» en vez de «T1 · ene – mar», y si aun así no cabe se recorta). Mismos indicadores para todo el equipo y para una persona: con una persona, sobre las referencias que ha creado o editado; las altas, solo las que ha creado. Referencias (o referencias creadas) con su reparto en cifras y en la barra: destacadas / sin destacar; **referencias con IA**, destacadas en el tono de la IA, con las que están en los dos mundos (con IA / sin IA); **altas** en el mes, el trimestre y el año en curso, repartidas entre los cuatro trimestres del año (el actual resaltado; solo si la capa trae la fecha de alta). Las ediciones no se cuentan: la capa solo guarda la última edición de cada referencia, y si otra persona la edita después deja de contarle a quien la editó antes; y **valoración media de los clientes** con la cara del robot de los listados según la nota (contento desde 8, neutro desde 5, triste por debajo) y las referencias valoradas (valoradas / sin valorar).
- Vista previa sin barra superior; el aviso de vista previa trae el botón para salir.
- **Vistas en pestañas**: Referencias, Calendario y Visión IA en un solo panel (una a la vez, sin scroll largo). La pestaña queda en la dirección (`#vista=cal`, `#vista=ai`); las que no tienen datos no aparecen.
- En el gráfico de IA salen todas las acciones globales, también las que aún no tienen proyectos (atenuadas; esas no filtran).

## Vista previa al compartir enlaces

- Cada página lleva etiquetas Open Graph y Twitter con título, descripción e imagen (`resources/images/og-portada.jpg`, 1200 × 630, captura de la portada).
- Las redes no ejecutan JavaScript: la dirección pública (`https://alejandropeq.github.io/Repositorio-Referencias-ADMLsp/`) está escrita en cada `<head>`. Si cambia `feedback.publicUrl`, hay que cambiarla también ahí.
- Para regenerar la imagen: con el servidor local en marcha, `chrome --headless=new --window-size=1200,630 --virtual-time-budget=9000 --screenshot=og-portada.png http://localhost:5173/index.html` y pasarla a JPG.
- Teams, WhatsApp o LinkedIn guardan la vista previa en caché: un enlace ya compartido puede tardar en cambiar (LinkedIn la refresca con su Post Inspector).

## Ficha de referencia

El botón «Ver proyecto» (si hay `url_publica`) va arriba a la derecha de la ficha, en la línea del antetítulo. La ficha de detalle de Referencias destacadas añade, tras los datos básicos:

- **Avance** (solo en curso, según `references.inProgress` sobre el estado o un `progreso` entre 0 y 100): barra de avance y los meses que quedan hasta `fecha_fin`.
- **Innovación y complejidad** (`references.scores`, campos de 1 a 5): matriz con la innovación en horizontal y la complejidad en vertical, el proyecto como punto brillante (con guías a sus ejes) y el resto de referencias valoradas en gris; los cuadrantes se nombran en `scores.quadrants` (Punteros, Innovación ágil, Retos técnicos, Entrega estándar). Al lado, los dos valores con su nivel. Sin los dos valores no se muestra.
- **IA** (si `implica_ia` es Sí o, sin dato, si alguna tecnología cae en la capa de IA): tarjeta cálida con los dos mundos como círculos que se cruzan (GIS e IA), encendidos según sus campos, y las acciones de IA de cada uno; etiqueta «IA» junto al antetítulo.
- **Tecnología**, en dos pestañas:
  - *Huella*: octógono grande de las ocho capas (`references.techFamilies`: IA, Constructores web, Plantillas, Desarrollo, Aplicaciones, Datos y análisis, Escritorio y Plataforma; cada tecnología va a la primera capa que encaja). Todos los ejes comparten escala, la capa con más herramientas del proyecto (llega al borde), así que la longitud se compara entre capas; la media del resto de referencias (sin la abierta) va en discontinuo con la misma escala. Debajo, el total de herramientas, las capas cubiertas y la capa predominante (la de más herramientas; si empatan, la que más se aleja de la media).
  - *Herramientas*: el catálogo completo (`editor.options.tecnologias` más las que aparezcan en los datos) por capas, encendidas las del proyecto; la barra inferior de cada casilla es lo usada que está en el resto de referencias (sin contar la abierta); leyenda «Uso en el resto de referencias».
  - Qué se enseña (`references.techFamilies`): `exclude` quita tecnologías de las dos pestañas aunque estén en los datos (ahora, «Python», que es un lenguaje y no un producto; la API de Python sí sale) y `fromActions` da casilla en IA a acciones de IA que también son herramientas (ahora, «Asistentes», que se enciende con el campo `acciones_ia`).
  - Los duplicados («Story Maps» y «StoryMaps», «Survey123» y «Survey 123»…) cuentan una vez.
- **Editar** (solo quien puede usar el Editor: grupo de gestión `arcgis.editorsGroupId` o propietaria del servicio): botón «Editar ✎» en la barra superior de la ficha (o la tecla E con la ficha abierta) que abre `editor.html#ref=<id>` con esa referencia ya cargada. Con la ficha incrustada (portada, Atlas, Insights, Mis referencias) también está, y el Editor se abre en la ventana entera. No aparece en modo presentación (la tecla E sigue funcionando).
- **Modo presentación** (`js/app.js`): al pulsar el nombre en la cabecera se abre el menú de la persona, con «Modo presentación» (solo si tiene algo interno: Editor, Insights o propietaria) y «Cerrar sesión». Activado, añade `is-present` al `body` y oculta lo interno: «Editar» en la ficha y los enlaces a Mis referencias, Insights y Editor. Se recuerda en el navegador (`localStorage` `refs.present`) y es igual en toda la web: al cambiarlo lo siguen al momento las demás pestañas y la ficha abierta encima de la portada, el Atlas o Insights, sin recargar.
- **Servicios prestados**: aparte de la tecnología y antes que ella, en tarjetas con borde de luz, cuántos del catálogo (`editor.options.servicios`) y en cuántas referencias aparece cada uno.

El visor de imágenes no muestra el nombre del archivo. Con `prefers-reduced-motion` no hay animaciones.
