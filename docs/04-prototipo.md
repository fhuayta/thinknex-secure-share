# 04 · Prototipo

## 1. Qué flujo elegí y por qué

Implementé el **ciclo de vida completo de un envío**: **compartir → entregar por un medio → abrir → revocar → auditar → verificar la integridad**.

Es el flujo que responde directamente al requerimiento (compartir de forma **segura** y registrar **quién, cuándo y por qué medio**). Con un solo recorrido se pueden comprobar las tres cosas que hacen creíble la solución:

1. **Control antes de compartir**: TTL 48 h (confirmado) y, como propuesta, permisos por rol/clasificación.
2. **Control después de compartir**: expiración, revocación (supuesto) y límite de aperturas (propuesta; negocio aún no lo estudió).
3. **Evidencia confiable**: todo queda en una auditoría que no se puede modificar sin que se note.

El asistente en lenguaje natural (P3) es un **extra opcional**, pequeño y aislado: si se quita, el resto no cambia.

## 2. Qué está implementado

| Prioridad | Funcionalidad | Endpoint | Estado |
|---|---|---|---|
| P1 | Listar documentos y si el usuario puede compartirlos | `GET /documents` | ✅ |
| P1 | Compartir (TTL 48 h; política de clasificación como propuesta; canal; auditoría) | `POST /shares` | ✅ |
| P1 | Entrega simulada por EMAIL / WHATSAPP / LINK | `channel_outbox` · `GET /dev/outbox` (solo demo) | ✅ simulado |
| P1 | Abrir link (hash, expiración, revocación, límite; registra éxito y fallo) | `GET /s/:token` (público) | ✅ |
| P2 | Revocar | `POST /shares/:id/revoke` | ✅ |
| P2 | Listar envíos con estado (ACTIVE / EXPIRED / REVOKED / EXHAUSTED) | `GET /shares` | ✅ |
| P2 | Consultar auditoría por documento, usuario, fechas, tipo, canal o share | `GET /audit` | ✅ |
| P2 | Verificar integridad de la cadena | `GET /audit/verify` | ✅ |
| P3 | Preguntas en lenguaje natural con citas (sin API key por defecto) | `POST /audit/ask` | ✅ opcional |
| — | Health (liveness + ping Postgres) | `GET /health` | ✅ |
| — | Swagger (documentación interactiva) | `GET /docs` | ✅ |

Usuarios ficticios (auth simulada con el header `X-API-Key`):

| Usuario | Rol | Área | API key de demo |
|---|---|---|---|
| Ana Rojas | MEMBER | LEGAL (dueña del contrato ACME y la política de privacidad) | `demo-ana-legal` |
| Bruno Díaz | MEMBER | VENTAS (dueño de la propuesta Globex y el informe Q3) | `demo-bruno-ventas` |
| Carla Muñoz | ADMIN | TI | `demo-carla-admin` |
| Diego Soto | AUDITOR | CUMPLIMIENTO | `demo-diego-auditor` |

Son **datos de prueba**: en la BD solo está el SHA-256 de cada key.

## 3. Recorrido de la demo (`./scripts/demo.sh --tamper`)

La salida completa de una ejecución real está en [`demo-salida.txt`](demo-salida.txt).

| Paso | Qué pasa | Resultado esperado |
|---|---|---|
| 0 | Ana se identifica | 200, `Ana Rojas · MEMBER · LEGAL` |
| 1 | Bruno ve qué puede compartir | Con la **propuesta** de clasificación: no puede el CONFIDENTIAL de Ana ni el INTERNAL de TI |
| 2 | Bruno intenta compartir el contrato CONFIDENTIAL de Ana | **403** y evento `SHARE_REJECTED` (demo de la propuesta) |
| 3 | Ana comparte el contrato por EMAIL pidiendo 100 h y 10 aperturas | **201**, la propuesta recorta a 24 h y 3 aperturas (`policyAdjustments`); no devuelve el link |
| 4 | La destinataria "recibe" el correo simulado | El link está en `channel_outbox` |
| 5 | La destinataria abre el link | **200**, contenido ficticio + marca de agua "apertura 1/3" |
| 6 | Alguien prueba un token inventado | **404** genérico, evento `ACCESS_DENIED (TOKEN_INVALID)` |
| 7 | Bruno comparte un INTERNAL como LINK con 2 aperturas | 201 con link; 200, 200 y **410** al tercer intento |
| 8 | Ana revoca el envío del contrato | **200** |
| 9 | La destinataria vuelve a abrir | **410**, evento `ACCESS_DENIED (REVOKED)` |
| 10 | Diego (AUDITOR) consulta la auditoría del contrato | Todos los eventos: quién, cuándo, medio, motivo |
| 11 | Bruno consulta lo mismo | Solo ve su propio intento rechazado |
| 12 | Verificación de la cadena | `valid: true` |
| 13 | Tres preguntas en lenguaje natural | Respuestas con citas `[evt #id]` |
| 14 (`--tamper`) | Un "DBA malicioso" intenta UPDATE (lo bloquea el trigger), desactiva el trigger y cambia un destinatario | `/audit/verify` → `valid: false` y el id del evento alterado; luego se restaura |

## 4. Probarlo desde Swagger

1. Abrir <http://localhost:3000/docs> (API en el puerto **3000**).
2. **Authorize** → `api-key` → `demo-ana-legal`.
3. `POST /shares` con el ejemplo precargado (contrato ACME por EMAIL).
4. `GET /dev/outbox` → copiar el token del link del cuerpo del correo.
5. `GET /s/{token}` → abrir; repetir para ver el límite.
6. `POST /shares/{id}/revoke` → luego `GET /s/{token}` da 410.
7. Authorize con `demo-diego-auditor` → `GET /audit`, `GET /audit/verify`, `POST /audit/ask`.

Preguntas de ejemplo para `/audit/ask`:
- "¿Quién compartió el contrato ACME y por qué medio?"
- "¿Qué accesos fueron denegados esta semana?"
- "¿Qué compartió Bruno por WhatsApp?"
- "¿Qué se revocó entre 2026-11-01 y 2026-11-30?"

## 5. Pruebas automatizadas

`npm test` ejecuta **38 pruebas** (Jest):

| Suite | Qué cubre |
|---|---|
| `test/unit/token.spec.ts` | Formato y unicidad del token, HMAC determinista y dependiente del secreto, el hash no contiene el token, rechazo de tokens mal formados. |
| `test/unit/access-policy.spec.ts` | Link válido, token inexistente, **expiración** (borde exacto), **revocación** con prioridad, límite de aperturas. |
| `test/unit/hash-chain.spec.ts` | Cadena íntegra, JSON canónico, **detección de alteración** de contenido, de fecha, de **evento borrado** y de un atacante que recalcula el hash. |
| `test/unit/share-policy.spec.ts` | Reglas por rol y clasificación, LINK prohibido para CONFIDENTIAL, recorte de TTL, quién puede revocar. |
| `test/unit/question-parser.spec.ts` | P3: documento, usuario, canal, "semana pasada", rangos ISO, no inventar filtros. |
| `test/e2e/flow.e2e.spec.ts` | Contra **Postgres real**: 401 sin key, solo hash en BD, acceso, **expirado → 410**, **revocación** (403/200/409/410), límite de aperturas, `SHARE_REJECTED`, auditoría filtrada por rol, trigger append-only, **detección de alteración** vía `/audit/verify`, P3 sin API key. Se activa con `TEST_DATABASE_URL`. |

Resultado de la última ejecución: ver [05-documentacion.md › Verificación realizada](05-documentacion.md#verificación-realizada).
