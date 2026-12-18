CREATE TABLE IF NOT EXISTS deltha_users(id uuid PRIMARY KEY,name text NOT NULL,email text UNIQUE NOT NULL,password_hash text NOT NULL,verified boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_stores(id uuid PRIMARY KEY,owner_id uuid UNIQUE NOT NULL REFERENCES deltha_users(id),slug text UNIQUE NOT NULL,data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_sessions(token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES deltha_users(id) ON DELETE CASCADE,expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS deltha_sessions_expiry ON deltha_sessions(expires_at);
CREATE TABLE IF NOT EXISTS deltha_tokens(token_hash text PRIMARY KEY,user_id uuid NOT NULL REFERENCES deltha_users(id) ON DELETE CASCADE,kind text NOT NULL,expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS deltha_limits(key text PRIMARY KEY,attempts integer NOT NULL,expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS deltha_sales(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),request_id uuid NOT NULL,fingerprint text NOT NULL,data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id));
CREATE INDEX IF NOT EXISTS deltha_sales_store ON deltha_sales(store_id,created_at DESC);
CREATE TABLE IF NOT EXISTS deltha_media(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),content bytea NOT NULL,mime text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE deltha_stores ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false;
ALTER TABLE deltha_users ADD COLUMN IF NOT EXISTS terms_version text;
CREATE TABLE IF NOT EXISTS deltha_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id uuid,action text NOT NULL,subject text NOT NULL,details jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_platform(key text PRIMARY KEY,data jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_subscriptions(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),provider_id text UNIQUE,reference text UNIQUE NOT NULL,plan_id text NOT NULL,price_cents bigint NOT NULL,status text NOT NULL,checkout_url text,request_id uuid NOT NULL,data jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id));
CREATE UNIQUE INDEX IF NOT EXISTS deltha_one_current_subscription ON deltha_subscriptions(store_id) WHERE status NOT IN ('cancelled','failed');
CREATE TABLE IF NOT EXISTS deltha_billing_payments(id text PRIMARY KEY,invoice_id text UNIQUE NOT NULL,subscription_id uuid NOT NULL REFERENCES deltha_subscriptions(id),store_id uuid NOT NULL REFERENCES deltha_stores(id),plan_id text NOT NULL,amount_cents bigint NOT NULL,refunded_cents bigint NOT NULL DEFAULT 0,status text NOT NULL,period_start timestamptz NOT NULL,period_end timestamptz NOT NULL,approved_at timestamptz NOT NULL,data jsonb NOT NULL DEFAULT '{}',updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS deltha_payments_entitlement ON deltha_billing_payments(store_id,period_end DESC);
CREATE TABLE IF NOT EXISTS deltha_agents(user_id uuid PRIMARY KEY REFERENCES deltha_users(id),code text UNIQUE NOT NULL,status text NOT NULL DEFAULT 'pending',profile jsonb NOT NULL,cuit_hash text UNIQUE NOT NULL,bank_hash text UNIQUE NOT NULL,revision integer NOT NULL DEFAULT 1,terms_version text NOT NULL,bank_changed_at timestamptz NOT NULL DEFAULT now(),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_referrals(store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),agent_id uuid NOT NULL REFERENCES deltha_agents(user_id),rate_bps integer NOT NULL DEFAULT 2000 CHECK(rate_bps BETWEEN 0 AND 10000),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_commissions(payment_id text PRIMARY KEY REFERENCES deltha_billing_payments(id),agent_id uuid NOT NULL REFERENCES deltha_agents(user_id),amount_cents bigint NOT NULL,rate_bps integer NOT NULL,available_at timestamptz NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_payouts(id uuid PRIMARY KEY,agent_id uuid NOT NULL REFERENCES deltha_agents(user_id),amount_cents bigint NOT NULL CHECK(amount_cents>0),status text NOT NULL,method text NOT NULL,profile jsonb NOT NULL,profile_revision integer NOT NULL,provider_id text UNIQUE,transaction_id text UNIQUE,transfer_reference text UNIQUE,request_id uuid UNIQUE NOT NULL,data jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE deltha_payouts ADD COLUMN IF NOT EXISTS withheld_cents bigint NOT NULL DEFAULT 0 CHECK(withheld_cents>=0);
CREATE TABLE IF NOT EXISTS deltha_fiscal_profiles(store_id uuid NOT NULL REFERENCES deltha_stores(id),environment text NOT NULL,cuit text NOT NULL,point_of_sale integer NOT NULL,data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,enabled boolean NOT NULL DEFAULT false,checked_at timestamptz,PRIMARY KEY(store_id,environment),UNIQUE(environment,cuit,point_of_sale));
CREATE TABLE IF NOT EXISTS deltha_fiscal_tokens(key text PRIMARY KEY,data jsonb NOT NULL,expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS deltha_fiscal_documents(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),sale_id uuid NOT NULL REFERENCES deltha_sales(id),kind text NOT NULL,environment text NOT NULL,cuit text NOT NULL,point_of_sale integer NOT NULL,type integer NOT NULL,number integer,status text NOT NULL,draft jsonb NOT NULL,result jsonb,lease_until timestamptz,last_error text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(environment,cuit,point_of_sale,type,number));
CREATE TABLE IF NOT EXISTS deltha_fiscal_streams(environment text NOT NULL,cuit text NOT NULL,point_of_sale integer NOT NULL,type integer NOT NULL,active_document uuid REFERENCES deltha_fiscal_documents(id),PRIMARY KEY(environment,cuit,point_of_sale,type));
CREATE TABLE IF NOT EXISTS deltha_privacy_requests(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES deltha_users(id),kind text NOT NULL,message text NOT NULL,status text NOT NULL DEFAULT 'pending',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_jobs(name text PRIMARY KEY,lease_until timestamptz,last_run timestamptz,last_result jsonb);
-- One promotion per business. Cancellation, upgrades and refunds never reset it.
CREATE TABLE IF NOT EXISTS deltha_referral_promotions(store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),started_at timestamptz,completed boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_upgrade_orders(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),subscription_id uuid NOT NULL REFERENCES deltha_subscriptions(id),source_payment_id text NOT NULL REFERENCES deltha_billing_payments(id),reference text UNIQUE NOT NULL,request_id uuid NOT NULL,plan_id text NOT NULL,amount_cents bigint NOT NULL,quote jsonb NOT NULL,status text NOT NULL,provider_id text UNIQUE,checkout_url text,payment_id text UNIQUE,expires_at timestamptz NOT NULL,lease_until timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id));
CREATE UNIQUE INDEX IF NOT EXISTS deltha_one_upgrade_order ON deltha_upgrade_orders(store_id) WHERE status IN ('quoted','sending','pending','uncertain');
CREATE TABLE IF NOT EXISTS deltha_service_requests(id uuid PRIMARY KEY,reference text UNIQUE NOT NULL,kind text NOT NULL,name text NOT NULL,email text NOT NULL,store_slug text NOT NULL DEFAULT '',payment_reference text NOT NULL DEFAULT '',message text NOT NULL,status text NOT NULL DEFAULT 'pending',resolution text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),resolved_at timestamptz);
CREATE TABLE IF NOT EXISTS deltha_mail_outbox(id uuid PRIMARY KEY,event_key text UNIQUE NOT NULL,recipient text NOT NULL,subject text NOT NULL,body text NOT NULL,status text NOT NULL DEFAULT 'pending',attempts integer NOT NULL DEFAULT 0,lease_until timestamptz,next_attempt_at timestamptz NOT NULL DEFAULT now(),created_at timestamptz NOT NULL DEFAULT now(),sent_at timestamptz);

ALTER TABLE deltha_fiscal_documents ADD COLUMN IF NOT EXISTS lease_token uuid;

-- Per-agent rates. Existing commissions retain their recorded rate.
ALTER TABLE deltha_agents ADD COLUMN IF NOT EXISTS commission_rate_bps integer NOT NULL DEFAULT 2000 CHECK(commission_rate_bps BETWEEN 2000 AND 5000);
ALTER TABLE deltha_agents ADD COLUMN IF NOT EXISTS rate_revision integer NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS deltha_agent_rate_changes(
 agent_id uuid NOT NULL REFERENCES deltha_agents(user_id),revision integer NOT NULL,
 previous_rate_bps integer NOT NULL CHECK(previous_rate_bps BETWEEN 2000 AND 5000),
 rate_bps integer NOT NULL CHECK(rate_bps BETWEEN 2000 AND 5000),
 actor_id uuid NOT NULL REFERENCES deltha_users(id),reason text NOT NULL DEFAULT '',
 effective_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(agent_id,revision)
);
CREATE INDEX IF NOT EXISTS deltha_agent_rate_changes_date ON deltha_agent_rate_changes(agent_id,effective_at DESC,revision DESC);

CREATE INDEX IF NOT EXISTS deltha_referrals_agent ON deltha_referrals(agent_id);

CREATE TABLE IF NOT EXISTS deltha_orders(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),request_id uuid NOT NULL,
 fingerprint text NOT NULL,reference text UNIQUE NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','rejected')),
 sale_id uuid UNIQUE REFERENCES deltha_sales(id),data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id)
);
CREATE INDEX IF NOT EXISTS deltha_orders_list ON deltha_orders(store_id,status,created_at DESC,id DESC);

ALTER TABLE deltha_agents ADD COLUMN IF NOT EXISTS rate_mode text NOT NULL DEFAULT 'legacy';
UPDATE deltha_agents SET rate_mode=CASE WHEN rate_revision>0 THEN 'custom' ELSE 'auto' END WHERE rate_mode='legacy';
ALTER TABLE deltha_agents ALTER COLUMN rate_mode SET DEFAULT 'auto';
ALTER TABLE deltha_agent_rate_changes ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'custom';

CREATE TABLE IF NOT EXISTS deltha_operator_factors(user_id uuid PRIMARY KEY REFERENCES deltha_users(id) ON DELETE CASCADE,secret jsonb,pending jsonb,pending_id uuid,pending_until timestamptz,activated_at timestamptz);
CREATE TABLE IF NOT EXISTS deltha_mail_preferences(user_id uuid PRIMARY KEY REFERENCES deltha_users(id) ON DELETE CASCADE,news boolean NOT NULL DEFAULT false,token text UNIQUE NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_mail_campaigns(id uuid PRIMARY KEY,actor_id uuid NOT NULL REFERENCES deltha_users(id),subject text NOT NULL,body text NOT NULL,kind text NOT NULL CHECK(kind IN ('service','news')),status text NOT NULL DEFAULT 'draft',revision integer NOT NULL DEFAULT 1,recipient_count integer NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT now(),queued_at timestamptz);
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES deltha_mail_campaigns(id);
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS html text;
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS first_attempt_at timestamptz;
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;
CREATE INDEX IF NOT EXISTS deltha_mail_campaign_queue ON deltha_mail_outbox(campaign_id,status);
CREATE TABLE IF NOT EXISTS deltha_domains(id uuid PRIMARY KEY,store_id uuid UNIQUE NOT NULL REFERENCES deltha_stores(id),hostname text NOT NULL,family text NOT NULL,token text NOT NULL,status text NOT NULL DEFAULT 'pending',ownership_at timestamptz,checked_at timestamptz,last_error text,provider_names jsonb NOT NULL DEFAULT '[]',lease_token uuid,lease_until timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS deltha_domains_claimed ON deltha_domains(family) WHERE status IN ('connecting','active','removing');
CREATE TABLE IF NOT EXISTS deltha_google_identities(subject text PRIMARY KEY,user_id uuid UNIQUE NOT NULL REFERENCES deltha_users(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_oauth_states(state_hash text PRIMARY KEY,cookie_hash text NOT NULL,nonce text NOT NULL,verifier text NOT NULL,user_id uuid REFERENCES deltha_users(id) ON DELETE CASCADE,session_hash text,destination text NOT NULL,data jsonb NOT NULL DEFAULT '{}',expires_at timestamptz NOT NULL);
ALTER TABLE deltha_users ADD COLUMN IF NOT EXISTS onboarding_kind text NOT NULL DEFAULT 'store';
CREATE TABLE IF NOT EXISTS deltha_password_resets(
 email_hash text PRIMARY KEY,id uuid UNIQUE NOT NULL,user_id uuid REFERENCES deltha_users(id) ON DELETE CASCADE,
 code_hash text NOT NULL,attempts integer NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,verified_at timestamptz,verified_request_id uuid,ticket_box jsonb,consumed_at timestamptz
);
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS protected_payload jsonb;
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'transactional';
ALTER TABLE deltha_mail_outbox ADD COLUMN IF NOT EXISTS context_id uuid;
CREATE INDEX IF NOT EXISTS deltha_password_reset_expiry ON deltha_password_resets(expires_at);
ALTER TABLE deltha_operator_factors ADD COLUMN IF NOT EXISTS legacy_recovered_at timestamptz;
ALTER TABLE deltha_users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE deltha_google_identities ADD COLUMN IF NOT EXISTS email text;
CREATE TABLE IF NOT EXISTS deltha_manual_access(store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),plan_id text NOT NULL,expires_at timestamptz NOT NULL,actor_id uuid NOT NULL REFERENCES deltha_users(id),reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());

-- Optional order reservations. Existing pending orders do not acquire holds retroactively.
ALTER TABLE deltha_orders ADD COLUMN IF NOT EXISTS reservation_expires_at timestamptz;
ALTER TABLE deltha_orders ADD COLUMN IF NOT EXISTS reservation_effects jsonb NOT NULL DEFAULT '[]';
CREATE INDEX IF NOT EXISTS deltha_order_reservations ON deltha_orders(store_id,reservation_expires_at) WHERE status='pending' AND reservation_expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS deltha_directory_candidates ON deltha_stores((data->>'directoryCityKey')) WHERE suspended=false AND data->>'published'='true' AND data->>'directoryOptIn'='true';
CREATE TABLE IF NOT EXISTS deltha_cash_movements(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),request_id uuid NOT NULL,fingerprint text NOT NULL,data jsonb NOT NULL,status text NOT NULL DEFAULT 'active',created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id));
CREATE INDEX IF NOT EXISTS deltha_cash_store ON deltha_cash_movements(store_id,created_at DESC);
CREATE TABLE IF NOT EXISTS deltha_tables(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),number integer NOT NULL,label text NOT NULL DEFAULT '',zone text NOT NULL DEFAULT '',x double precision NOT NULL DEFAULT 10,y double precision NOT NULL DEFAULT 10,seats integer NOT NULL DEFAULT 4,shape text NOT NULL DEFAULT 'square',active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1,public_token text UNIQUE NOT NULL,UNIQUE(store_id,number));
CREATE TABLE IF NOT EXISTS deltha_table_sessions(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),table_id uuid NOT NULL REFERENCES deltha_tables(id),status text NOT NULL DEFAULT 'open',revision integer NOT NULL DEFAULT 1,sale_id uuid REFERENCES deltha_sales(id),created_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS deltha_open_table ON deltha_table_sessions(table_id) WHERE status='open';
CREATE TABLE IF NOT EXISTS deltha_table_orders(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),session_id uuid NOT NULL REFERENCES deltha_table_sessions(id),request_id uuid NOT NULL,fingerprint text NOT NULL,source text NOT NULL,status text NOT NULL,data jsonb NOT NULL,stock_effects jsonb NOT NULL DEFAULT '[]',created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id));
CREATE INDEX IF NOT EXISTS deltha_table_orders_store ON deltha_table_orders(store_id,session_id,status);
CREATE TABLE IF NOT EXISTS deltha_service_calls(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),table_id uuid NOT NULL REFERENCES deltha_tables(id),session_id uuid NOT NULL REFERENCES deltha_table_sessions(id),kind text NOT NULL,status text NOT NULL DEFAULT 'pending',created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS deltha_service_calls_store ON deltha_service_calls(store_id,status);
CREATE TABLE IF NOT EXISTS deltha_print_stations(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),name text NOT NULL,sector text NOT NULL,token_hash text UNIQUE NOT NULL,active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now(),last_seen timestamptz);
CREATE TABLE IF NOT EXISTS deltha_kitchen_jobs(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),order_id uuid NOT NULL REFERENCES deltha_table_orders(id),sector text NOT NULL,document jsonb NOT NULL,print_status text NOT NULL DEFAULT 'pending',prep_status text NOT NULL DEFAULT 'pending',lease_token text,lease_until timestamptz,station_id uuid REFERENCES deltha_print_stations(id),last_error text,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,sector));
CREATE INDEX IF NOT EXISTS deltha_kitchen_jobs_store ON deltha_kitchen_jobs(store_id,sector,print_status,created_at);

