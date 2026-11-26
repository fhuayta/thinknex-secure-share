export type Role = 'ADMIN' | 'MEMBER' | 'AUDITOR';
export type Classification = 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';
export type Channel = 'EMAIL' | 'WHATSAPP' | 'LINK';
export const CHANNELS: Channel[] = ['EMAIL', 'WHATSAPP', 'LINK'];

export type AuditEventType =
  | 'SHARE_CREATED'
  | 'SHARE_SENT'
  | 'SHARE_REJECTED'
  | 'SHARE_ACCESSED'
  | 'ACCESS_DENIED'
  | 'SHARE_REVOKED';
export const AUDIT_EVENT_TYPES: AuditEventType[] = [
  'SHARE_CREATED', 'SHARE_SENT', 'SHARE_REJECTED', 'SHARE_ACCESSED', 'ACCESS_DENIED', 'SHARE_REVOKED',
];

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  area: string;
}

export interface DocumentMeta {
  id: string;
  externalRef: string;
  title: string;
  classification: Classification;
  area: string;
  ownerId: string;
}

export interface ShareState {
  id: string;
  expiresAt: Date;
  maxAccess: number;
  accessCount: number;
  revokedAt: Date | null;
}
