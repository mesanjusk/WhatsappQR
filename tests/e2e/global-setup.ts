import { MongoClient } from "mongodb";
import { E2E_ENV } from "../../playwright.config";

/** Starts every run from an empty, dedicated test database. */
export default async function globalSetup() {
  const client = await new MongoClient(E2E_ENV.MONGODB_URI).connect();
  await client.db(E2E_ENV.MONGODB_DB).dropDatabase();
  await client.close();
}
