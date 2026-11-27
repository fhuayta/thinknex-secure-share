# 07 · Prueba de ejecución

**Veredicto: el prototipo funciona correctamente de punta a punta.**

Este documento es la evidencia de una corrida real del flujo completo (compartir → entregar → abrir → revocar → auditar → verificar integridad → asistente NL), incluyendo la detección de una alteración en la auditoría.

| Campo | Valor |
|---|---|
| Fecha | 26/11/2026 · ~23:08 America/Santiago |
| Comando | `./scripts/demo.sh --tamper` |
| API (corrida documentada) | http://localhost:3000 |
| Demo de presentación | [https://demo-thinknex.franzhuayta.uno/docs](https://demo-thinknex.franzhuayta.uno/docs) · Postman: [`ThinkNex-Demo-Online.postman_collection.json`](../postman/ThinkNex-Demo-Online.postman_collection.json) |
| Base de datos | PostgreSQL local (`DATABASE_URL` en `.env`) |
| Resultado | **15/15 pasos OK** (0–14) |
| Salida cruda | [`demo-salida.txt`](demo-salida.txt) |
| Cómo repetir | [06-guia-pruebas.md](06-guia-pruebas.md) |

---

## 1. Qué se demostró (mapeo al negocio)

| Necesidad del enunciado | Evidencia en esta corrida |
|---|---|
| Compartir de forma **segura** | Token opaco; link no vuelve al remitente en EMAIL; TTL/aperturas; revocación inmediata |
| Registro de **quién** compartió | Eventos `SHARE_CREATED` / `SHARE_REJECTED` con actor (Ana, Bruno) |
| Registro de **cuándo** | `occurred_at` en cada evento (p. ej. `2026-11-27T02:08:34Z`) |
| Registro del **medio** | Campo `channel`: EMAIL / LINK / WHATSAPP |
| Control posterior | Revocación → 410; límite de aperturas → 410 |
| Evidencia confiable | Trigger append-only + `/audit/verify` detecta y luego restaura integridad |
| Extra (asistente) | Preguntas en español con citas `[evt #id]`, sin API key |

---

## 2. Casos ejecutados

Leyenda: **OK** = el sistema se comportó como se diseñó.  
En el paso 1, los `✘` del script **no son fallos**: marcan documentos que Bruno *no* puede compartir (resultado esperado de la propuesta de clasificación).

### Caso 0 · Autenticación

| | |
|---|---|
| **Acción** | `GET /me` con `X-API-Key: demo-ana-legal` |
| **Esperado** | 200, Ana Rojas · MEMBER · LEGAL |
| **Obtenido** | ✔ HTTP 200 → Ana Rojas · MEMBER · LEGAL |
| **Explicación** | La auth simulada identifica al usuario interno. Sin key válida no hay acceso a endpoints internos. |

### Caso 1 · Visibilidad / permisos al listar

| | |
|---|---|
| **Acción** | Bruno lista documentos (`GET /documents`) |
| **Esperado** | Puede lo suyo y PUBLIC; no el CONFIDENTIAL de Ana ni INTERNAL de otra área |
| **Obtenido** | ✔ 200 · no puede `doc_contrato_acme` ni `doc_onboarding`; sí política, propuesta Globex y su Q3 |
| **Explicación** | La API anticipa qué se puede compartir según rol/clasificación (**propuesta** de diseño; negocio confirmó que hoy no hay clasificación restrictiva). |

### Caso 2 · Rechazo auditado

| | |
|---|---|
| **Acción** | Bruno intenta `POST /shares` del contrato CONFIDENTIAL de Ana |
| **Esperado** | 403 + evento `SHARE_REJECTED` |
| **Obtenido** | ✔ HTTP 403 → solo dueño o ADMIN |
| **Explicación** | Un intento indebido no “desaparece”: queda en auditoría (visible luego en el caso 10, evt `#39`). |

### Caso 3 · Compartir con política

| | |
|---|---|
| **Acción** | Ana comparte por EMAIL pidiendo 100 h y 10 aperturas |
| **Esperado** | 201; recorte a 24 h / 3 aperturas; `link: null` |
| **Obtenido** | ✔ 201 · `shareId` `2949d35c-…` · `policyAdjustments` · `delivery: SIMULATED_SENT` · `link: null` |
| **Explicación** | Se registra quién/cuándo/medio (`SHARE_CREATED` + `SHARE_SENT`). En EMAIL el link no se expone al remitente (ADR-04). TTL de negocio confirmado: 48 h por defecto; el tope 24 h aquí es de la propuesta CONFIDENTIAL. |

### Caso 4 · Entrega por canal (simulada)

| | |
|---|---|
| **Acción** | `GET /dev/outbox` para el destinatario |
| **Esperado** | Correo simulado con el link |
| **Obtenido** | ✔ Asunto y cuerpo con `http://localhost:3000/s/zLvgIuwhk6O0…` |
| **Explicación** | El “medio” es real a nivel de diseño: el destinatario recibe el link por el canal; el outbox es el mock de correo. |

### Caso 5 · Apertura del destinatario

| | |
|---|---|
| **Acción** | `GET /s/{token}` (público, sin API key) |
| **Esperado** | 200 + contenido + marca de agua + `SHARE_ACCESSED` |
| **Obtenido** | ✔ 200 · acceso 1/3 · contenido ficticio del contrato |
| **Explicación** | El token del link es la credencial. Cada apertura queda auditada. |

### Caso 6 · Token inválido

| | |
|---|---|
| **Acción** | Abrir un token inventado |
| **Esperado** | 404 genérico + `ACCESS_DENIED` |
| **Obtenido** | ✔ HTTP 404 → “Enlace no válido” |
| **Explicación** | No se filtra si el token existió; el motivo real queda solo en auditoría. |

### Caso 7 · Límite de aperturas (propuesta)

| | |
|---|---|
| **Acción** | Bruno comparte INTERNAL como LINK con `maxAccess: 2`; abrir 3 veces |
| **Esperado** | 201 con link al remitente; 200, 200, luego 410 |
| **Obtenido** | ✔ delivery=`RETURNED_TO_SENDER` · 200 · 200 · 410 (`MAX_ACCESS_REACHED`) |
| **Explicación** | Control posterior al envío. Negocio aún no estudió límites de aperturas; el prototipo lo demuestra como propuesta configurable. |

### Caso 8 · Revocación

| | |
|---|---|
| **Acción** | Ana `POST /shares/{id}/revoke` |
| **Esperado** | 200 |
| **Obtenido** | ✔ 200 · revocado `2026-11-27T02:08:34.698Z` |
| **Explicación** | El acceso se corta al instante (no hay JWT “válido hasta expirar”). |

### Caso 9 · Link revocado

| | |
|---|---|
| **Acción** | Destinataria vuelve a abrir el mismo link |
| **Esperado** | 410 + `ACCESS_DENIED (REVOKED)` |
| **Obtenido** | ✔ HTTP 410 |
| **Explicación** | Cierra el ciclo: compartir seguro implica poder retirar el acceso. |

### Caso 10 · Auditoría completa (AUDITOR)

| | |
|---|---|
| **Acción** | Diego `GET /audit?documentId=doc_contrato_acme` |
| **Esperado** | Quién, cuándo, medio, motivo (creación, envío, rechazo, acceso, revocación, denegación) |
| **Obtenido** | ✔ Eventos `#40` CREATED · `#41` SENT · `#39` REJECTED · `#42` ACCESSED · `#49` REVOKED · `#50` DENIED, etc. |
| **Explicación** | Cumple el núcleo del requerimiento de trazabilidad para Cumplimiento. |

### Caso 11 · Filtrado por rol (MEMBER)

| | |
|---|---|
| **Acción** | Bruno consulta la misma auditoría |
| **Esperado** | Solo ve lo suyo (p. ej. su rechazo) |
| **Obtenido** | ✔ 200 → 3 evento(s) visibles |
| **Explicación** | Mínimo privilegio: MEMBER no ve toda la actividad de la organización. |

### Caso 12 · Integridad de la cadena

| | |
|---|---|
| **Acción** | `GET /audit/verify` |
| **Esperado** | `valid: true` |
| **Obtenido** | ✔ `{"valid":true,"checkedEvents":50}` |
| **Explicación** | La cadena de hashes está íntegra tras el flujo normal. |

### Caso 13 · Asistente en lenguaje natural (P3)

| | |
|---|---|
| **Acción** | Tres preguntas vía `POST /audit/ask` (sin `OPENAI_API_KEY`) |
| **Esperado** | Respuestas con filtros interpretados y citas `[evt #id]` |
| **Obtenido** | ✔ Quién compartió ACME por EMAIL · denegados de la semana · Bruno por WhatsApp (evt `#4`) |
| **Explicación** | RAG acotado sobre auditoría: retrieval por filtros + respuesta determinista. Funciona sin LLM. |

### Caso 14 · Resistencia a alteración (tamper)

| | |
|---|---|
| **Acción** | UPDATE directo en `audit_events` (bloqueado) → desactivar trigger → cambiar destinatario del evt `#40` → verify → restaurar |
| **Esperado** | Trigger bloquea; luego `valid: false` con id del evento; al restaurar `valid: true` |
| **Obtenido** | ✔ `UPDATE no permitido` · `valid:false, firstInvalidEventId:40` · cadena restaurada `valid:true` |
| **Explicación** | La auditoría no es un log editable sin dejar rastro: append-only + hash chain verificable por API. |

---

## 3. Resumen ejecutivo

```
Auth ──────────────────────────────────────── OK
Permisos / rechazo auditado ───────────────── OK
Compartir + canal simulado + apertura ─────── OK
Límite de aperturas / revocación ──────────── OK
Auditoría quién·cuándo·medio + por rol ────── OK
Integridad (verify + tamper) ──────────────── OK
Asistente NL con citas ────────────────────── OK
─────────────────────────────────────────────
VEREDICTO: PROTOTIPO OPERATIVO
```

Cualquier evaluador puede **reproducir** el mismo recorrido con [06-guia-pruebas.md](06-guia-pruebas.md) (demo, Postman o Swagger) sin depender de este documento.
