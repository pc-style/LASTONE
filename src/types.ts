export interface Identity {
  name: string
  emoji: string
  theme: string
}

export interface Owner {
  name: string
  email: string
  timezone: string
  city: string
  job: string
  company: string
  interests: string[]
}

export interface ModelConfig {
  primary: string
  fallbacks: string[]
  anthropicKey: string
  openaiKey: string
  openrouterKey: string
  googleKey: string
}

export interface TelegramConfig {
  enabled: boolean
  botToken: string
  botName: string
  userId: string
  dmPolicy: "pairing" | "allowlist" | "open"
  groupsEnabled: boolean
  groupPolicy: "disabled" | "allowlist" | "open"
  webhookMode: boolean
  webhookUrl: string
  streamMode: "partial" | "full" | "off"
  customCommands: Array<{ command: string; description: string }>
}

export interface GmailConfig {
  enabled: boolean
  address: string
  gcpProjectId: string
  clientId: string
  clientSecret: string
  triageLabels: string[]
  urgentSenders: string[]
  hookModel: string
}

export interface CalendarConfig {
  enabled: boolean
  prepMinutes: number
}

export interface GitHubConfig {
  enabled: boolean
  token: string
  orgs: string[]
  watchRepos: string[]
}

export interface LinearConfig {
  enabled: boolean
  apiKey: string
  teams: string[]
  defaultTeam: string
}

export interface VercelConfig {
  enabled: boolean
  apiToken: string
  teamId: string
  watchProjects: string[]
}

export interface BrowserConfig {
  enabled: boolean
  headless: boolean
  executablePath: string
  profiles: Record<string, { cdpPort: number; color: string }>
}

export interface SearchConfig {
  braveApiKey: string
  perplexityEnabled: boolean
  perplexityApiKey: string
}

export interface CronJob {
  id: string
  name: string
  enabled: boolean
  category: string
  schedule: { kind: string; cron?: string; tz?: string; everyMs?: number; atMs?: number }
  payload: {
    message: string
    channel: string
    to: string
    sessionTarget: string
  }
  state: { lastStatus: null; lastRunAtMs: null; nextRunAtMs: null }
}

export interface HeartbeatConfig {
  intervalMinutes: number
  activeStart: string
  activeEnd: string
  checks: string[]
}

export interface SecurityConfig {
  gatewayToken: string
  hookToken: string
  gatewayPort: number
  gatewayBind: string
}

export interface DeploymentMode {
  type: "docker" | "systemd" | "manual"
  enableCaddy: boolean
  domain: string
}

export interface SetupConfig {
  identity: Identity
  owner: Owner
  models: ModelConfig
  telegram: TelegramConfig
  gmail: GmailConfig
  calendar: CalendarConfig
  github: GitHubConfig
  linear: LinearConfig
  vercel: VercelConfig
  browser: BrowserConfig
  search: SearchConfig
  heartbeat: HeartbeatConfig
  security: SecurityConfig
  deployment: DeploymentMode
  cronJobs: CronJob[]
  extras: {
    dropbox: { enabled: boolean; token: string }
    notion: { enabled: boolean; token: string }
    slack: { enabled: boolean; botToken: string; appToken: string }
    discord: { enabled: boolean; token: string }
  }
}

export type SetupPhase =
  | "welcome"
  | "system-deps"
  | "install-openclaw"
  | "identity"
  | "models"
  | "telegram"
  | "integrations"
  | "scheduling"
  | "customization"
  | "generate"
  | "deploy"
  | "post-install"
  | "summary"

export interface PresetProfile {
  name: string
  description: string
  config: Partial<SetupConfig>
}
