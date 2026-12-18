PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS wall(
 generation INTEGER, seq INTEGER, stamp TEXT NOT NULL, data TEXT NOT NULL,
 PRIMARY KEY(generation, seq), FOREIGN KEY(generation, seq) REFERENCES events(generation, seq)
);
CREATE TABLE IF NOT EXISTS identity(name TEXT PRIMARY KEY CHECK(name IN ('ca','x')),value TEXT NOT NULL);
PRAGMA synchronous=FULL;
CREATE TABLE IF NOT EXISTS resume_state (
 generation INTEGER PRIMARY KEY, step INTEGER NOT NULL, data TEXT NOT NULL, checksum TEXT NOT NULL
);
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS generations(
 id INTEGER PRIMARY KEY, model TEXT NOT NULL, sha TEXT NOT NULL, started INTEGER NOT NULL,
 network TEXT NOT NULL, config TEXT NOT NULL, stop INTEGER, reason TEXT,
 UNIQUE(network,config)
);
CREATE TABLE IF NOT EXISTS events(
 generation INTEGER REFERENCES generations(id), seq INTEGER NOT NULL, id TEXT UNIQUE NOT NULL,
 step INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(generation,seq)
);
CREATE TABLE IF NOT EXISTS checkpoints(
 generation INTEGER PRIMARY KEY REFERENCES generations(id), step INTEGER, n INTEGER, digest TEXT
);