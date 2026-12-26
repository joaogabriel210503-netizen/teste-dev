// Banco SQLite (node:sqlite). O esquema nasce por aqui e cresce nos tickets seguintes.
import { DatabaseSync } from 'node:sqlite';

export type Banco = DatabaseSync;

export function abrirBanco(arquivo: string): Banco {
  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS pessoas (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      apartamento TEXT,
      aprovador INTEGER NOT NULL DEFAULT 0,
      senha_hash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessoes (
      token_hash TEXT PRIMARY KEY,
      pessoa_id TEXT NOT NULL REFERENCES pessoas(id),
      expira_em INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agendamentos (
      id TEXT PRIMARY KEY,
      morador_id TEXT NOT NULL REFERENCES pessoas(id),
      apartamento TEXT NOT NULL,
      inicio INTEGER NOT NULL,
      fim INTEGER NOT NULL,
      estado TEXT NOT NULL,
      criado_em INTEGER NOT NULL,
      justificativa TEXT,
      prazo INTEGER,
      prazo_ajuste TEXT,
      decisao_por TEXT REFERENCES pessoas(id),
      decisao_em INTEGER,
      decisao_obs TEXT
    );
    CREATE TABLE IF NOT EXISTS auditoria (
      id TEXT PRIMARY KEY,
      tipo TEXT NOT NULL,
      agendamento_id TEXT NOT NULL REFERENCES agendamentos(id),
      pessoa_id TEXT NOT NULL REFERENCES pessoas(id),
      em INTEGER NOT NULL,
      observacao TEXT NOT NULL DEFAULT '',
      autoaprovacao INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS avisos (
      id TEXT PRIMARY KEY,
      pessoa_id TEXT NOT NULL REFERENCES pessoas(id),
      agendamento_id TEXT REFERENCES agendamentos(id),
      tipo TEXT NOT NULL,
      titulo TEXT NOT NULL,
      texto TEXT NOT NULL,
      lido INTEGER NOT NULL DEFAULT 0,
      criado_em INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS auditoria_papeis (
      id TEXT PRIMARY KEY,
      pessoa_id TEXT NOT NULL REFERENCES pessoas(id),
      por_id TEXT NOT NULL REFERENCES pessoas(id),
      concedido INTEGER NOT NULL,
      em INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS convites (
      id TEXT PRIMARY KEY,
      pessoa_id TEXT NOT NULL REFERENCES pessoas(id),
      token_hash TEXT NOT NULL UNIQUE,
      criado_por TEXT NOT NULL REFERENCES pessoas(id),
      criado_em INTEGER NOT NULL,
      expira_em INTEGER NOT NULL,
      usado_em INTEGER
    );
    CREATE INDEX IF NOT EXISTS agendamentos_inicio ON agendamentos(inicio);
  `);
  // Bancos criados antes de uma coluna nova ganham a coluna aqui.
  const existentes = (db.prepare('PRAGMA table_info(agendamentos)').all() as { name: string }[]).map((c) => c.name);
  for (const [coluna, tipo] of [['justificativa', 'TEXT'], ['prazo', 'INTEGER'], ['prazo_ajuste', 'TEXT'], ['decisao_por', 'TEXT'], ['decisao_em', 'INTEGER'], ['decisao_obs', 'TEXT']] as const) {
    if (!existentes.includes(coluna)) db.exec(`ALTER TABLE agendamentos ADD COLUMN ${coluna} ${tipo}`);
  }
  const dasSessoes = (db.prepare('PRAGMA table_info(sessoes)').all() as { name: string }[]).map((c) => c.name);
  if (!dasSessoes.includes('papel_ativo')) db.exec('ALTER TABLE sessoes ADD COLUMN papel_ativo TEXT');
  const daAuditoria = (db.prepare('PRAGMA table_info(auditoria)').all() as { name: string }[]).map((c) => c.name);
  if (!daAuditoria.includes('autoaprovacao')) db.exec('ALTER TABLE auditoria ADD COLUMN autoaprovacao INTEGER NOT NULL DEFAULT 0');
  return db;
}
