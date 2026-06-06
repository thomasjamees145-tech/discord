-- ================================================================
-- Discord Promo Platform — Full Demo Seed
-- Run AFTER migrations 001 + 002 + 003
-- ================================================================

-- ── Demo Users ───────────────────────────────────────────────────
WITH plans AS (
  SELECT id, name FROM subscription_plans
)
INSERT INTO users (discord_id, username, discriminator, email, avatar_url, role, status, plan_id)
SELECT
  disc_id, uname, '0', mail, avatar, urole, 'active',
  (SELECT id FROM plans WHERE name = plan)
FROM (VALUES
  ('123456789012345678','AxelDev',   'axel@discordpromo.io',  'https://cdn.discordapp.com/embed/avatars/0.png','user',      'pro'),
  ('234567890123456789','SarahPromo','sarah@example.com',     'https://cdn.discordapp.com/embed/avatars/1.png','user',      'enterprise'),
  ('345678901234567890','MikeNFT',   'mike@nftworld.xyz',     'https://cdn.discordapp.com/embed/avatars/2.png','user',      'starter'),
  ('456789012345678901','AdminUser', 'admin@discordpromo.io', 'https://cdn.discordapp.com/embed/avatars/3.png','admin',     'enterprise'),
  ('567890123456789012','DevOps99',  'devops@example.com',    'https://cdn.discordapp.com/embed/avatars/4.png','user',      'pro'),
  ('678901234567890123','JennaFree', 'jenna@example.com',     'https://cdn.discordapp.com/embed/avatars/0.png','user',      'free')
) AS t(disc_id, uname, mail, avatar, urole, plan)
ON CONFLICT (discord_id) DO NOTHING;

-- ── Demo Servers (for AxelDev) ────────────────────────────────────
WITH axel AS (SELECT id FROM users WHERE discord_id='123456789012345678')
INSERT INTO servers (user_id, discord_id, name, icon_url, member_count, health_score, health_status)
SELECT axel.id, disc_id, sname, icon, members, hscore, hstatus
FROM axel, (VALUES
  ('111111111111111111','Gaming Hub',      'https://cdn.discordapp.com/icons/111/abc.png', 12400, 96, 'excellent'),
  ('222222222222222222','Crypto Pulse',    'https://cdn.discordapp.com/icons/222/def.png',  8200, 91, 'excellent'),
  ('333333333333333333','NFT Kingdom',     'https://cdn.discordapp.com/icons/333/ghi.png',  5700, 67, 'warning'),
  ('444444444444444444','YouTube Central', 'https://cdn.discordapp.com/icons/444/jkl.png',  3100, 38, 'high_risk'),
  ('555555555555555555','Design Factory',  'https://cdn.discordapp.com/icons/555/mno.png',  2900, 88, 'excellent'),
  ('666666666666666666','TikTok Vibes',    'https://cdn.discordapp.com/icons/666/pqr.png',  9800, 74, 'warning')
) AS t(disc_id, sname, icon, members, hscore, hstatus)
ON CONFLICT (user_id, discord_id) DO NOTHING;

-- ── Demo Channels ─────────────────────────────────────────────────
INSERT INTO channels (server_id, discord_id, name, type, position, is_promotion_enabled, slowmode_seconds)
SELECT s.id, ch.discord_id, ch.name, 'text', ch.pos, ch.promo, ch.slow
FROM servers s
JOIN (VALUES
  ('111111111111111111', '10001', 'general',       0,  TRUE,  0),
  ('111111111111111111', '10002', 'announcements', 1,  TRUE,  5),
  ('111111111111111111', '10003', 'off-topic',     2,  FALSE, 0),
  ('111111111111111111', '10004', 'gaming-talk',   3,  TRUE,  0),
  ('222222222222222222', '20001', 'crypto-news',   0,  TRUE,  0),
  ('222222222222222222', '20002', 'price-talk',    1,  TRUE,  10),
  ('222222222222222222', '20003', 'general',       2,  TRUE,  0),
  ('333333333333333333', '30001', 'nft-drops',     0,  TRUE,  0),
  ('333333333333333333', '30002', 'marketplace',   1,  FALSE, 0),
  ('444444444444444444', '40001', 'collab',        0,  TRUE,  0),
  ('444444444444444444', '40002', 'self-promo',    1,  TRUE,  30),
  ('555555555555555555', '50001', 'showcase',      0,  TRUE,  0),
  ('666666666666666666', '60001', 'promotions',    0,  TRUE,  0),
  ('666666666666666666', '60002', 'viral-content', 1,  TRUE,  0)
) AS ch(server_discord_id, discord_id, name, pos, promo, slow)
ON s.discord_id = ch.server_discord_id
ON CONFLICT (server_id, discord_id) DO NOTHING;