-- 1.15: bounded catalogue merge bases and per-browser sessions.
CREATE TABLE IF NOT EXISTS deltha_store_bases(store_id uuid NOT NULL REFERENCES deltha_stores(id) ON DELETE CASCADE,revision integer NOT NULL,digest text NOT NULL,expires_at timestamptz NOT NULL,PRIMARY KEY(store_id,revision));
CREATE INDEX IF NOT EXISTS deltha_store_bases_expiry ON deltha_store_bases(expires_at);
ALTER TABLE deltha_sessions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE deltha_sessions ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'Sesión anterior';
ALTER TABLE deltha_sessions ADD COLUMN IF NOT EXISTS limited boolean NOT NULL DEFAULT false;
ALTER TABLE deltha_sessions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE deltha_sessions ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS deltha_session_id ON deltha_sessions(id);
CREATE INDEX IF NOT EXISTS deltha_sessions_user ON deltha_sessions(user_id,expires_at);

-- 1.17: commerce staff share the plan's simultaneous session allowance.
CREATE TABLE IF NOT EXISTS deltha_members(user_id uuid PRIMARY KEY REFERENCES deltha_users(id),store_id uuid NOT NULL REFERENCES deltha_stores(id),role text NOT NULL CHECK(role IN ('cashier','waiter')),active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS deltha_members_store ON deltha_members(store_id);
CREATE TABLE IF NOT EXISTS deltha_drawers(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),actor_id uuid NOT NULL REFERENCES deltha_users(id),request_id uuid NOT NULL,fingerprint text NOT NULL,name text NOT NULL,opening_cents bigint NOT NULL CHECK(opening_cents>=0),status text NOT NULL DEFAULT 'open',snapshot jsonb,created_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz,UNIQUE(store_id,request_id));
CREATE UNIQUE INDEX IF NOT EXISTS deltha_drawer_actor_open ON deltha_drawers(store_id,actor_id) WHERE status='open';
ALTER TABLE deltha_sales ADD COLUMN IF NOT EXISTS drawer_id uuid REFERENCES deltha_drawers(id);
ALTER TABLE deltha_sales ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES deltha_users(id);
ALTER TABLE deltha_cash_movements ADD COLUMN IF NOT EXISTS drawer_id uuid REFERENCES deltha_drawers(id);
ALTER TABLE deltha_cash_movements ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES deltha_users(id);
CREATE TABLE IF NOT EXISTS deltha_purchases(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),request_id uuid NOT NULL,fingerprint text NOT NULL,data jsonb NOT NULL,actor_id uuid NOT NULL REFERENCES deltha_users(id),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id));
CREATE TABLE IF NOT EXISTS deltha_support(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),actor_id uuid NOT NULL REFERENCES deltha_users(id),data jsonb NOT NULL,status text NOT NULL DEFAULT 'pending',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS deltha_activity(store_id uuid NOT NULL REFERENCES deltha_stores(id),name text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(store_id,name));
CREATE TABLE IF NOT EXISTS deltha_table_settlements(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),session_id uuid NOT NULL REFERENCES deltha_table_sessions(id),request_id uuid NOT NULL,fingerprint text NOT NULL,sale_id uuid NOT NULL REFERENCES deltha_sales(id),created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id));

