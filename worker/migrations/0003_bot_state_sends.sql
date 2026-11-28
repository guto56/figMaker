-- estado do robô e códigos de envio no D1 (o KV grátis só aceita 1000 gravações por dia;
-- o sinal de vida do robô sozinho gravava 1440)
CREATE TABLE IF NOT EXISTS bot_state (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  expires_at INTEGER
);
CREATE TABLE IF NOT EXISTS sends (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  has_sound INTEGER NOT NULL,
  webp BLOB NOT NULL,
  ogg BLOB,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sends_expires ON sends (expires_at);
