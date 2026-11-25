import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { connection, settings } from '../bi/config.mjs';
import { assertLocalTarget } from './manage.mjs';

for (const host of ['82.165.180.146', 'example.org'])
  assert.throws(() => assertLocalTarget({ host, database: 'ukit' }));
assert.throws(() =>
  assertLocalTarget({ host: 'localhost', database: 'UPYADataDB' }),
);
assert.throws(() =>
  assertLocalTarget(
    { host: 'localhost', database: 'ukit' },
    { database: 'ukit', address: '82.165.180.146' },
  ),
);
const config = connection(settings(), 'target');
assertLocalTarget(config);
const client = new pg.Client(config);
try {
  await client.connect();
  assertLocalTarget(
    config,
    (
      await client.query(
        'SELECT current_database() AS database,host(inet_server_addr()) AS address',
      )
    ).rows[0],
  );
  await client.query('BEGIN');
  const invalid = async (sql, values, code) => {
    await client.query('SAVEPOINT invalid_case');
    try {
      await assert.rejects(
        () => client.query(sql, values),
        (e) => e.code === code,
      );
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT invalid_case');
    }
  };
  const id = randomUUID(),
    second = randomUUID();
  await client.query(
    `INSERT INTO supply.supply_request(id,request_key,manager_id,manager_name,author,needed_on)
    VALUES($1::uuid,($1::uuid)::text,'TEST-AM','Test AM','Test auteur',current_date),($2::uuid,($2::uuid)::text,'TEST-AM','Test AM','Test auteur',current_date)`,
    [id, second],
  );
  await invalid(
    "UPDATE supply.supply_request SET status='SUBMITTED' WHERE id=$1",
    [id],
    '23514',
  );
  await invalid(
    "INSERT INTO supply.supply_line VALUES($1,'TEST-P','Test produit',0,1,0)",
    [id],
    '23514',
  );
  await client.query(
    "INSERT INTO supply.supply_line(request_id,product_id,product_name,requested,manager_proposed,approved) VALUES($1,'TEST-P','Test produit',5,6,3),($2,'TEST-P','Test produit',1,1,1)",
    [id, second],
  );
  await invalid(
    'UPDATE supply.supply_line SET approved=7 WHERE request_id=$1',
    [id],
    '23514',
  );
  await invalid(
    "INSERT INTO supply.supply_line(request_id,product_id,product_name,requested,manager_proposed) VALUES($1,'OTHER','Other',1,1)",
    [randomUUID()],
    '23503',
  );
  await client.query(
    "UPDATE supply.supply_request SET status='SUBMITTED',commercial_actor='Test commercial',transmitted_at=now(),version=2 WHERE id=ANY($1::uuid[])",
    [[id, second]],
  );
  await client.query(
    "UPDATE supply.supply_request SET status='APPROVED',warehouse_id='TEST-W',warehouse_name='Test entrepôt',reviewer='Test supply',version=3 WHERE id=ANY($1::uuid[])",
    [[id, second]],
  );
  assert.equal(
    Number(
      (
        await client.query(
          "SELECT quantity FROM supply.reservations WHERE warehouse_id='TEST-W' AND product_id='TEST-P'",
        )
      ).rows[0].quantity,
    ),
    4,
  );
  await client.query(
    'INSERT INTO supply.supply_shipment(request_id) VALUES($1),($2)',
    [id, second],
  );
  await client.query(
    "INSERT INTO supply.supply_shipment_kit(request_id,serial_number,product_id) VALUES($1,'TEST-KIT-1','TEST-P'),($1,'TEST-KIT-2','TEST-P'),($1,'TEST-KIT-3','TEST-P')",
    [id],
  );
  await invalid(
    "INSERT INTO supply.supply_shipment_kit(request_id,serial_number,product_id) VALUES($1,'TEST-KIT-1','TEST-P')",
    [second],
    '23505',
  );
  await client.query(
    "UPDATE supply.supply_request SET status='PREPARED',version=4 WHERE id=$1",
    [id],
  );
  await invalid(
    "UPDATE supply.supply_shipment SET received_at=now(),received_by='Test AM' WHERE request_id=$1",
    [id],
    '23514',
  );
  await client.query(
    "UPDATE supply.supply_shipment SET shipped_at=now(),carrier='Test transport',tracking='TEST-EXP' WHERE request_id=$1",
    [id],
  );
  await client.query(
    "UPDATE supply.supply_request SET status='SHIPPED',version=5 WHERE id=$1",
    [id],
  );
  await client.query(
    "UPDATE supply.supply_shipment_kit SET condition='OK',received=true WHERE request_id=$1",
    [id],
  );
  await client.query(
    "UPDATE supply.supply_shipment SET received_at=now(),received_by='Test AM' WHERE request_id=$1",
    [id],
  );
  await client.query(
    "UPDATE supply.supply_request SET status='RECEIVED',version=6 WHERE id=$1",
    [id],
  );
  assert.equal(
    Number(
      (
        await client.query(
          "SELECT quantity FROM supply.reservations WHERE warehouse_id='TEST-W' AND product_id='TEST-P'",
        )
      ).rows[0].quantity,
    ),
    4,
  );
  await client.query(
    'UPDATE supply.supply_shipment_kit SET source_confirmed=true WHERE request_id=$1',
    [id],
  );
  assert.equal(
    Number(
      (
        await client.query(
          "SELECT quantity FROM supply.reservations WHERE warehouse_id='TEST-W' AND product_id='TEST-P'",
        )
      ).rows[0].quantity,
    ),
    1,
  );
  await client.query(
    "UPDATE supply.supply_request SET status='CANCELLED' WHERE id=$1",
    [second],
  );
  assert.equal(
    (
      await client.query(
        "SELECT * FROM supply.reservations WHERE warehouse_id='TEST-W'",
      )
    ).rowCount,
    0,
  );
  await client.query('ROLLBACK');
  console.log(
    'Vérifié : cible locale, contraintes, clés étrangères, unicité des kits, réservations et réception. Toutes les données de test ont été annulées.',
  );
} finally {
  await client.query('ROLLBACK').catch(() => {});
  await client.end();
}
