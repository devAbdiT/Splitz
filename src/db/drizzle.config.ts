import { defineConfig } from "drizzle-kit";
import * as dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
dotenv.config();

function shouldUseSsl(connectionString: string): boolean {
  if (process.env.DATABASE_SSL === "true") return true;
  if (process.env.DATABASE_SSL === "false") return false;

  const lower = connectionString.toLowerCase();
  if (lower.includes("sslmode=disable")) return false;
  if (lower.includes("sslmode=require") || lower.includes("ssl=true")) return true;

  const isLocal =
    lower.includes("localhost") || lower.includes("127.0.0.1") || lower.includes("::1");
  return !isLocal;
}

const databaseUrl = process.env.DATABASE_URL;

const dbCredentials = databaseUrl
  ? {
      url: databaseUrl,
      ssl: shouldUseSsl(databaseUrl) ? { rejectUnauthorized: false } : false,
    }
  : {
      host: process.env.SQL_HOST || "localhost",
      user: process.env.SQL_ADMIN_USER || process.env.SQL_USER || "postgres",
      password: process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD || "",
      database: process.env.SQL_DB_NAME || "splitz",
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false,
    };

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  schemaFilter: ["public"],
  dbCredentials,
  verbose: true,
});
