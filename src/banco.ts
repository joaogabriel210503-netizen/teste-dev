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
      criado_em INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agendamentos_inicio ON agendamentos(inicio);
  `);
  return db;
}