-- ── Demo Campaigns ────────────────────────────────────────────────
WITH axel AS (SELECT id FROM users WHERE discord_id='123456789012345678')
INSERT INTO campaigns (user_id, server_id, name, category, message, status, schedule_type, cron_expression, next_run_at, total_sent, total_success, total_failed, total_clicks, total_joins)
SELECT
  axel.id,
  (SELECT id FROM servers WHERE discord_id = c.server_disc_id),
  c.cname, c.cat, c.msg, c.cstatus, c.sched, c.cron,
  NOW() + (c.mins || ' minutes')::interval,
  c.sent, c.success, c.failed, c.clicks, c.joins
FROM axel,
(VALUES
  ('111111111111111111','Gaming Summer Promo', 'gaming',      '🎮 Join the biggest Gaming community! Daily tournaments, giveaways & more! {invite_link}', 'active',  'every_30min','*/30 * * * *', 25, 1204,1134, 70, 380,120),
  ('222222222222222222','Crypto Alert Bot',    'crypto',      '📈 Get real-time crypto signals & market alerts. Join Crypto Pulse now! {invite_link}',   'active',  'hourly',     '0 * * * *',   60,  832, 732,100, 241, 82),
  ('333333333333333333','NFT Drop Notifier',   'nft',         '🎨 Never miss a hot NFT drop again! Join NFT Kingdom for exclusive early access! {invite_link}','paused','daily','0 9 * * *',1440, 456, 324,132, 198, 72),
  ('444444444444444444','YouTube Collab Hunt', 'youtube',     '▶️ Looking for YouTube collabs? Connect with 3000+ creators in our community! {invite_link}','draft',  'weekly',     '0 9 * * 1', 10080,   0,   0,  0,   0,  0),
  ('555555555555555555','Design Showcase',     'design',      '🎨 Share your designs and get feedback from professionals. Join Design Factory! {invite_link}','active','daily','0 9 * * *',  1440, 289, 280,  9, 120, 50),
  ('666666666666666666','TikTok Viral Push',   'tiktok',      '📱 Grow your TikTok faster! Join 10K+ creators sharing strategies & tips! {invite_link}',   'active',  'every_30min','*/30 * * * *', 25,2180,1984,196, 640,201)
) AS c(server_disc_id, cname, cat, msg, cstatus, sched, cron, mins, sent, success, failed, clicks, joins)
ON CONFLICT DO NOTHING;

-- ── Demo Tracking Links ───────────────────────────────────────────
WITH axel AS (SELECT id FROM users WHERE discord_id='123456789012345678')
INSERT INTO tracking_links (user_id, campaign_id, slug, original_url, title, total_clicks, unique_clicks, total_joins)
SELECT
  axel.id,
  (SELECT id FROM campaigns WHERE name=c.camp_name AND user_id=axel.id LIMIT 1),
  c.slug, c.url, c.title, c.clicks, c.uclicks, c.joins
FROM axel,
(VALUES
  ('Gaming Summer Promo','gs-promo', 'https://discord.gg/gaming-hub',      'Gaming Hub Invite',   1204,980, 382),
  ('Crypto Alert Bot',   'crypto-v2','https://discord.gg/crypto-pulse',    'Crypto Pulse Link',    892,742, 241),
  ('NFT Drop Notifier',  'nft-drop1','https://discord.gg/nft-kingdom',     'NFT Kingdom Portal',   546,430, 198),
  ('TikTok Viral Push',  'tiktok-vb','https://discord.gg/tiktok-vibes',    'TikTok Vibes Server',  480,390, 162),
  ('Design Showcase',    'design-fx','https://discord.gg/design-factory',  'Design Factory Link',  289,240, 120),
  ('YouTube Collab Hunt','yt-collab','https://discord.gg/youtube-central', 'YouTube Central Hub',  320,280, 101)
) AS c(camp_name, slug, url, title, clicks, uclicks, joins)
ON CONFLICT (slug) DO NOTHING;

-- ── Demo Analytics (last 7 days) ─────────────────────────────────
WITH axel AS (SELECT id FROM users WHERE discord_id='123456789012345678')
INSERT INTO analytics (user_id, server_id, campaign_id, channel_id, date, messages_sent, messages_success, messages_failed, clicks, joins, restrictions, conversion_rate)
SELECT
  axel.id,
  (SELECT id FROM servers WHERE discord_id='111111111111111111'),
  (SELECT id FROM campaigns WHERE name='Gaming Summer Promo' AND user_id=axel.id LIMIT 1),
  (SELECT id FROM channels WHERE discord_id='10001'),
  NOW()::date - (n || ' days')::interval,
  (80 + (random()*40)::int),
  (75 + (random()*35)::int),
  (2  + (random()*8)::int),
  (28 + (random()*20)::int),
  (9  + (random()*10)::int),
  (random()*3)::int,
  31.2
