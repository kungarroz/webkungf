# shandevilla.com

Web personal de Shande Villa, fotógrafo de calle que vive en Guangzhou. Sirve también como enlace de la bio de Instagram.

HTML y CSS estáticos, sin frameworks, sin dependencias en el navegador y sin cookies. El único script de terceros es el captcha de Cloudflare (Turnstile), y solo se carga cuando alguien abre el formulario de contacto. Pensada para **Cloudflare Pages**; el formulario usa una Pages Function (`functions/`).

## Qué hay en el repositorio

```
site/                 ← lo único que se despliega (directorio de salida)
  index.html          texto en español (funciona sin JavaScript y es lo que ve Google)
  css/estilo.css      todo el diseño
  js/                 idioma, menú, formulario, filtros del portfolio, visor de fotos (sin dependencias)
  i18n/zh.json, en.json   textos en chino e inglés
  img/                fotos optimizadas (WebP, varios tamaños)
  fonts/              fuentes autoalojadas (+ sus licencias)
  og.jpg, favicon.ico, icon-192.png, icon-512.png, apple-touch-icon.png (el logo 山德)
  sitemap.xml, robots.txt, _redirects, _headers
originales/           fotos originales, FUERA del despliegue
tools/                herramientas para quien edita (no se despliegan)
functions/api/contacto.js   backend del formulario de contacto (Pages Function)
build.mjs             único script de build: RSS de Substack + fuente china
REVISAR.md            traducciones al chino y al inglés pendientes de revisar
```

## Ver la web en tu ordenador

```bash
node build.mjs                      # (opcional) trae tu último post de Substack
python3 -m http.server -d site 8000
# abre http://localhost:8000
```

Hace falta Node 18 o superior. Para la fuente china, `build.mjs` usa Python 3 y la librería `fonttools` (se instala sola en el build; si no se puede, se queda la fuente que ya está en el repositorio).

## Desplegar en Cloudflare Pages

1. En el panel de Cloudflare: **Workers & Pages → Create → Pages → Connect to Git** y elige este repositorio.
2. Rama de producción: `main` (o `rediseno` mientras la pruebas).
3. Ajustes de build:
   - **Framework preset:** None
   - **Build command:** `node build.mjs`
   - **Build output directory:** `site`
4. En **Environment variables** añade `NODE_VERSION` = `22`.
5. **Save and deploy.** Cloudflare te da una URL `*.pages.dev` para probar.
6. **Dominio:** en el proyecto, **Custom domains → Set up a custom domain** → `shandevilla.com` (y `www.shandevilla.com` si lo quieres).
7. **Redirigir kungfundidos.com a shandevilla.com:** con el dominio antiguo en Cloudflare, ve a **Rules → Redirect Rules → Create rule**:
   - Si *Hostname* es `kungfundidos.com` o `www.kungfundidos.com`
   - Entonces *Dynamic redirect* con expresión `concat("https://shandevilla.com", http.request.uri.path)`, estado **301**, conservando la cadena de consulta.
   - Para que la regla se ejecute, el dominio antiguo necesita un registro DNS con proxy naranja (por ejemplo un registro `A` a `192.0.2.1`).

Las URLs antiguas del blog (`/blog`, `/es/blog/…`, `/en/blog/…`, `/zh-cn/blog/…`) y las páginas sueltas (`/obra`, `/sobre-mi`, `/contacto`) llevan a la portada con un 301 gracias a `site/_redirects`.

### Que el último post de Substack se actualice solo

El título y el enlace de tu último post (la fila «Substack» del bloque «Fuera de China») se leen del RSS **al construir la web**, no desde el navegador. Para que se actualicen sin tocar nada:

1. En el proyecto de Pages: **Settings → Builds & deployments → Deploy hooks → Add deploy hook** (rama `main`).
2. Llama a esa URL con un `POST` cada día, por ejemplo con un trabajo programado gratuito en cron-job.org o con un Worker con Cron Trigger de Cloudflare.