-- 1.18: promotion and coupon budgets are held/consumed under the store lock.
CREATE TABLE IF NOT EXISTS deltha_coupons(id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),code text NOT NULL,data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,code));
CREATE TABLE IF NOT EXISTS deltha_discount_claims(store_id uuid NOT NULL REFERENCES deltha_stores(id),source_type text NOT NULL,source_id uuid NOT NULL,status text NOT NULL CHECK(status IN ('reserved','used','released')),data jsonb NOT NULL,expires_at timestamptz,sale_id uuid REFERENCES deltha_sales(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(store_id,source_type,source_id));
CREATE INDEX IF NOT EXISTS deltha_discount_claim_store ON deltha_discount_claims(store_id,status,expires_at);
CREATE TABLE IF NOT EXISTS deltha_discount_counters(store_id uuid NOT NULL REFERENCES deltha_stores(id),resource_key text NOT NULL,used_count bigint NOT NULL DEFAULT 0,PRIMARY KEY(store_id,resource_key));
INSERT INTO deltha_discount_counters(store_id,resource_key,used_count) SELECT c.store_id,r->>'key',count(*) FROM deltha_discount_claims c CROSS JOIN LATERAL jsonb_array_elements(c.data->'resources') r WHERE c.status='used' GROUP BY c.store_id,r->>'key' ON CONFLICT(store_id,resource_key) DO NOTHING;

-- 1.20: account-scoped history remains fast with many fiscal documents.
CREATE INDEX IF NOT EXISTS deltha_fiscal_history ON deltha_fiscal_documents(store_id,created_at DESC,id DESC);

-- Optional before deploy: build these same additive indexes concurrently in PostgreSQL.
CREATE INDEX IF NOT EXISTS deltha_sales_dates ON deltha_sales(store_id,(data->>'date'));
CREATE INDEX IF NOT EXISTS deltha_sales_drawer ON deltha_sales(drawer_id) WHERE drawer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS deltha_cash_drawer ON deltha_cash_movements(drawer_id) WHERE drawer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS deltha_media_store ON deltha_media(store_id);
CREATE INDEX IF NOT EXISTS deltha_fiscal_attention ON deltha_fiscal_documents(store_id,updated_at DESC,id DESC)
 WHERE environment='production' AND status IN ('pending','rejected');

ALTER TABLE deltha_fiscal_documents ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE deltha_fiscal_documents ADD COLUMN IF NOT EXISTS request_fingerprint text;
ALTER TABLE deltha_fiscal_documents ADD COLUMN IF NOT EXISTS origin_document_id uuid REFERENCES deltha_fiscal_documents(id);
CREATE UNIQUE INDEX IF NOT EXISTS deltha_fiscal_one_invoice
 ON deltha_fiscal_documents(store_id,sale_id,environment) WHERE kind='invoice';
CREATE UNIQUE INDEX IF NOT EXISTS deltha_fiscal_legacy_note
 ON deltha_fiscal_documents(store_id,sale_id,kind,environment) WHERE kind<>'invoice' AND request_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS deltha_fiscal_request
 ON deltha_fiscal_documents(store_id,environment,request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS deltha_fiscal_origin
 ON deltha_fiscal_documents(store_id,environment,origin_document_id,status) WHERE origin_document_id IS NOT NULL;
ALTER TABLE deltha_fiscal_documents DROP CONSTRAINT IF EXISTS deltha_fiscal_documents_store_id_sale_id_kind_environment_key;

CREATE TABLE IF NOT EXISTS deltha_fiscal_customers(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),name text NOT NULL,
 document_type integer NOT NULL,document_number text NOT NULL,vat_condition integer NOT NULL,
 data jsonb NOT NULL,active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,document_type,document_number)
);
CREATE INDEX IF NOT EXISTS deltha_fiscal_customers_store ON deltha_fiscal_customers(store_id,active,lower(name),id);

