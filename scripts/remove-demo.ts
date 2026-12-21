import "./_env";
import { removeDemoData } from "../src/lib/demo";
import { closeDb } from "./_close";

(async () => {
  console.log(await removeDemoData());
  await closeDb();
})().catch(async (e) => {
  console.error(e);
  await closeDb();
  process.exit(1);
});