Si Substack no responde el día del build, la web se publica igual: la fila de Substack sale sin título y enlaza a tu perfil.

## Formulario de contacto (secreto y sin spam)

El botón «Abrir el formulario» de la sección Contacto abre un popup con *email, asunto y descripción*. Tu correo **no aparece en ningún sitio**: solo vive en una variable secreta de Cloudflare. Defensas contra spam: captcha Turnstile verificado en el servidor, campo trampa oculto para robots, comprobación de origen, límites de tamaño y limpieza de caracteres de control.

Hasta que lo actives, el popup avisa de que «todavía no está activado» y ofrece Instagram como alternativa. Para activarlo:

1. **Turnstile:** Cloudflare → *Turnstile → Add widget*. Dominios: `shandevilla.com`, `kungfundidos.com` y `*.pages.dev` (o el de tu proyecto). Modo *Managed*. Te da una *Site key* (pública) y una *Secret key*.
2. **Email Routing** (sin servicios externos): en el dominio `shandevilla.com` → *Email → Email Routing* → activar (Cloudflare añade los registros DNS). En *Destination addresses* añade tu Gmail y pulsa el enlace del correo de verificación; hasta entonces no envía nada.
3. **Pages no ofrece el binding de correo, así que la web se despliega como Worker con archivos estáticos** (`wrangler.jsonc` + `worker.js`, ya incluidos). Crea el Worker: *Workers & Pages → Create → Import a repository* (este repo, rama `main`) con **Build command** `node build.mjs`, **Deploy command** `npx wrangler deploy` y **Variable de build** `TURNSTILE_SITE_KEY` = la Site key. Luego en el Worker, *Settings → Variables and Secrets*:

| Nombre | Tipo | Valor |
|---|---|---|
| `TURNSTILE_SECRET` | Secret | la Secret key |
| `CONTACT_TO` | Secret | tu correo (ya verificado en Email Routing) |

`CONTACT_FROM` (el remitente, una dirección de tu dominio) y el binding `EMAIL` ya vienen en `wrangler.jsonc`; no los pongas en el panel. Después, mueve los dominios `shandevilla.com` y `kungfundidos.com` al Worker (*Settings → Domains & Routes*) y quita el proyecto de Pages.

Alternativa sin Email Routing: `RESEND_API_KEY` (Secret); la función usa Resend solo cuando no hay binding `EMAIL`.

4. Vuelve a desplegar (*Retry deployment* o un commit) para que la Site key entre en el HTML.

`CONTACT_TO` nunca debe ir al repositorio. Para probarlo en local hace falta `wrangler pages dev site`.

### Cloudflare Web Analytics (sin cookies)

En `site/index.html`, justo antes del final, hay el snippet comentado. Crea el sitio en **Analytics & Logs → Web Analytics**, pon tu token, descomenta la línea y amplía la política CSP de `site/_headers` (las dos líneas que hay que cambiar están anotadas al principio de ese archivo).

## Portfolio

La página `/portfolio/` (y `/en/portfolio/`, `/zh/portfolio/`) enseña **todas las fotos de las carpetas de serie de `originales/`** (calle, noche, retratos-urbanos, hongkong, macao, arquitectura, detalles, retratos) en un mosaico, con filtros por **serie** (la carpeta) y por **objetivo** (se lee del EXIF de cada original; la Sony ZV-1 cuenta como objetivo y las cámaras no se filtran), y el visor al pulsar una foto. No se mira `capturas`, `personales`, `reviews` ni `varios`.

