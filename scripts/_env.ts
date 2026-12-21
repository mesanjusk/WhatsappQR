import { config } from "dotenv";
config({ path: ".env.local" });
config({ path: ".env" });
if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is not set (add it to .env.local or the environment).");
  process.exit(1);
}
