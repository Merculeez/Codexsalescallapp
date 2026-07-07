import * as SQLite from "expo-sqlite";
import type { CallRecord } from "./types";

const DATABASE_NAME = "cya-sales-calls.db";

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb() {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabaseAsync(DATABASE_NAME);
  }

  const db = await dbPromise;
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      status TEXT NOT NULL,
      customerName TEXT,
      payload TEXT NOT NULL
    );
  `);
  return db;
}

export async function listCalls(): Promise<CallRecord[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ payload: string }>(
    "SELECT payload FROM calls ORDER BY updatedAt DESC LIMIT 200"
  );

  return rows.map((row) => JSON.parse(row.payload) as CallRecord);
}

export async function saveCall(call: CallRecord): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO calls (id, createdAt, updatedAt, status, customerName, payload)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       updatedAt = excluded.updatedAt,
       status = excluded.status,
       customerName = excluded.customerName,
       payload = excluded.payload`,
    call.id,
    call.createdAt,
    call.updatedAt,
    call.status,
    call.metadata.customerName ?? null,
    JSON.stringify(call)
  );
}

export async function deleteCall(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("DELETE FROM calls WHERE id = ?", id);
}