- **Añadir fotos:** déjalas en su carpeta de `originales/` y ejecuta `python3 tools/optimizar_portfolio.py` (necesita ImageMagick y Pillow). Crea los WebP (sin EXIF) en `site/img/portfolio/` y `tools/portfolio-fotos.json`. Hacen falta ese commit y el push; `build.mjs` genera la página en cada despliegue.
- **Orden y series:** las series y su orden salen de `"rollos"` en `tools/seleccion.json`; dentro de cada serie van primero las fotos de esa lista y después el resto por nombre.
- **Nombres de los objetivos:** `tools/objetivos.json` traduce el nombre que escribe la cámara (p. ej. `AF 23/1.8 XF`) al nombre bonito. Si sale un objetivo con un nombre raro, añade una línea ahí y vuelve a ejecutar el script. Las fotos sin dato de objetivo solo salen en «Todos».
- Los filtros están plegados detrás de «Filtrar». Una serie se abre ya filtrada con `/portfolio/#noche`. Los textos de la página están en `tools/portfolio.mjs` (objeto `PF`).

## Panel de publicación (`/admin/`)

Una página privada para crear y editar **reviews** y **notas** del blog sin pasar por GitHub: título, descripción, fecha, etiquetas, foto de portada, un **contenido en bloques** (texto, sección y foto, en el orden en que salen; se mueven con las flechas ↑ ↓ y se añaden con «+ Texto», «+ Sección» y «+ Foto» entre cualquier par de bloques) y, opcionalmente, inglés y chino (con traducción automática por Claude). Al pulsar «Publicar» guarda todo en GitHub en un solo commit y Cloudflare vuelve a desplegar la web (1–2 minutos).

- Las fotos se reducen (800 y 1600 px) y se les quita el EXIF y el GPS **en el navegador** antes de subirlas, así que no hace falta ImageMagick ni Python. Los originales no se guardan: conserva los tuyos.
- Se puede editar una entrada existente (elige «Editar una existente» y pulsa «Cargar») y añadir más fotos.
- Una traducción automática se marca en el archivo (`_traducido: 'claude'`) hasta que marcas «He revisado esta traducción».
- El texto del borrador se guarda en el navegador por si se cierra la página; las fotos no.

**Activarlo (una sola vez):**
1. **Token de GitHub:** GitHub → tu foto → *Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*. *Repository access*: *Only select repositories* → `webkungf`. *Permissions → Repository permissions → Contents: Read and write*. Caducidad a un año; cópialo.
2. En el Worker → *Settings → Variables and Secrets*, tres secretos:
   - `ADMIN_PASSWORD`: la contraseña del panel (una frase larga, 20 caracteres o más).
   - `GITHUB_TOKEN`: el token del paso 1.
   - `ANTHROPIC_API_KEY` (opcional, solo para el botón «Traducir con Claude»): clave de la API de Anthropic.
   Opcionales: `GITHUB_REPO` (por defecto `kungarroz/webkungf`), `GITHUB_BRANCH` (por defecto `main`), `TRANSLATE_MODEL`.
3. Vuelve a desplegar y abre `https://shandevilla.com/admin/`.

**Seguridad:** el panel pide la contraseña en cada petición, cada intento fallido tarda 1,5 s y solo acepta peticiones de la propia web. Para más protección, en Cloudflare: *Zero Trust → Access → Applications* sobre `/admin*` y `/api/admin*` (gratis) y una regla de *Rate limiting* sobre `/api/admin/*`. Si cambias el token o la contraseña, solo hay que cambiar el secreto.

## Blog (notas) y Reviews

- **Reviews** (`/reviews/`): solo las reviews de objetivos. **Blog** (`/blog/`): las notas y las reviews juntas, de la más nueva a la más antigua.
- Una **nota** es una carpeta `blog/<nombre>/` con `es.md` (y `en.md`, `zh.md` si la quieres en esos idiomas) y sus fotos en `originales/blog/<nombre>/`. La cabecera es la de una review (`title`, `description`, `pubDate`, `cover` opcional, `tags`), sin `marca` ni `producto`. Después ejecuta `python3 tools/optimizar_reviews.py` (hace también las fotos de las notas) y haz commit y push.
- La nota sale en `/blog/<nombre>/` (`/en/blog/…`, `/zh/blog/…`) y en el listado del blog. Las páginas se generan en cada despliegue y no se guardan en git.
- **Newsletter:** la fila «Suscríbete a la newsletter» de Contacto lleva a la página de suscripción de tu Substack (`https://shandevilla.substack.com/subscribe`).

