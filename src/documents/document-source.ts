/**
 * Puerto hacia el SISTEMA DOCUMENTAL EXISTENTE (el que "ya obtiene" los documentos).
 * El prototipo usa un mock con contenido ficticio; en producción sería un cliente HTTP/SDK
 * del DMS (o una URL pre-firmada de S3/MinIO con TTL corto).
 */
export interface DocumentSource {
  fetchContent(externalRef: string): Promise<{ mimeType: string; content: string } | null>;
}
export const DOCUMENT_SOURCE = Symbol('DOCUMENT_SOURCE');

const FICTITIOUS_CONTENT: Record<string, string> = {
  'DMS-2026-0001': 'CONTRATO DE PRESTACIÓN DE SERVICIOS (ficticio). Entre ACME Ltda. y Empresa Demo SpA. Cláusula 1: objeto...',
  'DMS-2026-0002': 'POLÍTICA DE PRIVACIDAD v3 (ficticia). Tratamos los datos personales conforme a la normativa vigente...',
  'DMS-2026-0003': 'PROPUESTA COMERCIAL GLOBEX (ficticia). Alcance: implementación en 3 fases. Valor referencial: 1.000 UF...',
  'DMS-2026-0004': 'INFORME DE VENTAS Q3 2026 (ficticio). Ventas totales: 123.456 (unidades ficticias). Región norte +4%...',
  'DMS-2026-0005': 'MANUAL DE ONBOARDING TI (ficticio). Paso 1: solicitar cuenta. Paso 2: activar MFA. Paso 3: ...',
};

export class MockDocumentSource implements DocumentSource {
  async fetchContent(externalRef: string) {
    const content = FICTITIOUS_CONTENT[externalRef];
    return content ? { mimeType: 'text/plain', content } : null;
  }
}
