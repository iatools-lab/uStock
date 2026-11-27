-- Données propres à uStock. Aucun kit ni stock Upya n'est recopié ici.
CREATE SCHEMA IF NOT EXISTS supply;

CREATE TABLE IF NOT EXISTS supply.schema_version (
  version integer PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS supply.supply_request (
  id uuid PRIMARY KEY,
  request_key text UNIQUE NOT NULL CHECK (length(btrim(request_key)) BETWEEN 1 AND 200),
  manager_id text NOT NULL CHECK (length(btrim(manager_id)) BETWEEN 1 AND 200),
  manager_name text NOT NULL CHECK (length(btrim(manager_name)) BETWEEN 1 AND 200),
  author text NOT NULL CHECK (length(btrim(author)) BETWEEN 1 AND 200),
  needed_on date NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note)<=1000),
  status text NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED','SUBMITTED','APPROVED','PREPARED','SHIPPED','RECEIVED','DISPUTED','RESOLVED','REJECTED','CANCELLED')),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now() CHECK (updated_at>=created_at),
  warehouse_id text,
  warehouse_name text,
  reviewer text,
  review_note text NOT NULL DEFAULT '' CHECK (length(review_note)<=1000),
  commercial_actor text,
  transmitted_at timestamptz,
  origin text NOT NULL DEFAULT 'AM' CHECK (origin IN ('AM','LEGACY')),
  CHECK (status NOT IN ('SUBMITTED','APPROVED','PREPARED','SHIPPED','RECEIVED','DISPUTED','RESOLVED') OR
         (transmitted_at IS NOT NULL AND nullif(btrim(commercial_actor),'') IS NOT NULL)),
  CHECK (status NOT IN ('APPROVED','PREPARED','SHIPPED','RECEIVED','DISPUTED','RESOLVED') OR
         (nullif(btrim(warehouse_id),'') IS NOT NULL AND nullif(btrim(reviewer),'') IS NOT NULL)),
  CHECK (status<>'REJECTED' OR length(btrim(review_note))>0)
);
CREATE INDEX IF NOT EXISTS supply_request_manager ON supply.supply_request(manager_id,created_at DESC);
CREATE INDEX IF NOT EXISTS supply_request_status ON supply.supply_request(status,warehouse_id);

CREATE TABLE IF NOT EXISTS supply.supply_line (
  request_id uuid NOT NULL REFERENCES supply.supply_request(id) ON DELETE RESTRICT,
  product_id text NOT NULL CHECK (length(btrim(product_id)) BETWEEN 1 AND 200),
  product_name text NOT NULL CHECK (length(btrim(product_name)) BETWEEN 1 AND 200),
  requested integer NOT NULL CHECK (requested BETWEEN 1 AND 100000),
  manager_proposed integer NOT NULL CHECK (manager_proposed BETWEEN 1 AND 100000),
  approved integer NOT NULL DEFAULT 0 CHECK (approved>=0),
  PRIMARY KEY(request_id,product_id)
);

CREATE TABLE IF NOT EXISTS supply.supply_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  request_id uuid NOT NULL REFERENCES supply.supply_request(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('PROPOSED','UPDATED','SUBMITTED','APPROVED','PREPARED','SHIPPED','RECEIVED','DISPUTED','RESOLVED','REJECTED','CANCELLED')),
  actor text NOT NULL CHECK (length(btrim(actor)) BETWEEN 1 AND 200),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supply_history_request ON supply.supply_history(request_id,id);