## Reviews (objetivo, ficha técnica y mi opinión)

Cada review son tres textos en Markdown (uno por idioma) en `reviews/<nombre>/`:

```
reviews/ttartisan-23mm/es.md   en.md   zh.md      el texto (si falta un idioma, esa review no sale en ese idioma)
originales/reviews/ttartisan-23mm/                fotos originales (fuera del despliegue)
```

Cabecera de cada `.md` (igual en los tres):

```
---
title: 'Review a fondo: TTArtisan AF 23mm F1.8'
description: 'Una frase que aparece en el listado y en Google.'
pubDate: 2025-01-13
marca: 'TTArtisan'
producto: 'TTArtisan AF 23mm F1.8'
cover: "./cover.jpg"
tags: ["Review", "TTArtisan", "Fujifilm"]
---
```

`producto` es el nombre del objetivo y `marca` la marca (si falta, se usa la primera palabra del nombre). El listado `/reviews/` enseña las 4 últimas con foto y, debajo, un catálogo de todas ordenado por marca y nombre con un buscador (aparece cuando hay más de 4).

Después va el texto con `##` (secciones), `###`, **negrita**, listas con `*`, tablas (la ficha técnica es una tabla `| Característica | Especificación |`), `---` y fotos con `![descripción](./foto.jpg)`; si la línea siguiente es `*texto en cursiva*`, es el pie de foto. Si la primera foto es la misma que `cover`, no se repite.

**Para publicar una review nueva:**
1. Crea `reviews/<nombre>/es.md` (y `en.md`, `zh.md` si la quieres en esos idiomas) y deja las fotos en `originales/reviews/<nombre>/`.
2. `python3 tools/optimizar_reviews.py` (crea los WebP de 800 y 1600 px en `site/img/reviews/` y `imagenes.json`; necesita ImageMagick).
3. Haz commit y push (incluidos `reviews/` y `site/img/reviews/`). `build.mjs` genera las páginas en cada despliegue: `/reviews/`, `/en/reviews/`, `/zh/reviews/` y una página por review, con `hreflang` y sitemap. Las páginas generadas no se guardan en git.

## Cómo cambiar cosas

### Textos
- **Español:** edita `site/index.html` (los textos con `data-i18n="…"`).
- **Chino e inglés:** edita `site/i18n/zh.json` y `site/i18n/en.json` con la misma clave. Todas las traducciones actuales son mías y están marcadas en `REVISAR.md`.
- Si añades un texto con `data-i18n`, añade su clave en los dos JSON.
- La fuente china se regenera sola con los caracteres que aparezcan en `zh.json` y en `index.html` (lo hace `build.mjs`). Si un carácter chino sale con otra tipografía, falta volver a construir.

### Redes y numeración de los fotogramas
Las redes están en dos «carretes» de `index.html`: **Fuera de China** (franja amarilla con pestaña roja) y **En China** (franja verde, filas más bajas en dos columnas). Cada enlace es un `<li>`; la numeración (`1A`, `2A`…) sale sola, así que si añades o quitas uno, el resto se renumera. Para **YouTube**, cuando tengas canal, copia una fila del grupo «Fuera de China» y pon su URL.

### Fotos
1. Deja los originales en `originales/<serie>/`.
2. Edita `tools/seleccion.json`: `"foto_grande"` es la foto a sangre del principio (con `"recorte"` opcional, `"AnchoxAlto+X+Y"`, para quitar bordes: el original no se toca) y `"polaroid"` la polaroid con tu retrato. `"rollos"` son las series del portfolio (ver «Portfolio»).
3. Ejecuta `python3 tools/optimizar_fotos.py` (necesita ImageMagick con WebP). Crea las versiones WebP de la portada y la polaroid y reescribe ese trozo de `index.html`. No toca `site/img/portfolio` ni `site/img/reviews`.

