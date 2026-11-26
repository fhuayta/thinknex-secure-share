#!/usr/bin/env bash
# Demo de punta a punta del prototipo (curl + jq).
#   ./scripts/demo.sh            -> flujo completo
#   ./scripts/demo.sh --tamper   -> además simula una alteración de la auditoría y muestra que se detecta
# Variables: API (por defecto http://localhost:3000). Para --tamper: PSQL (comando psql a usar).
set -euo pipefail

API="${API:-http://localhost:3000}"
ANA="${DEMO_KEY_ANA:-demo-ana-legal}"          # MEMBER, área LEGAL, dueña del contrato
BRUNO="${DEMO_KEY_BRUNO:-demo-bruno-ventas}"   # MEMBER, área VENTAS
DIEGO="${DEMO_KEY_DIEGO:-demo-diego-auditor}"  # AUDITOR
RECIPIENT="paula.fuentes@cliente-ficticio.test"

command -v jq >/dev/null || { echo "Se necesita jq (apt install jq / brew install jq)"; exit 1; }

B=$'\e[1m'; G=$'\e[32m'; R=$'\e[31m'; C=$'\e[36m'; N=$'\e[0m'
step() { echo; echo "${B}${C}▶ $*${N}"; }
ok()   { echo "  ${G}✔ $*${N}"; }
fail() { echo "  ${R}✘ $*${N}"; exit 1; }

# call METHOD PATH KEY [BODY] -> deja el cuerpo en $BODY y el status en $CODE
call() {
  local method=$1 path=$2 key=$3 data=${4:-}
  local args=(-s -o /tmp/thinknex_demo_body -w '%{http_code}' -X "$method" "$API$path" -H 'Content-Type: application/json' -H 'User-Agent: demo.sh')
  [[ -n "$key" ]] && args+=(-H "X-API-Key: $key")
  [[ -n "$data" ]] && args+=(-d "$data")
  CODE=$(curl "${args[@]}")
  BODY=$(cat /tmp/thinknex_demo_body)
}
expect() { [[ "$CODE" == "$1" ]] && ok "HTTP $CODE $2" || { echo "$BODY"; fail "esperaba HTTP $1, llegó $CODE"; }; }

step "0. API arriba y usuario autenticado (auth simulada con X-API-Key)"
call GET /me "$ANA"; expect 200 "→ $(jq -r '"\(.name) · \(.role) · \(.area)"' <<<"$BODY")"

step "1. Bruno (VENTAS) ve qué documentos puede compartir"
call GET /documents "$BRUNO"; expect 200 ""
jq -r '.[] | "  \(if .canShare then "✔" else "✘" end) \(.id) [\(.classification)] \(.reason // "")"' <<<"$BODY"

step "2. Bruno intenta compartir el contrato CONFIDENTIAL de Ana → debe rechazarse (y quedar auditado)"
call POST /shares "$BRUNO" '{"documentId":"doc_contrato_acme","channel":"EMAIL","recipient":"amigo@externo.test","purpose":"Quiero mostrarle el contrato"}'
expect 403 "→ $(jq -r .message <<<"$BODY")"

step "3. Ana comparte el contrato por EMAIL (pide 100 h y 10 accesos; la política recorta)"
call POST /shares "$ANA" "{\"documentId\":\"doc_contrato_acme\",\"channel\":\"EMAIL\",\"recipient\":\"$RECIPIENT\",\"recipientName\":\"Paula Fuentes\",\"purpose\":\"Revisión final del contrato antes de la firma\",\"expiresInHours\":100,\"maxAccess\":10}"
expect 201 ""
jq '{shareId, channel, recipient, expiresAt, maxAccess, delivery, policyAdjustments, link, auditEventIds}' <<<"$BODY"
SHARE_ID=$(jq -r .shareId <<<"$BODY")

