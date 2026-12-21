import { describe, expect, it } from "vitest";
import { dbNameFromUri } from "@/lib/env";

describe("dbNameFromUri", () => {
  it("reads the database from the connection string path", () => {
    expect(dbNameFromUri("mongodb+srv://u:p@cluster0.x.mongodb.net/MenuQR")).toBe("MenuQR");
    expect(dbNameFromUri("mongodb+srv://u:p@cluster0.x.mongodb.net/MenuQR?retryWrites=true&w=majority")).toBe("MenuQR");
    expect(dbNameFromUri("mongodb://127.0.0.1:27017,h2:27017/shop?replicaSet=rs")).toBe("shop");
  });
  it("returns empty when no database is named", () => {
    expect(dbNameFromUri("mongodb+srv://u:p@cluster0.x.mongodb.net/")).toBe("");
    expect(dbNameFromUri("mongodb+srv://u:p@cluster0.x.mongodb.net/?retryWrites=true")).toBe("");
    expect(dbNameFromUri("mongodb://127.0.0.1:27017")).toBe("");
    expect(dbNameFromUri(undefined)).toBe("");
  });
});
