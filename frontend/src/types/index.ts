export interface Server {
  id: string; discord_id: string; name: string; icon_url?: string
  health_score: number; health_status: 'excellent'|'warning'|'high_risk'|'critical'
  total_channels: number; active_campaigns: number; is_active: boolean; is_paused: boolean
}
export interface Campaign {
  id: string; name: string; category: string; message: string; status: string
  schedule_type: string; cron_expression?: string; total_sent: number
  total_success: number; total_failed: number; total_clicks: number; total_joins: number
  server_name?: string; created_at: string; next_run_at?: string
}
export interface TrackingLink {
  id: string; slug: string; original_url: string; title?: string
  total_clicks: number; unique_clicks: number; total_joins: number
  conversion_rate: number; is_active: boolean; campaign_name?: string
}
export interface Notification {
  id: string; type: string; title: string; message: string
  severity: string; is_read: boolean; created_at: string; data?: any
}
export interface Plan {
  id: string; name: string; display_name: string
  price_monthly: number; price_yearly: number
  max_servers: number; max_campaigns: number; max_tracking_links: number
  analytics_days: number; features: string[]
}