step "4. La destinataria revisa su bandeja (email SIMULADO en channel_outbox) y obtiene el link"
call GET "/dev/outbox?recipient=$RECIPIENT" ""; expect 200 ""
jq -r '.[0] | "  Asunto: \(.subject)\n" + (.body | split("\n") | map("  │ " + .) | join("\n"))' <<<"$BODY"
LINK=$(jq -r '.[0].body' <<<"$BODY" | grep -o "$API/s/[A-Za-z0-9_-]*" | head -1)
TOKEN=${LINK##*/}
[[ -n "$TOKEN" ]] && ok "link: ${LINK:0:40}…" || fail "no se encontró el link"

step "5. La destinataria abre el link → 200 (se registra SHARE_ACCESSED)"
call GET "/s/$TOKEN" ""; expect 200 "→ $(jq -r '.watermark' <<<"$BODY")"
jq -r '"  Contenido: " + .document.content[0:80] + "…"' <<<"$BODY"

step "6. Alguien prueba un token inventado → 404 genérico (se registra ACCESS_DENIED)"
call GET "/s/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" ""; expect 404 "→ $(jq -r .message <<<"$BODY")"

step "7. Bruno comparte un documento INTERNAL de su área como LINK directo (el link vuelve al remitente)"
call POST /shares "$BRUNO" '{"documentId":"doc_propuesta_globex","channel":"LINK","recipient":"Reunión con Globex (pantalla compartida)","purpose":"Mostrar la propuesta en la reunión","expiresInHours":2,"maxAccess":2}'
expect 201 "→ delivery=$(jq -r .delivery <<<"$BODY"), link=$(jq -r '.link[0:45]' <<<"$BODY")…"
LINK2=$(jq -r .link <<<"$BODY"); T2=${LINK2##*/}
call GET "/s/$T2" ""; expect 200 "acceso 1/2"
call GET "/s/$T2" ""; expect 200 "acceso 2/2"
call GET "/s/$T2" ""; expect 410 "tercer intento → límite de accesos alcanzado (MAX_ACCESS_REACHED)"

step "8. Ana revoca el share del contrato (P2)"
call POST "/shares/$SHARE_ID/revoke" "$ANA" '{"reason":"Se firmó el contrato; ya no se necesita acceso"}'
expect 200 "→ revocado $(jq -r .revokedAt <<<"$BODY")"

step "9. La destinataria vuelve a abrir el link revocado → 410 (ACCESS_DENIED: REVOKED)"
call GET "/s/$TOKEN" ""; expect 410 "→ $(jq -r .message <<<"$BODY")"

step "10. Auditoría del contrato vista por Diego (AUDITOR): quién, cuándo y por qué medio"
call GET "/audit?documentId=doc_contrato_acme&limit=10" "$DIEGO"; expect 200 ""
jq -r '.[] | "  #\(.id) \(.occurredAt[0:19])Z  \(.eventType | . + " " * (15 - length))  actor=\(.actorName // .actorType)  canal=\(.channel // "-")  \(.details.reason // .details.recipient // "")"' <<<"$BODY"

step "11. La misma consulta vista por Bruno (MEMBER): solo ve sus acciones y sus documentos"
call GET "/audit?documentId=doc_contrato_acme" "$BRUNO"; expect 200 "→ $(jq length <<<"$BODY") evento(s) visibles (su intento rechazado)"

step "12. Verificación de integridad de la cadena de hashes"
call GET /audit/verify "$DIEGO"; expect 200 "→ $(jq -c '{valid, checkedEvents}' <<<"$BODY")"
[[ $(jq -r .valid <<<"$BODY") == "true" ]] || fail "la cadena debería ser válida"

step "13. P3 – Preguntas en lenguaje natural sobre la auditoría (modo $( [[ -n "${OPENAI_API_KEY:-}" ]] && echo 'LLM' || echo 'determinista, sin API key'))"
for q in "¿Quién compartió el contrato ACME y por qué medio?" "¿Qué accesos fueron denegados esta semana?" "¿Qué compartió Bruno por WhatsApp?"; do
  call POST /audit/ask "$DIEGO" "$(jq -n --arg q "$q" '{question:$q}')"
  echo "  ${B}P: $q${N}"
  jq -r '"  (filtros: " + (.interpretation | join("; ")) + ")\n" + (.answer | split("\n") | map("  " + .) | join("\n"))' <<<"$BODY"
done

if [[ "${1:-}" == "--tamper" ]]; then
  step "14. Simulación de ataque: un DBA altera un evento directamente en la BD"
  if [[ -z "${PSQL:-}" ]]; then
    if docker compose ps db >/dev/null 2>&1; then PSQL="docker compose exec -T db psql -U thinknex -d thinknex -qtA"
    else PSQL="psql ${DATABASE_URL:?Definir DATABASE_URL o PSQL} -qtA"; fi
  fi
  EVT=$(jq -r '.[] | select(.eventType=="SHARE_CREATED") | .id' <<<"$(call GET "/audit?documentId=doc_contrato_acme&eventType=SHARE_CREATED&limit=1" "$DIEGO"; echo "$BODY")" | head -1)
  ORIG=$($PSQL -c "SELECT details::text FROM audit_events WHERE id=$EVT")
  echo "  Intento directo de UPDATE (el trigger append-only lo bloquea):"
  $PSQL -c "UPDATE audit_events SET details = details || '{\"recipient\":\"otro@x.test\"}' WHERE id=$EVT" 2>&1 | sed 's/^/  │ /' || true
  echo "  El atacante desactiva el trigger y cambia el destinatario del evento #$EVT…"
  $PSQL -c "ALTER TABLE audit_events DISABLE TRIGGER trg_audit_no_update; UPDATE audit_events SET details = details || '{\"recipient\":\"otro@x.test\"}' WHERE id=$EVT; ALTER TABLE audit_events ENABLE TRIGGER trg_audit_no_update;" >/dev/null
  call GET /audit/verify "$DIEGO"
  [[ $(jq -r .valid <<<"$BODY") == "false" ]] && ok "alteración DETECTADA → $(jq -c '{valid, firstInvalidEventId, problem}' <<<"$BODY")" || fail "no se detectó"
  echo "  Restaurando el valor original para dejar la demo limpia…"
  ORIG_SQL=${ORIG//\'/\'\'}
  $PSQL -c "ALTER TABLE audit_events DISABLE TRIGGER trg_audit_no_update; UPDATE audit_events SET details = '$ORIG_SQL'::jsonb WHERE id=$EVT; ALTER TABLE audit_events ENABLE TRIGGER trg_audit_no_update;" >/dev/null
  call GET /audit/verify "$DIEGO"; ok "cadena nuevamente válida: $(jq -c '{valid, checkedEvents}' <<<"$BODY")"
fi

echo; echo "${B}${G}Demo completa.${N} Swagger: $API/docs"