CREATE TABLE IF NOT EXISTS deltha_quotes(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),number integer NOT NULL,
 request_id uuid NOT NULL,fingerprint text NOT NULL,status text NOT NULL DEFAULT 'draft'
 CHECK(status IN ('draft','offered','accepted','converted','cancelled')),
 revision integer NOT NULL DEFAULT 1,valid_until text NOT NULL,data jsonb NOT NULL,
 sale_id uuid UNIQUE REFERENCES deltha_sales(id),conversion_fingerprint text,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,number),UNIQUE(store_id,request_id)
);
CREATE INDEX IF NOT EXISTS deltha_quotes_status_idx ON deltha_quotes(store_id,status,number DESC);
CREATE TABLE IF NOT EXISTS deltha_sale_accounts(
 sale_id uuid PRIMARY KEY REFERENCES deltha_sales(id),store_id uuid NOT NULL REFERENCES deltha_stores(id),
 customer_id uuid NOT NULL REFERENCES deltha_fiscal_customers(id),due_on text NOT NULL,
 total_cents bigint NOT NULL CHECK(total_cents>0),collected_cents bigint NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','void')),
 CHECK(collected_cents>=0 AND collected_cents<=total_cents)
);
CREATE INDEX IF NOT EXISTS deltha_sale_accounts_customer_idx ON deltha_sale_accounts(store_id,customer_id,due_on);
CREATE TABLE IF NOT EXISTS deltha_account_receipts(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),
 sale_id uuid NOT NULL REFERENCES deltha_sale_accounts(sale_id),number integer NOT NULL,
 request_id uuid NOT NULL,fingerprint text NOT NULL,data jsonb NOT NULL,
 cash_id uuid NOT NULL UNIQUE REFERENCES deltha_cash_movements(id),
 reversal jsonb,reversal_cash_id uuid UNIQUE REFERENCES deltha_cash_movements(id),
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,number),UNIQUE(store_id,request_id)
);
CREATE INDEX IF NOT EXISTS deltha_account_receipts_sale_idx ON deltha_account_receipts(store_id,sale_id,number DESC);
CREATE TABLE IF NOT EXISTS deltha_delivery_records(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),number integer NOT NULL,
 sale_id uuid NOT NULL REFERENCES deltha_sales(id),request_id uuid NOT NULL,fingerprint text NOT NULL,data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,number),UNIQUE(store_id,request_id)
);
CREATE INDEX IF NOT EXISTS deltha_delivery_records_sale_idx ON deltha_delivery_records(store_id,sale_id,number DESC);
CREATE TABLE IF NOT EXISTS deltha_billing_reminders(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),request_id uuid NOT NULL,
 fingerprint text NOT NULL,customer_id uuid NOT NULL REFERENCES deltha_fiscal_customers(id),
 status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','finished')),
 revision integer NOT NULL DEFAULT 1,next_on text NOT NULL,data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,request_id)
);
CREATE INDEX IF NOT EXISTS deltha_billing_reminders_due_idx ON deltha_billing_reminders(store_id,status,next_on);
CREATE TABLE IF NOT EXISTS deltha_reminder_drafts(
 reminder_id uuid NOT NULL REFERENCES deltha_billing_reminders(id),due_on text NOT NULL,
 quote_id uuid NOT NULL UNIQUE REFERENCES deltha_quotes(id),PRIMARY KEY(reminder_id,due_on)
);