Los originales **nunca** se despliegan: solo se publica `site/`.

### Imagen para redes (og.jpg)
Se genera con `tools/generar_og.py` (necesita las TTF de Source Serif 4 y DM Mono; las que hay en `site/fonts` están recortadas). Hay que repetirlo solo si cambia la portada.

## Tipografías

| Uso | Fuente | Dónde |
|---|---|---|
| Títulos y nombres (cursiva condensada) | Instrument Serif | `site/fonts/`, recortada a latín (31 KB) |
| Texto y menús | Hanken Grotesk, peso variable 300–600 | `site/fonts/`, recortada a latín (28 KB) |
| Texto impreso en el borde de la película y números de fotograma | DM Mono | `site/fonts/` (9 KB) |
| Firma 山德 de la polaroid | Long Cang, recortada a esos dos caracteres | `site/fonts/` (1,3 KB; `tools/subset_firma.py` para cambiarla) |
| Títulos en chino | Noto Serif SC, peso variable 400–600 | se recorta en cada build desde `tools/fuentes-origen/` |
| Texto corrido en chino | Sans del sistema (PingFang SC, Microsoft YaHei, Noto Sans CJK) | no se descarga |

**Reparto fijo (para que no se mezclen):** serif cursiva solo en el título principal; serif redonda en los nombres y títulos de las listas; sans en el texto, el menú, los títulos de sección y todas las etiquetas («Fuera de China», «Último post», «Xiaohongshu»); mono solo en los números de fotograma; la letra a mano, solo en la firma de la polaroid.

La fuente china **solo se descarga cuando el visitante elige chino**. Todas las que se descargan son SIL Open Font License; las licencias están junto a los archivos. Los archivos de `site/fonts` son recortes técnicos (solo los caracteres necesarios) de las fuentes originales. `python3 tools/subset_latin.py` regenera las latinas desde `tools/fuentes-origen/`.

## Caché
`build.mjs` añade `?v=<huella>` a `css/estilo.css`, `js/*.js` y `i18n/*.json`, así que cada despliegue obliga al navegador a bajar la versión nueva. Sin esto, un móvil podía mezclar un HTML nuevo con un CSS viejo guardado en caché. Las fuentes latinas no cambian y se cachean un año; la fuente china se regenera en cada build y se cachea una hora; las fotos, un día.

## Accesibilidad y rendimiento
- Contraste: papel `#F1ECE2` sobre el fondo `#120D0A` y sobre las ventanas oscuras de la tira, más de 15:1; texto secundario `#C4B8A8` 10:1; ámbar `#F5A03A` 9:1. Pasa AA con margen y axe-core no da avisos.
- Movimiento: la foto grande «se revela» al cargar y la polaroid cae encima; las secciones aparecen al llegar a ellas; las fotos del portfolio se revelan al cargarse; las páginas cambian con un fundido. Con `prefers-reduced-motion` no se mueve nada.
- El formulario es un `<dialog>` modal: foco atrapado, Esc cierra, mensajes de estado con `role=status`.
- Foco visible, enlace «Saltar al contenido», HTML semántico y `lang` que cambia con el idioma.
- `prefers-reduced-motion`: sin el avance de la tira al cargar.
- Imágenes con `width` y `height`, `srcset` y carga diferida (salvo la portada).

## Limitaciones conocidas
- Los textos alternativos de las fotos del portfolio son genéricos («Calle · 3»). Mejorarlos con una descripción de cada foto está pendiente.
- Casi todas las fotos originales miden unos 1086 px de lado largo, así que ese es el máximo al ampliar.
