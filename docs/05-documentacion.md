# 05 · Documentación

## 1. Requisitos

- **Opción A (recomendada)**: Docker con Docker Compose v2, `curl` y `jq` (para la demo).
- **Opción B (sin Docker)**: Node.js 20+ (probado con Node 24), PostgreSQL 14+ (probado con 17), `curl` y `jq`.

## 2. Ejecución

### Opción A · Docker Compose

```bash
./scripts/init-env.sh              # crea .env con secretos aleatorios (no se versiona)
docker compose up -d --build       # Postgres + API; esquema y datos ficticios se cargan solos
./scripts/demo.sh --tamper         # recorrido completo (incluye la simulación de alteración)
```

La API escucha en el **puerto 3000** (`PORT=3000`). Swagger local: <http://localhost:3000/docs>. Para empezar de cero: `docker compose down -v`.

**Demo de presentación (en vivo):** [https://demo-thinknex.franzhuayta.uno](https://demo-thinknex.franzhuayta.uno) · Health: [/health](https://demo-thinknex.franzhuayta.uno/health) · Swagger: [/docs](https://demo-thinknex.franzhuayta.uno/docs). Postman: [`postman/ThinkNex-Demo-Online.postman_collection.json`](../postman/ThinkNex-Demo-Online.postman_collection.json). En esa instancia `ENABLE_DEV_OUTBOX=true` (EMAIL → outbox → abrir link); también se puede usar canal `LINK` (la respuesta trae el URL).

> Si el puerto **3000** (API) o **5432** (Postgres) ya está en uso: en Compose cambia el lado izquierdo de `ports` en `docker-compose.yml` (p. ej. `"3001:3000"`) y usa `API=http://localhost:3001` en la demo / Postman. Sin Compose, cambia `PORT` y `PUBLIC_BASE_URL` en `.env`.

### Opción B · Local, sin Docker

```bash
createdb thinknex                                   # con un usuario de Postgres propio
./scripts/init-env.sh                               # luego ajustar DATABASE_URL en .env
npm ci && npm run build
set -a && . ./.env && set +a && npm start           # crea el esquema y carga los datos al arrancar
./scripts/demo.sh --tamper                          # en otra terminal; el tamper usa DATABASE_URL del .env si no hay contenedor db
```

La API queda en **http://localhost:3000** (mismo puerto por defecto). Reiniciar los datos: `set -a && . ./.env && set +a && npm run db:setup -- --reset` (y reiniciar la API).

### Pruebas

```bash
npm test                                            # unitarias (las e2e se saltan si no hay BD de prueba)
TEST_DATABASE_URL=postgres://USUARIO:CLAVE@localhost:5432/thinknex_test npm test   # unitarias + e2e
```

La BD de `TEST_DATABASE_URL` **se borra y se recrea** en cada corrida. Con Docker: `docker compose exec db createdb -U thinknex thinknex_test` y usar la `POSTGRES_PASSWORD` del `.env`.

## 3. Configuración

Todo por variables de entorno (ver [`.env.example`](../.env.example)). **No hay secretos en el código.**

| Variable | Para qué | Por defecto |
|---|---|---|
| `PORT` | Puerto HTTP de la API | **3000** |
| `DATABASE_URL` | Conexión a Postgres | — (obligatoria) |
| `SHARE_TOKEN_SECRET` | Secreto del HMAC de los tokens (≥ 32 caracteres) | — (obligatoria; la API no arranca con el valor de ejemplo) |
| `PUBLIC_BASE_URL` | Base de los links que se envían (debe coincidir con host:puerto públicos) | `http://localhost:3000` |
| `SHARE_DEFAULT_TTL_HOURS` / `SHARE_MAX_TTL_HOURS` / `SHARE_CONFIDENTIAL_MAX_TTL_HOURS` | Vigencia de los links (48 h confirmado por negocio; tope CONFIDENTIAL = propuesta) | 48 / 168 / 24 |
| `SHARE_DEFAULT_MAX_ACCESS` | Aperturas por defecto (propuesta; negocio aún no estudió límites) | 5 (CONFIDENTIAL: máx. 3) |
| `ENABLE_DEV_OUTBOX` | Expone `GET /dev/outbox` para la demo | `true` en el ejemplo |
| `APP_TIMEZONE` | Zona horaria para mostrar fechas (en BD todo es UTC) | `America/Santiago` |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | P3 opcional: redacción con LLM | vacío / `gpt-4o-mini` |
| `DB_AUTO_SETUP` | Crear esquema y seed al arrancar | `true` |

## 4. Decisiones tomadas (resumen)

El detalle y las alternativas están en [02-diseno.md › Decisiones](02-diseno.md#4-decisiones-formato-adr-corto).

1. **Monolito modular** NestJS + Postgres: proporcional al problema, con puertos para crecer.
2. **Token opaco de 256 bits + HMAC en BD** (no JWT): revocación inmediata y una BD filtrada no expone links.
3. **Auditoría append-only + cadena de hashes** verificable por API.
4. **Strategy por canal + outbox**: medios simulados hoy, intercambiables mañana.
5. **TTL 48 h** (confirmado) y **reglas por clasificación como propuesta** (negocio confirmó que hoy no hay clasificación restrictiva), con recorte informado.
6. **Respuestas genéricas** al destinatario; el motivo real queda en la auditoría.
7. **P3 RAG acotado**: retrieval estructurado filtrado por permisos, determinista sin API key, LLM opcional con citas.

## 5. Limitaciones

- **Integraciones simuladas**: correo y WhatsApp escriben en `channel_outbox`; no se envía nada real. `GET /dev/outbox` existe solo para la demo y no debe habilitarse en producción.
- **Autenticación simulada** con API keys ficticias; no hay SSO.
- **Contenido mock**: el "sistema documental" es un mapa de textos ficticios; no se sirven PDFs ni se aplica marca de agua sobre el archivo (la marca va en la respuesta).
- **Sin frontend** (fuera de alcance según la prueba): se usa Swagger o `curl`.
- **La cadena de hashes no está anclada fuera de la BD**: alguien con control total de la BD y del código podría reescribir toda la cadena. El trigger y la verificación cubren alteraciones parciales y accesos no privilegiados.
- **Sin rate limiting** en `/s/:token`.
- **El destinatario no se autentica**: quien tenga el link (vigente) puede abrirlo; se mitiga con expiración, límite y revocación.
- **P3**: el parser entiende un conjunto acotado de expresiones en español (hoy, ayer, esta semana, semana pasada, este mes, últimos N días, fechas ISO; tipos de evento; canales; nombres de usuarios y documentos). Sin `OPENAI_API_KEY` la respuesta es un listado con plantilla, no prosa.
- **Contraparte (26/11/2026)**: confirmó TTL **48 h** e indicó que **no hay clasificación** restrictiva ni límites de aperturas estudiados. El resto sigue en supuestos; ver [01-analisis.md](01-analisis.md#2-preguntas-para-la-contraparte).

## 6. Pendientes

| Prioridad | Pendiente |
|---|---|
| Alta | OTP al correo/teléfono del destinatario para documentos CONFIDENTIAL |
| Alta | Integrar SSO (OIDC/SAML) en el guard |
| Alta | Proveedores reales (SES/SendGrid, WhatsApp Business) con worker sobre el outbox y reintentos |
| Alta | Rate limiting y alertas ante ráfagas de `ACCESS_DENIED` |
| Media | Anclaje periódico del último hash en almacenamiento WORM |
| Media | Visor/descarga con marca de agua sobre el PDF y URL pre-firmada de vida corta |
| Media | Política de retención y seudonimización de datos personales en la auditoría |
| Media | Frontend mínimo (botón "Compartir" dentro del sistema existente + panel de auditoría) |
| Baja | P3: clasificación automática de sensibilidad del contenido antes de compartir (embeddings/pgvector + LLM) |
| Baja | Antivirus/DLP sobre los archivos compartidos |

## 7. Verificación realizada

Ejecutado el 26-nov-2026 en Linux, Node 24 y PostgreSQL 17:

- `npm test` con `TEST_DATABASE_URL` → **6 suites, 38 pruebas, todas en verde** (5 suites unitarias + 1 e2e contra Postgres). Salida en [`tests-salida.txt`](tests-salida.txt). Sin `TEST_DATABASE_URL`: 27 unitarias en verde y la e2e se salta.
- Los 6 diagramas Mermaid se validaron renderizándolos con mermaid-cli (SVG en [`diagramas/`](diagramas/)).
- `./scripts/demo.sh --tamper` contra la API local → todos los pasos OK, alteración detectada y restaurada. Salida en [`demo-salida.txt`](demo-salida.txt).
- Imagen Docker construida con `docker compose up -d --build` y Postgres en contenedor; demo completa OK contra esa imagen. (En el entorno donde lo probé, la red entre contenedores estaba restringida, así que la API en contenedor se probó con `--network host` apuntando al Postgres del Compose. En un Docker normal, `docker compose up` conecta ambos servicios sin cambios.)