-- Service establishments. No backfill of business classifications or grants.
CREATE TABLE IF NOT EXISTS deltha_business_profiles(
 store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),
 operating_type text NOT NULL CHECK(operating_type IN ('commerce','hospitality','services')),
 industry text NOT NULL,revision integer NOT NULL DEFAULT 1,
 actor_id uuid NOT NULL REFERENCES deltha_users(id),classified_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS deltha_business_changes(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),
 requested_by uuid NOT NULL REFERENCES deltha_users(id),reason text NOT NULL,
 origin jsonb NOT NULL,destination jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
 created_at timestamptz NOT NULL DEFAULT now(),reviewed_at timestamptz,
 reviewed_by uuid REFERENCES deltha_users(id),review_reason text,backup jsonb,diagnosis jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS deltha_business_changes_active ON deltha_business_changes(store_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS deltha_business_changes_queue ON deltha_business_changes(status,created_at,id);
CREATE TABLE IF NOT EXISTS deltha_service_settings(
 store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),
 granted jsonb NOT NULL DEFAULT '[]',preferences jsonb NOT NULL DEFAULT '{}',
 revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS deltha_service_setup(
 store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),owner_id uuid NOT NULL REFERENCES deltha_users(id),
 data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now()
);

-- A contact can be useful before the establishment needs its tax identification.
ALTER TABLE deltha_fiscal_customers ALTER COLUMN document_number DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS deltha_fiscal_customers_scope ON deltha_fiscal_customers(store_id,id);
CREATE UNIQUE INDEX IF NOT EXISTS deltha_quotes_scope ON deltha_quotes(store_id,id);

