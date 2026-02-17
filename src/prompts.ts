import * as p from "@clack/prompts"
import pc from "picocolors"
import type {
  SetupConfig,
  Identity,
  Owner,
  ModelConfig,
  TelegramConfig,
  GmailConfig,
  CalendarConfig,
  GitHubConfig,
  LinearConfig,
  VercelConfig,
  BrowserConfig,
  SearchConfig,
  HeartbeatConfig,
  SecurityConfig,
  DeploymentMode,
  CronJob,
} from "./types"
import {
  TIMEZONES,
  MODELS,
  PERSONALITY_PRESETS,
  generateToken,
  generateUUID,
  parseTime,
} from "./utils"
import { PRESETS } from "./presets"

// -----------------------------------------------------------------------
// Preset selection
// -----------------------------------------------------------------------
export async function selectPreset(): Promise<string> {
  const preset = await p.select({
    message: "Start with a preset profile or build from scratch?",
    options: PRESETS.map((pr) => ({
      value: pr.name,
      label: pr.name,
      hint: pr.description,
    })),
  })

  if (p.isCancel(preset)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  return preset as string
}

// -----------------------------------------------------------------------
// Identity
// -----------------------------------------------------------------------
export async function promptIdentity(
  defaults?: Partial<Identity>,
): Promise<Identity> {
  p.log.info(pc.bold("Agent Identity"))

  const result = await p.group<{
    name: string | symbol
    emoji: string | symbol
    personality: string | symbol
  }>(
    {
      name: () =>
        p.text({
          message: "Agent name:",
          placeholder: "Javis",
          initialValue: defaults?.name ?? "",
          validate: (v) => (!v ? "Name is required" : undefined),
        }),
      emoji: () =>
        p.text({
          message: "Agent emoji (text like :crab: or a character):",
          placeholder: ":crab:",
          initialValue: defaults?.emoji ?? ":crab:",
        }),
      personality: () =>
        p.select({
          message: "Personality preset:",
          options: PERSONALITY_PRESETS.map((pr) => ({
            value: pr.value,
            label: pr.label,
            hint: pr.hint,
          })),
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  const preset = PERSONALITY_PRESETS.find(
    (pr) => pr.value === result.personality,
  )
  let theme: string = preset?.theme ?? "helpful assistant"
  if (result.personality === "custom") {
    const customTheme = await p.text({
      message: "Describe the personality in one sentence:",
      placeholder: "a witty, no-nonsense AI that speaks in haiku",
    })
    if (p.isCancel(customTheme)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    theme = (customTheme ?? "").trim() || "helpful assistant"
  }

  return {
    name: result.name as string,
    emoji: result.emoji as string,
    theme: theme as string,
  }
}

// -----------------------------------------------------------------------
// Owner
// -----------------------------------------------------------------------
export async function promptOwner(defaults?: Partial<Owner>): Promise<Owner> {
  p.log.info(pc.bold("About You"))

  const tz = await p.select({
    message: "Your timezone:",
    options: [...TIMEZONES, { value: "__custom", label: "Other (type manually)" }],
    initialValue: defaults?.timezone ?? "Europe/Warsaw",
  })
  if (p.isCancel(tz)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }
  let timezone: string = tz as string
  if (tz === "__custom") {
    const customTz = await p.text({
      message: "Timezone (e.g., Asia/Kolkata):",
      placeholder: "America/New_York",
    })
    if (p.isCancel(customTz)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    timezone = (customTz ?? "").trim() || "UTC"
  }

  const result = await p.group(
    {
      name: () =>
        p.text({
          message: "Your name:",
          placeholder: "Adam",
          initialValue: defaults?.name ?? "",
          validate: (v) => (!v ? "Name is required" : undefined),
        }),
      email: () =>
        p.text({
          message: "Your email:",
          placeholder: "you@example.com",
          initialValue: defaults?.email ?? "",
        }),
      city: () =>
        p.text({
          message: "Your city (for weather/local info):",
          placeholder: "Warsaw",
          initialValue: defaults?.city ?? "",
        }),
      job: () =>
        p.text({
          message: "Your role/title:",
          placeholder: "Founder, CTO, Engineer...",
          initialValue: defaults?.job ?? "",
        }),
      company: () =>
        p.text({
          message: "Company/org name:",
          placeholder: "Acme Inc",
          initialValue: defaults?.company ?? "",
        }),
      interests: () =>
        p.text({
          message: "Interests (comma-separated, for content filtering):",
          placeholder: "AI, dev tools, open source, design",
          initialValue: defaults?.interests?.join(", ") ?? "",
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  return {
    name: result.name as string,
    email: result.email as string,
    timezone,
    city: result.city as string,
    job: result.job as string,
    company: result.company as string,
    interests: (result.interests as string)
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean),
  }
}

// -----------------------------------------------------------------------
// Models
// -----------------------------------------------------------------------
export async function promptModels(
  defaults?: Partial<ModelConfig>,
): Promise<ModelConfig> {
  p.log.info(pc.bold("AI Model Providers"))
  p.log.message(
    pc.dim(
      "Select which AI providers you want to configure. You can always add more later.",
    ),
  )

  const providers = await p.multiselect({
    message: "Which AI providers do you want to use?",
    required: false,
    options: [
      {
        value: "anthropic",
        label: "Anthropic (Claude)",
        hint: "Best for reasoning & coding",
      },
      {
        value: "openai",
        label: "OpenAI (GPT)",
        hint: "Fast, good multimodal",
      },
      {
        value: "openrouter",
        label: "OpenRouter",
        hint: "Access to many models, free tier",
      },
      {
        value: "google",
        label: "Google (Gemini)",
        hint: "Good value, fast",
      },
    ],
  })

  if (p.isCancel(providers) || providers.length === 0) {
    p.log.warn("No providers selected. Using placeholder - add API key later.")
    return {
      primary: "anthropic/claude-sonnet-4-5",
      fallbacks: [],
      anthropicKey: "",
      openaiKey: "",
      openrouterKey: "",
      googleKey: "",
    }
  }

  const selected = providers as string[]
  const result: Partial<ModelConfig> = {}

  if (selected.includes("anthropic")) {
    const key = await p.password({
      message: "Anthropic API key:",
      mask: "*",
    })
    result.anthropicKey = p.isCancel(key) ? "" : key
  }

  if (selected.includes("openai")) {
    const key = await p.password({
      message: "OpenAI API key:",
      mask: "*",
    })
    result.openaiKey = p.isCancel(key) ? "" : key
  }

  if (selected.includes("openrouter")) {
    const key = await p.password({
      message: "OpenRouter API key:",
      mask: "*",
    })
    result.openrouterKey = p.isCancel(key) ? "" : key
  }

  if (selected.includes("google")) {
    const key = await p.password({
      message: "Google AI API key:",
      mask: "*",
    })
    result.googleKey = p.isCancel(key) ? "" : key
  }

  const available = MODELS.filter((m) => {
    if (m.value.startsWith("anthropic/") && result.anthropicKey) return true
    if (m.value.startsWith("openai/") && result.openaiKey) return true
    if (m.value.startsWith("openrouter/") && result.openrouterKey) return true
    if (m.value.startsWith("google/") && result.googleKey) return true
    return false
  })

  if (available.length === 0) {
    p.log.warn("No valid API keys. Using placeholder - add key later.")
    return {
      primary: "anthropic/claude-sonnet-4-5",
      fallbacks: [],
      anthropicKey: result.anthropicKey ?? "",
      openaiKey: result.openaiKey ?? "",
      openrouterKey: result.openrouterKey ?? "",
      googleKey: result.googleKey ?? "",
    }
  }

  const primary = await p.select({
    message: "Primary model:",
    options: available,
    initialValue: defaults?.primary,
  })

  if (p.isCancel(primary)) {
    return {
      primary: available[0]?.value ?? "anthropic/claude-sonnet-4-5",
      fallbacks: [],
      anthropicKey: result.anthropicKey ?? "",
      openaiKey: result.openaiKey ?? "",
      openrouterKey: result.openrouterKey ?? "",
      googleKey: result.googleKey ?? "",
    }
  }

  const fallbacks = await p.multiselect({
    message: "Fallback models (if primary fails):",
    required: false,
    options: MODELS.filter((m) => m.value !== primary).map((m) => ({
      value: m.value,
      label: m.label,
      hint: m.hint,
    })),
  })

  return {
    primary: primary as string,
    fallbacks: p.isCancel(fallbacks) ? [] : (fallbacks as string[]),
    anthropicKey: result.anthropicKey ?? "",
    openaiKey: result.openaiKey ?? "",
    openrouterKey: result.openrouterKey ?? "",
    googleKey: result.googleKey ?? "",
  }
}

// -----------------------------------------------------------------------
// Telegram
// -----------------------------------------------------------------------
export async function promptTelegram(
  defaults?: Partial<TelegramConfig>,
): Promise<TelegramConfig> {
  const enableTelegram = await p.confirm({
    message: "Enable Telegram integration?",
    initialValue: defaults?.enabled ?? true,
  })

  if (p.isCancel(enableTelegram) || !enableTelegram) {
    return {
      enabled: false,
      botToken: "",
      botName: "",
      userId: "",
      dmPolicy: "pairing",
      groupsEnabled: false,
      groupPolicy: "disabled",
      webhookMode: false,
      webhookUrl: "",
      streamMode: "partial",
      customCommands: [],
    }
  }

  p.log.info(pc.bold("Telegram Configuration"))
  p.log.message(
    pc.dim(
      "Create a bot via @BotFather on Telegram to get a token.\n" +
        "  Get your user ID by messaging @userinfobot.",
    ),
  )

  const hasToken = await p.confirm({
    message: "Do you have a Telegram bot token?",
    initialValue: true,
  })

  if (p.isCancel(hasToken) || !hasToken) {
    p.log.message(pc.dim("  You can add Telegram later with: oc ask"))
    return {
      enabled: false,
      botToken: "",
      botName: "",
      userId: "",
      dmPolicy: "pairing",
      groupsEnabled: false,
      groupPolicy: "disabled",
      webhookMode: false,
      webhookUrl: "",
      streamMode: "partial",
      customCommands: [],
    }
  }

  const botToken = await p.password({
    message: "Telegram Bot token (from @BotFather):",
    mask: "*",
  })
  if (p.isCancel(botToken)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  const botName = await p.text({
    message: "Bot display name:",
    placeholder: "MyBot",
  })
  if (p.isCancel(botName)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  const userId = await p.text({
    message: "Your Telegram user ID (numeric):",
    placeholder: "123456789",
  })
  if (p.isCancel(userId)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  const dmPolicy = await p.select({
    message: "DM access policy:",
    options: [
      {
        value: "pairing",
        label: "Pairing code",
        hint: "unknown senders get a code, you approve (recommended)",
      },
      {
        value: "allowlist",
        label: "Allowlist",
        hint: "only your user ID can message",
      },
      {
        value: "open",
        label: "Open",
        hint: "anyone can message (burns API credits!)",
      },
    ],
    initialValue: defaults?.dmPolicy ?? "pairing",
  })
  if (p.isCancel(dmPolicy)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  const groupsEnabled = await p.confirm({
    message: "Enable group chat support?",
    initialValue: defaults?.groupsEnabled ?? false,
  })
  if (p.isCancel(groupsEnabled)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  let groupPolicy: TelegramConfig["groupPolicy"] = "disabled"
  if (groupsEnabled) {
    const gp = await p.select({
      message: "Group chat policy:",
      options: [
        {
          value: "allowlist",
          label: "Allowlist",
          hint: "only approved groups",
        },
        {
          value: "open",
          label: "Open",
          hint: "respond in any group when mentioned",
        },
      ],
      initialValue:
        defaults?.groupPolicy && defaults.groupPolicy !== "disabled"
          ? defaults.groupPolicy
          : "allowlist",
    })
    if (p.isCancel(gp)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    groupPolicy = gp as TelegramConfig["groupPolicy"]
  }

  const streamMode = await p.select({
    message: "Response streaming mode:",
    options: [
      {
        value: "partial",
        label: "Partial",
        hint: "stream chunks as they come (natural feel)",
      },
      {
        value: "full",
        label: "Full",
        hint: "send complete response at once",
      },
      {
        value: "off",
        label: "Off",
        hint: "no streaming indicators",
      },
    ],
    initialValue: defaults?.streamMode ?? "partial",
  })
  if (p.isCancel(streamMode)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  const webhookMode = await p.confirm({
    message: "Use webhook mode? (requires public URL; long-polling otherwise)",
    initialValue: defaults?.webhookMode ?? false,
  })
  if (p.isCancel(webhookMode)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  let webhookUrl = ""
  if (webhookMode) {
    const url = await p.text({
      message: "Webhook public URL:",
      placeholder: "https://your-domain.com/telegram-webhook",
    })
    if (p.isCancel(url)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    webhookUrl = (url ?? "").trim()
  }

  const addCommands = await p.confirm({
    message: "Add custom bot commands? (visible in Telegram menu)",
    initialValue: true,
  })
  if (p.isCancel(addCommands)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  let commands = ""
  if (addCommands) {
    const cmd = await p.text({
      message: "Commands (format: cmd1:description, cmd2:description):",
      placeholder: "brief:Get daily briefing, research:Deep research, status:System status",
      initialValue:
        "brief:Get daily briefing, research:Deep research, status:System status, help:Show what I can do",
    })
    if (p.isCancel(cmd)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    commands = (cmd ?? "").trim()
  }

  const customCommands = commands
    ? commands
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) => {
          const [command, ...desc] = c.split(":")
          return {
            command: (command ?? "").trim(),
            description: desc.join(":").trim(),
          }
        })
    : []

  if (!botToken || !botName || !userId) {
    p.log.message(pc.dim("  Telegram not fully configured. You can add it later with: oc ask"))
    return {
      enabled: false,
      botToken: "",
      botName: "",
      userId: "",
      dmPolicy: "pairing",
      groupsEnabled: false,
      groupPolicy: "disabled",
      webhookMode: false,
      webhookUrl: "",
      streamMode: "partial",
      customCommands: [],
    }
  }

  return {
    enabled: true,
    botToken,
    botName,
    userId,
    dmPolicy: dmPolicy as TelegramConfig["dmPolicy"],
    groupsEnabled,
    groupPolicy,
    webhookMode,
    webhookUrl,
    streamMode: streamMode as TelegramConfig["streamMode"],
    customCommands,
  }
}

// -----------------------------------------------------------------------
// Integrations (multi-step drill-down)
// -----------------------------------------------------------------------
export async function promptIntegrations(config: Partial<SetupConfig>): Promise<{
  gmail: GmailConfig
  calendar: CalendarConfig
  github: GitHubConfig
  linear: LinearConfig
  vercel: VercelConfig
  browser: BrowserConfig
  search: SearchConfig
  extras: SetupConfig["extras"]
}> {
  p.log.info(pc.bold("Integrations"))

  const categories = await p.multiselect({
    message: "Which integration categories do you want to set up?",
    required: false,
    options: [
      {
        value: "email",
        label: "Gmail (triage, alerts, drafts)",
        hint: "real-time email monitoring via Pub/Sub",
      },
      {
        value: "calendar",
        label: "Google Calendar",
        hint: "meeting prep, conflict detection",
      },
      {
        value: "github",
        label: "GitHub",
        hint: "PRs, issues, CI status",
      },
      {
        value: "linear",
        label: "Linear",
        hint: "issue tracking, sprint management",
      },
      {
        value: "vercel",
        label: "Vercel",
        hint: "deployment monitoring",
      },
      {
        value: "browser",
        label: "Headless Browser",
        hint: "Product Hunt, web scraping, screenshots",
      },
      {
        value: "brave",
        label: "Brave Search",
        hint: "web search (2000 free/month)",
      },
      {
        value: "perplexity",
        label: "Perplexity",
        hint: "deep AI research",
      },
      {
        value: "slack",
        label: "Slack",
        hint: "workspace messaging",
      },
      {
        value: "discord",
        label: "Discord",
        hint: "server/DM messaging",
      },
      {
        value: "notion",
        label: "Notion",
        hint: "docs and knowledge base",
      },
      {
        value: "dropbox",
        label: "Dropbox",
        hint: "file access",
      },
    ],
    initialValues: getPresetIntegrations(config),
  })

  if (p.isCancel(categories)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  const cats = categories as string[]

  // Gmail
  let gmail: GmailConfig = {
    enabled: false,
    address: "",
    gcpProjectId: "",
    clientId: "",
    clientSecret: "",
    triageLabels: ["URGENT", "TO_RESPOND", "FYI", "NEWSLETTERS"],
    urgentSenders: [],
    hookModel: config.models?.primary ?? "anthropic/claude-sonnet-4-5",
  }
  if (cats.includes("email")) {
    gmail = await promptGmail(config)
  }

  // Calendar
  let calendar: CalendarConfig = { enabled: false, prepMinutes: 0 }
  if (cats.includes("calendar")) {
    const prep = await p.select({
      message: "Meeting prep notification lead time:",
      options: [
        { value: 15, label: "15 minutes before" },
        { value: 30, label: "30 minutes before" },
        { value: 60, label: "1 hour before" },
        { value: 0, label: "No prep notifications" },
      ],
      initialValue: 30,
    })
    calendar = {
      enabled: true,
      prepMinutes: p.isCancel(prep) ? 30 : prep,
    }
  }

  // GitHub
  let github: GitHubConfig = {
    enabled: false,
    token: "",
    orgs: [],
    watchRepos: [],
  }
  if (cats.includes("github")) {
    github = await promptGitHub()
  }

  // Linear
  let linear: LinearConfig = {
    enabled: false,
    apiKey: "",
    teams: [],
    defaultTeam: "",
  }
  if (cats.includes("linear")) {
    linear = await promptLinear()
  }

  // Vercel
  let vercel: VercelConfig = {
    enabled: false,
    apiToken: "",
    teamId: "",
    watchProjects: [],
  }
  if (cats.includes("vercel")) {
    vercel = await promptVercel()
  }

  // Browser
  let browser: BrowserConfig = {
    enabled: false,
    headless: true,
    executablePath: "/usr/bin/chromium-browser",
    profiles: {},
  }
  if (cats.includes("browser")) {
    browser = {
      enabled: true,
      headless: true,
      executablePath: "/usr/bin/chromium-browser",
      profiles: { default: { cdpPort: 9222, color: "#4285F4" } },
    }
  }

  // Search
  let search: SearchConfig = {
    braveApiKey: "",
    perplexityEnabled: false,
    perplexityApiKey: "",
  }
  if (cats.includes("brave")) {
    const key = await p.password({
      message: "Brave Search API key:",
      mask: "*",
    })
    search.braveApiKey = p.isCancel(key) ? "" : key
  }
  if (cats.includes("perplexity")) {
    const key = await p.password({
      message: "Perplexity API key:",
      mask: "*",
    })
    search.perplexityEnabled = true
    search.perplexityApiKey = p.isCancel(key) ? "" : key
  }

  // Extras
  const extras: SetupConfig["extras"] = {
    dropbox: { enabled: false, token: "" },
    notion: { enabled: false, token: "" },
    slack: { enabled: false, botToken: "", appToken: "" },
    discord: { enabled: false, token: "" },
  }

  if (cats.includes("slack")) {
    const slackResult = await p.group(
      {
        botToken: () =>
          p.password({ message: "Slack Bot token (xoxb-...):", mask: "*" }),
        appToken: () =>
          p.password({ message: "Slack App token (xapp-...):", mask: "*" }),
      },
      { onCancel: () => {} },
    )
    extras.slack = {
      enabled: true,
      botToken: slackResult.botToken ?? "",
      appToken: slackResult.appToken ?? "",
    }
  }

  if (cats.includes("discord")) {
    const token = await p.password({
      message: "Discord Bot token:",
      mask: "*",
    })
    extras.discord = {
      enabled: true,
      token: p.isCancel(token) ? "" : token,
    }
  }

  if (cats.includes("notion")) {
    const token = await p.password({
      message: "Notion integration token:",
      mask: "*",
    })
    extras.notion = {
      enabled: true,
      token: p.isCancel(token) ? "" : token,
    }
  }

  if (cats.includes("dropbox")) {
    const token = await p.password({
      message: "Dropbox access token:",
      mask: "*",
    })
    extras.dropbox = {
      enabled: true,
      token: p.isCancel(token) ? "" : token,
    }
  }

  return { gmail, calendar, github, linear, vercel, browser, search, extras }
}

async function promptGmail(config: Partial<SetupConfig>): Promise<GmailConfig> {
  p.log.message(
    pc.dim(
      "Gmail requires a GCP project with Gmail API enabled and OAuth2 credentials.",
    ),
  )

  const result = await p.group<{
    address: string | symbol
    gcpProjectId: string | symbol
    clientId: string | symbol
    clientSecret: string | symbol
    triageStyle: string | symbol
    urgentSenders: string | symbol
  }>(
    {
      address: () =>
        p.text({
          message: "Gmail address to monitor:",
          placeholder: "you@gmail.com",
          initialValue: config.owner?.email ?? "",
        }),
      gcpProjectId: () =>
        p.text({
          message: "GCP Project ID (for Pub/Sub):",
          placeholder: "my-project-123",
        }),
      clientId: () =>
        p.password({ message: "Google OAuth Client ID:", mask: "*" }),
      clientSecret: () =>
        p.password({ message: "Google OAuth Client Secret:", mask: "*" }),
      triageStyle: () =>
        p.select({
          message: "Email triage style:",
          options: [
            {
              value: "standard",
              label: "Standard labels",
              hint: "URGENT, TO_RESPOND, FYI, NEWSLETTERS",
            },
            {
              value: "aggressive",
              label: "Aggressive filtering",
              hint: "adds SPAM_LIKELY, AUTO_ARCHIVE, MEETING_INVITE",
            },
            {
              value: "minimal",
              label: "Minimal",
              hint: "just URGENT and EVERYTHING_ELSE",
            },
            { value: "custom", label: "Custom labels" },
          ],
        }),
      urgentSenders: () =>
        p.text({
          message:
            "VIP sender patterns (comma-separated, for urgent alerts):",
          placeholder: "investor@, boss@, stripe.com",
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  let customLabels = ""
  if (result.triageStyle === "custom") {
    const labels = await p.text({
      message: "Label names (comma-separated):",
      placeholder: "URGENT, RESPOND, READ_LATER, IGNORE",
    })
    if (p.isCancel(labels)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    customLabels = (labels ?? "").trim()
  }

  const labelMap: Record<string, string[]> = {
    standard: ["URGENT", "TO_RESPOND", "FYI", "NEWSLETTERS"],
    aggressive: [
      "URGENT",
      "TO_RESPOND",
      "FYI",
      "NEWSLETTERS",
      "SPAM_LIKELY",
      "AUTO_ARCHIVE",
      "MEETING_INVITE",
    ],
    minimal: ["URGENT", "EVERYTHING_ELSE"],
    custom: customLabels
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean),
  }

  return {
    enabled: true,
    address: result.address,
    gcpProjectId: result.gcpProjectId,
    clientId: result.clientId ?? "",
    clientSecret: result.clientSecret ?? "",
    triageLabels: labelMap[result.triageStyle] ?? labelMap.standard,
    urgentSenders: result.urgentSenders
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean),
    hookModel: config.models?.primary ?? "anthropic/claude-sonnet-4-5",
  }
}

async function promptGitHub(): Promise<GitHubConfig> {
  const result = await p.group(
    {
      token: () =>
        p.password({
          message: "GitHub Personal Access Token:",
          mask: "*",
          validate: (v) => (!v ? "Token is required" : undefined),
        }),
      orgs: () =>
        p.text({
          message: "GitHub orgs/users to monitor (comma-separated):",
          placeholder: "mycompany, my-username",
        }),
      watchRepos: () =>
        p.text({
          message:
            "Specific repos to watch (comma-separated, optional):",
          placeholder: "mycompany/api, mycompany/web",
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  return {
    enabled: true,
    token: result.token,
    orgs: result.orgs
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean),
    watchRepos: result.watchRepos
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean),
  }
}

async function promptLinear(): Promise<LinearConfig> {
  const result = await p.group(
    {
      apiKey: () =>
        p.password({
          message: "Linear API key:",
          mask: "*",
          validate: (v) => (!v ? "API key is required" : undefined),
        }),
      teams: () =>
        p.text({
          message: "Linear team keys (comma-separated):",
          placeholder: "ENG, OPS, MARKETING",
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  const teams = (result.teams as string)
    .split(",")
    .map((s: string) => s.trim())
    .filter(Boolean)

  let defaultTeam = teams[0] ?? "ENG"
  if (teams.length > 1) {
    const selected = await p.select({
      message: "Default team for new issues:",
      options: teams.map((t: string) => ({ value: t, label: t })),
      initialValue: defaultTeam,
    })
    if (p.isCancel(selected)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    defaultTeam = selected
  }

  return {
    enabled: true,
    apiKey: result.apiKey,
    teams,
    defaultTeam,
  }
}

async function promptVercel(): Promise<VercelConfig> {
  const result = await p.group(
    {
      apiToken: () =>
        p.password({ message: "Vercel API token:", mask: "*" }),
      teamId: () =>
        p.text({
          message: "Vercel Team ID (optional):",
          placeholder: "team_...",
        }),
      watchProjects: () =>
        p.text({
          message:
            "Projects to watch (comma-separated, optional):",
          placeholder: "my-app, my-docs",
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  return {
    enabled: true,
    apiToken: result.apiToken ?? "",
    teamId: result.teamId,
    watchProjects: result.watchProjects
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean),
  }
}

function getPresetIntegrations(config: Partial<SetupConfig>): string[] {
  const vals: string[] = []
  if (config.gmail?.enabled) vals.push("email")
  if (config.calendar?.enabled) vals.push("calendar")
  if (config.github?.enabled) vals.push("github")
  if (config.linear?.enabled) vals.push("linear")
  if (config.vercel?.enabled) vals.push("vercel")
  if (config.browser?.enabled) vals.push("browser")
  if (config.search?.perplexityEnabled) vals.push("perplexity")
  return vals
}

// -----------------------------------------------------------------------
// Scheduling & Cron
// -----------------------------------------------------------------------
export async function promptScheduling(
  config: Partial<SetupConfig>,
): Promise<{ heartbeat: HeartbeatConfig; cronJobs: CronJob[] }> {
  p.log.info(pc.bold("Scheduling & Automation"))

  // Heartbeat
  const hb = await p.group(
    {
      intervalMinutes: () =>
        p.select({
          message: "Heartbeat interval (silent background checks):",
          options: [
            { value: 0, label: "Disabled", hint: "no periodic checks" },
            { value: 15, label: "Every 15 min", hint: "aggressive monitoring" },
            { value: 30, label: "Every 30 min", hint: "recommended" },
            { value: 60, label: "Every hour", hint: "light monitoring" },
          ],
          initialValue: config.heartbeat?.intervalMinutes ?? 30,
        }),
      activeStart: () =>
        p.text({
          message: "Active hours start (24h):",
          placeholder: "08:00",
          initialValue: config.heartbeat?.activeStart ?? "08:00",
        }),
      activeEnd: () =>
        p.text({
          message: "Active hours end (24h):",
          placeholder: "23:00",
          initialValue: config.heartbeat?.activeEnd ?? "23:00",
        }),
      checks: () =>
        p.multiselect({
          message: "What should the heartbeat check?",
          required: false,
          options: [
            {
              value: "email",
              label: "Email",
              hint: "urgent inbox scan",
            },
            {
              value: "calendar",
              label: "Calendar",
              hint: "upcoming meetings",
            },
            {
              value: "linear",
              label: "Linear",
              hint: "blocked issues",
            },
            {
              value: "github",
              label: "GitHub",
              hint: "PRs awaiting review",
            },
            {
              value: "vercel",
              label: "Vercel",
              hint: "deployment failures",
            },
          ],
          initialValues: config.heartbeat?.checks ?? [
            "email",
            "calendar",
          ],
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  const heartbeat: HeartbeatConfig = {
    intervalMinutes: hb.intervalMinutes,
    activeStart: hb.activeStart,
    activeEnd: hb.activeEnd,
    checks: hb.checks,
  }

  // Cron jobs
  p.log.info(pc.bold("Scheduled Jobs"))

  const jobSelection = await p.multiselect({
    message: "Select scheduled jobs to enable:",
    required: false,
    options: [
      {
        value: "morning_brief",
        label: "Morning Briefing",
        hint: "daily digest of calendar, email, dev status",
      },
      {
        value: "producthunt",
        label: "Product Hunt Scout",
        hint: "daily top launches filtered for your interests",
      },
      {
        value: "email_triage",
        label: "Email Triage (polling)",
        hint: "check inbox every 5 min, label & alert",
      },
      {
        value: "weekly_review",
        label: "Weekly Project Health",
        hint: "Monday digest of Linear/GitHub/Vercel status",
      },
      {
        value: "eod_summary",
        label: "End of Day Summary",
        hint: "what happened today, what's tomorrow",
      },
      {
        value: "meeting_prep",
        label: "Meeting Prep (auto)",
        hint: "research attendees & agenda before meetings",
      },
      {
        value: "onboarding",
        label: "Onboarding Check-ins",
        hint: "24h, 48h, 3d, 14d assistant check-ins",
      },
      {
        value: "custom",
        label: "Add custom job...",
        hint: "define your own scheduled task",
      },
    ],
    initialValues: ["morning_brief", "onboarding"],
  })

  if (p.isCancel(jobSelection)) {
    return { heartbeat, cronJobs: [] }
  }

  const jobs: CronJob[] = []
  const tz = config.owner?.timezone ?? "UTC"
  const userId = config.telegram?.userId ?? ""

  if (jobSelection.includes("morning_brief")) {
    const time = await p.text({
      message: "Morning brief time (24h):",
      initialValue: "07:00",
    })
    const t = parseTime(p.isCancel(time) ? "07:00" : time)
    jobs.push(
      makeCronJob(
        "Morning Brief",
        "daily-brief",
        { kind: "cron", cron: `${t.minute} ${t.hour} * * *`, tz },
        buildMorningBriefPrompt(config),
        userId,
      ),
    )
  }

  if (jobSelection.includes("producthunt")) {
    const time = await p.text({
      message: "Product Hunt brief time (24h):",
      initialValue: "14:55",
    })
    const t = parseTime(p.isCancel(time) ? "14:55" : time)
    jobs.push(
      makeCronJob(
        "Product Hunt Daily",
        "producthunt",
        { kind: "cron", cron: `${t.minute} ${t.hour} * * *`, tz },
        buildProductHuntPrompt(config),
        userId,
      ),
    )
  }

  if (jobSelection.includes("email_triage")) {
    const interval = await p.select({
      message: "Email check interval:",
      options: [
        { value: 120000, label: "Every 2 min" },
        { value: 300000, label: "Every 5 min" },
        { value: 600000, label: "Every 10 min" },
        { value: 1800000, label: "Every 30 min" },
      ],
      initialValue: 300000,
    })
    jobs.push(
      makeCronJob(
        "Email Triage",
        "email-triage",
        { kind: "every", everyMs: p.isCancel(interval) ? 300000 : interval },
        buildEmailTriagePrompt(config),
        userId,
      ),
    )
  }

  if (jobSelection.includes("weekly_review")) {
    const day = await p.select({
      message: "Weekly review day:",
      options: [
        { value: "1", label: "Monday" },
        { value: "5", label: "Friday" },
        { value: "0", label: "Sunday" },
      ],
      initialValue: "1",
    })
    const time = await p.text({
      message: "Weekly review time (24h):",
      initialValue: "06:00",
    })
    const d = p.isCancel(day) ? "1" : day
    const t = parseTime(p.isCancel(time) ? "06:00" : time)
    jobs.push(
      makeCronJob(
        "Weekly Project Health",
        "weekly-review",
        { kind: "cron", cron: `${t.minute} ${t.hour} * * ${d}`, tz },
        buildWeeklyReviewPrompt(config),
        userId,
      ),
    )
  }

  if (jobSelection.includes("eod_summary")) {
    const time = await p.text({
      message: "End of day summary time (24h):",
      initialValue: "18:00",
    })
    const t = parseTime(p.isCancel(time) ? "18:00" : time)
    jobs.push(
      makeCronJob(
        "End of Day Summary",
        "eod-summary",
        { kind: "cron", cron: `${t.minute} ${t.hour} * * 1-5`, tz },
        `Summarize today's activity for ${config.owner?.name ?? "the user"}:\n\n1. What was accomplished today\n2. Emails that still need response\n3. Tomorrow's calendar preview\n4. Any open action items\n\nKeep it brief and actionable. Send via Telegram.`,
        userId,
      ),
    )
  }

  if (jobSelection.includes("meeting_prep")) {
    jobs.push(
      makeCronJob(
        "Meeting Prep",
        "meeting-prep",
        { kind: "every", everyMs: 900000 },
        `Check calendar for meetings starting in the next 30 minutes. For each:\n1. Who are the attendees? Look up any context from MEMORY.md\n2. Is there an agenda or doc linked?\n3. Any recent emails/threads with these people?\n4. Prepare a 3-bullet summary to send as prep.\n\nOnly alert if there's a meeting coming up. Otherwise stay silent.`,
        userId,
      ),
    )
  }

  if (jobSelection.includes("onboarding")) {
    const now = Date.now()
    const intervals = [
      { name: "24h Check-in", ms: 86400000 },
      { name: "48h Check-in", ms: 172800000 },
      { name: "3-Day Review", ms: 259200000 },
      { name: "2-Week Review", ms: 1209600000 },
    ]
    for (const interval of intervals) {
      jobs.push(
        makeCronJob(
          `Onboarding: ${interval.name}`,
          "onboarding",
          { kind: "at", atMs: now + interval.ms },
          `Onboarding ${interval.name}.\n\nReview:\n1. How many interactions have we had?\n2. What preferences have I learned?\n3. Which integrations are working vs having issues?\n4. What features haven't been tried yet?\n5. Suggest 2-3 new things to try.\n\nBe warm and proactive.`,
          userId,
        ),
      )
    }
  }

  if (jobSelection.includes("custom")) {
    const customJob = await p.group<{
      name: string | symbol
      scheduleType: ("cron" | "every" | "at") | symbol
      cronExpr: string | symbol
      everyMs: number | symbol
      prompt: string | symbol
    }>(
      {
        name: () =>
          p.text({
            message: "Job name:",
            placeholder: "My Custom Job",
          }),
        scheduleType: () =>
          p.select({
            message: "Schedule type:",
            options: [
              { value: "cron", label: "Cron schedule" },
              { value: "every", label: "Recurring interval" },
              { value: "at", label: "One-shot at specific time" },
            ],
          }),
        cronExpr: ({ results }) => {
          if (results.scheduleType === "cron") {
            return p.text({
              message: 'Cron expression (min hour dom mon dow):',
              placeholder: "0 9 * * 1-5",
            })
          }
          return undefined
        },
        everyMs: ({ results }) => {
          if (results.scheduleType === "every") {
            return p.select({
              message: "Interval:",
              options: [
                { value: 60000, label: "1 minute" },
                { value: 300000, label: "5 minutes" },
                { value: 900000, label: "15 minutes" },
                { value: 1800000, label: "30 minutes" },
                { value: 3600000, label: "1 hour" },
              ],
            })
          }
          return undefined
        },
        prompt: () =>
          p.text({
            message: "What should the agent do? (natural language prompt):",
            placeholder:
              "Check X for updates and summarize the top 3 posts",
          }),
      },
      {
        onCancel: () => {},
      },
    )

    if (customJob.name && customJob.prompt) {
      const schedule: CronJob["schedule"] =
        customJob.scheduleType === "cron"
          ? { kind: "cron", cron: (customJob.cronExpr ?? "0 9 * * *") as string, tz }
          : customJob.scheduleType === "every"
            ? {
                kind: "every",
                everyMs: (customJob.everyMs ?? 3600000) as number,
              }
            : { kind: "at", atMs: Date.now() + 3600000 }

      jobs.push(
        makeCronJob(
          customJob.name,
          "custom",
          schedule,
          customJob.prompt,
          userId,
        ),
      )
    }
  }

  return { heartbeat, cronJobs: jobs }
}

function makeCronJob(
  name: string,
  category: string,
  schedule: CronJob["schedule"],
  message: string,
  to: string,
): CronJob {
  return {
    id: generateUUID(),
    name,
    enabled: true,
    category,
    schedule,
    payload: {
      message,
      channel: "telegram",
      to,
      sessionTarget: "isolated",
    },
    state: { lastStatus: null, lastRunAtMs: null, nextRunAtMs: null },
  }
}

function buildMorningBriefPrompt(config: Partial<SetupConfig>): string {
  const parts = [
    `Generate today's morning briefing for ${config.owner?.name ?? "the user"}.`,
    "",
  ]
  if (config.calendar?.enabled)
    parts.push("1. CALENDAR: Today's meetings, prep needed, conflicts")
  if (config.gmail?.enabled)
    parts.push(
      "2. EMAIL: Urgent/important emails since last brief, items needing response",
    )
  if (config.github?.enabled)
    parts.push(
      `3. GITHUB: PRs awaiting review in ${config.github?.orgs?.join(", ") ?? "your orgs"}, CI status`,
    )
  if (config.linear?.enabled)
    parts.push(
      `4. LINEAR: Blockers and approaching deadlines in ${config.linear?.defaultTeam ?? "your team"}`,
    )
  if (config.vercel?.enabled)
    parts.push("5. VERCEL: Deployment status, any failures")
  parts.push(
    `6. WEATHER: Current weather in ${config.owner?.city ?? "your city"}`,
  )
  parts.push("7. KEY REMINDERS: Anything from MEMORY.md relevant to today")
  parts.push(
    "",
    "Format as a clean Telegram message. Bold section headers. Keep it scannable.",
  )
  return parts.join("\n")
}

function buildProductHuntPrompt(config: Partial<SetupConfig>): string {
  const interests = config.owner?.interests?.join(", ") ?? "AI, dev tools"
  return `Use the browser to visit producthunt.com. Scrape today's top launches.

Filter for: ${interests}, and anything ${config.owner?.name ?? "the user"} (${config.owner?.job ?? "founder"} at ${config.owner?.company ?? "their company"}) might find interesting.

Categorize each product:
- FIRE: Game-changing, must-check
- INTERESTING: Worth a look
- SKIP: Not relevant

Format: Name | One-liner | Category | Link

Show top 5 FIRE and top 3 INTERESTING. Ask for emoji feedback to learn preferences over time. Save feedback to memory.`
}

function buildEmailTriagePrompt(config: Partial<SetupConfig>): string {
  const labels = config.gmail?.triageLabels?.join(", ") ?? "URGENT, TO_RESPOND, FYI, NEWSLETTERS"
  const vips = config.gmail?.urgentSenders?.join(", ") ?? ""
  return `Check for new unread emails in INBOX.

Triage each email to a label: ${labels}

${vips ? `VIP senders (always mark URGENT): ${vips}` : ""}

For URGENT emails: Send a Telegram alert with sender, subject, and one-line summary.
For TO_RESPOND: Queue for next brief.
For others: Apply label silently.

Also watch for: payment failure notifications (Stripe, etc), deployment alerts, security warnings.`
}

function buildWeeklyReviewPrompt(config: Partial<SetupConfig>): string {
  const parts = [
    `Weekly project health check for ${config.owner?.name ?? "the user"}.`,
    "",
  ]
  if (config.linear?.enabled) {
    parts.push(
      `LINEAR:\n- Count issues by status for team ${config.linear?.defaultTeam ?? "ENG"}\n- Surface anything BLOCKED >2 days\n- Highlight approaching deadlines`,
    )
  }
  if (config.github?.enabled) {
    parts.push(
      `GITHUB:\n- Stale PRs (open >3 days) in ${config.github?.orgs?.join(", ") ?? "your orgs"}\n- Failing CI on main branches\n- Recent merged PRs summary`,
    )
  }
  if (config.vercel?.enabled) {
    parts.push(
      "VERCEL:\n- Deployment success rate this week\n- Any failed deployments",
    )
  }
  parts.push(
    "",
    "SUMMARY:\n- What shipped this week\n- What's blocked\n- Recommended priorities for this week",
    "",
    "Format as a clean weekly digest for Telegram.",
  )
  return parts.join("\n\n")
}

// -----------------------------------------------------------------------
// Security & Deployment
// -----------------------------------------------------------------------
export async function promptSecurity(): Promise<SecurityConfig> {
  p.log.info(pc.bold("Security & Gateway"))

  const token = generateToken(48)
  const hookToken = generateToken(32)

  const result = await p.group(
    {
      port: () =>
        p.text({
          message: "Gateway port:",
          initialValue: "18789",
          validate: (v) => {
            const n = parseInt(v)
            if (isNaN(n) || n < 1024 || n > 65535)
              return "Port must be 1024-65535"
          },
        }),
      bind: () =>
        p.select({
          message: "Gateway bind address:",
          options: [
            {
              value: "127.0.0.1",
              label: "Localhost only",
              hint: "access via SSH tunnel (most secure)",
            },
            {
              value: "0.0.0.0",
              label: "All interfaces",
              hint: "needed for Docker / reverse proxy",
            },
          ],
          initialValue: "0.0.0.0",
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  p.log.info(`Gateway token: ${pc.dim(token.slice(0, 8))}...${pc.dim("(auto-generated)")}`)

  return {
    gatewayToken: token,
    hookToken,
    gatewayPort: parseInt(result.port),
    gatewayBind: result.bind,
  }
}

export async function promptDeployment(): Promise<DeploymentMode> {
  p.log.info(pc.bold("Deployment"))

  const result = await p.group<{
    type: DeploymentMode["type"] | symbol
    enableCaddy: boolean | symbol
  }>(
    {
      type: () =>
        p.select({
          message: "How should OpenClaw run?",
          options: [
            {
              value: "docker" as const,
              label: "Docker Compose",
              hint: "isolated, easy to manage (recommended)",
            },
            {
              value: "systemd" as const,
              label: "Systemd service",
              hint: "native, no Docker overhead",
            },
            {
              value: "manual" as const,
              label: "Manual / tmux",
              hint: "run openclaw gateway yourself",
            },
          ],
        }),
      enableCaddy: () =>
        p.confirm({
          message: "Set up Caddy reverse proxy? (HTTPS with auto-certs)",
          initialValue: false,
        }),
    },
    {
      onCancel: () => {
        p.cancel("Setup cancelled.")
        process.exit(0)
      },
    },
  )

  let domain = ""
  if (result.enableCaddy) {
    const d = await p.text({
      message: "Public domain (must point to this VPS):",
      placeholder: "openclaw.example.com",
    })
    if (p.isCancel(d)) {
      p.cancel("Setup cancelled.")
      process.exit(0)
    }
    domain = (d ?? "").trim()
  }

  return {
    type: result.type as DeploymentMode["type"],
    enableCaddy: result.enableCaddy,
    domain,
  }
}
