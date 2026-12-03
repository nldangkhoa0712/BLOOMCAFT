require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

async function main() {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL là bắt buộc');
    const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
    await client.connect();
    try {
        const sql = fs.readFileSync(path.join(__dirname, 'sql', 'add-query-indexes.sql'), 'utf8');
        await client.query(sql);
        const { rows } = await client.query(
            "select indexname from pg_indexes where indexname in ('ix_orders_created','ix_orders_payment_status','ix_journeys_status') order by 1",
        );
        console.log('Đã áp dụng chỉ mục:', rows.map((row) => row.indexname).join(', '));
    } finally {
        await client.end();
    }
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
});