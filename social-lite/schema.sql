BEGIN;
CREATE TABLE IF NOT EXISTS lite_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE,
 password_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS lite_sessions (
 token_hash text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES lite_users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS lite_oauth_states (
 state_hash text PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES lite_users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS lite_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES lite_users(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider IN ('instagram')),
 external_id text NOT NULL,
 encrypted_token text NOT NULL,
 expires_at timestamptz,
 UNIQUE(user_id,provider,external_id),
 UNIQUE(user_id,id)
);
CREATE TABLE IF NOT EXISTS lite_media (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES lite_users(id) ON DELETE CASCADE,
 object_key text NOT NULL UNIQUE,
 mime_type text NOT NULL CHECK(mime_type IN ('image/jpeg','video/mp4')),
 byte_size bigint NOT NULL CHECK(byte_size > 0),
 UNIQUE(user_id,id)
);
CREATE TABLE IF NOT EXISTS lite_posts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES lite_users(id) ON DELETE CASCADE,
 account_id uuid NOT NULL,
 media_id uuid NOT NULL,
 caption text NOT NULL DEFAULT '' CHECK(char_length(caption)<=2200),
 scheduled_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','publishing','published','failed','uncertain','cancelled')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 retry_at timestamptz,
 lease_until timestamptz,
 provider_container_id text,
 provider_media_id text,
 last_error text,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(user_id,account_id) REFERENCES lite_accounts(user_id,id),
 FOREIGN KEY(user_id,media_id) REFERENCES lite_media(user_id,id)
);
CREATE INDEX IF NOT EXISTS lite_due_idx ON lite_posts(scheduled_at,retry_at) WHERE status='scheduled';
CREATE INDEX IF NOT EXISTS lite_user_posts_idx ON lite_posts(user_id,scheduled_at);
COMMIT;
