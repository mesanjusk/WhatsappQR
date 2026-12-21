/** Closes the shared MongoClient so scripts exit cleanly. */
export async function closeDb() {
  const g = globalThis as unknown as { __skqrMongo?: { promise?: Promise<{ close(): Promise<void> }> } };
  const c = await g.__skqrMongo?.promise;
  await c?.close();
}