FROM axel, generate_series(0,6) AS n
ON CONFLICT DO NOTHING;

-- ── Demo Restriction Logs ─────────────────────────────────────────
WITH axel AS (SELECT id FROM users WHERE discord_id='123456789012345678')
INSERT INTO restriction_logs (user_id, server_id, channel_id, campaign_id, type, severity, message, resolved)
SELECT
  axel.id,
  (SELECT id FROM servers WHERE discord_id=r.srv),
  (SELECT id FROM channels WHERE discord_id=r.ch),
  (SELECT id FROM campaigns WHERE name=r.camp AND user_id=axel.id LIMIT 1),
  r.rtype, r.sev, r.msg, r.res
FROM axel,
(VALUES
  ('111111111111111111','10002','Gaming Summer Promo','deleted_message',  'critical','Message deleted in #announcements — possible auto-mod trigger', FALSE),
  ('111111111111111111','10001','Gaming Summer Promo','slowmode',         'high',    'Slowmode active in #general — 5s delay between messages',        FALSE),
  ('333333333333333333','30001','NFT Drop Notifier',  'missing_permissions','critical','Bot missing SEND_MESSAGES permission in #nft-drops',            FALSE),
  ('222222222222222222','20002','Crypto Alert Bot',   'rate_limit',       'medium',  'Discord rate limit hit — 429 response received',                 TRUE),
  ('666666666666666666','60001','TikTok Viral Push',  'slowmode',         'medium',  'Slowmode detected in #promotions — 10s cooldown',                TRUE),
  ('444444444444444444','40002','YouTube Collab Hunt','failed_delivery',  'low',     'Message failed to deliver to #self-promo — unknown error',        TRUE)
) AS r(srv, ch, camp, rtype, sev, msg, res)
ON CONFLICT DO NOTHING;

-- ── Demo Notifications ────────────────────────────────────────────
WITH axel AS (SELECT id FROM users WHERE discord_id='123456789012345678')
INSERT INTO notifications (user_id, type, title, message, severity, is_read)
SELECT axel.id, ntype, ntitle, nmsg, nsev, nread
FROM axel,
(VALUES
  ('restriction_detected', '🚨 Critical Restriction',       'Message deleted in #announcements — Gaming Hub. Campaign auto-paused.',                            'error',   FALSE),
  ('health_warning',       '⚠️ Health Score Warning',       'YouTube Central health dropped to 38/100. High restriction count.',                               'warning', FALSE),
  ('campaign_paused',      '⏸️ Campaign Auto-Paused',       'NFT Drop Notifier paused due to 3+ restrictions detected in 1 hour.',                             'warning', FALSE),
  ('campaign_started',     '🚀 Campaign Started',           'Gaming Summer Promo is now live across 4 channels.',                                              'success', FALSE),
  ('payment_success',      '💳 Payment Successful',         'Pro Plan — $29.99/month renewed. Next billing: next month.',                                      'success', FALSE),
  ('subscription_expiring','⏰ Subscription Expiring',      'Your Pro plan expires in 7 days. Renew now to avoid interruption.',                               'warning', FALSE),
  ('restriction_detected', '⚠️ Rate Limit Hit',             'Discord rate limit encountered in Crypto Pulse — retry scheduled.',                               'warning', TRUE),
  ('campaign_started',     '✅ Milestone: 1000 Joins!',     'Your campaigns have generated 1,204 Discord joins this month. Keep it up!',                       'success', TRUE)
) AS n(ntype, ntitle, nmsg, nsev, nread)
ON CONFLICT DO NOTHING;

-- ── Demo Payments ─────────────────────────────────────────────────
WITH axel AS (SELECT id FROM users WHERE discord_id='123456789012345678'),
     pro   AS (SELECT id FROM subscription_plans WHERE name='pro')
INSERT INTO payments (user_id, plan_id, amount, currency, status, billing_period, paid_at)
SELECT axel.id, pro.id, 29.99, 'USD', 'completed', 'monthly', NOW() - (n||' months')::interval
FROM axel, pro, generate_series(0,5) AS n
ON CONFLICT DO NOTHING;

SELECT 'Seed complete! Tables populated:' AS status;
SELECT 'Users:          ' || COUNT(*) FROM users;
SELECT 'Servers:        ' || COUNT(*) FROM servers;
SELECT 'Channels:       ' || COUNT(*) FROM channels;
SELECT 'Campaigns:      ' || COUNT(*) FROM campaigns;
SELECT 'Tracking Links: ' || COUNT(*) FROM tracking_links;
SELECT 'Analytics rows: ' || COUNT(*) FROM analytics;
SELECT 'Restrictions:   ' || COUNT(*) FROM restriction_logs;
SELECT 'Notifications:  ' || COUNT(*) FROM notifications;
SELECT 'Payments:       ' || COUNT(*) FROM payments;
