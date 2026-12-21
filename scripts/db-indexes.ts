import "./_env";
import { getDb } from "../src/lib/db";
import { closeDb } from "./_close";

(async () => {
  const db = await getDb(); // getDb() runs ensureIndexes() on first connect
  console.log(`Indexes and validators ensured on database "${db.databaseName}".`);
  await closeDb();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
