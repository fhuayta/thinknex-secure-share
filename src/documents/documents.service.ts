import { Injectable } from '@nestjs/common';
import { DatabaseService, Queryable } from '../db/database.service';
import { DocumentMeta } from '../domain/types';

function toMeta(r: any): DocumentMeta {
  return { id: r.id, externalRef: r.external_ref, title: r.title, classification: r.classification, area: r.area, ownerId: r.owner_id };
}

@Injectable()
export class DocumentsService {
  constructor(private readonly db: DatabaseService) {}

  async findById(id: string, client?: Queryable): Promise<DocumentMeta | null> {
    const rows = await this.db.query('SELECT * FROM documents WHERE id = $1', [id], client);
    return rows[0] ? toMeta(rows[0]) : null;
  }

  async listAll(): Promise<DocumentMeta[]> {
    const rows = await this.db.query('SELECT * FROM documents ORDER BY id');
    return rows.map(toMeta);
  }
}
