-- "seq" cresce a cada sincronização; o aparelho pede só o que mudou depois do último que viu.
CREATE TABLE contador (id INTEGER PRIMARY KEY CHECK (id = 1), n INTEGER NOT NULL);
INSERT INTO contador VALUES (1, 0);

CREATE TABLE livros (
  id TEXT PRIMARY KEY,               -- SHA-256 do arquivo
  titulo TEXT NOT NULL,
  autor TEXT NOT NULL DEFAULT '',
  tamanho INTEGER NOT NULL DEFAULT 0,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  apagado INTEGER NOT NULL DEFAULT 0,
  tem_arquivo INTEGER NOT NULL DEFAULT 0,
  tem_capa INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL
);
CREATE INDEX livros_seq ON livros (seq);

CREATE TABLE progresso (
  livro_id TEXT PRIMARY KEY,
  cfi TEXT NOT NULL,
  fracao REAL NOT NULL DEFAULT 0,
  atualizado_em INTEGER NOT NULL,
  seq INTEGER NOT NULL
);
CREATE INDEX progresso_seq ON progresso (seq);

CREATE TABLE notas (
  id TEXT PRIMARY KEY,
  livro_id TEXT NOT NULL,
  cfi TEXT NOT NULL,
  trecho TEXT NOT NULL DEFAULT '',
  nota TEXT NOT NULL DEFAULT '',
  cor TEXT NOT NULL DEFAULT 'amarelo',
  capitulo TEXT NOT NULL DEFAULT '',
  fracao REAL NOT NULL DEFAULT 0,
  criado_em INTEGER NOT NULL,
  atualizado_em INTEGER NOT NULL,
  apagado INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL
);
CREATE INDEX notas_seq ON notas (seq);

CREATE TABLE tentativas (ip TEXT PRIMARY KEY, n INTEGER NOT NULL, ate INTEGER NOT NULL);
