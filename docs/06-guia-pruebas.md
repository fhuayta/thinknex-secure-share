# 06 · Guía de pruebas (paso a paso)

Tres formas de probar el prototipo en local, o contra el **demo online**.

| Entorno | URL |
|---|---|
| Local | http://localhost:3000 · Swagger `/docs` |
| **Demo de presentación** | [https://demo-thinknex.franzhuayta.uno](https://demo-thinknex.franzhuayta.uno) · [Health](https://demo-thinknex.franzhuayta.uno/health) · [Swagger](https://demo-thinknex.franzhuayta.uno/docs) |

## 0. Antes de empezar

**Con Docker:**
```bash
./scripts/init-env.sh
docker compose up -d --build
curl -s http://localhost:3000/me -H 'X-API-Key: demo-ana-legal'
```

**Sin Docker:** Postgres local + `DATABASE_URL` en `.env`, luego:
```bash
npm ci && npm run build
set -a && . ./.env && set +a && npm start
```

Keys de demo (header `X-API-Key`):

| Key | Usuario | Rol |
|---|---|---|
| `demo-ana-legal` | Ana Rojas | MEMBER · LEGAL |
| `demo-bruno-ventas` | Bruno Díaz | MEMBER · VENTAS |
| `demo-carla-admin` | Carla Muñoz | ADMIN |
| `demo-diego-auditor` | Diego Soto | AUDITOR |

---

## Opción A · Demo automática (consola)

La más rápida: un script hace todo el flujo.

```bash
./scripts/demo.sh --tamper
```

Con Postgres local (sin Compose), el paso 14 (`--tamper`) toma `DATABASE_URL` del `.env` y usa `psql` del sistema. Con Docker, usa el servicio `db` si está *running*.

Salida de referencia: [`demo-salida.txt`](demo-salida.txt).  
Evidencia comentada (casos + explicación): [07-prueba-ejecucion.md](07-prueba-ejecucion.md).  
Detalle de cada paso: [04-prototipo.md §3](04-prototipo.md#3-recorrido-de-la-demo-scriptsdemosh---tamper).

---

## Opción B · Postman (casos ordenados)

Archivos:

- **Presentación (recomendado para evaluadores):** [`postman/ThinkNex-Demo-Online.postman_collection.json`](../postman/ThinkNex-Demo-Online.postman_collection.json) — URLs fijas a `https://demo-thinknex.franzhuayta.uno` (sin environment; incluye `/health` y `/dev/outbox`).
- Local: [`postman/ThinkNex-Secure-Share.postman_collection.json`](../postman/ThinkNex-Secure-Share.postman_collection.json)
- Entorno local (opcional): [`postman/ThinkNex-Local.postman_environment.json`](../postman/ThinkNex-Local.postman_environment.json)

### Importar

1. Abre Postman → **Import**.
2. Para el demo público: importa solo `ThinkNex-Demo-Online.postman_collection.json` y ejecuta las carpetas en orden.
3. Para local: importa la colección local (+ entorno **ThinkNex Local** si quieres); `baseUrl` = `http://localhost:3000`.

### Orden de ejecución

Ejecuta las carpetas **de arriba a abajo** (o Run collection en ese orden):

| # | Request | Esperado |
|---|---|---|
| 1 | **01** → `GET /me (Ana)` | 200, Ana Rojas · MEMBER · LEGAL |
| 2 | **01** → `GET /documents` | 200, lista con `canShare` |
| 3 | **02** → `POST /shares – Bruno rechazado` | **403** |
| 4 | **02** → `POST /shares – Ana EMAIL (contrato ACME)` | **201**, `policyAdjustments`, `link: null`; guarda `shareId` |
| 5 | **03** → `GET /dev/outbox` | 200; el script guarda `token` desde el cuerpo del correo |
| 6 | **03** → `GET /s/:token – Abrir link` | **200**, marca de agua con apertura |
| 7 | **03** → `GET /s/:token – Token inventado` | **404** |
| 8 | **02** → `POST /shares – Bruno LINK` (opcional) | 201 con `link`; abrir 2 veces OK, 3ª → 410 |
| 9 | **04** → `POST /shares/:id/revoke` | **200** |
| 10 | **03** → Abrir link otra vez | **410** |
| 11 | **05** → `GET /audit` (Diego) | Eventos del contrato |
| 12 | **05** → `GET /audit/verify` | `valid: true` |
| 13 | **05** → `POST /audit/ask` | Respuesta con citas `[evt #id]` |

### Si `token` o `shareId` quedan vacíos

1. Abre la respuesta de **Outbox**.
2. En el `body` del mensaje busca `http://localhost:3000/s/....`.
3. Copia solo el token (después de `/s/`) a la variable de colección `token`.
4. Copia `shareId` del outbox o de la respuesta de `POST /shares` a `shareId`.

Variables de colección: **Collection** → *ThinkNex – Compartición segura* → pestaña **Variables**.

---

## Opción C · Swagger

1. Abre <http://localhost:3000/docs>.
2. **Authorize** → `demo-ana-legal`.
3. `POST /shares` (ejemplo del contrato ACME).
4. `GET /dev/outbox` → copia el token del link.
5. `GET /s/{token}` → abrir; repite para ver el límite.
6. `POST /shares/{id}/revoke` → luego `GET /s/{token}` → 410.
7. Authorize con `demo-diego-auditor` → `GET /audit`, `GET /audit/verify`, `POST /audit/ask`.

Más detalle: [04-prototipo.md §4](04-prototipo.md#4-probarlo-desde-swagger).

---

## Opción D · Tests automatizados

```bash
npm test
# con e2e (Postgres de prueba):
TEST_DATABASE_URL=postgres://USUARIO:CLAVE@localhost:5432/thinknex_test npm test
```

Salida de referencia: [`tests-salida.txt`](tests-salida.txt).
