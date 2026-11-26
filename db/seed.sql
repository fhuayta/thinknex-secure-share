-- Datos ficticios. Las API keys de demo NO se guardan: solo su SHA-256.
INSERT INTO users (id, name, email, role, area, api_key_hash) VALUES
  ('usr_ana',   'Ana Rojas',    'ana.rojas@ejemplo-thinknex.test',    'MEMBER',  'LEGAL',        encode(sha256('demo-ana-legal'::bytea), 'hex')),
  ('usr_bruno', 'Bruno Díaz',   'bruno.diaz@ejemplo-thinknex.test',   'MEMBER',  'VENTAS',       encode(sha256('demo-bruno-ventas'::bytea), 'hex')),
  ('usr_carla', 'Carla Muñoz',  'carla.munoz@ejemplo-thinknex.test',  'ADMIN',   'TI',           encode(sha256('demo-carla-admin'::bytea), 'hex')),
  ('usr_diego', 'Diego Soto',   'diego.soto@ejemplo-thinknex.test',   'AUDITOR', 'CUMPLIMIENTO', encode(sha256('demo-diego-auditor'::bytea), 'hex'))
ON CONFLICT (id) DO NOTHING;

INSERT INTO documents (id, external_ref, title, classification, area, owner_id) VALUES
  ('doc_contrato_acme',   'DMS-2026-0001', 'Contrato de servicios ACME Ltda. 2026', 'CONFIDENTIAL', 'LEGAL',  'usr_ana'),
  ('doc_politica_priv',   'DMS-2026-0002', 'Política de privacidad v3',             'PUBLIC',       'LEGAL',  'usr_ana'),
  ('doc_propuesta_globex','DMS-2026-0003', 'Propuesta comercial Globex',            'INTERNAL',     'VENTAS', 'usr_bruno'),
  ('doc_ventas_q3',       'DMS-2026-0004', 'Informe de ventas Q3 2026',             'CONFIDENTIAL', 'VENTAS', 'usr_bruno'),
  ('doc_onboarding',      'DMS-2026-0005', 'Manual de onboarding TI',               'INTERNAL',     'TI',     'usr_carla')
ON CONFLICT (id) DO NOTHING;
