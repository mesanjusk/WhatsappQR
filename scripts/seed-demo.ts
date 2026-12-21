import "./_env";
import { createDemoData } from "../src/lib/demo";
import { closeDb } from "./_close";

(async () => {
  const created = await createDemoData();
  console.log("Demo restaurants created (passwords are shown only once):");
  console.table(created);
  await closeDb();
})().catch(async (e) => {
  console.error((e as Error).message);
  await closeDb();
  process.exit(1);
});