CREATE TABLE IF NOT EXISTS deltha_service_items(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),data jsonb NOT NULL,
 active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_service_items_list ON deltha_service_items(store_id,active,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS deltha_service_professionals(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),name text NOT NULL,
 member_id uuid REFERENCES deltha_users(id),active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS deltha_service_professional_member ON deltha_service_professionals(store_id,member_id) WHERE member_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS deltha_service_resources(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('room','equipment','other')),active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(store_id,id)
);
CREATE TABLE IF NOT EXISTS deltha_service_availability(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),
 professional_id uuid,resource_id uuid,weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 6),
 start_minute integer NOT NULL CHECK(start_minute BETWEEN 0 AND 1439),
 end_minute integer NOT NULL CHECK(end_minute BETWEEN 1 AND 1440 AND end_minute>start_minute),
 active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1,
 FOREIGN KEY(store_id,professional_id) REFERENCES deltha_service_professionals(store_id,id),
 FOREIGN KEY(store_id,resource_id) REFERENCES deltha_service_resources(store_id,id),
 CHECK((professional_id IS NULL) OR (resource_id IS NULL))
);
CREATE INDEX IF NOT EXISTS deltha_service_availability_scope ON deltha_service_availability(store_id,active,weekday);
CREATE TABLE IF NOT EXISTS deltha_service_cases(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),request_id uuid NOT NULL,fingerprint text NOT NULL,
 service_id uuid NOT NULL,customer_id uuid NOT NULL,quote_id uuid,
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','waiting','closed','cancelled')),
 work_status text NOT NULL DEFAULT 'none' CHECK(work_status IN ('none','pending','in_progress','completed','cancelled')),
 data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,
 actor_id uuid NOT NULL REFERENCES deltha_users(id),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(store_id,service_id) REFERENCES deltha_service_items(store_id,id),
 FOREIGN KEY(store_id,customer_id) REFERENCES deltha_fiscal_customers(store_id,id),
 FOREIGN KEY(store_id,quote_id) REFERENCES deltha_quotes(store_id,id),
 UNIQUE(store_id,request_id),UNIQUE(store_id,id),UNIQUE(store_id,quote_id)
);
CREATE INDEX IF NOT EXISTS deltha_service_cases_list ON deltha_service_cases(store_id,status,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS deltha_service_case_events(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),case_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES deltha_users(id),data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(store_id,case_id) REFERENCES deltha_service_cases(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_service_case_events_list ON deltha_service_case_events(store_id,case_id,created_at DESC,id DESC);
CREATE TABLE IF NOT EXISTS deltha_service_bookings(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),request_id uuid NOT NULL,fingerprint text NOT NULL,
 service_id uuid NOT NULL,customer_id uuid NOT NULL,case_id uuid,professional_id uuid,resource_id uuid,
 mode text NOT NULL CHECK(mode IN ('appointments','meetings')),
 status text NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','completed','cancelled')),
 starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,
 actor_id uuid NOT NULL REFERENCES deltha_users(id),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(store_id,service_id) REFERENCES deltha_service_items(store_id,id),
 FOREIGN KEY(store_id,customer_id) REFERENCES deltha_fiscal_customers(store_id,id),
 FOREIGN KEY(store_id,case_id) REFERENCES deltha_service_cases(store_id,id),
 FOREIGN KEY(store_id,professional_id) REFERENCES deltha_service_professionals(store_id,id),
 FOREIGN KEY(store_id,resource_id) REFERENCES deltha_service_resources(store_id,id),
 UNIQUE(store_id,request_id)
);
CREATE INDEX IF NOT EXISTS deltha_service_bookings_agenda ON deltha_service_bookings(store_id,status,starts_at,id);
CREATE UNIQUE INDEX IF NOT EXISTS deltha_service_bookings_case_active ON deltha_service_bookings(store_id,case_id)
 WHERE case_id IS NOT NULL AND status='confirmed';

-- 04B1. Manual and public appointments use the same bookings table.
CREATE TABLE IF NOT EXISTS deltha_booking_settings(
 store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS deltha_booking_customers(
 store_id uuid NOT NULL REFERENCES deltha_stores(id),user_id uuid NOT NULL REFERENCES deltha_users(id),
 customer_id uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(store_id,user_id),UNIQUE(store_id,customer_id),UNIQUE(store_id,user_id,customer_id),
 FOREIGN KEY(store_id,customer_id) REFERENCES deltha_fiscal_customers(store_id,id)
);
ALTER TABLE deltha_service_resources ADD COLUMN IF NOT EXISTS capacity integer NOT NULL DEFAULT 1 CHECK(capacity>0);
ALTER TABLE deltha_service_bookings ADD COLUMN IF NOT EXISTS booking_user_id uuid REFERENCES deltha_users(id);
ALTER TABLE deltha_service_bookings ADD COLUMN IF NOT EXISTS occupied_from timestamptz;
ALTER TABLE deltha_service_bookings ADD COLUMN IF NOT EXISTS occupied_until timestamptz;
ALTER TABLE deltha_service_bookings ADD COLUMN IF NOT EXISTS approval_expires_at timestamptz;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='deltha_bookings_status_v2' AND conrelid='deltha_service_bookings'::regclass) THEN
  ALTER TABLE deltha_service_bookings DROP CONSTRAINT IF EXISTS deltha_service_bookings_status_check;
  ALTER TABLE deltha_service_bookings
   ADD CONSTRAINT deltha_bookings_status_v2 CHECK(status IN ('pending','confirmed','attending','completed','cancelled','absent')),
   ADD CONSTRAINT deltha_bookings_times CHECK(
    (occupied_from IS NULL AND occupied_until IS NULL) OR
    (occupied_from IS NOT NULL AND occupied_until IS NOT NULL AND occupied_from<=starts_at AND occupied_until>=ends_at)),
   ADD CONSTRAINT deltha_bookings_pending_expiry CHECK(status<>'pending' OR approval_expires_at IS NOT NULL),
   ADD CONSTRAINT deltha_bookings_customer_scope FOREIGN KEY(store_id,booking_user_id,customer_id)
    REFERENCES deltha_booking_customers(store_id,user_id,customer_id);
 END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS deltha_service_bookings_scope ON deltha_service_bookings(store_id,id);
CREATE INDEX IF NOT EXISTS deltha_bookings_account ON deltha_service_bookings(booking_user_id,starts_at DESC,id DESC) WHERE booking_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS deltha_bookings_overlaps ON deltha_service_bookings(store_id,coalesce(occupied_from,starts_at))
 WHERE status IN ('pending','confirmed','attending');
CREATE TABLE IF NOT EXISTS deltha_booking_holds(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),
 user_id uuid NOT NULL REFERENCES deltha_users(id),request_id uuid NOT NULL,fingerprint text NOT NULL,
 professional_id uuid,resource_id uuid,occupied_from timestamptz NOT NULL,occupied_until timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,released_at timestamptz,booking_id uuid,
 data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(occupied_until>occupied_from),UNIQUE(store_id,user_id,request_id),
 FOREIGN KEY(store_id,professional_id) REFERENCES deltha_service_professionals(store_id,id),
 FOREIGN KEY(store_id,resource_id) REFERENCES deltha_service_resources(store_id,id),
 FOREIGN KEY(store_id,booking_id) REFERENCES deltha_service_bookings(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_booking_holds_overlap ON deltha_booking_holds(store_id,occupied_from,expires_at)
 WHERE released_at IS NULL AND booking_id IS NULL;
CREATE TABLE IF NOT EXISTS deltha_booking_exceptions(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),professional_id uuid,resource_id uuid,
 starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 kind text NOT NULL CHECK(kind IN ('closed','open')),reason text NOT NULL,active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(professional_id IS NULL OR resource_id IS NULL),
 FOREIGN KEY(store_id,professional_id) REFERENCES deltha_service_professionals(store_id,id),
 FOREIGN KEY(store_id,resource_id) REFERENCES deltha_service_resources(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_booking_exceptions_schedule ON deltha_booking_exceptions(store_id,starts_at,ends_at) WHERE active;
CREATE TABLE IF NOT EXISTS deltha_booking_events(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),booking_id uuid NOT NULL,
 actor_id uuid NOT NULL REFERENCES deltha_users(id),request_id uuid NOT NULL,fingerprint text NOT NULL,
 action text NOT NULL,data jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,actor_id,request_id),FOREIGN KEY(store_id,booking_id) REFERENCES deltha_service_bookings(store_id,id)
);

-- 04B2. Extend the shared case and quote records without changing older histories.
ALTER TABLE deltha_service_cases ADD COLUMN IF NOT EXISTS customer_user_id uuid;
ALTER TABLE deltha_service_cases ADD COLUMN IF NOT EXISTS assigned_professional_id uuid;
ALTER TABLE deltha_service_cases ADD COLUMN IF NOT EXISTS last_reply_at timestamptz;
ALTER TABLE deltha_service_cases ADD COLUMN IF NOT EXISTS last_reply_by text CHECK(last_reply_by IN ('business','customer'));
ALTER TABLE deltha_service_cases ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE deltha_service_case_events ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'private' CHECK(visibility IN ('private','shared'));
ALTER TABLE deltha_service_case_events ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'legacy';
ALTER TABLE deltha_service_case_events ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE deltha_service_case_events ADD COLUMN IF NOT EXISTS fingerprint text;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='deltha_cases_customer_identity' AND conrelid='deltha_service_cases'::regclass) THEN
  ALTER TABLE deltha_service_cases ADD CONSTRAINT deltha_cases_customer_identity FOREIGN KEY(store_id,customer_user_id,customer_id)
   REFERENCES deltha_booking_customers(store_id,user_id,customer_id),
   ADD CONSTRAINT deltha_cases_responsible FOREIGN KEY(store_id,assigned_professional_id)
   REFERENCES deltha_service_professionals(store_id,id);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='deltha_quote_status_v2' AND conrelid='deltha_quotes'::regclass) THEN
  ALTER TABLE deltha_quotes DROP CONSTRAINT IF EXISTS deltha_quotes_status_check;
  ALTER TABLE deltha_quotes ADD CONSTRAINT deltha_quote_status_v2 CHECK(status IN ('draft','offered','accepted','rejected','converted','cancelled'));
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS deltha_cases_activity ON deltha_service_cases(store_id,updated_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS deltha_cases_personal ON deltha_service_cases(customer_user_id,updated_at DESC,id DESC) WHERE customer_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS deltha_case_event_attempt ON deltha_service_case_events(store_id,actor_id,request_id) WHERE request_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS deltha_service_case_quotes(
 store_id uuid NOT NULL,case_id uuid NOT NULL,quote_id uuid NOT NULL,version integer NOT NULL CHECK(version>0),
 shared_at timestamptz,retired_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(store_id,case_id,version),UNIQUE(store_id,quote_id),
 FOREIGN KEY(store_id,case_id) REFERENCES deltha_service_cases(store_id,id),
 FOREIGN KEY(store_id,quote_id) REFERENCES deltha_quotes(store_id,id)
);

-- 04B3. Selected businesses share the reconciliation scheduler and mail outbox.
ALTER TABLE deltha_service_bookings ADD COLUMN IF NOT EXISTS reminder_since timestamptz;
CREATE TABLE IF NOT EXISTS deltha_service_notice_settings(
 store_id uuid PRIMARY KEY REFERENCES deltha_stores(id),
 data jsonb NOT NULL,revision integer NOT NULL DEFAULT 1,updated_at timestamptz NOT NULL DEFAULT now(),
 next_plan_at timestamptz,booking_cursor jsonb,case_cursor uuid
);
CREATE INDEX IF NOT EXISTS deltha_service_notice_plan ON deltha_service_notice_settings(next_plan_at,store_id)
 WHERE next_plan_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS deltha_service_notice_preferences(
 user_id uuid PRIMARY KEY REFERENCES deltha_users(id) ON DELETE CASCADE,
 data jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS deltha_service_notice_jobs(
 id uuid PRIMARY KEY,store_id uuid NOT NULL REFERENCES deltha_stores(id),event_key text NOT NULL,
 kind text NOT NULL,audience text CHECK(audience IN ('business','professional','customer')),
 booking_id uuid,case_id uuid,due_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,
 data jsonb NOT NULL DEFAULT '{}',status text NOT NULL DEFAULT 'pending'
 CHECK(status IN ('pending','processed','discarded')),
 finished_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,event_key),UNIQUE(store_id,id),CHECK(booking_id IS NULL OR case_id IS NULL),
 FOREIGN KEY(store_id,booking_id) REFERENCES deltha_service_bookings(store_id,id),
 FOREIGN KEY(store_id,case_id) REFERENCES deltha_service_cases(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_service_notice_due ON deltha_service_notice_jobs(due_at,id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS deltha_service_notice_booking ON deltha_service_notice_jobs(store_id,booking_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS deltha_service_notice_case ON deltha_service_notice_jobs(store_id,case_id) WHERE status='pending';
CREATE UNIQUE INDEX IF NOT EXISTS deltha_service_followup_pending ON deltha_service_notice_jobs(store_id,case_id)
 WHERE kind='followup_manual' AND status='pending';
CREATE TABLE IF NOT EXISTS deltha_service_notices(
 id uuid PRIMARY KEY,store_id uuid NOT NULL,user_id uuid NOT NULL REFERENCES deltha_users(id) ON DELETE CASCADE,
 job_id uuid NOT NULL,audience text NOT NULL CHECK(audience IN ('business','professional','customer')),
 content jsonb NOT NULL,visible boolean NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz,
 UNIQUE(job_id,user_id),FOREIGN KEY(store_id,job_id) REFERENCES deltha_service_notice_jobs(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_service_notice_inbox ON deltha_service_notices(user_id,store_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS deltha_service_notice_recent ON deltha_service_notices(user_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS deltha_service_notice_mail ON deltha_mail_outbox(context_id) WHERE purpose='service-notice';
CREATE TABLE IF NOT EXISTS deltha_service_push_devices(
 id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES deltha_users(id) ON DELETE CASCADE,
 session_hash text NOT NULL REFERENCES deltha_sessions(token_hash) ON DELETE CASCADE,
 endpoint_hash text NOT NULL UNIQUE,protected_subscription jsonb NOT NULL,public_key text NOT NULL,
 expires_at timestamptz,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deltha_service_push_devices_user ON deltha_service_push_devices(user_id);
CREATE TABLE IF NOT EXISTS deltha_service_push_deliveries(
 notice_id uuid NOT NULL REFERENCES deltha_service_notices(id) ON DELETE CASCADE,
 device_id uuid NOT NULL,expires_at timestamptz NOT NULL,next_attempt_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','accepted','failed','expired','uncertain','cancelled')),
 attempts integer NOT NULL DEFAULT 0,lease_id uuid,lease_until timestamptz,finished_at timestamptz,
 PRIMARY KEY(notice_id,device_id)
);
CREATE INDEX IF NOT EXISTS deltha_service_push_due ON deltha_service_push_deliveries(next_attempt_at,notice_id)
 WHERE state='pending';
CREATE INDEX IF NOT EXISTS deltha_service_bookings_notice_scan ON deltha_service_bookings(store_id,starts_at,id)
 WHERE status='confirmed';
CREATE INDEX IF NOT EXISTS deltha_service_bookings_local_day ON deltha_service_bookings(store_id,starts_at);

-- 04C. Service operations use the same sales, customers, fiscal documents and cash.
CREATE UNIQUE INDEX IF NOT EXISTS deltha_sales_scope ON deltha_sales(store_id,id);
ALTER TABLE deltha_service_cases ADD COLUMN IF NOT EXISTS parent_case_id uuid;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='deltha_case_parent_scope' AND conrelid='deltha_service_cases'::regclass) THEN
  ALTER TABLE deltha_service_cases ADD CONSTRAINT deltha_case_parent_scope
   FOREIGN KEY(store_id,parent_case_id) REFERENCES deltha_service_cases(store_id,id);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS deltha_service_case_parent ON deltha_service_cases(store_id,parent_case_id) WHERE parent_case_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS deltha_service_supplies(
 id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES deltha_stores(id),
 name text NOT NULL, unit text NOT NULL CHECK(unit IN ('g','ml','unit')),
 kind text NOT NULL CHECK(kind IN ('consumable','tool')), active boolean NOT NULL DEFAULT true,
 quantity bigint NOT NULL DEFAULT 0 CHECK(quantity>=0), low_at bigint NOT NULL DEFAULT 0 CHECK(low_at>=0),
 last_cost_cents bigint CHECK(last_cost_cents>=0), last_cost_quantity bigint CHECK(last_cost_quantity>0),
 maintenance_on date, revision integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,id), CHECK((last_cost_cents IS NULL)=(last_cost_quantity IS NULL))
);
CREATE INDEX IF NOT EXISTS deltha_service_supply_list ON deltha_service_supplies(store_id,active,lower(name),id);
CREATE TABLE IF NOT EXISTS deltha_service_recipes(
 store_id uuid NOT NULL, service_id uuid NOT NULL, data jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
 PRIMARY KEY(store_id,service_id), FOREIGN KEY(store_id,service_id) REFERENCES deltha_service_items(store_id,id)
);
CREATE TABLE IF NOT EXISTS deltha_service_team_rules(
 store_id uuid NOT NULL, professional_id uuid NOT NULL, data jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
 PRIMARY KEY(store_id,professional_id),
 FOREIGN KEY(store_id,professional_id) REFERENCES deltha_service_professionals(store_id,id)
);
CREATE TABLE IF NOT EXISTS deltha_service_closures(
 id uuid PRIMARY KEY, store_id uuid NOT NULL REFERENCES deltha_stores(id), request_id uuid NOT NULL, fingerprint text NOT NULL,
 booking_id uuid, case_id uuid, quote_id uuid, sale_id uuid, service_id uuid NOT NULL, customer_id uuid NOT NULL,
 professional_id uuid, actor_id uuid NOT NULL REFERENCES deltha_users(id), created_at timestamptz NOT NULL DEFAULT now(),
 data jsonb NOT NULL, UNIQUE(store_id,id), UNIQUE(store_id,request_id), UNIQUE(store_id,booking_id),
 UNIQUE(store_id,quote_id), UNIQUE(store_id,sale_id), CHECK(booking_id IS NOT NULL OR case_id IS NOT NULL),
 FOREIGN KEY(store_id,booking_id) REFERENCES deltha_service_bookings(store_id,id),
 FOREIGN KEY(store_id,case_id) REFERENCES deltha_service_cases(store_id,id),
 FOREIGN KEY(store_id,quote_id) REFERENCES deltha_quotes(store_id,id),
 FOREIGN KEY(store_id,sale_id) REFERENCES deltha_sales(store_id,id),
 FOREIGN KEY(store_id,service_id) REFERENCES deltha_service_items(store_id,id),
 FOREIGN KEY(store_id,customer_id) REFERENCES deltha_fiscal_customers(store_id,id),
 FOREIGN KEY(store_id,professional_id) REFERENCES deltha_service_professionals(store_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS deltha_service_close_case ON deltha_service_closures(store_id,case_id) WHERE booking_id IS NULL;
CREATE INDEX IF NOT EXISTS deltha_service_close_store ON deltha_service_closures(store_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS deltha_service_close_customer ON deltha_service_closures(store_id,customer_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS deltha_service_supply_movements(
 id uuid PRIMARY KEY,store_id uuid NOT NULL,supply_id uuid NOT NULL,closure_id uuid,request_id uuid NOT NULL,
 fingerprint text NOT NULL,kind text NOT NULL CHECK(kind IN ('purchase','adjustment','maintenance','consumption')),
 delta bigint NOT NULL,data jsonb NOT NULL,cash_id uuid UNIQUE REFERENCES deltha_cash_movements(id),
 actor_id uuid NOT NULL REFERENCES deltha_users(id),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(store_id,request_id),UNIQUE(closure_id,supply_id),
 FOREIGN KEY(store_id,supply_id) REFERENCES deltha_service_supplies(store_id,id),
 FOREIGN KEY(store_id,closure_id) REFERENCES deltha_service_closures(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_service_supply_activity ON deltha_service_supply_movements(store_id,supply_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS deltha_service_team_commissions(
 store_id uuid NOT NULL, closure_id uuid NOT NULL, professional_id uuid NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents>0), state text NOT NULL DEFAULT 'accrued'
 CHECK(state IN ('accrued','paid','void')), cash_id uuid UNIQUE REFERENCES deltha_cash_movements(id),
 paid_at timestamptz, data jsonb NOT NULL DEFAULT '{}',
 PRIMARY KEY(store_id,closure_id),
 FOREIGN KEY(store_id,closure_id) REFERENCES deltha_service_closures(store_id,id),
 FOREIGN KEY(store_id,professional_id) REFERENCES deltha_service_professionals(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_service_team_history ON deltha_service_team_commissions(store_id,professional_id,state);
CREATE TABLE IF NOT EXISTS deltha_service_team_actions(
 store_id uuid NOT NULL, request_id uuid NOT NULL, closure_id uuid NOT NULL, fingerprint text NOT NULL,
 action text NOT NULL CHECK(action IN ('pay','reverse')), actor_id uuid NOT NULL REFERENCES deltha_users(id),
 cash_id uuid REFERENCES deltha_cash_movements(id), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(store_id,request_id), FOREIGN KEY(store_id,closure_id) REFERENCES deltha_service_team_commissions(store_id,closure_id)
);
CREATE TABLE IF NOT EXISTS deltha_service_contact_links(
 token_hash text PRIMARY KEY,store_id uuid NOT NULL,customer_id uuid NOT NULL,
 email_hash text NOT NULL,expires_at timestamptz NOT NULL,
 FOREIGN KEY(store_id,customer_id) REFERENCES deltha_fiscal_customers(store_id,id)
);
CREATE INDEX IF NOT EXISTS deltha_service_contact_link_expiry ON deltha_service_contact_links(expires_at);
CREATE TABLE IF NOT EXISTS deltha_service_import_runs(
 store_id uuid NOT NULL REFERENCES deltha_stores(id), request_id uuid NOT NULL,fingerprint text NOT NULL,
 result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(store_id,request_id)
);
CREATE INDEX IF NOT EXISTS deltha_service_crm_bookings ON deltha_service_bookings(store_id,customer_id,starts_at DESC);
CREATE INDEX IF NOT EXISTS deltha_service_crm_cases ON deltha_service_cases(store_id,customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS deltha_service_crm_sales ON deltha_sales(store_id,(data->>'customerId'));
