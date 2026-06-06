-- ================================================================
-- Discord Promotion Platform — Migration 001
-- Complete Schema: Tables + Indexes + Constraints + Triggers
-- Run: psql -U postgres -d discord_promo -f 001_initial_schema.sql
-- ================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ── SUBSCRIPTION PLANS ──────────────────────────────────────────
CREATE TABLE subscription_plans (
  id                  UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  name                VARCHAR(50)  NOT NULL UNIQUE,
  display_name        VARCHAR(100) NOT NULL,
  price_monthly       DECIMAL(10,2) NOT NULL DEFAULT 0,
  price_yearly        DECIMAL(10,2) NOT NULL DEFAULT 0,
  max_servers         INTEGER      NOT NULL DEFAULT 1,
  max_campaigns       INTEGER      NOT NULL DEFAULT 1,
  max_tracking_links  INTEGER      NOT NULL DEFAULT 5,
  analytics_days      INTEGER      NOT NULL DEFAULT 7,
  features            JSONB        NOT NULL DEFAULT '[]',
  is_active           BOOLEAN      NOT NULL DEFAULT TRUE,
  sort_order          INTEGER      NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── USERS ────────────────────────────────────────────────────────
CREATE TABLE users (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  discord_id       VARCHAR(20) UNIQUE NOT NULL,
  username         VARCHAR(100) NOT NULL,
  discriminator    VARCHAR(10)  DEFAULT '0',
  email            VARCHAR(255) UNIQUE,
  avatar_url       TEXT,
  access_token     TEXT,
  refresh_token    TEXT,
  token_expires_at TIMESTAMPTZ,
  role             VARCHAR(20)  NOT NULL DEFAULT 'user'
                   CHECK (role IN ('user','admin','superadmin')),
  status           VARCHAR(20)  NOT NULL DEFAULT 'active'
                   CHECK (status IN ('active','suspended','deleted')),
  plan_id          UUID         REFERENCES subscription_plans(id) ON DELETE SET NULL,
  plan_expires_at  TIMESTAMPTZ,
  last_login_at    TIMESTAMPTZ,
  settings         JSONB        NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_discord_id ON users(discord_id);
CREATE INDEX idx_users_email      ON users(email) WHERE email IS NOT NULL;
CREATE INDEX idx_users_role       ON users(role);
CREATE INDEX idx_users_status     ON users(status);
CREATE INDEX idx_users_plan_id    ON users(plan_id);

-- ── PAYMENTS ─────────────────────────────────────────────────────
CREATE TABLE payments (
  id             UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id        UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id        UUID          NOT NULL REFERENCES subscription_plans(id),
  amount         DECIMAL(10,2) NOT NULL,
  currency       VARCHAR(3)    NOT NULL DEFAULT 'USD',
  status         VARCHAR(20)   NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','completed','failed','refunded','cancelled')),
  provider       VARCHAR(50),
  provider_id    VARCHAR(255),
  billing_period VARCHAR(20)   DEFAULT 'monthly'
                 CHECK (billing_period IN ('monthly','yearly')),
  metadata       JSONB         NOT NULL DEFAULT '{}',
  paid_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_user_id ON payments(user_id);
CREATE INDEX idx_payments_status  ON payments(status);
CREATE INDEX idx_payments_paid_at ON payments(paid_at);

-- ── SERVERS ──────────────────────────────────────────────────────
CREATE TABLE servers (
  id             UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id        UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  discord_id     VARCHAR(20)  NOT NULL,
  name           VARCHAR(255) NOT NULL,
  icon_url       TEXT,
  description    TEXT,
  member_count   INTEGER      DEFAULT 0,
  health_score   INTEGER      NOT NULL DEFAULT 100
                 CHECK (health_score BETWEEN 0 AND 100),
  health_status  VARCHAR(20)  NOT NULL DEFAULT 'excellent'
                 CHECK (health_status IN ('excellent','warning','high_risk','critical')),
  is_active      BOOLEAN      NOT NULL DEFAULT TRUE,
  is_paused      BOOLEAN      NOT NULL DEFAULT FALSE,
  pause_reason   TEXT,
  last_synced_at TIMESTAMPTZ,
  settings       JSONB        NOT NULL DEFAULT '{}',
  metadata       JSONB        NOT NULL DEFAULT '{}',
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, discord_id)
);

CREATE INDEX idx_servers_user_id      ON servers(user_id);
CREATE INDEX idx_servers_discord_id   ON servers(discord_id);
CREATE INDEX idx_servers_health       ON servers(health_status);
CREATE INDEX idx_servers_active       ON servers(is_active);

-- ── CHANNELS ─────────────────────────────────────────────────────
CREATE TABLE channels (
  id                   UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  server_id            UUID        NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  discord_id           VARCHAR(20) NOT NULL,
  name                 VARCHAR(255) NOT NULL,
  type                 VARCHAR(20)  NOT NULL DEFAULT 'text',
  position             INTEGER      DEFAULT 0,
  is_promotion_enabled BOOLEAN      NOT NULL DEFAULT FALSE,
  custom_message       TEXT,
  slowmode_seconds     INTEGER      DEFAULT 0,
  is_nsfw              BOOLEAN      DEFAULT FALSE,
  permissions_cached   JSONB        NOT NULL DEFAULT '{}',
  last_posted_at       TIMESTAMPTZ,
  post_count           INTEGER      NOT NULL DEFAULT 0,
  fail_count           INTEGER      NOT NULL DEFAULT 0,
  settings             JSONB        NOT NULL DEFAULT '{}',
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE(server_id, discord_id)
);

CREATE INDEX idx_channels_server_id ON channels(server_id);
CREATE INDEX idx_channels_discord   ON channels(discord_id);
CREATE INDEX idx_channels_promo     ON channels(is_promotion_enabled);

-- ── CAMPAIGNS ────────────────────────────────────────────────────
CREATE TABLE campaigns (
  id                 UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id            UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  server_id          UUID         REFERENCES servers(id) ON DELETE SET NULL,
  name               VARCHAR(255) NOT NULL,
  category           VARCHAR(50)  NOT NULL DEFAULT 'custom'
                     CHECK (category IN ('gaming','tiktok','youtube','crypto','design',
                                         'nft','marketplace','community','custom')),
  message            TEXT         NOT NULL,
  status             VARCHAR(20)  NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','active','paused','stopped','completed','error')),
  schedule_type      VARCHAR(20)  NOT NULL DEFAULT 'hourly'
                     CHECK (schedule_type IN ('every_30min','hourly','daily','weekly','monthly','custom')),
  cron_expression    VARCHAR(100),
  next_run_at        TIMESTAMPTZ,
  last_run_at        TIMESTAMPTZ,
  start_date         TIMESTAMPTZ,
  end_date           TIMESTAMPTZ,
  total_sent         INTEGER      NOT NULL DEFAULT 0,
  total_success      INTEGER      NOT NULL DEFAULT 0,
  total_failed       INTEGER      NOT NULL DEFAULT 0,
  total_clicks       INTEGER      NOT NULL DEFAULT 0,
  total_joins        INTEGER      NOT NULL DEFAULT 0,
  auto_pause_enabled BOOLEAN      NOT NULL DEFAULT TRUE,
  is_deleted         BOOLEAN      NOT NULL DEFAULT FALSE,
  metadata           JSONB        NOT NULL DEFAULT '{}',
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_campaigns_user_id   ON campaigns(user_id);
CREATE INDEX idx_campaigns_server_id ON campaigns(server_id);
CREATE INDEX idx_campaigns_status    ON campaigns(status);
CREATE INDEX idx_campaigns_deleted   ON campaigns(is_deleted);
CREATE INDEX idx_campaigns_next_run  ON campaigns(next_run_at)
  WHERE status = 'active' AND is_deleted = FALSE;

-- ── CAMPAIGN CHANNELS ────────────────────────────────────────────
CREATE TABLE campaign_channels (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id UUID        NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  channel_id  UUID        NOT NULL REFERENCES channels(id)  ON DELETE CASCADE,
  is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
  custom_msg  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(campaign_id, channel_id)
);

CREATE INDEX idx_cc_campaign ON campaign_channels(campaign_id);
CREATE INDEX idx_cc_channel  ON campaign_channels(channel_id);

-- ── PROMOTION MESSAGES ───────────────────────────────────────────
CREATE TABLE promotion_messages (
  id             UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id    UUID        NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  channel_id     UUID        REFERENCES channels(id)  ON DELETE SET NULL,
  server_id      UUID        REFERENCES servers(id)   ON DELETE SET NULL,
  discord_msg_id VARCHAR(20),
  status         VARCHAR(20) NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','sent','failed','deleted','restricted')),
  error_code     VARCHAR(50),
  error_message  TEXT,
  sent_at        TIMESTAMPTZ,
  deleted_at     TIMESTAMPTZ,
  metadata       JSONB       NOT NULL DEFAULT '{}',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pm_campaign   ON promotion_messages(campaign_id);
CREATE INDEX idx_pm_channel    ON promotion_messages(channel_id);
CREATE INDEX idx_pm_server     ON promotion_messages(server_id);
CREATE INDEX idx_pm_status     ON promotion_messages(status);
CREATE INDEX idx_pm_sent_at    ON promotion_messages(sent_at);
CREATE INDEX idx_pm_created_at ON promotion_messages(created_at);

-- ── TRACKING LINKS ───────────────────────────────────────────────
CREATE TABLE tracking_links (
  id            UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  campaign_id   UUID         REFERENCES campaigns(id) ON DELETE SET NULL,
  slug          VARCHAR(50)  UNIQUE NOT NULL,
  original_url  TEXT         NOT NULL,
  title         VARCHAR(255),
  total_clicks  INTEGER      NOT NULL DEFAULT 0,
  unique_clicks INTEGER      NOT NULL DEFAULT 0,
  total_joins   INTEGER      NOT NULL DEFAULT 0,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  expires_at    TIMESTAMPTZ,
  metadata      JSONB        NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tl_user_id    ON tracking_links(user_id);
CREATE INDEX idx_tl_slug       ON tracking_links(slug);
CREATE INDEX idx_tl_campaign   ON tracking_links(campaign_id);
CREATE INDEX idx_tl_active     ON tracking_links(is_active);

-- ── TRACKING EVENTS ──────────────────────────────────────────────
CREATE TABLE tracking_events (
  id              UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  link_id         UUID        NOT NULL REFERENCES tracking_links(id) ON DELETE CASCADE,
  event_type      VARCHAR(20) NOT NULL CHECK (event_type IN ('click','visit','join')),
  ip_hash         VARCHAR(64),
  country         VARCHAR(2),
  device_type     VARCHAR(20),
  referrer        TEXT,
  user_agent_hash VARCHAR(64),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_te_link_id    ON tracking_events(link_id);
CREATE INDEX idx_te_type       ON tracking_events(event_type);
CREATE INDEX idx_te_created_at ON tracking_events(created_at);

-- ── ANALYTICS ────────────────────────────────────────────────────
CREATE TABLE analytics (
  id               UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  server_id        UUID         REFERENCES servers(id)   ON DELETE SET NULL,
  campaign_id      UUID         REFERENCES campaigns(id) ON DELETE SET NULL,
  channel_id       UUID         REFERENCES channels(id)  ON DELETE SET NULL,
  date             DATE         NOT NULL,
  messages_sent    INTEGER      NOT NULL DEFAULT 0,
  messages_success INTEGER      NOT NULL DEFAULT 0,
  messages_failed  INTEGER      NOT NULL DEFAULT 0,
  messages_deleted INTEGER      NOT NULL DEFAULT 0,
  clicks           INTEGER      NOT NULL DEFAULT 0,
  joins            INTEGER      NOT NULL DEFAULT 0,
  restrictions     INTEGER      NOT NULL DEFAULT 0,
  conversion_rate  DECIMAL(5,2) NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_analytics_unique ON analytics(user_id, date, server_id, campaign_id, channel_id)
  WHERE server_id IS NOT NULL AND campaign_id IS NOT NULL AND channel_id IS NOT NULL;
CREATE INDEX idx_analytics_user_date ON analytics(user_id, date);
CREATE INDEX idx_analytics_campaign  ON analytics(campaign_id, date);
CREATE INDEX idx_analytics_server    ON analytics(server_id, date);

-- ── RESTRICTION LOGS ─────────────────────────────────────────────
CREATE TABLE restriction_logs (
  id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  server_id     UUID        REFERENCES servers(id)   ON DELETE SET NULL,
  channel_id    UUID        REFERENCES channels(id)  ON DELETE SET NULL,
  campaign_id   UUID        REFERENCES campaigns(id) ON DELETE SET NULL,
  type          VARCHAR(50) NOT NULL
                CHECK (type IN ('deleted_message','missing_permissions','slowmode',
                                'blocked_channel','failed_delivery','posting_restriction','rate_limit')),
  severity      VARCHAR(20) NOT NULL DEFAULT 'low'
                CHECK (severity IN ('low','medium','high','critical')),
  message       TEXT,
  discord_error JSONB,
  resolved      BOOLEAN     NOT NULL DEFAULT FALSE,
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rl_user_id    ON restriction_logs(user_id);
CREATE INDEX idx_rl_server_id  ON restriction_logs(server_id);
CREATE INDEX idx_rl_campaign   ON restriction_logs(campaign_id);
CREATE INDEX idx_rl_severity   ON restriction_logs(severity);
CREATE INDEX idx_rl_resolved   ON restriction_logs(resolved);
CREATE INDEX idx_rl_created_at ON restriction_logs(created_at);

-- ── NOTIFICATIONS ────────────────────────────────────────────────
CREATE TABLE notifications (
  id         UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id    UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       VARCHAR(60)  NOT NULL
             CHECK (type IN ('campaign_started','campaign_paused','campaign_stopped',
                             'restriction_detected','health_warning','subscription_expiring',
                             'subscription_expired','payment_success','payment_failed',
                             'system_broadcast')),
  title      VARCHAR(255) NOT NULL,
  message    TEXT         NOT NULL,
  data       JSONB        NOT NULL DEFAULT '{}',
  is_read    BOOLEAN      NOT NULL DEFAULT FALSE,
  read_at    TIMESTAMPTZ,
  severity   VARCHAR(20)  DEFAULT 'info'
             CHECK (severity IN ('info','warning','error','success')),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notif_user_id ON notifications(user_id);
CREATE INDEX idx_notif_unread  ON notifications(user_id, is_read) WHERE is_read = FALSE;
CREATE INDEX idx_notif_created ON notifications(created_at);

-- ── SCHEDULES ────────────────────────────────────────────────────
CREATE TABLE schedules (
  id              UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  campaign_id     UUID         NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  type            VARCHAR(20)  NOT NULL,
  cron_expression VARCHAR(100) NOT NULL,
  timezone        VARCHAR(50)  NOT NULL DEFAULT 'UTC',
  is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
  last_run_at     TIMESTAMPTZ,
  next_run_at     TIMESTAMPTZ,
  run_count       INTEGER      NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_schedules_campaign ON schedules(campaign_id);
CREATE INDEX idx_schedules_next_run ON schedules(next_run_at) WHERE is_active = TRUE;

-- ── ADMIN LOGS ───────────────────────────────────────────────────
CREATE TABLE admin_logs (
  id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  admin_id    UUID         NOT NULL REFERENCES users(id),
  action      VARCHAR(100) NOT NULL,
  target_type VARCHAR(50),
  target_id   UUID,
  details     JSONB        NOT NULL DEFAULT '{}',
  ip_address  INET,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_admin_logs_admin   ON admin_logs(admin_id);
CREATE INDEX idx_admin_logs_action  ON admin_logs(action);
CREATE INDEX idx_admin_logs_created ON admin_logs(created_at);

-- ── ACTIVITY LOGS ────────────────────────────────────────────────
CREATE TABLE activity_logs (
  id          UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID         REFERENCES users(id) ON DELETE SET NULL,
  action      VARCHAR(100) NOT NULL,
  resource    VARCHAR(50),
  resource_id UUID,
  details     JSONB        NOT NULL DEFAULT '{}',
  ip_address  INET,
  user_agent  TEXT,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_activity_user    ON activity_logs(user_id);
CREATE INDEX idx_activity_action  ON activity_logs(action);
CREATE INDEX idx_activity_created ON activity_logs(created_at);

-- ── AUTO-UPDATE TRIGGER ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'subscription_plans','users','payments','servers','channels',
    'campaigns','tracking_links','analytics','schedules','payments'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%s_updated
       BEFORE UPDATE ON %s
       FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t, t
    );
  END LOOP;
END $$;
