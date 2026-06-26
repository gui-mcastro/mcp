import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import sql from "mssql";
import { z } from "zod";

const pool = new sql.ConnectionPool({
  server: process.env.DB_HOST!,
  database: process.env.DB_NAME!,
  user: process.env.DB_USER!,
  password: process.env.DB_PASSWORD!,
  options: {
    encrypt: false,
    trustServerCertificate: true,
  },
});

await pool.connect();

const server = new McpServer({
  name: "sqlserver-schema-only",
  version: "1.0.0",
});

server.tool("list_tables", {}, async () => {
  const result = await pool.request().query(`
    SELECT TABLE_SCHEMA, TABLE_NAME
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_TYPE = 'BASE TABLE'
    ORDER BY TABLE_SCHEMA, TABLE_NAME
  `);

  return {
    content: [{ type: "text", text: JSON.stringify(result.recordset, null, 2) }],
  };
});

server.tool(
  "describe_table",
  {
    schema: z.string().default("dbo"),
    table: z.string(),
  },
  async ({ schema, table }) => {
    const result = await pool.request()
      .input("schema", sql.NVarChar, schema)
      .input("table", sql.NVarChar, table)
      .query(`
        SELECT
          c.COLUMN_NAME,
          c.DATA_TYPE,
          c.CHARACTER_MAXIMUM_LENGTH,
          c.NUMERIC_PRECISION,
          c.NUMERIC_SCALE,
          c.IS_NULLABLE
        FROM INFORMATION_SCHEMA.COLUMNS c
        WHERE c.TABLE_SCHEMA = @schema
          AND c.TABLE_NAME = @table
        ORDER BY c.ORDINAL_POSITION
      `);

    return {
      content: [{ type: "text", text: JSON.stringify(result.recordset, null, 2) }],
    };
  }
);

server.tool("list_foreign_keys", {}, async () => {
  const result = await pool.request().query(`
    SELECT
      fk.name AS foreign_key,
      OBJECT_SCHEMA_NAME(fk.parent_object_id) AS schema_origem,
      tp.name AS tabela_origem,
      cp.name AS coluna_origem,
      OBJECT_SCHEMA_NAME(fk.referenced_object_id) AS schema_referencia,
      tr.name AS tabela_referencia,
      cr.name AS coluna_referencia
    FROM sys.foreign_keys fk
    JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
    JOIN sys.tables tp ON tp.object_id = fkc.parent_object_id
    JOIN sys.columns cp ON cp.object_id = tp.object_id AND cp.column_id = fkc.parent_column_id
    JOIN sys.tables tr ON tr.object_id = fkc.referenced_object_id
    JOIN sys.columns cr ON cr.object_id = tr.object_id AND cr.column_id = fkc.referenced_column_id
    ORDER BY tabela_origem, foreign_key
  `);

  return {
    content: [{ type: "text", text: JSON.stringify(result.recordset, null, 2) }],
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);