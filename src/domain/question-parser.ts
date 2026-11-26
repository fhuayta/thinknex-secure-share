import { AuditEventType, Channel } from './types';

/**
 * P3 – Parser determinista de preguntas en lenguaje natural sobre la auditoría.
 * Convierte la pregunta en filtros estructurados (fase "retrieval" del RAG).
 * No necesita ningún modelo ni API key.
 */
export interface Catalog {
  documents: { id: string; title: string; externalRef: string }[];
  users: { id: string; name: string }[];
}

export interface ParsedQuestion {
  from?: Date;
  to?: Date;
  eventTypes?: AuditEventType[];
  channel?: Channel;
  documentIds?: string[];
  userIds?: string[];
  interpretation: string[];
}

const STOPWORDS = new Set([
  'para', 'con', 'del', 'los', 'las', 'una', 'uno', 'que', 'por', 'sobre', 'entre', 'desde', 'hasta',
  'version', 'informe', 'documento', 'manual', 'politica', 'propuesta', 'servicios', 'ltda', '2026',
]);

export function normalize(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\-_ ]/g, ' ');
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const dow = (x.getDay() + 6) % 7; // lunes = 0
  return addDays(x, -dow);
}
function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseDates(q: string, now: Date, out: ParsedQuestion): void {
  const iso = [...q.matchAll(/(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]);
  if (iso.length >= 2) {
    out.from = new Date(`${iso[0]}T00:00:00`);
    out.to = addDays(new Date(`${iso[1]}T00:00:00`), 1);
  } else if (iso.length === 1) {
    out.from = new Date(`${iso[0]}T00:00:00`);
    out.to = addDays(out.from, 1);
  } else if (/\bhoy\b/.test(q)) {
    out.from = startOfDay(now);
  } else if (/\bayer\b/.test(q)) {
    out.to = startOfDay(now);
    out.from = addDays(out.to, -1);
  } else if (/semana pasada/.test(q)) {
    out.to = startOfWeek(now);
    out.from = addDays(out.to, -7);
  } else if (/esta semana/.test(q)) {
    out.from = startOfWeek(now);
  } else if (/este mes/.test(q)) {
    out.from = new Date(now.getFullYear(), now.getMonth(), 1);
  } else {
    const m = q.match(/ultim[oa]s?\s+(\d{1,3})\s+dias?/);
    if (m) out.from = addDays(now, -Number(m[1]));
  }
  if (out.from || out.to) {
    out.interpretation.push(
      `periodo: ${out.from ? fmt(out.from) : 'inicio'} → ${out.to ? fmt(addDays(out.to, -1)) : 'ahora'}`,
    );
  }
}

function parseEventTypes(q: string, out: ParsedQuestion): void {
  if (/(deneg|rechaz|bloque|fallid|no autoriz|intentos?)/.test(q)) {
    out.eventTypes = ['ACCESS_DENIED', 'SHARE_REJECTED'];
  } else {
    const types: AuditEventType[] = [];
    if (/(compart|envi[oóa]|mand[oó])/.test(q)) types.push('SHARE_CREATED');
    if (/(abri|accedi|acceso|accesos|vio |descarg|leyo|abiert)/.test(q)) types.push('SHARE_ACCESSED');
    if (/(revoc|anul)/.test(q)) types.push('SHARE_REVOKED');
    if (types.length) out.eventTypes = types;
  }
  if (out.eventTypes) out.interpretation.push(`tipos de evento: ${out.eventTypes.join(', ')}`);
}

function parseChannel(q: string, out: ParsedQuestion): void {
  if (/(whatsapp|wsp|wasap)/.test(q)) out.channel = 'WHATSAPP';
  else if (/(correo|e-?mail|\bmail\b)/.test(q)) out.channel = 'EMAIL';
  else if (/((por|como) (un )?(link|enlace)|(link|enlace) directo)/.test(q)) out.channel = 'LINK';
  if (out.channel) out.interpretation.push(`canal: ${out.channel}`);
}

function parseDocuments(q: string, catalog: Catalog, out: ParsedQuestion): void {
  const words = new Set(q.split(/\s+/).filter(Boolean));
  let best = 0;
  let ids: string[] = [];
  for (const d of catalog.documents) {
    if (q.includes(d.id.toLowerCase()) || q.includes(d.externalRef.toLowerCase())) {
      ids = best === Infinity ? [...ids, d.id] : [d.id];
      best = Infinity;
      continue;
    }
    if (best === Infinity) continue;
    const tokens = normalize(d.title).split(/\s+/).filter((t) => t.length >= 3 && !STOPWORDS.has(t));
    const score = tokens.filter((t) => words.has(t)).length;
    if (score > best) { best = score; ids = [d.id]; }
    else if (score === best && score > 0) ids.push(d.id);
  }
  if (best > 0 && ids.length) {
    out.documentIds = ids;
    out.interpretation.push(`documento(s): ${ids.join(', ')}`);
  }
}

function parseUsers(q: string, catalog: Catalog, out: ParsedQuestion): void {
  const ids = catalog.users
    .filter((u) => {
      const n = normalize(u.name);
      const first = n.split(' ')[0];
      return q.includes(n) || new RegExp(`\\b${first}\\b`).test(q);
    })
    .map((u) => u.id);
  if (ids.length) {
    out.userIds = ids;
    out.interpretation.push(`usuario(s): ${ids.join(', ')}`);
  }
}

export function parseQuestion(question: string, now: Date, catalog: Catalog): ParsedQuestion {
  const q = normalize(question);
  const out: ParsedQuestion = { interpretation: [] };
  parseDates(q, now, out);
  parseEventTypes(q, out);
  parseChannel(q, out);
  parseDocuments(q, catalog, out);
  parseUsers(q, catalog, out);
  if (!out.interpretation.length) out.interpretation.push('sin filtros reconocidos: se muestran los eventos más recientes visibles');
  return out;
}
