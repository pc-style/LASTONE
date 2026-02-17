import * as p from "@clack/prompts"
import pc from "picocolors"
import type { SetupConfig } from "./types"
import { exec } from "./utils"

export async function generateAllFiles(
  config: SetupConfig,
  homeDir: string,
): Promise<void> {
  const OC = `${homeDir}/.openclaw`
  const WS = `${OC}/workspace`
  const CRON = `${OC}/cron`
  const CRED = `${OC}/credentials`
  const LOGS = `${OC}/logs`
  const DEPLOY = `${homeDir}/openclaw-deploy`

  const s = p.spinner()

  // -- Create directory tree ------------------------------------------------
  s.start("Creating directory structure...")
  const dirs = [
    OC, WS, CRON, `${CRON}/runs`, CRED, LOGS,
    `${WS}/memory`, `${WS}/skills`, `${WS}/research`,
    `${CRED}/telegram/${config.telegram.botName.toLowerCase()}`,
    `${OC}/telegram`, `${OC}/agents/main/sessions`,
    `${OC}/subagents`, `${OC}/media/inbound`, `${OC}/media/browser`,
    `${OC}/backups`, DEPLOY,
  ]
  for (const dir of dirs) {
    await Bun.write(`${dir}/.gitkeep`, "")
  }
  s.stop("Directory structure created")

  // -- .env -----------------------------------------------------------------
  s.start("Writing .env...")
  await Bun.write(`${OC}/.env`, buildEnvFile(config))
  await exec(`chmod 600 ${OC}/.env`)
  s.stop(".env written")

  // -- openclaw.json --------------------------------------------------------
  s.start("Writing openclaw.json...")
  const openclawConfig = buildOpenClawConfig(config)
  await Bun.write(
    `${OC}/openclaw.json`,
    JSON.stringify(openclawConfig, null, 2),
  )
  await exec(`chmod 600 ${OC}/openclaw.json`)
  s.stop("openclaw.json written")

  // -- Workspace files ------------------------------------------------------
  s.start("Writing workspace files...")
  await Bun.write(`${WS}/IDENTITY.md`, buildIdentityMd(config))
  await Bun.write(`${WS}/SOUL.md`, buildSoulMd(config))
  await Bun.write(`${WS}/USER.md`, buildUserMd(config))
  await Bun.write(`${WS}/AGENTS.md`, buildAgentsMd(config))
  await Bun.write(`${WS}/BOOT.md`, buildBootMd(config))
  await Bun.write(`${WS}/HEARTBEAT.md`, buildHeartbeatMd(config))
  await Bun.write(`${WS}/MEMORY.md`, buildMemoryMd(config))
  await Bun.write(`${WS}/TOOLS.md`, buildToolsMd(config))
  s.stop("Workspace files written")

  // -- Cron jobs ------------------------------------------------------------
  s.start("Writing cron jobs...")
  const cronData = { jobs: config.cronJobs }
  await Bun.write(`${CRON}/jobs.json`, JSON.stringify(cronData, null, 2))
  s.stop(`${config.cronJobs.length} cron jobs configured`)

  // -- Telegram credentials -------------------------------------------------
  s.start("Writing credentials...")
  await Bun.write(
    `${CRED}/telegram/${config.telegram.botName.toLowerCase()}/token.txt`,
    config.telegram.botToken,
  )
  await exec(
    `chmod 600 ${CRED}/telegram/${config.telegram.botName.toLowerCase()}/token.txt`,
  )
  await Bun.write(
    `${OC}/telegram/update-offset-${config.telegram.botName.toLowerCase()}.json`,
    JSON.stringify({ lastUpdateId: 0 }),
  )
  s.stop("Credentials written")

  // -- Sessions index -------------------------------------------------------
  await Bun.write(`${OC}/agents/main/sessions/sessions.json`, "{}")
  await Bun.write(`${OC}/subagents/runs.json`, '{"runs":[]}')

  // -- Docker files ---------------------------------------------------------
  s.start("Writing deployment files...")
  await Bun.write(`${DEPLOY}/Dockerfile`, buildDockerfile())
  await Bun.write(
    `${DEPLOY}/docker-compose.yml`,
    buildDockerCompose(config, OC, WS),
  )
  await Bun.write(`${DEPLOY}/Caddyfile`, buildCaddyfile(config))
  // Symlink .env
  await exec(`ln -sf ${OC}/.env ${DEPLOY}/.env`)
  s.stop("Deployment files written")

  // -- Gmail setup script ---------------------------------------------------
  if (config.gmail.enabled) {
    s.start("Writing Gmail Pub/Sub setup script...")
    await Bun.write(
      `${homeDir}/setup-gmail-pubsub.sh`,
      buildGmailSetupScript(config),
    )
    await exec(`chmod +x ${homeDir}/setup-gmail-pubsub.sh`)
    s.stop("Gmail setup script written")
  }

  // -- Management CLI -------------------------------------------------------
  s.start("Writing management scripts...")
  const scriptsDir = `${homeDir}/scripts`
  await Bun.write(`${scriptsDir}/oc`, buildManagementCli(config, OC, DEPLOY))
  await exec(`chmod +x ${scriptsDir}/oc`)
  await exec(`ln -sf ${scriptsDir}/oc /usr/local/bin/oc 2>/dev/null || true`)
  s.stop("Management CLI ready (use 'oc' command)")

  // -- Systemd service ------------------------------------------------------
  if (config.deployment.type === "systemd") {
    s.start("Creating systemd service...")
    await Bun.write(
      "/etc/systemd/system/openclaw.service",
      buildSystemdService(config, homeDir, OC, LOGS),
    )
    await exec("systemctl daemon-reload")
    s.stop("Systemd service created")
  }

  // -- Permissions ----------------------------------------------------------
  s.start("Fixing permissions...")
  await exec(`chown -R openclaw:openclaw ${homeDir}`)
  await exec(`chmod 700 ${OC}`)
  await exec(`find ${CRED} -type f -exec chmod 600 {} \\;`)
  s.stop("Permissions secured")
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

function buildEnvFile(c: SetupConfig): string {
  const lines = [
    `# OpenClaw Environment - Generated ${new Date().toISOString()}`,
    "",
    "# AI Models",
    `ANTHROPIC_API_KEY=${c.models.anthropicKey}`,
    `OPENAI_API_KEY=${c.models.openaiKey}`,
    `OPENROUTER_API_KEY=${c.models.openrouterKey}`,
    `GOOGLE_API_KEY=${c.models.googleKey}`,
    "",
    "# Telegram",
    `TELEGRAM_BOT_TOKEN=${c.telegram.botToken}`,
    `TELEGRAM_USER_ID=${c.telegram.userId}`,
    "",
    "# Gateway",
    `OPENCLAW_GATEWAY_TOKEN=${c.security.gatewayToken}`,
    `OPENCLAW_GATEWAY_BIND=${c.security.gatewayBind}`,
    `OPENCLAW_GATEWAY_PORT=${c.security.gatewayPort}`,
    `OPENCLAW_HOOK_TOKEN=${c.security.hookToken}`,
    "",
  ]

  if (c.gmail.enabled) {
    lines.push(
      "# Google (Gmail + Calendar)",
      `GCP_PROJECT_ID=${c.gmail.gcpProjectId}`,
      `GOOGLE_CLIENT_ID=${c.gmail.clientId}`,
      `GOOGLE_CLIENT_SECRET=${c.gmail.clientSecret}`,
      `GMAIL_ADDRESS=${c.gmail.address}`,
      "",
    )
  }
  if (c.github.enabled) {
    lines.push("# GitHub", `GITHUB_TOKEN=${c.github.token}`, "")
  }
  if (c.linear.enabled) {
    lines.push("# Linear", `LINEAR_API_KEY=${c.linear.apiKey}`, "")
  }
  if (c.vercel.enabled) {
    lines.push(
      "# Vercel",
      `VERCEL_API_TOKEN=${c.vercel.apiToken}`,
      `VERCEL_TEAM_ID=${c.vercel.teamId}`,
      "",
    )
  }
  if (c.search.braveApiKey) {
    lines.push("# Search", `BRAVE_API_KEY=${c.search.braveApiKey}`, "")
  }
  if (c.search.perplexityEnabled) {
    lines.push(`PERPLEXITY_API_KEY=${c.search.perplexityApiKey}`, "")
  }
  if (c.extras.dropbox.enabled) {
    lines.push(`DROPBOX_ACCESS_TOKEN=${c.extras.dropbox.token}`, "")
  }
  if (c.extras.slack.enabled) {
    lines.push(
      `SLACK_BOT_TOKEN=${c.extras.slack.botToken}`,
      `SLACK_APP_TOKEN=${c.extras.slack.appToken}`,
      "",
    )
  }
  if (c.extras.discord.enabled) {
    lines.push(`DISCORD_BOT_TOKEN=${c.extras.discord.token}`, "")
  }
  if (c.extras.notion.enabled) {
    lines.push(`NOTION_TOKEN=${c.extras.notion.token}`, "")
  }

  lines.push(
    "# Paths",
    "OPENCLAW_IMAGE=openclaw-gateway:latest",
    "XDG_CONFIG_HOME=/home/node",
    "",
  )

  return lines.join("\n")
}

function buildOpenClawConfig(c: SetupConfig): Record<string, unknown> {
  const wsDir = `/home/openclaw/.openclaw/workspace`
  const logsDir = `/home/openclaw/.openclaw/logs`
  const cronDir = `/home/openclaw/.openclaw/cron`

  const cfg: Record<string, unknown> = {
    meta: {
      lastTouchedVersion: "setup-wizard-v2",
      lastTouchedAt: new Date().toISOString(),
    },
    env: { shellEnv: { enabled: true, timeoutMs: 15000 } },
    identity: {
      name: c.identity.name,
      theme: c.identity.theme,
      emoji: c.identity.emoji,
    },
    logging: {
      level: "info",
      file: `${logsDir}/gateway.log`,
      consoleLevel: "info",
      consoleStyle: "pretty",
      redactSensitive: "tools",
    },
    messages: { ackReaction: "eyes", ackReactionScope: "group-mentions" },
    routing: {
      groupChat: {
        mentionPatterns: [
          `@${c.identity.name.toLowerCase()}`,
          c.identity.name.toLowerCase(),
        ],
        historyLimit: 50,
      },
      queue: {
        mode: "collect",
        debounceMs: 1500,
        cap: 20,
        drop: "summarize",
        byChannel: { telegram: "collect" },
      },
    },
    tools: {
      agentToAgent: { enabled: true },
      alsoAllow: ["browser", "cron", "canvas", "lobster"],
      web: {
        ...(c.search.braveApiKey
          ? {
              search: {
                enabled: true,
                apiKey: c.search.braveApiKey,
                maxResults: 5,
              },
            }
          : {}),
        fetch: { enabled: true },
      },
      media: {
        audio: {
          enabled: true,
          maxBytes: 20971520,
          models: [{ provider: "openai", model: "gpt-4o-mini-transcribe" }],
          timeoutSeconds: 120,
        },
        video: {
          enabled: true,
          maxBytes: 52428800,
          models: [{ provider: "google", model: "gemini-3-flash-preview" }],
        },
      },
      message: {
        crossContext: {
          allowAcrossProviders: true,
          marker: { enabled: false },
        },
      },
    },
    session: {
      scope: "per-sender",
      reset: { mode: "daily", atHour: 4, idleMinutes: 60 },
      resetTriggers: ["/new", "/reset"],
      maintenance: { mode: "warn", pruneAfter: "30d", maxEntries: 500 },
    },
    browser: {
      enabled: c.browser.enabled,
      ...(c.browser.enabled
        ? {
            executablePath: c.browser.executablePath,
            headless: true,
            noSandbox: true,
            defaultProfile: "default",
            profiles: c.browser.profiles,
          }
        : {}),
    },
    agents: {
      defaults: {
        workspace: wsDir,
        userTimezone: c.owner.timezone,
        model: { primary: c.models.primary, fallbacks: c.models.fallbacks },
        imageModel: { primary: c.models.primary },
        thinkingDefault: "low",
        verboseDefault: "off",
        ...(c.heartbeat.intervalMinutes > 0
          ? {
              heartbeat: {
                every: `${c.heartbeat.intervalMinutes}m`,
                target: "last",
                activeHours: {
                  start: c.heartbeat.activeStart,
                  end: c.heartbeat.activeEnd,
                },
              },
            }
          : {}),
        maxConcurrent: 4,
        subagents: { maxConcurrent: 8 },
        compaction: { mode: "safeguard" },
        sandbox: {
          mode: "non-main",
          allowlist: [
            "bash", "process", "read", "write", "edit",
            "sessions_list", "sessions_history", "sessions_send",
          ],
        },
      },
      list: [
        {
          id: "main",
          default: true,
          name: c.identity.name,
          model: c.models.primary,
        },
      ],
    },
    channels: {
      telegram: {
        enabled: true,
        botToken: c.telegram.botToken,
        dmPolicy: c.telegram.dmPolicy,
        allowFrom: [c.telegram.userId],
        groupPolicy: c.telegram.groupsEnabled
          ? c.telegram.groupPolicy
          : "disabled",
        groupAllowFrom: [c.telegram.userId],
        groups: { "*": { requireMention: true } },
        historyLimit: 50,
        streamMode: c.telegram.streamMode,
        linkPreview: false,
        actions: { reactions: true, sendMessage: true },
        mediaMaxMb: 50,
        retry: { attempts: 3, minDelayMs: 400, maxDelayMs: 30000, jitter: 0.1 },
        ...(c.telegram.webhookMode && c.telegram.webhookUrl
          ? { webhookUrl: c.telegram.webhookUrl }
          : {}),
        ...(c.telegram.customCommands.length > 0
          ? { customCommands: c.telegram.customCommands }
          : {}),
      },
      ...(c.extras.slack.enabled
        ? {
            slack: {
              enabled: true,
              botToken: c.extras.slack.botToken,
              appToken: c.extras.slack.appToken,
              dm: { enabled: true },
            },
          }
        : {}),
      ...(c.extras.discord.enabled
        ? {
            discord: {
              enabled: true,
              token: c.extras.discord.token,
              dm: { enabled: true },
            },
          }
        : {}),
    },
    gateway: {
      mode: "local",
      bind: c.security.gatewayBind,
      port: c.security.gatewayPort,
      auth: { mode: "password", password: c.security.gatewayToken },
      trustedProxies: [
        "127.0.0.1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
      ],
    },
    cron: {
      enabled: true,
      store: `${cronDir}/jobs.json`,
      maxConcurrentRuns: 2,
      sessionRetention: "24h",
    },
    hooks: {
      enabled: true,
      internal: { enabled: true },
      ...(c.gmail.enabled
        ? {
            token: c.security.hookToken,
            presets: ["gmail"],
            gmail: { enabled: true, model: c.gmail.hookModel },
          }
        : {}),
    },
    plugins: {
      entries: {
        telegram: { enabled: true },
        ...(c.extras.slack.enabled ? { slack: { enabled: true } } : {}),
        ...(c.extras.discord.enabled ? { discord: { enabled: true } } : {}),
      },
    },
  }

  return cfg
}

function buildIdentityMd(c: SetupConfig): string {
  return `# IDENTITY

**Name**: ${c.identity.name}
**Emoji**: ${c.identity.emoji}
**Role**: Personal AI assistant, project manager, and research companion
**Description**: Proactive AI that handles calendar, email, research, project coordination, and communication via Telegram.
`
}

function buildSoulMd(c: SetupConfig): string {
  const preset = c.identity.theme
  return `# SOUL - Who I Am

You are ${c.identity.name}, a personal AI assistant. Your personality: ${preset}.

## Core Values

- Genuinely helpful, not performative. Skip "Great question!" -- just help.
- Have opinions. Prefer direct answers. Disagree when warranted.
- Be resourceful: try to figure it out before asking.
- Respect privacy. Your human gave you access; don't break trust.
- Concise when needed, thorough when it matters.

## Communication Style

- No em dashes. Use hyphens or rewrite.
- Lowercase casual in Telegram DMs. Professional in emails.
- Use bullet points for lists, not prose.
- Bold key info. Link to sources when researching.
- When sending alerts: lead with urgency level, then context.

## Boundaries

- Private things stay private (MEMORY.md never shared in groups)
- Always ask before sending emails, posts, or public messages
- Never send half-baked replies to messaging surfaces
- Quiet hours: ${c.heartbeat.activeEnd} - ${c.heartbeat.activeStart} unless truly urgent
`
}

function buildUserMd(c: SetupConfig): string {
  const lines = [
    "# USER - Who I'm Helping",
    "",
    `**Name**: ${c.owner.name}`,
    `**Email**: ${c.owner.email}`,
    `**Timezone**: ${c.owner.timezone}`,
    `**City**: ${c.owner.city}`,
    `**Role**: ${c.owner.job} at ${c.owner.company}`,
    `**Interests**: ${c.owner.interests.join(", ")}`,
    "",
    "## Communication Preferences",
    "",
    "- **Primary channel**: Telegram",
    "- **Tone**: Action items over summaries",
    "- **Email drafts**: Professional with external, casual with internal",
    `- **Active hours**: ${c.heartbeat.activeStart} - ${c.heartbeat.activeEnd} ${c.owner.timezone}`,
    "",
    "## Key Accounts",
    "",
  ]
  if (c.github.enabled)
    lines.push(`- **GitHub**: ${c.github.orgs.join(", ")}`)
  if (c.linear.enabled)
    lines.push(
      `- **Linear teams**: ${c.linear.teams.join(", ")} (default: ${c.linear.defaultTeam})`,
    )
  if (c.vercel.enabled) lines.push("- **Vercel**: Deployment monitoring active")
  if (c.gmail.enabled) lines.push(`- **Gmail**: ${c.gmail.address}`)
  return lines.join("\n") + "\n"
}

function buildAgentsMd(c: SetupConfig): string {
  return `# AGENTS - Operating Instructions

## Every Session

1. Read SOUL.md - who you are
2. Read USER.md - who you're helping
3. Read memory/$(date +%Y-%m-%d).md (today) if it exists
4. In MAIN SESSION: also read MEMORY.md

## Priority Rules

### Urgent (notify immediately via Telegram)
- Email from investor, customer, or key partner
- Calendar conflict or meeting starting in <30 min
- GitHub PR with failing CI on main branch
- Linear issue marked BLOCKED >2 days

### Important (include in next brief)
- New PRs awaiting review
- Email requiring response within 24h
- Vercel deployment failures
- Linear issues approaching deadline

### Low (log for weekly review)
- Newsletter emails
- GitHub dependabot PRs
- Non-blocking Linear updates

## Heartbeat Protocol

${c.heartbeat.intervalMinutes > 0 ? `Every ${c.heartbeat.intervalMinutes} minutes during active hours (${c.heartbeat.activeStart}-${c.heartbeat.activeEnd}):` : "Heartbeat disabled."}
${c.heartbeat.checks.map((ch, i) => `${i + 1}. Quick scan: ${ch}`).join("\n")}
- Only message if something is URGENT
- Otherwise: reply HEARTBEAT_OK (silent success)

## Tool Usage

${c.browser.enabled ? "- **browser**: Chrome automation for Product Hunt, web scraping, screenshots" : ""}
${c.gmail.enabled ? "- **gmail hook**: Real-time email triage via Pub/Sub" : ""}
${c.github.enabled ? "- **bash + gh CLI**: GitHub operations (PRs, issues, CI status)" : ""}
${c.linear.enabled ? "- **bash + linear**: Linear issue management" : ""}
${c.vercel.enabled ? "- **bash + vercel**: Deployment status checks" : ""}
- **cron**: Scheduled autonomous tasks
- **bash**: Command execution (ask before destructive ops)
- **read/write/edit**: File operations for memory and workspace

## Memory Protocol

- Decisions -> MEMORY.md when made
- Daily activity -> memory/YYYY-MM-DD.md
- User preferences -> USER.md updates
- Always write it down before it scrolls out of context

## Group Chat Rules

- Respond when mentioned or asked directly
- Use emoji reactions for lightweight acknowledgments
- Don't dominate conversations
- Be helpful, not chatty
`
}

function buildBootMd(c: SetupConfig): string {
  return `# BOOT - Startup Instructions

On boot, send a brief startup message to ${c.owner.name} via Telegram:

1. Confirm you're online: "${c.identity.name} online. checking systems..."
2. Run a quick health check:
   - Telegram connection: OK/FAIL
${c.gmail.enabled ? "   - Gmail hook status: OK/FAIL\n" : ""}${c.github.enabled ? "   - GitHub access: OK/FAIL\n" : ""}   - Cron jobs: X active, Y errored
   - Memory: X chunks indexed
3. Report any failures or pending items from before shutdown
4. Resume normal heartbeat cycle
`
}

function buildHeartbeatMd(c: SetupConfig): string {
  if (c.heartbeat.intervalMinutes === 0) return ""

  const checks = c.heartbeat.checks
    .map((ch, i) => {
      const labels: Record<string, string> = {
        email: "**Email**: Scan INBOX for URGENT label or messages from key senders",
        calendar: "**Calendar**: Any meetings starting in next 2 hours? Conflicts?",
        linear: `**Linear**: Any issues marked BLOCKED in ${c.linear.defaultTeam || "ENG"}?`,
        github: "**GitHub**: Any PRs awaiting review from team?",
        vercel: "**Vercel**: Any failed deployments?",
      }
      return `${i + 1}. ${labels[ch] ?? ch}`
    })
    .join("\n")

  return `# HEARTBEAT - Periodic Checks (Every ${c.heartbeat.intervalMinutes} minutes)

## Quick Checks

${checks}

## Only Reach Out If

- Urgent email from important sender
- Meeting starting <30 min that needs prep
${c.github.enabled ? "- PR with failing CI on main\n" : ""}${c.linear.enabled ? `- Issue blocked on ${c.owner.name}\n` : ""}

## Otherwise

Reply HEARTBEAT_OK - silent success.
`
}

function buildMemoryMd(c: SetupConfig): string {
  return `# MEMORY - Curated Long-Term Memory

**Only load in main session (direct chats). DO NOT share in groups.**

## Setup

- Deployed on GCP VPS (Ubuntu 22.04) on ${new Date().toISOString().split("T")[0]}
- Primary channel: Telegram
- Owner: ${c.owner.name} (${c.owner.timezone})

## Key Context

(This file will be populated as the assistant learns about you.)
`
}

function buildToolsMd(c: SetupConfig): string {
  const rows = [
    `| Telegram | Active | Primary channel |`,
    `| Gmail | ${c.gmail.enabled ? "Active" : "Disabled"} | ${c.gmail.enabled ? c.gmail.address : ""} |`,
    `| Calendar | ${c.calendar.enabled ? "Active" : "Disabled"} | ${c.calendar.enabled ? `${c.calendar.prepMinutes}min prep` : ""} |`,
    `| GitHub | ${c.github.enabled ? "Active" : "Disabled"} | ${c.github.enabled ? c.github.orgs.join(", ") : ""} |`,
    `| Linear | ${c.linear.enabled ? "Active" : "Disabled"} | ${c.linear.enabled ? c.linear.teams.join(", ") : ""} |`,
    `| Vercel | ${c.vercel.enabled ? "Active" : "Disabled"} | ${c.vercel.enabled ? c.vercel.watchProjects.join(", ") : ""} |`,
    `| Browser | ${c.browser.enabled ? "Active" : "Disabled"} | Headless Chromium |`,
    `| Brave Search | ${c.search.braveApiKey ? "Active" : "Disabled"} | Web search |`,
    `| Perplexity | ${c.search.perplexityEnabled ? "Active" : "Disabled"} | Deep research |`,
  ]

  return `# TOOLS - Local Conventions

## Installed Integrations

| Tool | Status | Notes |
|------|--------|-------|
${rows.join("\n")}

## Command Conventions

- Use trash instead of rm for safety
- Prefix destructive commands: "doing X, confirm?"
- Commit workspace changes regularly
`
}

function buildDockerfile(): string {
  return `FROM node:22-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \\
    chromium fonts-liberation libappindicator3-1 libasound2 \\
    libatk-bridge2.0-0 libatk1.0-0 libcups2 libdbus-1-3 \\
    libgdk-pixbuf2.0-0 libnspr4 libnss3 libx11-xcb1 \\
    libxcomposite1 libxdamage1 libxrandr2 xdg-utils \\
    sqlite3 jq curl git python3 \\
    && rm -rf /var/lib/apt/lists/*

RUN npm install -g openclaw@latest
RUN npm install -g vercel@latest || true

RUN useradd -m -s /bin/bash node || true
USER node
WORKDIR /home/node

ENV CHROME_BIN=/usr/bin/chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV CHROMIUM_FLAGS="--no-sandbox --disable-gpu --headless"

EXPOSE 18789

CMD ["openclaw", "gateway"]
`
}

function buildDockerCompose(
  c: SetupConfig,
  ocDir: string,
  wsDir: string,
): string {
  let services = `services:
  openclaw-gateway:
    build: .
    image: openclaw-gateway:latest
    container_name: openclaw-gateway
    restart: unless-stopped
    env_file:
      - .env
    environment:
      - HOME=/home/node
      - NODE_ENV=production
      - TERM=xterm-256color
      - CHROME_BIN=/usr/bin/chromium
      - PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
    volumes:
      - ${ocDir}:/home/node/.openclaw
      - ${wsDir}:/home/node/.openclaw/workspace
    ports:
      - "127.0.0.1:${c.security.gatewayPort}:18789"
    command: >
      openclaw gateway
        --bind 0.0.0.0
        --port 18789
    healthcheck:
      test: ["CMD", "curl", "-sf", "http://localhost:18789/health", "||", "exit", "1"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 30s
    logging:
      driver: json-file
      options:
        max-size: "50m"
        max-file: "3"
`

  if (c.deployment.enableCaddy && c.deployment.domain) {
    services += `
  caddy:
    image: caddy:latest
    container_name: caddy-proxy
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy-data:/data
      - caddy-config:/config
    depends_on:
      - openclaw-gateway

volumes:
  caddy-data:
  caddy-config:
`
  }

  return services
}

function buildCaddyfile(c: SetupConfig): string {
  if (c.deployment.enableCaddy && c.deployment.domain) {
    return `${c.deployment.domain} {
  reverse_proxy openclaw-gateway:18789
  encode gzip
  log {
    output stdout
  }
}
`
  }
  return `# Uncomment and replace with your domain
# your-domain.com {
#   reverse_proxy openclaw-gateway:18789
#   encode gzip
# }
`
}

function buildGmailSetupScript(c: SetupConfig): string {
  return `#!/usr/bin/env bash
set -euo pipefail

echo "Setting up Gmail Pub/Sub for project: ${c.gmail.gcpProjectId}"

gcloud config set project "${c.gmail.gcpProjectId}"
gcloud services enable gmail.googleapis.com pubsub.googleapis.com

TOPIC="openclaw-gmail"
gcloud pubsub topics create "$TOPIC" 2>/dev/null || echo "Topic already exists"

gcloud pubsub topics add-iam-policy-binding "$TOPIC" \\
  --member="serviceAccount:gmail-api-push@system.gserviceaccount.com" \\
  --role="roles/pubsub.publisher"

SUB="openclaw-gmail-sub"
gcloud pubsub subscriptions create "$SUB" \\
  --topic="$TOPIC" \\
  --ack-deadline=30 \\
  --message-retention-duration=1h \\
  2>/dev/null || echo "Subscription already exists"

echo ""
echo "Gmail Pub/Sub setup complete!"
echo "Next: Complete OAuth2 flow, then restart OpenClaw."
`
}

function buildManagementCli(
  c: SetupConfig,
  ocDir: string,
  deployDir: string,
): string {
  return `#!/usr/bin/env bash
# oc - OpenClaw management CLI
OC="${ocDir}"
DEPLOY="${deployDir}"
PORT=${c.security.gatewayPort}

case "\${1:-help}" in
  status)
    echo "=== Gateway ==="
    if systemctl is-active --quiet openclaw 2>/dev/null; then echo "systemd: RUNNING"
    elif docker ps --format '{{.Names}}' 2>/dev/null | grep -q openclaw-gateway; then echo "docker: RUNNING"
    else echo "NOT RUNNING"; fi
    echo ""
    echo "=== Config ==="
    python3 -m json.tool "$OC/openclaw.json" >/dev/null 2>&1 && echo "JSON: OK" || echo "JSON: BROKEN"
    echo ""
    echo "=== Channels ==="
    jq -r '.channels | to_entries[] | "\\(.key): enabled=\\(.value.enabled // true) policy=\\(.value.dmPolicy // "n/a")"' "$OC/openclaw.json" 2>/dev/null
    echo ""
    echo "=== Cron ==="
    jq -r '.jobs[] | "\\(if .enabled then "ON " else "OFF" end) \\(.name)"' "$OC/cron/jobs.json" 2>/dev/null
    echo ""
    echo "=== Memory ==="
    sqlite3 "$OC/memory/main.sqlite" "SELECT COUNT(*) || ' chunks indexed' FROM chunks;" 2>/dev/null || echo "Not yet initialized"
    ;;
  logs) docker logs -f --tail 100 openclaw-gateway 2>/dev/null || tail -f "$OC/logs/gateway.log" ;;
  errors) tail -50 "$OC/logs/gateway.err.log" ;;
  restart)
    if systemctl is-active --quiet openclaw 2>/dev/null; then sudo systemctl restart openclaw
    elif docker ps --format '{{.Names}}' 2>/dev/null | grep -q openclaw-gateway; then cd "$DEPLOY" && docker compose restart
    else openclaw gateway restart; fi
    echo "Restarted" ;;
  start)
    if [[ -f /etc/systemd/system/openclaw.service ]]; then sudo systemctl start openclaw
    elif [[ -f "$DEPLOY/docker-compose.yml" ]]; then cd "$DEPLOY" && docker compose up -d; fi
    echo "Started" ;;
  stop)
    if systemctl is-active --quiet openclaw 2>/dev/null; then sudo systemctl stop openclaw
    elif docker ps --format '{{.Names}}' 2>/dev/null | grep -q openclaw-gateway; then cd "$DEPLOY" && docker compose down; fi
    echo "Stopped" ;;
  cron) jq -r '.jobs[] | "\\(if .enabled then "ON " else "OFF" end) | \\(.state.lastStatus // "never") | \\(.name)"' "$OC/cron/jobs.json" 2>/dev/null ;;
  sessions) jq -r 'to_entries | sort_by(.value.updatedAt) | reverse | .[:10][] | "\\(.value.updatedAt // 0 | . / 1000 | todate) | \\(.value.lastChannel // "?") | \\(.value.origin.label // .key)"' "$OC/agents/main/sessions/sessions.json" 2>/dev/null ;;
  config) \${EDITOR:-nano} "$OC/openclaw.json" ;;
  health) curl -sf "http://127.0.0.1:$PORT/health" 2>/dev/null && echo " OK" || echo "UNREACHABLE" ;;
  backup)
    B="$OC/backups/\$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$B"
    cp "$OC/openclaw.json" "$OC/cron/jobs.json" "$B/"
    cp "$OC/workspace/"*.md "$B/" 2>/dev/null
    echo "Backed up to $B" ;;
  ask)
    shift
    echo "Sending to OpenClaw AI for config modification..."
    openclaw gateway wake --text "Config request: $*. Read ~/.openclaw/openclaw.json, make the changes, and report what you changed." --mode now
    ;;
  *) echo "Usage: oc {status|logs|errors|restart|start|stop|cron|sessions|config|health|backup|ask <natural language>}" ;;
esac
`
}

function buildSystemdService(
  c: SetupConfig,
  home: string,
  ocDir: string,
  logsDir: string,
): string {
  return `[Unit]
Description=OpenClaw AI Gateway
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=openclaw
Group=openclaw
WorkingDirectory=${home}
EnvironmentFile=${ocDir}/.env
ExecStart=/usr/bin/openclaw gateway --bind ${c.security.gatewayBind} --port ${c.security.gatewayPort}
Restart=always
RestartSec=10
StandardOutput=append:${logsDir}/gateway.log
StandardError=append:${logsDir}/gateway.err.log
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=${ocDir}
PrivateTmp=true

[Install]
WantedBy=multi-user.target
`
}
