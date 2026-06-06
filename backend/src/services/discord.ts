import axios from 'axios'
import { logger } from '../utils/logger'

const DISCORD_API   = 'https://discord.com/api/v10'
const CLIENT_ID     = process.env.DISCORD_CLIENT_ID     || ''
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || ''
const REDIRECT_URI  = process.env.DISCORD_REDIRECT_URI  || ''

export interface DiscordTokens {
  access_token:  string
  refresh_token: string
  expires_in:    number
  token_type:    string
  scope:         string
}

export interface DiscordUser {
  id:            string
  username:      string
  discriminator: string
  email?:        string
  avatar?:       string
  verified?:     boolean
}

export interface DiscordGuild {
  id:          string
  name:        string
  icon?:       string
  owner:       boolean
  permissions: string
}

// ── Exchange authorization code for tokens ────────
export async function exchangeCode(code: string): Promise<DiscordTokens> {
  try {
    const params = new URLSearchParams({
      client_id:     CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type:    'authorization_code',
      code,
      redirect_uri:  REDIRECT_URI,
    })

    const { data } = await axios.post<DiscordTokens>(
      `${DISCORD_API}/oauth2/token`,
      params.toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    )
    return data
  } catch (err: any) {
    logger.error('Discord token exchange failed', {
      error: err.response?.data || err.message,
    })
    throw new Error('Failed to exchange Discord authorization code')
  }
}

// ── Refresh Discord access token ─────────────────
export async function refreshDiscordToken(
  refreshToken: string
): Promise<DiscordTokens> {
  const params = new URLSearchParams({
    client_id:     CLIENT_ID,
    client_secret: CLIENT_SECRET,
    grant_type:    'refresh_token',
    refresh_token: refreshToken,
  })

  const { data } = await axios.post<DiscordTokens>(
    `${DISCORD_API}/oauth2/token`,
    params.toString(),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  )
  return data
}

// ── Revoke Discord token ──────────────────────────
export async function revokeDiscordToken(token: string): Promise<void> {
  try {
    const params = new URLSearchParams({
      client_id:     CLIENT_ID,
      client_secret: CLIENT_SECRET,
      token,
    })
    await axios.post(`${DISCORD_API}/oauth2/token/revoke`, params.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
  } catch { /* silent — token may already be invalid */ }
}

// ── Fetch Discord user profile ────────────────────
export async function fetchDiscordUser(
  accessToken: string
): Promise<DiscordUser> {
  try {
    const { data } = await axios.get<DiscordUser>(`${DISCORD_API}/users/@me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    return data
  } catch (err: any) {
    logger.error('Fetch Discord user failed', { error: err.message })
    throw new Error('Failed to fetch Discord user profile')
  }
}

// ── Fetch guilds the user can manage ─────────────
export async function fetchUserGuilds(
  accessToken: string
): Promise<DiscordGuild[]> {
  try {
    const { data } = await axios.get<DiscordGuild[]>(
      `${DISCORD_API}/users/@me/guilds`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    )

    // Filter only guilds where user has MANAGE_GUILD permission (bit 0x20)
    return data.filter((guild) => {
      const perms = BigInt(guild.permissions)
      const MANAGE_GUILD = BigInt(0x20)
      const ADMINISTRATOR = BigInt(0x8)
      return guild.owner || (perms & MANAGE_GUILD) !== BigInt(0) || (perms & ADMINISTRATOR) !== BigInt(0)
    })
  } catch (err: any) {
    logger.error('Fetch Discord guilds failed', { error: err.message })
    throw new Error('Failed to fetch Discord guilds')
  }
}

// ── Build Discord avatar URL ──────────────────────
export function getAvatarUrl(userId: string, avatar?: string): string {
  if (!avatar) {
    const defaultIdx = parseInt(userId) % 5
    return `https://cdn.discordapp.com/embed/avatars/${defaultIdx}.png`
  }
  const ext = avatar.startsWith('a_') ? 'gif' : 'png'
  return `https://cdn.discordapp.com/avatars/${userId}/${avatar}.${ext}?size=128`
}

// ── Build guild icon URL ──────────────────────────
export function getGuildIconUrl(guildId: string, icon?: string): string | null {
  if (!icon) return null
  const ext = icon.startsWith('a_') ? 'gif' : 'png'
  return `https://cdn.discordapp.com/icons/${guildId}/${icon}.${ext}?size=128`
}

// ── Build OAuth authorization URL ────────────────
export function getOAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id:     CLIENT_ID,
    redirect_uri:  REDIRECT_URI,
    response_type: 'code',
    scope:         'identify email guilds',
    state,
    prompt:        'consent',
  })
  return `https://discord.com/api/oauth2/authorize?${params}`
}
