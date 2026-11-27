# Compartición segura de documentos con trazabilidad

**Prueba técnica ThinkNex · Senior AI Engineer (RAG Oriented)**
Autor: **Franz Huayta Quevedo** · Noviembre 2026

> Una capa que se pone delante del sistema documental existente para **compartir documentos de forma segura** (links de un solo destinatario, expiración **48 h** confirmada, revocación y —como propuesta— límite de aperturas y gobernanza por clasificación) y dejar un **registro inmutable y verificable** de **quién compartió, cuándo y por qué medio**, y de lo que pasó después. Incluye, como extra opcional, un **asistente que responde preguntas en lenguaje natural sobre la auditoría citando los eventos**.

---

## Cómo navegar esta entrega

| Si tienes… | Lee / ejecuta | Qué vas a encontrar |
|---|---|---|
| **2 minutos** | Este README, [Swagger online](https://demo-thinknex.franzhuayta.uno/docs), [`docs/demo-salida.txt`](docs/demo-salida.txt) y [`docs/diagramas/01-arquitectura.svg`](docs/diagramas/01-arquitectura.svg) | La idea completa y la API en vivo, sin instalar nada |
| **10 minutos** | El [Inicio rápido](#inicio-rápido-3-comandos) | La demo de punta a punta en tu máquina, incluida la detección de una alteración en la auditoría |
| **20 minutos** | [01 Análisis](docs/01-analisis.md) → [02 Diseño](docs/02-diseno.md) → [03 Modelo de datos](docs/03-modelo-datos.md) | Necesidad, preguntas, supuestos, riesgos, prioridades, arquitectura, flujos (diagramas Mermaid), decisiones (ADR) y modelo ER |
| **Revisar el código** | [04 Prototipo](docs/04-prototipo.md) → `src/domain/` → `src/shares/` → `src/audit/` | Qué flujo implementé y por qué; la lógica de seguridad está en funciones puras y testeadas |
| **Operarlo** | [05 Documentación](docs/05-documentacion.md) | Ejecución, configuración, decisiones, limitaciones, pendientes y verificación |
| **Probarlo** | [06 Guía de pruebas](docs/06-guia-pruebas.md) | Paso a paso: demo.sh, Postman, Swagger y tests |
| **Evidencia** | [07 Prueba de ejecución](docs/07-prueba-ejecucion.md) | Corrida real paso a paso: qué se esperaba, qué salió y por qué demuestra que funciona |

Los diagramas están en Mermaid dentro de cada documento (GitHub, GitLab y VS Code los muestran como imágenes) y también **exportados como SVG** en [`docs/diagramas/`](docs/diagramas/), para abrirlos en cualquier navegador.

### Mapa entregable → documento

| Entregable pedido | Dónde está |
|---|---|
| Análisis (necesidad, preguntas, supuestos, riesgos, alcance, prioridades) | [`docs/01-analisis.md`](docs/01-analisis.md) |
| Diseño (arquitectura, componentes, responsabilidades, flujos, justificación) | [`docs/02-diseno.md`](docs/02-diseno.md) |
| Modelo de datos | [`docs/03-modelo-datos.md`](docs/03-modelo-datos.md) + [`db/schema.sql`](db/schema.sql) |
| Prototipo (flujo elegido y justificado) | [`docs/04-prototipo.md`](docs/04-prototipo.md) + `src/` + `test/` |
| Documentación (ejecución, decisiones, limitaciones, pendientes) | [`docs/05-documentacion.md`](docs/05-documentacion.md) |

---

## Inicio rápido (3 comandos)

Requiere Docker Compose v2, `curl` y `jq`.

```bash
./scripts/init-env.sh            # 1. crea .env con secretos aleatorios
docker compose up -d --build     # 2. Postgres + API (esquema y datos ficticios se cargan solos)
./scripts/demo.sh --tamper       # 3. demo completa por consola
```

La API local sube en el **puerto 3000**. Health: <http://localhost:3000/health> · Swagger: <http://localhost:3000/docs> (botón *Authorize* → `demo-ana-legal`).

### Demo de presentación (en vivo)

Instancia pública para revisar la API **sin instalar nada**:

| Qué | URL |
|---|---|
| Base | [https://demo-thinknex.franzhuayta.uno](https://demo-thinknex.franzhuayta.uno) |
| Health | [https://demo-thinknex.franzhuayta.uno/health](https://demo-thinknex.franzhuayta.uno/health) |
| Swagger | [https://demo-thinknex.franzhuayta.uno/docs](https://demo-thinknex.franzhuayta.uno/docs) |
| Postman (URLs fijas a esa instancia) | [`postman/ThinkNex-Demo-Online.postman_collection.json`](postman/ThinkNex-Demo-Online.postman_collection.json) |

`ENABLE_DEV_OUTBOX=true` en ese entorno: el flujo EMAIL → outbox → abrir link funciona igual que en local.  
Postman local + guía: [06-guia-pruebas.md](docs/06-guia-pruebas.md) · carpeta [`postman/`](postman/).

Sin Docker, o para correr las pruebas: [05-documentacion.md](docs/05-documentacion.md#2-ejecución).

## Qué muestra la demo

1. Bruno intenta compartir un contrato **CONFIDENTIAL** que no es suyo → **403** (demo de la **propuesta** de clasificación; negocio confirmó que hoy no existe), y el intento **queda auditado**.
2. Ana (dueña) lo comparte **por correo**; pide 100 h y 10 aperturas y la propuesta lo **recorta a 24 h y 3** avisando por qué (TTL de negocio confirmado: **48 h** por defecto).
3. La destinataria abre el link desde su correo (simulado) → **200** con marca de agua "apertura 1/3".
4. Un token inventado → **404** genérico; un link de 2 aperturas → **410** al tercer intento.
5. Ana **revoca** → el link deja de funcionar al instante (**410**).
6. El auditor ve **quién, cuándo, por qué medio y con qué motivo**; Bruno solo ve lo suyo.
7. `GET /audit/verify` → cadena **íntegra**. Un "DBA malicioso" desactiva el trigger y cambia un destinatario → **alteración detectada**, con el id del evento.
8. Preguntas en español: *"¿Quién compartió el contrato ACME y por qué medio?"* → respuesta con citas `[evt #id]`, **sin necesitar API key**.

## La solución en 6 ideas

1. **El link es la credencial, pero nunca se guarda**: token aleatorio de 256 bits; en la BD solo su HMAC.
2. **TTL 48 h** (confirmado) y, como **propuesta**, rol + clasificación para quién comparte, por qué medio y con qué límites.
3. **El medio es real**: en correo/WhatsApp el link va solo al destinatario; el remitente solo lo recibe si elige "LINK".
4. **Todo queda registrado**, incluidos los intentos rechazados y los accesos fallidos.
5. **La auditoría es evidencia**: append-only (trigger) + cadena de hashes verificable por API.
6. **IA donde aporta, sin depender de ella**: RAG acotado sobre la auditoría, filtrado por permisos, con citas y modo determinista.

## Stack

NestJS 11 + TypeScript · PostgreSQL 17 · Docker Compose · Swagger/OpenAPI · Jest + Supertest. Integraciones (correo, WhatsApp, sistema documental, IdP) **simuladas** detrás de interfaces.

## Usuarios ficticios

| Usuario | Rol | Área | `X-API-Key` |
|---|---|---|---|
| Ana Rojas | MEMBER | LEGAL | `demo-ana-legal` |
| Bruno Díaz | MEMBER | VENTAS | `demo-bruno-ventas` |
| Carla Muñoz | ADMIN | TI | `demo-carla-admin` |
| Diego Soto | AUDITOR | CUMPLIMIENTO | `demo-diego-auditor` |

Son datos de prueba (en la BD solo se guarda su SHA-256). Todos los nombres, correos, teléfonos y documentos son **ficticios**.

## Endpoints

| Método | Ruta | Quién | Para qué |
|---|---|---|---|
| GET | `/documents` | interno | Documentos y si puedo compartirlos |
| POST | `/shares` | interno | **Compartir** (P1) |
| GET | `/shares` | interno | Mis envíos y su estado |
| GET | `/s/:token` | **público** | **Abrir el link** (P1) |
| POST | `/shares/:id/revoke` | interno | **Revocar** (P2) |
| GET | `/audit` | interno (filtrado por rol) | **Auditoría** por documento, usuario, fecha, tipo, canal (P2) |
| GET | `/audit/verify` | ADMIN / AUDITOR | **Verificar integridad** (P2) |
| POST | `/audit/ask` | interno (filtrado por rol) | Preguntas en lenguaje natural (P3, opcional) |
| GET | `/health` | público | Liveness + ping a Postgres |
| GET | `/dev/outbox` | demo | Bandeja simulada de correo/WhatsApp |

## Estructura

```
├── README.md                 ← estás aquí
├── docs/                     ← 01 análisis · 02 diseño · 03 modelo · 04 prototipo · 05 documentación
│   ├── diagramas/            ← los 6 diagramas en SVG
│   ├── demo-salida.txt       ← salida real de ./scripts/demo.sh --tamper
│   └── tests-salida.txt      ← salida real de las 38 pruebas
├── db/                       ← schema.sql (tablas, índices, trigger append-only) · seed.sql (datos ficticios)
├── src/
│   ├── domain/               ← reglas puras: token, políticas, acceso, hash chain, parser P3
│   ├── shares/               ← compartir, abrir, revocar
│   ├── channels/             ← Strategy: EMAIL / WHATSAPP / LINK (simulados)
│   ├── audit/                ← auditoría encadenada, consulta y verificación
│   ├── assistant/            ← P3: asistente de auditoría
│   ├── documents/ auth/ db/ dev/
├── test/unit · test/e2e      ← 38 pruebas
├── scripts/                  ← init-env.sh · demo.sh · db-setup.ts
├── Dockerfile · docker-compose.yml · .env.example
```

## Sobre las preguntas a la contraparte

Detalle en [01-analisis.md](docs/01-analisis.md#2-preguntas-para-la-contraparte). Por WhatsApp (26/11/2026) se confirmó: **expiración 48 h** y que **no hay clasificación** que restrinja qué compartir; los límites de aperturas **aún no se han estudiado**. Esas respuestas quedaron incorporadas (TTL por defecto 48 h; clasificación y tope de aperturas como propuesta de diseño). El resto se cubre con supuestos justificados.
