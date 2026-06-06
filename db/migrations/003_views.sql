-- ================================================================
-- Migration 003 — Useful Views
-- ================================================================

-- ── User overview view ───────────────────────────────────────────
CREATE OR REPLACE VIEW v_user_overview AS
SELECT
  u.id,
  u.username,
  u.email,
  u.discord_id,
  u.avatar_url,
  u.role,
  u.status,
  u.last_login_at,
  u.created_at,
  u.plan_expires_at,
  sp.name          AS plan_name,
  sp.display_name  AS plan_display,
  sp.max_servers,
  sp.max_campaigns,
  COUNT(DISTINCT s.id)  FILTER (WHERE s.is_active)       AS active_servers,
  COUNT(DISTINCT c.id)  FILTER (WHERE NOT c.is_deleted)  AS total_campaigns,
  COUNT(DISTINCT c.id)  FILTER (WHERE c.status='active') AS active_campaigns,
  COUNT(DISTINCT tl.id) FILTER (WHERE tl.is_active)      AS active_links
FROM users u
LEFT JOIN subscription_plans sp ON sp.id = u.plan_id
LEFT JOIN servers   s  ON s.user_id  = u.id
LEFT JOIN campaigns c  ON c.user_id  = u.id
LEFT JOIN tracking_links tl ON tl.user_id = u.id
WHERE u.status != 'deleted'
GROUP BY u.id, sp.name, sp.display_name, sp.max_servers, sp.max_campaigns;

-- ── Server health dashboard view ─────────────────────────────────
CREATE OR REPLACE VIEW v_server_health AS
SELECT
  s.id,
  s.user_id,
  s.name,
  s.icon_url,
  s.health_score,
  s.health_status,
  s.is_active,
  s.is_paused,
  s.last_synced_at,
  COUNT(DISTINCT c.id)   FILTER (WHERE c.is_promotion_enabled) AS enabled_channels,
  COUNT(DISTINCT c.id)                                          AS total_channels,
  COUNT(DISTINCT ca.id)  FILTER (WHERE ca.status='active')     AS active_campaigns,
  COUNT(DISTINCT rl.id)  FILTER (WHERE NOT rl.resolved)        AS open_restrictions,
  COUNT(DISTINCT rl.id)  FILTER (WHERE rl.severity='critical' AND NOT rl.resolved) AS critical_restrictions,
  COALESCE(SUM(pm.status='sent'::text::boolean::int), 0)        AS messages_sent_7d,
  COALESCE(SUM(pm.status='failed'::text::boolean::int), 0)      AS messages_failed_7d
FROM servers s
LEFT JOIN channels  c  ON c.server_id  = s.id
LEFT JOIN campaigns ca ON ca.server_id = s.id AND NOT ca.is_deleted
LEFT JOIN restriction_logs rl ON rl.server_id = s.id
LEFT JOIN promotion_messages pm ON pm.server_id = s.id
  AND pm.created_at > NOW() - INTERVAL '7 days'
WHERE s.is_active = TRUE
GROUP BY s.id;

-- ── Campaign performance view ─────────────────────────────────────
CREATE OR REPLACE VIEW v_campaign_performance AS
SELECT
  c.id,
  c.user_id,
  c.name,
  c.category,
  c.status,
  c.schedule_type,
  c.total_sent,
  c.total_success,
  c.total_failed,
  c.total_clicks,
  c.total_joins,
  c.last_run_at,
  c.next_run_at,
  c.created_at,
  s.name         AS server_name,
  s.health_score AS server_health,
  CASE WHEN c.total_sent > 0
    THEN ROUND(c.total_success::numeric / c.total_sent * 100, 2)
    ELSE 0
  END            AS success_rate,
  CASE WHEN c.total_clicks > 0
    THEN ROUND(c.total_joins::numeric / c.total_clicks * 100, 2)
    ELSE 0
  END            AS conversion_rate,
  COUNT(DISTINCT cc.channel_id) FILTER (WHERE cc.is_active) AS active_channels,
  COUNT(DISTINCT rl.id) FILTER (WHERE NOT rl.resolved)       AS open_restrictions
FROM campaigns c
LEFT JOIN servers s ON s.id = c.server_id
LEFT JOIN campaign_channels cc ON cc.campaign_id = c.id
LEFT JOIN restriction_logs rl ON rl.campaign_id = c.id
WHERE NOT c.is_deleted
GROUP BY c.id, s.name, s.health_score;

-- ── Admin revenue view ────────────────────────────────────────────
CREATE OR REPLACE VIEW v_admin_revenue AS
SELECT
  DATE_TRUNC('month', p.paid_at)                        AS month,
  sp.name                                               AS plan_name,
  sp.display_name,
  COUNT(*)                                              AS payment_count,
  COUNT(DISTINCT p.user_id)                             AS unique_payers,
  COALESCE(SUM(p.amount), 0)                           AS revenue,
  COALESCE(AVG(p.amount), 0)                           AS avg_payment
FROM payments p
JOIN subscription_plans sp ON sp.id = p.plan_id
WHERE p.status = 'completed'
GROUP BY DATE_TRUNC('month', p.paid_at), sp.id
ORDER BY month DESC, revenue DESC;

-- ── Restriction summary view ──────────────────────────────────────
CREATE OR REPLACE VIEW v_restriction_summary AS
SELECT
  rl.user_id,
  rl.server_id,
  s.name AS server_name,
  COUNT(*) FILTER (WHERE rl.severity='critical' AND NOT rl.resolved) AS critical,
  COUNT(*) FILTER (WHERE rl.severity='high'     AND NOT rl.resolved) AS high,
  COUNT(*) FILTER (WHERE rl.severity='medium'   AND NOT rl.resolved) AS medium,
  COUNT(*) FILTER (WHERE rl.severity='low'      AND NOT rl.resolved) AS low,
  COUNT(*) FILTER (WHERE NOT rl.resolved)                            AS total_unresolved,
  MAX(rl.created_at)                                                  AS last_restriction_at
FROM restriction_logs rl
JOIN servers s ON s.id = rl.server_id
GROUP BY rl.user_id, rl.server_id, s.name;
