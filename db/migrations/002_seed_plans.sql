-- ================================================================
-- Migration 002 — Seed Subscription Plans
-- ================================================================

INSERT INTO subscription_plans
  (name, display_name, price_monthly, price_yearly,
   max_servers, max_campaigns, max_tracking_links,
   analytics_days, sort_order, features)
VALUES
(
  'free', 'Free', 0, 0, 1, 1, 5, 7, 0,
  '["1 Server","1 Campaign","5 Tracking Links","7-day Analytics","Basic Dashboard"]'
),
(
  'starter', 'Starter', 9.99, 99.99, 5, 10, 25, 30, 1,
  '["5 Servers","10 Campaigns","25 Tracking Links","30-day Analytics","Email Notifications","Channel Management"]'
),
(
  'pro', 'Pro', 29.99, 299.99, 20, 50, 100, 90, 2,
  '["20 Servers","50 Campaigns","100 Tracking Links","90-day Analytics","Auto-Pause Protection","Priority Support","Advanced Analytics","Restriction Detection"]'
),
(
  'enterprise', 'Enterprise', 99.99, 999.99, -1, -1, -1, 365, 3,
  '["Unlimited Servers","Unlimited Campaigns","Unlimited Tracking Links","1-Year Analytics","24/7 Support","SLA Guarantee","Custom Integrations","White-Label Ready","Dedicated Account Manager"]'
)
ON CONFLICT (name) DO UPDATE SET
  display_name       = EXCLUDED.display_name,
  price_monthly      = EXCLUDED.price_monthly,
  price_yearly       = EXCLUDED.price_yearly,
  max_servers        = EXCLUDED.max_servers,
  max_campaigns      = EXCLUDED.max_campaigns,
  max_tracking_links = EXCLUDED.max_tracking_links,
  analytics_days     = EXCLUDED.analytics_days,
  features           = EXCLUDED.features,
  updated_at         = NOW();
