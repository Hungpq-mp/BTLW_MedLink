const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  const envPath = path.join(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    const line = fs
      .readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .find((item) => item.trim().startsWith("DATABASE_URL="));
    if (line) {
      const value = line.slice(line.indexOf("=") + 1).trim();
      return value.replace(/^["']|["']$/g, "");
    }
  }

  throw new Error("DATABASE_URL chưa được cấu hình trong môi trường hoặc .env.local");
}

async function main() {
  const client = new Client({ connectionString: loadDatabaseUrl() });
  await client.connect();

  try {
    await client.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
    await client.query("CREATE EXTENSION IF NOT EXISTS postgis");
    await client.query("CREATE EXTENSION IF NOT EXISTS pg_trgm");
    await client.query("CREATE EXTENSION IF NOT EXISTS unaccent");

    const schema = fs.readFileSync(path.join(process.cwd(), "schema.sql"), "utf8");
    await client.query(schema);

    const seed = fs.readFileSync(
      path.join(process.cwd(), "scripts", "seed-db.sql"),
      "utf8",
    );
    await client.query(seed);

    console.log("Seed database thành công.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Seed database thất bại:");
  console.error(error.message);
  process.exitCode = 1;
});
