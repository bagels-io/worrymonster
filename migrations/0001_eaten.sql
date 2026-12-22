-- One row: how many worries everyone has fed him. The worries themselves are never sent or stored.
-- The row is added on first use, by src/server/count.ts.
CREATE TABLE eaten (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  total INTEGER NOT NULL CHECK (total >= 0)
);