CREATE TABLE IF NOT EXISTS supply.supply_shipment (
  request_id uuid PRIMARY KEY REFERENCES supply.supply_request(id) ON DELETE RESTRICT,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  shipped_at timestamptz,
  carrier text,
  tracking text,
  received_at timestamptz,
  received_by text,
  receipt_note text NOT NULL DEFAULT '' CHECK (length(receipt_note)<=1000),
  resolution_note text NOT NULL DEFAULT '' CHECK (length(resolution_note)<=1000),
  CHECK (shipped_at IS NULL OR (shipped_at>=prepared_at AND nullif(btrim(carrier),'') IS NOT NULL AND nullif(btrim(tracking),'') IS NOT NULL)),
  CHECK (received_at IS NULL OR (shipped_at IS NOT NULL AND received_at>=shipped_at AND nullif(btrim(received_by),'') IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS supply.supply_shipment_kit (
  request_id uuid NOT NULL REFERENCES supply.supply_shipment(request_id) ON DELETE RESTRICT,
  serial_number text NOT NULL CHECK (length(btrim(serial_number)) BETWEEN 1 AND 200),
  product_id text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  source_confirmed boolean NOT NULL DEFAULT false,
  received boolean NOT NULL DEFAULT false,
  condition text NOT NULL DEFAULT 'PENDING' CHECK (condition IN ('PENDING','OK','DAMAGED','MISSING')),
  PRIMARY KEY(request_id,serial_number),
  FOREIGN KEY(request_id,product_id) REFERENCES supply.supply_line(request_id,product_id) ON DELETE RESTRICT,
  CHECK (received=(condition IN ('OK','DAMAGED')))
);
CREATE UNIQUE INDEX IF NOT EXISTS supply_kit_active ON supply.supply_shipment_kit(serial_number) WHERE active;
CREATE TABLE IF NOT EXISTS supply.supply_receipt_extra (
  request_id uuid NOT NULL REFERENCES supply.supply_shipment(request_id) ON DELETE RESTRICT,
  serial_number text NOT NULL CHECK (length(btrim(serial_number)) BETWEEN 1 AND 200),
  PRIMARY KEY(request_id,serial_number)
);

CREATE TABLE IF NOT EXISTS supply.supply_inbound (
  id uuid PRIMARY KEY,
  request_key text UNIQUE NOT NULL CHECK (length(btrim(request_key)) BETWEEN 1 AND 200),
  warehouse_id text NOT NULL CHECK (length(btrim(warehouse_id)) BETWEEN 1 AND 200),
  warehouse_name text NOT NULL,
  product_id text NOT NULL CHECK (length(btrim(product_id)) BETWEEN 1 AND 200),
  product_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100000),
  expected_on date NOT NULL,
  reference text NOT NULL CHECK (length(btrim(reference)) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','ARRIVED','CANCELLED')),
  version integer NOT NULL DEFAULT 1 CHECK (version>0),
  actor text NOT NULL CHECK (length(btrim(actor)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS supply_inbound_expected ON supply.supply_inbound(status,expected_on);

CREATE OR REPLACE VIEW supply.reservations AS
SELECT r.warehouse_id,l.product_id,
  sum(CASE WHEN r.status IN ('APPROVED','PREPARED') THEN l.approved ELSE
    (SELECT count(*) FROM supply.supply_shipment_kit k WHERE k.request_id=r.id AND k.product_id=l.product_id AND k.active AND NOT k.source_confirmed) END)::bigint AS quantity
FROM supply.supply_request r JOIN supply.supply_line l ON l.request_id=r.id
WHERE r.status IN ('APPROVED','PREPARED','SHIPPED','RECEIVED','DISPUTED','RESOLVED')
GROUP BY r.warehouse_id,l.product_id
HAVING sum(CASE WHEN r.status IN ('APPROVED','PREPARED') THEN l.approved ELSE
    (SELECT count(*) FROM supply.supply_shipment_kit k WHERE k.request_id=r.id AND k.product_id=l.product_id AND k.active AND NOT k.source_confirmed) END)>0;

INSERT INTO supply.schema_version(version) VALUES(1) ON CONFLICT DO NOTHING;

CREATE SCHEMA IF NOT EXISTS identity;
CREATE TABLE IF NOT EXISTS identity.app_user (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 200),
  email text UNIQUE NOT NULL CHECK(email=lower(email) AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  role text NOT NULL CHECK(role IN ('admin','director','supply','commercial','am')),
  manager_id text,
  password_hash text,
  google_sub text UNIQUE,
  active boolean NOT NULL DEFAULT true,
  must_change_password boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CHECK(role<>'am' OR nullif(btrim(manager_id),'') IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS identity_active_am ON identity.app_user(manager_id) WHERE role='am' AND active;
CREATE TABLE IF NOT EXISTS identity.session (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES identity.app_user(id) ON DELETE CASCADE,
  csrf text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS identity_session_user ON identity.session(user_id);
CREATE INDEX IF NOT EXISTS identity_session_expiry ON identity.session(expires_at);
CREATE TABLE IF NOT EXISTS identity.google_challenge (
  token_hash text PRIMARY KEY,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS identity.rate_limit (
  bucket text PRIMARY KEY,
  count integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS identity.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES identity.app_user(id),
  subject_id uuid REFERENCES identity.app_user(id),
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO supply.schema_version(version) VALUES(2) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS identity.delivery (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES identity.app_user(id),
  status text NOT NULL CHECK(status IN ('PENDING','SENT','FAILED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

-- LOCAL ukit uniquement : manage.mjs vérifie localhost + current_database()=ukit.
-- La source distante UPYADataDB n'utilise jamais ce fichier.
ALTER TABLE identity.app_user DROP CONSTRAINT IF EXISTS app_user_role_check;
ALTER TABLE identity.app_user ADD CONSTRAINT app_user_role_check CHECK(role IN ('admin','director','supply','commercial','am','dile','shop'));
ALTER TABLE identity.app_user DROP CONSTRAINT IF EXISTS app_user_check;
ALTER TABLE identity.app_user ADD CONSTRAINT app_user_check CHECK(role NOT IN ('am','dile','shop') OR nullif(btrim(manager_id),'') IS NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS identity_active_recipient ON identity.app_user(role,manager_id) WHERE active AND role IN ('am','dile','shop');
CREATE UNIQUE INDEX IF NOT EXISTS identity_active_recipient ON identity.app_user(role,manager_id) WHERE active AND role IN ('am','dile','shop');
CREATE TABLE IF NOT EXISTS supply.direct_shipment (
  id uuid PRIMARY KEY, request_key text UNIQUE NOT NULL,
  recipient_type text NOT NULL CHECK(recipient_type IN ('am','dile','shop')),
  recipient_id text NOT NULL,recipient_name text NOT NULL,
  warehouse_id text NOT NULL,warehouse_name text NOT NULL,sender text NOT NULL,
  status text NOT NULL DEFAULT 'SHIPPED' CHECK(status IN ('SHIPPED','RECEIVED','DISPUTED')),
  version integer NOT NULL DEFAULT 1,sent_at timestamptz NOT NULL DEFAULT now(),
  received_at timestamptz,received_by text,
  receipt_note text NOT NULL DEFAULT '' CHECK(length(receipt_note)<=1000),
  CHECK(status='SHIPPED' OR (received_at IS NOT NULL AND nullif(btrim(received_by),'') IS NOT NULL)),
  CHECK(status<>'DISPUTED' OR length(btrim(receipt_note))>0)
);
-- Lien opérationnel local uniquement ; aucune écriture dans Upya.
ALTER TABLE supply.direct_shipment ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES supply.supply_request(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS direct_shipment_request ON supply.direct_shipment(request_id) WHERE request_id IS NOT NULL;
INSERT INTO supply.schema_version(version) VALUES(4) ON CONFLICT DO NOTHING;
ALTER TABLE supply.supply_line DROP CONSTRAINT IF EXISTS supply_line_approved_check;
ALTER TABLE supply.supply_line DROP CONSTRAINT IF EXISTS supply_line_check;
ALTER TABLE supply.supply_line ADD CONSTRAINT supply_line_approved_check CHECK (approved>=0);
INSERT INTO supply.schema_version(version) VALUES(5) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS identity.user_signature (
  user_id uuid PRIMARY KEY REFERENCES identity.app_user(id) ON DELETE CASCADE,
  image text NOT NULL CHECK(length(image)<=400000), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE supply.direct_shipment ADD COLUMN IF NOT EXISTS sender_signature text;
ALTER TABLE supply.direct_shipment ADD COLUMN IF NOT EXISTS receiver_signature text;
ALTER TABLE supply.supply_shipment ADD COLUMN IF NOT EXISTS sender_signature text;
ALTER TABLE supply.supply_shipment ADD COLUMN IF NOT EXISTS receiver_signature text;
INSERT INTO supply.schema_version(version) VALUES(6) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS supply.sales_objective (
 id uuid PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('am','dile')),
 participant_id text NOT NULL,participant_name text NOT NULL,zone text NOT NULL,
 month text NOT NULL CHECK(month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),quantity integer NOT NULL CHECK(quantity BETWEEN 0 AND 1000000),
 cash_target bigint CHECK(cash_target>=0),source text NOT NULL DEFAULT '',source_quantity numeric,
 version integer NOT NULL DEFAULT 1,actor text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(kind,participant_id,zone,month)
);
CREATE TABLE IF NOT EXISTS supply.sales_objective_history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,objective_id uuid NOT NULL REFERENCES supply.sales_objective(id),
 action text NOT NULL CHECK(action IN ('CREATED','UPDATED','DELETED')),actor text NOT NULL,
 old_quantity integer,new_quantity integer,reason text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE supply.sales_objective ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
INSERT INTO supply.schema_version(version) VALUES(7) ON CONFLICT DO NOTHING;
ALTER TABLE supply.sales_objective ADD COLUMN IF NOT EXISTS arrondissement text NOT NULL DEFAULT '';
ALTER TABLE supply.sales_objective DROP CONSTRAINT IF EXISTS sales_objective_kind_participant_id_zone_month_key;
CREATE UNIQUE INDEX IF NOT EXISTS sales_objective_identity ON supply.sales_objective(month,participant_id,zone,arrondissement,quantity) WHERE active;
INSERT INTO supply.schema_version(version) VALUES(9) ON CONFLICT DO NOTHING;
ALTER TABLE identity.user_signature ADD COLUMN IF NOT EXISTS profile text;
UPDATE identity.user_signature s SET profile=u.role FROM identity.app_user u WHERE u.id=s.user_id AND s.profile IS NULL;
ALTER TABLE identity.user_signature ALTER COLUMN profile SET NOT NULL;
ALTER TABLE identity.user_signature DROP CONSTRAINT IF EXISTS user_signature_pkey;
ALTER TABLE identity.user_signature ADD PRIMARY KEY(user_id,profile);
INSERT INTO supply.schema_version(version) VALUES(8) ON CONFLICT DO NOTHING;
ALTER TABLE identity.user_signature ADD COLUMN IF NOT EXISTS profile text;
UPDATE identity.user_signature s SET profile=u.role FROM identity.app_user u WHERE u.id=s.user_id AND s.profile IS NULL;
ALTER TABLE identity.user_signature ALTER COLUMN profile SET NOT NULL;
ALTER TABLE identity.user_signature DROP CONSTRAINT IF EXISTS user_signature_pkey;
ALTER TABLE identity.user_signature ADD PRIMARY KEY(user_id,profile);
INSERT INTO supply.schema_version(version) VALUES(8) ON CONFLICT DO NOTHING;
CREATE INDEX IF NOT EXISTS direct_shipment_recipient ON supply.direct_shipment(recipient_type,recipient_id,sent_at DESC);
CREATE TABLE IF NOT EXISTS supply.direct_line (
  shipment_id uuid NOT NULL REFERENCES supply.direct_shipment(id) ON DELETE RESTRICT,
  product_id text NOT NULL,product_name text NOT NULL,
  sent integer NOT NULL CHECK(sent BETWEEN 1 AND 100000),received integer CHECK(received BETWEEN 0 AND 100000),
  PRIMARY KEY(shipment_id,product_id)
);
CREATE TABLE IF NOT EXISTS supply.direct_kit (
  shipment_id uuid NOT NULL,product_id text NOT NULL,serial_number text PRIMARY KEY,
  source_confirmed boolean NOT NULL DEFAULT false,
  FOREIGN KEY(shipment_id,product_id) REFERENCES supply.direct_line(shipment_id,product_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS supply.direct_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shipment_id uuid NOT NULL REFERENCES supply.direct_shipment(id) ON DELETE RESTRICT,
  actor text NOT NULL,action text NOT NULL CHECK(action IN ('SHIPPED','RECEIVED','DISPUTED')),
  created_at timestamptz NOT NULL DEFAULT now(),note text NOT NULL DEFAULT ''
);
INSERT INTO supply.schema_version(version) VALUES(3) ON CONFLICT DO NOTHING;

ALTER TABLE identity.app_user DROP CONSTRAINT IF EXISTS app_user_role_check;
ALTER TABLE identity.app_user ADD CONSTRAINT app_user_role_check CHECK(role IN ('admin','director','supply','commercial','am','dile','shop'));
ALTER TABLE identity.app_user DROP CONSTRAINT IF EXISTS app_user_check;
ALTER TABLE identity.app_user ADD CONSTRAINT app_user_check CHECK(role NOT IN ('am','dile','shop') OR nullif(btrim(manager_id),'') IS NOT NULL);
CREATE TABLE IF NOT EXISTS supply.direct_shipment (
  id uuid PRIMARY KEY,
  request_key text UNIQUE NOT NULL,
  recipient_type text NOT NULL CHECK(recipient_type IN ('am','dile','shop')),
  recipient_id text NOT NULL,
  recipient_name text NOT NULL,
  warehouse_id text NOT NULL,
  warehouse_name text NOT NULL,
  sender text NOT NULL,
  status text NOT NULL DEFAULT 'SHIPPED' CHECK(status IN ('SHIPPED','RECEIVED','DISPUTED')),
  version integer NOT NULL DEFAULT 1,
  sent_at timestamptz NOT NULL DEFAULT now(),
  received_at timestamptz,
  received_by text,
  receipt_note text NOT NULL DEFAULT '' CHECK(length(receipt_note)<=1000),
  CHECK(status='SHIPPED' OR (received_at IS NOT NULL AND nullif(btrim(received_by),'') IS NOT NULL)),
  CHECK(status<>'DISPUTED' OR length(btrim(receipt_note))>0)
);
CREATE INDEX IF NOT EXISTS direct_shipment_recipient ON supply.direct_shipment(recipient_type,recipient_id,sent_at DESC);
CREATE TABLE IF NOT EXISTS supply.direct_line (
  shipment_id uuid NOT NULL REFERENCES supply.direct_shipment(id) ON DELETE RESTRICT,
  product_id text NOT NULL,
  product_name text NOT NULL,
  sent integer NOT NULL CHECK(sent BETWEEN 1 AND 100000),
  received integer CHECK(received BETWEEN 0 AND 100000),
  PRIMARY KEY(shipment_id,product_id)
);
CREATE TABLE IF NOT EXISTS supply.direct_kit (
  shipment_id uuid NOT NULL,
  product_id text NOT NULL,
  serial_number text PRIMARY KEY,
  source_confirmed boolean NOT NULL DEFAULT false,
  FOREIGN KEY(shipment_id,product_id) REFERENCES supply.direct_line(shipment_id,product_id) ON DELETE RESTRICT
);
CREATE TABLE IF NOT EXISTS supply.direct_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shipment_id uuid NOT NULL REFERENCES supply.direct_shipment(id) ON DELETE RESTRICT,
  actor text NOT NULL,
  action text NOT NULL CHECK(action IN ('SHIPPED','RECEIVED','DISPUTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL DEFAULT ''
);
INSERT INTO supply.schema_version(version) VALUES(3) ON CONFLICT DO NOTHING;

CREATE SCHEMA IF NOT EXISTS identity;
CREATE TABLE IF NOT EXISTS identity.app_user (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 200),
  email text UNIQUE NOT NULL CHECK(email=lower(email) AND email ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@gmail\.com$'),
  role text NOT NULL CHECK(role IN ('admin','director','supply','commercial','am')),
  manager_id text,
  password_hash text,
  google_sub text UNIQUE,
  active boolean NOT NULL DEFAULT true,
  must_change_password boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CHECK(role<>'am' OR nullif(btrim(manager_id),'') IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS identity_active_am ON identity.app_user(manager_id) WHERE role='am' AND active;
CREATE TABLE IF NOT EXISTS identity.session (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES identity.app_user(id) ON DELETE CASCADE,
  csrf text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS identity_session_user ON identity.session(user_id);
CREATE INDEX IF NOT EXISTS identity_session_expiry ON identity.session(expires_at);
CREATE TABLE IF NOT EXISTS identity.google_challenge (
  token_hash text PRIMARY KEY,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS identity.rate_limit (
  bucket text PRIMARY KEY,
  count integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS identity.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES identity.app_user(id),
  subject_id uuid REFERENCES identity.app_user(id),
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO supply.schema_version(version) VALUES(2) ON CONFLICT DO NOTHING;
