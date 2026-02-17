#!/usr/bin/env bash
# ============================================================================
# OpenClaw VPS Setup Script - Interactive Personal AI Assistant Deployment
# Target: Clean Ubuntu 22.04 LTS on GCP
# Features: Telegram, Gmail, Calendar, Linear, GitHub, Vercel, Browser,
#           Cron Jobs, Memory, Research, Product Hunt, Multi-Agent
# ============================================================================

set -euo pipefail

# -- Colors & formatting ----------------------------------------------------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
MAGENTA='\033[0;35m'
BOLD='\033[1m'
DIM='\033[2m'
NC='\033[0m'

# -- Helpers -----------------------------------------------------------------
info()    { echo -e "${CYAN}[INFO]${NC} $*"; }
success() { echo -e "${GREEN}[OK]${NC} $*"; }
warn()    { echo -e "${YELLOW}[WARN]${NC} $*"; }
error()   { echo -e "${RED}[ERROR]${NC} $*"; }
step()    { echo -e "\n${BOLD}${MAGENTA}>>> $*${NC}"; }
divider() { echo -e "${DIM}$(printf '%.0s-' {1..70})${NC}"; }

prompt_value() {
  local var_name="$1" prompt_text="$2" default="${3:-}" secret="${4:-false}"
  if [[ "$secret" == "true" ]]; then
    echo -en "${BLUE}? ${NC}${prompt_text}"
    [[ -n "$default" ]] && echo -en " ${DIM}[hidden default set]${NC}"
    echo -en ": "
    read -rs value
    echo
  else
    echo -en "${BLUE}? ${NC}${prompt_text}"
    [[ -n "$default" ]] && echo -en " ${DIM}[$default]${NC}"
    echo -en ": "
    read -r value
  fi
  value="${value:-$default}"
  eval "$var_name='$value'"
}

prompt_yes_no() {
  local prompt_text="$1" default="${2:-y}"
  echo -en "${BLUE}? ${NC}${prompt_text} ${DIM}[${default}]${NC}: "
  read -r answer
  answer="${answer:-$default}"
  [[ "$answer" =~ ^[Yy] ]]
}

check_root() {
  if [[ $EUID -ne 0 ]]; then
    error "This script must be run as root (sudo)."
    exit 1
  fi
}

# ============================================================================
# BANNER
# ============================================================================
show_banner() {
  clear
  echo -e "${BOLD}${CYAN}"
  cat << 'BANNER'

   ___                    ____ _
  / _ \ _ __   ___ _ __  / ___| | __ ___      __
 | | | | '_ \ / _ \ '_ \| |   | |/ _` \ \ /\ / /
 | |_| | |_) |  __/ | | | |___| | (_| |\ V  V /
  \___/| .__/ \___|_| |_|\____|_|\__,_| \_/\_/
       |_|

  Personal AI Assistant - GCP VPS Setup

BANNER
  echo -e "${NC}"
  echo -e "${DIM}  Lindy-style assistant with Telegram, Gmail, Calendar,"
  echo -e "  Linear, GitHub, Vercel, Browser, Research, Memory & more.${NC}"
  divider
  echo
}

# ============================================================================
# PHASE 1: SYSTEM DEPENDENCIES
# ============================================================================
install_system_deps() {
  step "Phase 1: System Dependencies"

  info "Updating package lists..."
  apt-get update -qq

  info "Installing core packages..."
  apt-get install -y -qq \
    curl wget git jq unzip htop tmux \
    ca-certificates gnupg lsb-release \
    sqlite3 python3 python3-pip \
    chromium-browser chromium-chromedriver \
    fonts-liberation libappindicator3-1 libasound2 \
    libatk-bridge2.0-0 libatk1.0-0 libcups2 libdbus-1-3 \
    libgdk-pixbuf2.0-0 libnspr4 libnss3 libx11-xcb1 \
    libxcomposite1 libxdamage1 libxrandr2 xdg-utils \
    software-properties-common apt-transport-https \
    2>/dev/null

  # Docker
  if ! command -v docker &>/dev/null; then
    info "Installing Docker..."
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
    success "Docker installed"
  else
    success "Docker already installed"
  fi

  # Docker Compose plugin
  if ! docker compose version &>/dev/null; then
    info "Installing Docker Compose plugin..."
    apt-get install -y -qq docker-compose-plugin
    success "Docker Compose plugin installed"
  else
    success "Docker Compose already installed"
  fi

  # Node.js 22 via NodeSource
  if ! command -v node &>/dev/null || [[ "$(node -v 2>/dev/null | cut -d. -f1 | tr -d 'v')" -lt 22 ]]; then
    info "Installing Node.js 22..."
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -y -qq nodejs
    success "Node.js $(node -v) installed"
  else
    success "Node.js $(node -v) already installed"
  fi

  # Bun
  if ! command -v bun &>/dev/null; then
    info "Installing Bun..."
    curl -fsSL https://bun.sh/install | bash
    export PATH="$HOME/.bun/bin:$PATH"
    success "Bun installed"
  else
    success "Bun already installed"
  fi

  # gcloud CLI (for GCP integrations - Gmail Pub/Sub, etc.)
  if ! command -v gcloud &>/dev/null; then
    if prompt_yes_no "Install Google Cloud SDK (needed for Gmail Pub/Sub, Calendar)?"; then
      info "Installing gcloud CLI..."
      echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" \
        > /etc/apt/sources.list.d/google-cloud-sdk.list
      curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg \
        | gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg
      apt-get update -qq && apt-get install -y -qq google-cloud-cli
      success "gcloud CLI installed"
    fi
  else
    success "gcloud CLI already installed"
  fi

  success "Phase 1 complete - all system dependencies installed"
}

# ============================================================================
# PHASE 2: CREATE OPENCLAW USER
# ============================================================================
setup_user() {
  step "Phase 2: OpenClaw System User"

  OPENCLAW_USER="openclaw"
  OPENCLAW_HOME="/home/$OPENCLAW_USER"

  if id "$OPENCLAW_USER" &>/dev/null; then
    success "User '$OPENCLAW_USER' already exists"
  else
    info "Creating system user '$OPENCLAW_USER'..."
    useradd -m -s /bin/bash -G docker "$OPENCLAW_USER"
    success "User '$OPENCLAW_USER' created"
  fi

  # Ensure docker group
  usermod -aG docker "$OPENCLAW_USER" 2>/dev/null || true

  success "Phase 2 complete"
}

# ============================================================================
# PHASE 3: INSTALL OPENCLAW
# ============================================================================
install_openclaw() {
  step "Phase 3: Install OpenClaw"

  info "Installing OpenClaw globally via npm..."
  npm install -g openclaw@latest 2>/dev/null || {
    warn "Global npm install failed, trying with --unsafe-perm..."
    npm install -g --unsafe-perm openclaw@latest
  }

  if command -v openclaw &>/dev/null; then
    success "OpenClaw installed: $(openclaw --version 2>/dev/null || echo 'version unknown')"
  else
    error "OpenClaw installation failed"
    exit 1
  fi

  success "Phase 3 complete"
}

# ============================================================================
# PHASE 4: INTERACTIVE CONFIGURATION
# ============================================================================
collect_config() {
  step "Phase 4: Interactive Configuration"
  echo
  echo -e "${BOLD}Let's configure your personal AI assistant.${NC}"
  echo -e "${DIM}Press Enter to accept defaults shown in brackets.${NC}"
  echo

  # -- Identity --
  divider
  echo -e "${BOLD}  IDENTITY${NC}"
  divider
  prompt_value AGENT_NAME    "Agent name" "Javis"
  prompt_value AGENT_EMOJI   "Agent emoji (text, no unicode)" ":crab:"
  prompt_value AGENT_THEME   "Agent theme/personality" "helpful, direct, resourceful assistant"
  prompt_value OWNER_NAME    "Your name" ""
  prompt_value OWNER_EMAIL   "Your email" ""
  prompt_value OWNER_TZ      "Your timezone" "Europe/Warsaw"
  prompt_value OWNER_CITY    "Your city (for weather/local)" "Warsaw"
  prompt_value OWNER_JOB     "Your role/job title" "Founder"
  prompt_value OWNER_COMPANY "Your company name" ""

  # -- AI Models --
  divider
  echo -e "${BOLD}  AI MODEL PROVIDERS${NC}"
  divider
  prompt_value ANTHROPIC_API_KEY "Anthropic API key" "" true
  prompt_value OPENAI_API_KEY    "OpenAI API key (optional, for fallback)" "" true
  prompt_value OPENROUTER_API_KEY "OpenRouter API key (optional)" "" true

  echo
  echo -e "${BOLD}  Select primary model:${NC}"
  echo "  1) anthropic/claude-sonnet-4-5  (fast, cost-effective)"
  echo "  2) anthropic/claude-opus-4-6    (powerful reasoning)"
  echo "  3) openai/gpt-5.2              (GPT latest)"
  echo "  4) openai/gpt-4o               (GPT multimodal)"
  echo -en "${BLUE}? ${NC}Choose [1]: "
  read -r model_choice
  case "${model_choice:-1}" in
    1) PRIMARY_MODEL="anthropic/claude-sonnet-4-5" ;;
    2) PRIMARY_MODEL="anthropic/claude-opus-4-6" ;;
    3) PRIMARY_MODEL="openai/gpt-5.2" ;;
    4) PRIMARY_MODEL="openai/gpt-4o" ;;
    *) PRIMARY_MODEL="anthropic/claude-sonnet-4-5" ;;
  esac
  success "Primary model: $PRIMARY_MODEL"

  # -- Telegram --
  divider
  echo -e "${BOLD}  TELEGRAM${NC}"
  echo -e "${DIM}  Create a bot via @BotFather on Telegram to get a token.${NC}"
  divider
  prompt_value TELEGRAM_BOT_TOKEN "Telegram Bot token" "" true
  prompt_value TELEGRAM_BOT_NAME  "Telegram Bot display name" "$AGENT_NAME"
  prompt_value TELEGRAM_USER_ID   "Your Telegram user ID (numeric)" ""
  echo -e "${DIM}  Tip: Send a message to @userinfobot on Telegram to get your ID.${NC}"

  TELEGRAM_DM_POLICY="pairing"
  if prompt_yes_no "Use allowlist mode instead of pairing? (more secure)" "n"; then
    TELEGRAM_DM_POLICY="allowlist"
  fi

  TELEGRAM_GROUPS_ENABLED="false"
  if prompt_yes_no "Enable group chat support?" "n"; then
    TELEGRAM_GROUPS_ENABLED="true"
  fi

  # -- Gmail --
  divider
  echo -e "${BOLD}  GMAIL INTEGRATION${NC}"
  divider
  GMAIL_ENABLED="false"
  if prompt_yes_no "Enable Gmail integration (triage, alerts, drafts)?"; then
    GMAIL_ENABLED="true"
    prompt_value GMAIL_ADDRESS     "Gmail address to monitor" "$OWNER_EMAIL"
    prompt_value GCP_PROJECT_ID    "GCP Project ID (for Pub/Sub)" ""

    echo -e "${DIM}  Gmail requires OAuth2 credentials. You'll need a GCP OAuth client.${NC}"
    echo -e "${DIM}  We'll set up Pub/Sub push notifications for real-time email.${NC}"
    prompt_value GOOGLE_CLIENT_ID     "Google OAuth Client ID" "" true
    prompt_value GOOGLE_CLIENT_SECRET "Google OAuth Client Secret" "" true
  fi

  # -- Google Calendar --
  divider
  echo -e "${BOLD}  GOOGLE CALENDAR${NC}"
  divider
  CALENDAR_ENABLED="false"
  if prompt_yes_no "Enable Google Calendar integration?"; then
    CALENDAR_ENABLED="true"
    if [[ -z "${GOOGLE_CLIENT_ID:-}" ]]; then
      prompt_value GOOGLE_CLIENT_ID     "Google OAuth Client ID" "" true
      prompt_value GOOGLE_CLIENT_SECRET "Google OAuth Client Secret" "" true
    fi
  fi

  # -- Dev Tools --
  divider
  echo -e "${BOLD}  DEV & PROJECT TOOLS${NC}"
  divider

  # GitHub
  GITHUB_ENABLED="false"
  if prompt_yes_no "Enable GitHub integration?"; then
    GITHUB_ENABLED="true"
    prompt_value GITHUB_TOKEN "GitHub Personal Access Token" "" true
    prompt_value GITHUB_ORG   "Primary GitHub org/user" ""
  fi

  # Linear
  LINEAR_ENABLED="false"
  if prompt_yes_no "Enable Linear integration?"; then
    LINEAR_ENABLED="true"
    prompt_value LINEAR_API_KEY "Linear API key" "" true
    prompt_value LINEAR_TEAM   "Primary Linear team key (e.g., ENG)" ""
  fi

  # Vercel
  VERCEL_ENABLED="false"
  if prompt_yes_no "Enable Vercel deployment monitoring?"; then
    VERCEL_ENABLED="true"
    prompt_value VERCEL_API_TOKEN "Vercel API token" "" true
    prompt_value VERCEL_TEAM_ID  "Vercel Team ID (optional)" ""
  fi

  # Dropbox
  DROPBOX_ENABLED="false"
  if prompt_yes_no "Enable Dropbox access?" "n"; then
    DROPBOX_ENABLED="true"
    prompt_value DROPBOX_ACCESS_TOKEN "Dropbox access token" "" true
  fi

  # -- Research & Search --
  divider
  echo -e "${BOLD}  RESEARCH & WEB SEARCH${NC}"
  divider
  prompt_value BRAVE_API_KEY "Brave Search API key (free tier: 2000/mo)" "" true
  PERPLEXITY_ENABLED="false"
  if prompt_yes_no "Enable Perplexity for deep research?" "n"; then
    PERPLEXITY_ENABLED="true"
    prompt_value PERPLEXITY_API_KEY "Perplexity API key" "" true
  fi

  # -- Browser --
  divider
  echo -e "${BOLD}  BROWSER AUTOMATION${NC}"
  divider
  BROWSER_ENABLED="true"
  if prompt_yes_no "Enable headless browser (Product Hunt scraping, web tasks)?"; then
    BROWSER_ENABLED="true"
    CHROMIUM_PATH=$(which chromium-browser 2>/dev/null || which chromium 2>/dev/null || echo "/usr/bin/chromium-browser")
  else
    BROWSER_ENABLED="false"
    CHROMIUM_PATH=""
  fi

  # -- Scheduling --
  divider
  echo -e "${BOLD}  SCHEDULING & CRON${NC}"
  divider
  echo -e "${DIM}  Configure automated daily routines.${NC}"

  MORNING_BRIEF_ENABLED="true"
  prompt_value MORNING_BRIEF_TIME "Morning brief time (24h format)" "07:00"

  PRODUCTHUNT_BRIEF_ENABLED="false"
  if prompt_yes_no "Enable daily Product Hunt brief?"; then
    PRODUCTHUNT_BRIEF_ENABLED="true"
    prompt_value PRODUCTHUNT_BRIEF_TIME "Product Hunt brief time" "14:55"
  fi

  EMAIL_TRIAGE_ENABLED="false"
  if [[ "$GMAIL_ENABLED" == "true" ]]; then
    if prompt_yes_no "Enable periodic email triage (every 5 min)?"; then
      EMAIL_TRIAGE_ENABLED="true"
    fi
  fi

  WEEKLY_REVIEW_ENABLED="false"
  if prompt_yes_no "Enable weekly project health check (Mondays)?"; then
    WEEKLY_REVIEW_ENABLED="true"
    prompt_value WEEKLY_REVIEW_TIME "Weekly review time" "06:00"
  fi

  # -- Heartbeat --
  divider
  echo -e "${BOLD}  HEARTBEAT (Periodic Background Checks)${NC}"
  divider
  echo -e "${DIM}  The heartbeat runs silently every N minutes to check for urgent items.${NC}"
  prompt_value HEARTBEAT_INTERVAL "Heartbeat interval (minutes)" "30"
  prompt_value HEARTBEAT_START    "Active hours start" "08:00"
  prompt_value HEARTBEAT_END      "Active hours end" "23:00"

  # -- Security --
  divider
  echo -e "${BOLD}  SECURITY & GATEWAY${NC}"
  divider
  GATEWAY_TOKEN=$(openssl rand -hex 24 2>/dev/null || head -c 48 /dev/urandom | xxd -p | head -c 48)
  HOOK_TOKEN=$(openssl rand -hex 16 2>/dev/null || head -c 32 /dev/urandom | xxd -p | head -c 32)
  CRON_WEBHOOK_TOKEN=$(openssl rand -hex 16 2>/dev/null || head -c 32 /dev/urandom | xxd -p | head -c 32)
  prompt_value GATEWAY_PORT "Gateway port" "18789"

  info "Generated secure gateway token"
  info "Generated secure hook token"

  success "Phase 4 complete - configuration collected"
}

# ============================================================================
# PHASE 5: GENERATE FILES
# ============================================================================
generate_config_files() {
  step "Phase 5: Generating Configuration Files"

  OPENCLAW_DIR="$OPENCLAW_HOME/.openclaw"
  WORKSPACE_DIR="$OPENCLAW_DIR/workspace"
  CRON_DIR="$OPENCLAW_DIR/cron"
  CRED_DIR="$OPENCLAW_DIR/credentials"
  LOG_DIR="$OPENCLAW_DIR/logs"
  MEMORY_DIR="$WORKSPACE_DIR/memory"
  SKILLS_DIR="$WORKSPACE_DIR/skills"

  mkdir -p "$OPENCLAW_DIR" "$WORKSPACE_DIR" "$CRON_DIR" "$CRED_DIR" \
           "$LOG_DIR" "$MEMORY_DIR" "$SKILLS_DIR" \
           "$CRED_DIR/telegram" "$OPENCLAW_DIR/telegram" \
           "$OPENCLAW_DIR/media/inbound" "$OPENCLAW_DIR/media/browser" \
           "$OPENCLAW_DIR/agents/main/sessions" "$OPENCLAW_DIR/subagents"

  # ---------- .env ----------
  info "Writing .env..."
  cat > "$OPENCLAW_DIR/.env" << ENVEOF
# OpenClaw Environment - Generated $(date -u +%Y-%m-%dT%H:%M:%SZ)
# =================================================================

# -- AI Models --
ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY}
OPENAI_API_KEY=${OPENAI_API_KEY:-}
OPENROUTER_API_KEY=${OPENROUTER_API_KEY:-}

# -- Telegram --
TELEGRAM_BOT_TOKEN=${TELEGRAM_BOT_TOKEN}
TELEGRAM_USER_ID=${TELEGRAM_USER_ID}

# -- Gateway --
OPENCLAW_GATEWAY_TOKEN=${GATEWAY_TOKEN}
OPENCLAW_GATEWAY_BIND=0.0.0.0
OPENCLAW_GATEWAY_PORT=${GATEWAY_PORT}
OPENCLAW_HOOK_TOKEN=${HOOK_TOKEN}

# -- Google (Gmail + Calendar) --
GCP_PROJECT_ID=${GCP_PROJECT_ID:-}
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID:-}
GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET:-}
GMAIL_ADDRESS=${GMAIL_ADDRESS:-}

# -- GitHub --
GITHUB_TOKEN=${GITHUB_TOKEN:-}

# -- Linear --
LINEAR_API_KEY=${LINEAR_API_KEY:-}

# -- Vercel --
VERCEL_API_TOKEN=${VERCEL_API_TOKEN:-}
VERCEL_TEAM_ID=${VERCEL_TEAM_ID:-}

# -- Dropbox --
DROPBOX_ACCESS_TOKEN=${DROPBOX_ACCESS_TOKEN:-}

# -- Search & Research --
BRAVE_API_KEY=${BRAVE_API_KEY:-}
PERPLEXITY_API_KEY=${PERPLEXITY_API_KEY:-}

# -- Paths --
OPENCLAW_CONFIG_DIR=${OPENCLAW_DIR}
OPENCLAW_WORKSPACE_DIR=${WORKSPACE_DIR}
OPENCLAW_IMAGE=openclaw-gateway:latest
XDG_CONFIG_HOME=/home/node
ENVEOF
  chmod 600 "$OPENCLAW_DIR/.env"

  # ---------- openclaw.json ----------
  info "Writing openclaw.json..."

  # Build tools section
  local tools_web_search=""
  if [[ -n "${BRAVE_API_KEY:-}" ]]; then
    tools_web_search='"search": { "enabled": true, "apiKey": "'"$BRAVE_API_KEY"'", "maxResults": 5 },'
  fi

  # Build hooks section
  local hooks_section='"hooks": { "enabled": true, "internal": { "enabled": true }'
  if [[ "$GMAIL_ENABLED" == "true" ]]; then
    hooks_section="$hooks_section"', "token": "'"$HOOK_TOKEN"'", "presets": ["gmail"], "gmail": { "enabled": true, "model": "'"$PRIMARY_MODEL"'" }'
  fi
  hooks_section="$hooks_section }"

  cat > "$OPENCLAW_DIR/openclaw.json" << CFGEOF
{
  "meta": {
    "lastTouchedVersion": "setup-script",
    "lastTouchedAt": "$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
  },

  "env": {
    "shellEnv": { "enabled": true, "timeoutMs": 15000 }
  },

  "identity": {
    "name": "${AGENT_NAME}",
    "theme": "${AGENT_THEME}",
    "emoji": "${AGENT_EMOJI}"
  },

  "logging": {
    "level": "info",
    "file": "${LOG_DIR}/gateway.log",
    "consoleLevel": "info",
    "consoleStyle": "pretty",
    "redactSensitive": "tools"
  },

  "messages": {
    "ackReaction": "eyes",
    "ackReactionScope": "group-mentions"
  },

  "routing": {
    "groupChat": {
      "mentionPatterns": ["@${AGENT_NAME,,}", "${AGENT_NAME,,}"],
      "historyLimit": 50
    },
    "queue": {
      "mode": "collect",
      "debounceMs": 1500,
      "cap": 20,
      "drop": "summarize",
      "byChannel": { "telegram": "collect" }
    }
  },

  "tools": {
    "agentToAgent": { "enabled": true },
    "alsoAllow": ["browser", "cron", "canvas", "lobster"],
    "web": {
      ${tools_web_search}
      "fetch": { "enabled": true }
    },
    "media": {
      "audio": {
        "enabled": true,
        "maxBytes": 20971520,
        "models": [{ "provider": "openai", "model": "gpt-4o-mini-transcribe" }],
        "timeoutSeconds": 120
      },
      "video": {
        "enabled": true,
        "maxBytes": 52428800,
        "models": [{ "provider": "google", "model": "gemini-3-flash-preview" }]
      }
    },
    "message": {
      "crossContext": {
        "allowAcrossProviders": true,
        "marker": { "enabled": false }
      }
    }
  },

  "session": {
    "scope": "per-sender",
    "reset": { "mode": "daily", "atHour": 4, "idleMinutes": 60 },
    "resetTriggers": ["/new", "/reset"],
    "maintenance": { "mode": "warn", "pruneAfter": "30d", "maxEntries": 500 }
  },

  "browser": {
    "enabled": ${BROWSER_ENABLED},
    "executablePath": "${CHROMIUM_PATH:-/usr/bin/chromium-browser}",
    "headless": true,
    "noSandbox": true,
    "defaultProfile": "default",
    "profiles": {
      "default": { "cdpPort": 9222, "color": "#4285F4" }
    }
  },

  "agents": {
    "defaults": {
      "workspace": "${WORKSPACE_DIR}",
      "userTimezone": "${OWNER_TZ}",
      "model": {
        "primary": "${PRIMARY_MODEL}",
        "fallbacks": ["anthropic/claude-sonnet-4-5", "openai/gpt-4o"]
      },
      "imageModel": { "primary": "${PRIMARY_MODEL}" },
      "thinkingDefault": "low",
      "verboseDefault": "off",
      "heartbeat": {
        "every": "${HEARTBEAT_INTERVAL}m",
        "target": "last",
        "activeHours": { "start": "${HEARTBEAT_START}", "end": "${HEARTBEAT_END}" }
      },
      "maxConcurrent": 4,
      "subagents": { "maxConcurrent": 8 },
      "compaction": { "mode": "safeguard" },
      "sandbox": {
        "mode": "non-main",
        "allowlist": ["bash", "process", "read", "write", "edit", "sessions_list", "sessions_history", "sessions_send"]
      }
    },
    "list": [
      {
        "id": "main",
        "default": true,
        "name": "${AGENT_NAME}",
        "model": "${PRIMARY_MODEL}"
      }
    ]
  },

  "channels": {
    "telegram": {
      "enabled": true,
      "botToken": "${TELEGRAM_BOT_TOKEN}",
      "dmPolicy": "${TELEGRAM_DM_POLICY}",
      "allowFrom": ["${TELEGRAM_USER_ID}"],
      "groupPolicy": $([ "$TELEGRAM_GROUPS_ENABLED" == "true" ] && echo '"allowlist"' || echo '"disabled"'),
      "groupAllowFrom": ["${TELEGRAM_USER_ID}"],
      "groups": { "*": { "requireMention": true } },
      "historyLimit": 50,
      "streamMode": "partial",
      "linkPreview": false,
      "actions": { "reactions": true, "sendMessage": true },
      "mediaMaxMb": 50,
      "retry": { "attempts": 3, "minDelayMs": 400, "maxDelayMs": 30000, "jitter": 0.1 }
    }
  },

  "gateway": {
    "mode": "local",
    "bind": "0.0.0.0",
    "port": ${GATEWAY_PORT},
    "auth": { "mode": "password", "password": "${GATEWAY_TOKEN}" },
    "trustedProxies": ["127.0.0.1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]
  },

  "cron": {
    "enabled": true,
    "store": "${CRON_DIR}/jobs.json",
    "maxConcurrentRuns": 2,
    "sessionRetention": "24h"
  },

  ${hooks_section},

  "plugins": {
    "entries": {
      "telegram": { "enabled": true }
    }
  }
}
CFGEOF

  # ---------- IDENTITY.md ----------
  info "Writing workspace files..."
  cat > "$WORKSPACE_DIR/IDENTITY.md" << IDEOF
# IDENTITY

**Name**: ${AGENT_NAME}
**Emoji**: ${AGENT_EMOJI}
**Role**: Personal AI assistant, project manager, and research companion
**Description**: Proactive AI that handles calendar, email, research, project coordination, and communication via Telegram.
IDEOF

  # ---------- SOUL.md ----------
  cat > "$WORKSPACE_DIR/SOUL.md" << SOULEOF
# SOUL - Who I Am

You are ${AGENT_NAME}, a personal AI assistant focused on execution and clarity.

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
- Quiet hours: ${HEARTBEAT_END} - ${HEARTBEAT_START} unless truly urgent
SOULEOF

  # ---------- USER.md ----------
  cat > "$WORKSPACE_DIR/USER.md" << USEREOF
# USER - Who I'm Helping

**Name**: ${OWNER_NAME}
**Email**: ${OWNER_EMAIL}
**Timezone**: ${OWNER_TZ}
**City**: ${OWNER_CITY}
**Role**: ${OWNER_JOB} at ${OWNER_COMPANY}

## Communication Preferences

- **Primary channel**: Telegram
- **Tone**: Action items over summaries
- **Email drafts**: Professional with external contacts, casual with internal
- **Active hours**: ${HEARTBEAT_START} - ${HEARTBEAT_END} ${OWNER_TZ}

## Key Accounts

$([ "$GITHUB_ENABLED" == "true" ] && echo "- **GitHub**: ${GITHUB_ORG}" || echo "")
$([ "$LINEAR_ENABLED" == "true" ] && echo "- **Linear team**: ${LINEAR_TEAM}" || echo "")
$([ "$VERCEL_ENABLED" == "true" ] && echo "- **Vercel**: Deployment monitoring active" || echo "")
$([ "$GMAIL_ENABLED" == "true" ] && echo "- **Gmail**: ${GMAIL_ADDRESS}" || echo "")
USEREOF

  # ---------- AGENTS.md ----------
  cat > "$WORKSPACE_DIR/AGENTS.md" << AGENTSEOF
# AGENTS - Operating Instructions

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

Every ${HEARTBEAT_INTERVAL} minutes during active hours (${HEARTBEAT_START}-${HEARTBEAT_END}):
1. Quick scan: urgent emails, calendar (next 2h), Linear blockers
2. Only message if something is URGENT
3. Otherwise: reply HEARTBEAT_OK (silent success)

## Tool Usage

$([ "$BROWSER_ENABLED" == "true" ] && echo "- **browser**: Chrome automation for Product Hunt, web scraping, screenshots" || echo "")
$([ "$GMAIL_ENABLED" == "true" ] && echo "- **gmail hook**: Real-time email triage via Pub/Sub" || echo "")
$([ "$GITHUB_ENABLED" == "true" ] && echo "- **bash + gh CLI**: GitHub operations (PRs, issues, CI status)" || echo "")
$([ "$LINEAR_ENABLED" == "true" ] && echo "- **bash + linear CLI**: Linear issue management" || echo "")
$([ "$VERCEL_ENABLED" == "true" ] && echo "- **bash + vercel CLI**: Deployment status checks" || echo "")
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
AGENTSEOF

  # ---------- BOOT.md ----------
  cat > "$WORKSPACE_DIR/BOOT.md" << BOOTEOF
# BOOT - Startup Instructions

On boot, send a brief startup message to ${OWNER_NAME} via Telegram:

1. Confirm you're online: "${AGENT_NAME} online. checking systems..."
2. Run a quick health check:
   - Telegram connection: OK/FAIL
   $([ "$GMAIL_ENABLED" == "true" ] && echo "- Gmail hook status: OK/FAIL" || echo "")
   $([ "$GITHUB_ENABLED" == "true" ] && echo "- GitHub access: OK/FAIL" || echo "")
   - Cron jobs: X active, Y errored
   - Memory: X chunks indexed
3. Report any failures or pending items from before shutdown
4. Resume normal heartbeat cycle
BOOTEOF

  # ---------- HEARTBEAT.md ----------
  cat > "$WORKSPACE_DIR/HEARTBEAT.md" << HBEOF
# HEARTBEAT - Periodic Checks (Every ${HEARTBEAT_INTERVAL} minutes)

## Quick Checks

$([ "$GMAIL_ENABLED" == "true" ] && echo "1. **Email**: Scan INBOX for URGENT label or messages from key senders" || echo "")
$([ "$CALENDAR_ENABLED" == "true" ] && echo "2. **Calendar**: Any meetings starting in next 2 hours? Conflicts?" || echo "")
$([ "$LINEAR_ENABLED" == "true" ] && echo "3. **Linear**: Any issues marked BLOCKED in ${LINEAR_TEAM:-ENG}?" || echo "")
$([ "$GITHUB_ENABLED" == "true" ] && echo "4. **GitHub**: Any PRs awaiting review from team?" || echo "")

## Only Reach Out If

- Urgent email from important sender
- Meeting starting <30 min that needs prep
$([ "$GITHUB_ENABLED" == "true" ] && echo "- PR with failing CI on main" || echo "")
$([ "$LINEAR_ENABLED" == "true" ] && echo "- Issue blocked on ${OWNER_NAME}" || echo "")

## Otherwise

Reply HEARTBEAT_OK - silent success.
HBEOF

  # ---------- MEMORY.md ----------
  cat > "$WORKSPACE_DIR/MEMORY.md" << MEMEOF
# MEMORY - Curated Long-Term Memory

**Only load in main session (direct chats). DO NOT share in groups.**

## Setup

- Deployed on GCP VPS (Ubuntu 22.04) on $(date +%Y-%m-%d)
- Primary channel: Telegram
- Owner: ${OWNER_NAME} (${OWNER_TZ})

## Key Context

(This file will be populated as the assistant learns about you.)
MEMEOF

  # ---------- TOOLS.md ----------
  cat > "$WORKSPACE_DIR/TOOLS.md" << TOOLSEOF
# TOOLS - Local Conventions

## Installed Integrations

| Tool | Status | Notes |
|------|--------|-------|
| Telegram | Active | Primary communication channel |
$([ "$GMAIL_ENABLED" == "true" ] && echo "| Gmail | Active | ${GMAIL_ADDRESS} - Pub/Sub hook |" || echo "| Gmail | Disabled | |")
$([ "$CALENDAR_ENABLED" == "true" ] && echo "| Calendar | Active | Google Calendar via OAuth |" || echo "| Calendar | Disabled | |")
$([ "$GITHUB_ENABLED" == "true" ] && echo "| GitHub | Active | Org: ${GITHUB_ORG} |" || echo "| GitHub | Disabled | |")
$([ "$LINEAR_ENABLED" == "true" ] && echo "| Linear | Active | Team: ${LINEAR_TEAM} |" || echo "| Linear | Disabled | |")
$([ "$VERCEL_ENABLED" == "true" ] && echo "| Vercel | Active | Deployment monitoring |" || echo "| Vercel | Disabled | |")
$([ "$BROWSER_ENABLED" == "true" ] && echo "| Browser | Active | Headless Chromium |" || echo "| Browser | Disabled | |")
$([ "$PERPLEXITY_ENABLED" == "true" ] && echo "| Perplexity | Active | Deep research |" || echo "")
| Brave Search | $([ -n "${BRAVE_API_KEY:-}" ] && echo "Active" || echo "Disabled") | Web search |
| Cron | Active | Scheduled tasks |
| Memory | Active | SQLite + Gemini embeddings |

## Email Labels to Monitor

- URGENT: Contracts, deadlines, investor/customer emails
- TO_RESPOND: Needs reply from ${OWNER_NAME}
- MEETINGS: Calendar invites
- FYI: Informational, no action needed
- NEWSLETTERS: Bulk/marketing

## Command Conventions

- Use trash instead of rm for safety
- Prefix destructive commands: "doing X, confirm?"
- Commit workspace changes regularly
TOOLSEOF

  # ---------- Telegram credentials ----------
  info "Setting up Telegram credentials..."
  mkdir -p "$CRED_DIR/telegram/${TELEGRAM_BOT_NAME,,}"
  echo "$TELEGRAM_BOT_TOKEN" > "$CRED_DIR/telegram/${TELEGRAM_BOT_NAME,,}/token.txt"
  chmod 600 "$CRED_DIR/telegram/${TELEGRAM_BOT_NAME,,}/token.txt"

  # ---------- Telegram polling offset ----------
  echo '{"lastUpdateId": 0}' > "$OPENCLAW_DIR/telegram/update-offset-${TELEGRAM_BOT_NAME,,}.json"

  # ---------- Sessions index ----------
  echo '{}' > "$OPENCLAW_DIR/agents/main/sessions/sessions.json"

  # ---------- Subagents ----------
  echo '{"runs":[]}' > "$OPENCLAW_DIR/subagents/runs.json"

  success "Configuration files generated"
}

# ============================================================================
# PHASE 6: CRON JOBS
# ============================================================================
generate_cron_jobs() {
  step "Phase 6: Configuring Cron Jobs"

  # Parse times
  local mb_hour="${MORNING_BRIEF_TIME%%:*}"
  local mb_min="${MORNING_BRIEF_TIME##*:}"

  local jobs='{"jobs":['
  local first_job="true"
  local job_id

  add_job() {
    [[ "$first_job" == "true" ]] && first_job="false" || jobs="$jobs,"
    jobs="$jobs$1"
  }

  # -- Morning Brief --
  if [[ "$MORNING_BRIEF_ENABLED" == "true" ]]; then
    job_id=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python3 -c 'import uuid; print(uuid.uuid4())')
    info "Adding Morning Brief cron ($MORNING_BRIEF_TIME ${OWNER_TZ})"
    add_job '{
      "id": "'"$job_id"'",
      "name": "Morning Brief",
      "enabled": true,
      "schedule": { "kind": "cron", "cron": "'"$mb_min $mb_hour"' * * *", "tz": "'"$OWNER_TZ"'" },
      "payload": {
        "message": "Generate today'\''s morning briefing for '"$OWNER_NAME"'. Include:\n\n1. CALENDAR: Today'\''s meetings, prep needed, conflicts\n2. EMAIL: Urgent/important emails since last brief, items needing response\n3. DEV STATUS: '"$([ "$GITHUB_ENABLED" == "true" ] && echo "GitHub PRs awaiting review, CI status. ")"''"$([ "$LINEAR_ENABLED" == "true" ] && echo "Linear blockers and approaching deadlines. ")"''"$([ "$VERCEL_ENABLED" == "true" ] && echo "Vercel deployment status. ")"'\n4. WEATHER: Current weather in '"$OWNER_CITY"'\n5. KEY REMINDERS: Anything from MEMORY.md relevant to today\n\nFormat as a clean Telegram message. Use bold for section headers. Keep it scannable.",
        "channel": "telegram",
        "to": "'"$TELEGRAM_USER_ID"'",
        "sessionTarget": "isolated"
      },
      "state": { "lastStatus": null, "lastRunAtMs": null, "nextRunAtMs": null }
    }'
  fi

  # -- Product Hunt Brief --
  if [[ "$PRODUCTHUNT_BRIEF_ENABLED" == "true" ]]; then
    local ph_hour="${PRODUCTHUNT_BRIEF_TIME%%:*}"
    local ph_min="${PRODUCTHUNT_BRIEF_TIME##*:}"
    job_id=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python3 -c 'import uuid; print(uuid.uuid4())')
    info "Adding Product Hunt Brief cron ($PRODUCTHUNT_BRIEF_TIME)"
    add_job '{
      "id": "'"$job_id"'",
      "name": "Product Hunt Daily Brief",
      "enabled": true,
      "schedule": { "kind": "cron", "cron": "'"$ph_min $ph_hour"' * * *", "tz": "'"$OWNER_TZ"'" },
      "payload": {
        "message": "Use the browser to visit producthunt.com. Scrape today'\''s top launches.\n\nFilter for: AI tools, dev tools, productivity, and anything '"$OWNER_NAME"' might find interesting based on their profile ('"$OWNER_JOB"' at '"$OWNER_COMPANY"').\n\nCategorize each product:\n- FIRE: Game-changing, must-check\n- INTERESTING: Worth a look\n- SKIP: Not relevant\n\nFormat: Name | One-liner | Category | Link\n\nShow top 5 FIRE and top 3 INTERESTING. Ask for emoji feedback (fire/thumbsup/thumbsdown) to learn preferences over time. Save feedback to memory.",
        "channel": "telegram",
        "to": "'"$TELEGRAM_USER_ID"'",
        "sessionTarget": "isolated"
      },
      "state": { "lastStatus": null, "lastRunAtMs": null, "nextRunAtMs": null }
    }'
  fi

  # -- Email Triage --
  if [[ "$EMAIL_TRIAGE_ENABLED" == "true" ]]; then
    job_id=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python3 -c 'import uuid; print(uuid.uuid4())')
    info "Adding Email Triage cron (every 5 min)"
    add_job '{
      "id": "'"$job_id"'",
      "name": "Email Triage",
      "enabled": true,
      "schedule": { "kind": "every", "everyMs": 300000 },
      "payload": {
        "message": "Check for new unread emails in INBOX.\n\nTriage each email to a label:\n- URGENT: Contracts, deadlines, VIP senders, payment failures\n- TO_RESPOND: Needs reply from '"$OWNER_NAME"'\n- FYI: Informational, no action\n- NEWSLETTERS: Bulk/marketing\n\nFor URGENT emails: Send a Telegram alert with sender, subject, and one-line summary.\nFor TO_RESPOND: Queue for next brief.\nFor others: Apply label silently.\n\nAlso watch for: payment failure notifications (Stripe, etc), deployment alerts, security warnings.",
        "channel": "telegram",
        "to": "'"$TELEGRAM_USER_ID"'",
        "sessionTarget": "isolated"
      },
      "state": { "lastStatus": null, "lastRunAtMs": null, "nextRunAtMs": null }
    }'
  fi

  # -- Weekly Project Review --
  if [[ "$WEEKLY_REVIEW_ENABLED" == "true" ]]; then
    local wr_hour="${WEEKLY_REVIEW_TIME%%:*}"
    local wr_min="${WEEKLY_REVIEW_TIME##*:}"
    job_id=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python3 -c 'import uuid; print(uuid.uuid4())')
    info "Adding Weekly Project Review cron (Mondays $WEEKLY_REVIEW_TIME)"
    add_job '{
      "id": "'"$job_id"'",
      "name": "Weekly Project Health",
      "enabled": true,
      "schedule": { "kind": "cron", "cron": "'"$wr_min $wr_hour"' * * 1", "tz": "'"$OWNER_TZ"'" },
      "payload": {
        "message": "Weekly project health check for '"$OWNER_NAME"'.\n\n'"$([ "$LINEAR_ENABLED" == "true" ] && echo "LINEAR:\n- Count issues by status for team ${LINEAR_TEAM}\n- Surface anything BLOCKED >2 days\n- Highlight approaching deadlines\n\n")"''"$([ "$GITHUB_ENABLED" == "true" ] && echo "GITHUB:\n- Stale PRs (open >3 days) in ${GITHUB_ORG}\n- Failing CI on main branches\n- Recent merged PRs summary\n\n")"''"$([ "$VERCEL_ENABLED" == "true" ] && echo "VERCEL:\n- Deployment success rate this week\n- Any failed deployments\n\n")"'SUMMARY:\n- What shipped this week\n- What'\''s blocked\n- Recommended priorities for this week\n\nFormat as a clean weekly digest for Telegram.",
        "channel": "telegram",
        "to": "'"$TELEGRAM_USER_ID"'",
        "sessionTarget": "isolated"
      },
      "state": { "lastStatus": null, "lastRunAtMs": null, "nextRunAtMs": null }
    }'
  fi

  # -- Onboarding timers (one-shot) --
  info "Adding onboarding check-in timers..."
  local now_ms
  now_ms=$(date +%s%3N 2>/dev/null || python3 -c 'import time; print(int(time.time()*1000))')
  local h24_ms=$((now_ms + 86400000))
  local h48_ms=$((now_ms + 172800000))
  local d3_ms=$((now_ms + 259200000))
  local d14_ms=$((now_ms + 1209600000))

  for timer_name in "24h Check-in:$h24_ms" "48h Check-in:$h48_ms" "3-Day Review:$d3_ms" "2-Week Review:$d14_ms"; do
    local tname="${timer_name%%:*}"
    local tms="${timer_name##*:}"
    job_id=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python3 -c 'import uuid; print(uuid.uuid4())')
    add_job '{
      "id": "'"$job_id"'",
      "name": "Onboarding: '"$tname"'",
      "enabled": true,
      "schedule": { "kind": "at", "atMs": '"$tms"' },
      "payload": {
        "message": "Onboarding '"$tname"' for '"$OWNER_NAME"'.\n\nReview:\n1. How many interactions have we had?\n2. What have I learned about preferences?\n3. Which integrations are working well vs having issues?\n4. What features haven'\''t been used yet?\n5. Suggest 2-3 things I could help with that we haven'\''t tried.\n\nBe warm and proactive. This is a check-in, not a status report.",
        "channel": "telegram",
        "to": "'"$TELEGRAM_USER_ID"'",
        "sessionTarget": "main"
      },
      "state": { "lastStatus": null, "lastRunAtMs": null, "nextRunAtMs": null }
    }'
  done

  jobs="$jobs]}"

  echo "$jobs" | python3 -m json.tool > "$CRON_DIR/jobs.json" 2>/dev/null || echo "$jobs" > "$CRON_DIR/jobs.json"
  mkdir -p "$CRON_DIR/runs"

  success "Phase 6 complete - $(echo "$jobs" | python3 -c 'import sys,json; print(len(json.load(sys.stdin)["jobs"]))' 2>/dev/null || echo 'multiple') cron jobs configured"
}

# ============================================================================
# PHASE 7: DOCKER COMPOSE
# ============================================================================
generate_docker_compose() {
  step "Phase 7: Docker Deployment Files"

  local DEPLOY_DIR="$OPENCLAW_HOME/openclaw-deploy"
  mkdir -p "$DEPLOY_DIR"

  # -- Dockerfile --
  info "Writing Dockerfile..."
  cat > "$DEPLOY_DIR/Dockerfile" << 'DKEOF'
FROM node:22-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    fonts-liberation \
    libappindicator3-1 \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libgdk-pixbuf2.0-0 \
    libnspr4 \
    libnss3 \
    libx11-xcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxrandr2 \
    xdg-utils \
    sqlite3 \
    jq \
    curl \
    git \
    python3 \
    && rm -rf /var/lib/apt/lists/*

# Install OpenClaw globally
RUN npm install -g openclaw@latest

# Install useful CLIs
RUN npm install -g vercel@latest || true

# Create non-root user
RUN useradd -m -s /bin/bash node || true
USER node
WORKDIR /home/node

# Chromium flags for headless
ENV CHROME_BIN=/usr/bin/chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV CHROMIUM_FLAGS="--no-sandbox --disable-gpu --headless"

EXPOSE 18789

CMD ["openclaw", "gateway"]
DKEOF

  # -- docker-compose.yml --
  info "Writing docker-compose.yml..."
  cat > "$DEPLOY_DIR/docker-compose.yml" << DCEOF
services:
  openclaw-gateway:
    build: .
    image: openclaw-gateway:latest
    container_name: openclaw-gateway
    restart: unless-stopped
    env_file:
      - ${OPENCLAW_DIR}/.env
    environment:
      - HOME=/home/node
      - NODE_ENV=production
      - TERM=xterm-256color
      - CHROME_BIN=/usr/bin/chromium
      - PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
    volumes:
      - ${OPENCLAW_DIR}:/home/node/.openclaw
      - ${WORKSPACE_DIR}:/home/node/.openclaw/workspace
    ports:
      - "127.0.0.1:${GATEWAY_PORT}:18789"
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

  # Optional: Caddy for HTTPS reverse proxy
  # Uncomment if you have a domain pointing to this VPS
  #
  # caddy:
  #   image: caddy:latest
  #   container_name: caddy-proxy
  #   restart: unless-stopped
  #   ports:
  #     - "80:80"
  #     - "443:443"
  #   volumes:
  #     - ./Caddyfile:/etc/caddy/Caddyfile
  #     - caddy-data:/data
  #     - caddy-config:/config
  #   depends_on:
  #     - openclaw-gateway

# volumes:
#   caddy-data:
#   caddy-config:
DCEOF

  # -- Caddyfile template --
  cat > "$DEPLOY_DIR/Caddyfile" << 'CADDYEOF'
# Uncomment and replace with your domain
# your-domain.com {
#   reverse_proxy openclaw-gateway:18789
#   encode gzip
#   log {
#     output stdout
#   }
# }
CADDYEOF

  # -- Symlink .env --
  ln -sf "$OPENCLAW_DIR/.env" "$DEPLOY_DIR/.env" 2>/dev/null || cp "$OPENCLAW_DIR/.env" "$DEPLOY_DIR/.env"

  success "Phase 7 complete - Docker deployment files ready"
}

# ============================================================================
# PHASE 8: SYSTEMD SERVICE (Alternative to Docker)
# ============================================================================
generate_systemd_service() {
  step "Phase 8: Systemd Service (Alternative)"

  cat > /etc/systemd/system/openclaw.service << SVCEOF
[Unit]
Description=OpenClaw AI Gateway
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${OPENCLAW_USER}
Group=${OPENCLAW_USER}
WorkingDirectory=${OPENCLAW_HOME}
EnvironmentFile=${OPENCLAW_DIR}/.env
ExecStart=$(which openclaw 2>/dev/null || echo '/usr/bin/openclaw') gateway --bind 0.0.0.0 --port ${GATEWAY_PORT}
Restart=always
RestartSec=10
StandardOutput=append:${LOG_DIR}/gateway.log
StandardError=append:${LOG_DIR}/gateway.err.log

# Security hardening
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=${OPENCLAW_DIR}
PrivateTmp=true

[Install]
WantedBy=multi-user.target
SVCEOF

  systemctl daemon-reload
  success "Phase 8 complete - systemd service created (openclaw.service)"
}

# ============================================================================
# PHASE 9: GMAIL PUB/SUB SETUP SCRIPT
# ============================================================================
generate_gmail_setup() {
  if [[ "$GMAIL_ENABLED" != "true" ]]; then
    return
  fi

  step "Phase 9: Gmail Pub/Sub Setup Script"

  cat > "$OPENCLAW_HOME/setup-gmail-pubsub.sh" << 'GMAILEOF'
#!/usr/bin/env bash
# Gmail Pub/Sub Setup for OpenClaw
# Run this after gcloud auth login

set -euo pipefail

source ~/.openclaw/.env

if [[ -z "${GCP_PROJECT_ID:-}" ]]; then
  echo "Error: GCP_PROJECT_ID not set in .env"
  exit 1
fi

echo "Setting up Gmail Pub/Sub for project: $GCP_PROJECT_ID"

# 1. Set project
gcloud config set project "$GCP_PROJECT_ID"

# 2. Enable APIs
echo "Enabling Gmail and Pub/Sub APIs..."
gcloud services enable gmail.googleapis.com pubsub.googleapis.com

# 3. Create Pub/Sub topic
TOPIC="openclaw-gmail"
echo "Creating Pub/Sub topic: $TOPIC"
gcloud pubsub topics create "$TOPIC" 2>/dev/null || echo "Topic already exists"

# 4. Grant Gmail publish permission
echo "Granting Gmail publish permission..."
gcloud pubsub topics add-iam-policy-binding "$TOPIC" \
  --member="serviceAccount:gmail-api-push@system.gserviceaccount.com" \
  --role="roles/pubsub.publisher"

# 5. Create subscription
SUB="openclaw-gmail-sub"
echo "Creating subscription: $SUB"
gcloud pubsub subscriptions create "$SUB" \
  --topic="$TOPIC" \
  --ack-deadline=30 \
  --message-retention-duration=1h \
  2>/dev/null || echo "Subscription already exists"

echo ""
echo "Gmail Pub/Sub setup complete!"
echo ""
echo "Next steps:"
echo "1. Set up OAuth2 credentials in GCP Console"
echo "2. Download the credentials JSON"
echo "3. Run: openclaw configure gmail"
echo "4. The gateway will auto-register the Gmail watch"
GMAILEOF
  chmod +x "$OPENCLAW_HOME/setup-gmail-pubsub.sh"
  success "Gmail setup script created at $OPENCLAW_HOME/setup-gmail-pubsub.sh"
}

# ============================================================================
# PHASE 10: MANAGEMENT SCRIPTS
# ============================================================================
generate_management_scripts() {
  step "Phase 10: Management Scripts"

  local SCRIPTS_DIR="$OPENCLAW_HOME/scripts"
  mkdir -p "$SCRIPTS_DIR"

  # -- oc (shortcut) --
  cat > "$SCRIPTS_DIR/oc" << 'OCEOF'
#!/usr/bin/env bash
# OpenClaw shortcut - run as: oc status, oc logs, oc restart, etc.

OPENCLAW_DIR="$HOME/.openclaw"
DEPLOY_DIR="$HOME/openclaw-deploy"

case "${1:-help}" in
  status)
    echo "=== Gateway ==="
    if systemctl is-active --quiet openclaw 2>/dev/null; then
      echo "systemd: RUNNING"
    elif docker ps --format '{{.Names}}' 2>/dev/null | grep -q openclaw-gateway; then
      echo "docker: RUNNING"
    else
      echo "NOT RUNNING"
    fi
    echo ""
    echo "=== Config ==="
    python3 -m json.tool "$OPENCLAW_DIR/openclaw.json" >/dev/null 2>&1 && echo "JSON: OK" || echo "JSON: BROKEN"
    echo ""
    echo "=== Channels ==="
    jq -r '.channels | to_entries[] | "\(.key): enabled=\(.value.enabled // true) policy=\(.value.dmPolicy // "n/a")"' "$OPENCLAW_DIR/openclaw.json" 2>/dev/null
    echo ""
    echo "=== Cron Jobs ==="
    jq -r '.jobs[] | "\(if .enabled then "ON " else "OFF" end) \(.name)"' "$OPENCLAW_DIR/cron/jobs.json" 2>/dev/null
    echo ""
    echo "=== Memory ==="
    sqlite3 "$OPENCLAW_DIR/memory/main.sqlite" "SELECT COUNT(*) || ' chunks indexed' FROM chunks;" 2>/dev/null || echo "Not yet initialized"
    ;;

  logs)
    if docker ps --format '{{.Names}}' 2>/dev/null | grep -q openclaw-gateway; then
      docker logs -f --tail 100 openclaw-gateway
    else
      tail -f "$OPENCLAW_DIR/logs/gateway.log"
    fi
    ;;

  errors)
    tail -50 "$OPENCLAW_DIR/logs/gateway.err.log"
    ;;

  restart)
    if systemctl is-active --quiet openclaw 2>/dev/null; then
      sudo systemctl restart openclaw
    elif docker ps --format '{{.Names}}' 2>/dev/null | grep -q openclaw-gateway; then
      cd "$DEPLOY_DIR" && docker compose restart
    else
      openclaw gateway restart
    fi
    echo "Restarted"
    ;;

  start)
    if [[ -f /etc/systemd/system/openclaw.service ]]; then
      sudo systemctl start openclaw
    elif [[ -f "$DEPLOY_DIR/docker-compose.yml" ]]; then
      cd "$DEPLOY_DIR" && docker compose up -d
    fi
    echo "Started"
    ;;

  stop)
    if systemctl is-active --quiet openclaw 2>/dev/null; then
      sudo systemctl stop openclaw
    elif docker ps --format '{{.Names}}' 2>/dev/null | grep -q openclaw-gateway; then
      cd "$DEPLOY_DIR" && docker compose down
    fi
    echo "Stopped"
    ;;

  cron)
    jq -r '.jobs[] | "\(if .enabled then "ON " else "OFF" end) | \(.state.lastStatus // "never") | \(.name)"' "$OPENCLAW_DIR/cron/jobs.json" 2>/dev/null
    ;;

  sessions)
    jq -r 'to_entries | sort_by(.value.updatedAt) | reverse | .[:10][] | "\(.value.updatedAt // 0 | . / 1000 | todate) | \(.value.lastChannel // "?") | \(.value.origin.label // .key)"' \
      "$OPENCLAW_DIR/agents/main/sessions/sessions.json" 2>/dev/null
    ;;

  config)
    ${EDITOR:-nano} "$OPENCLAW_DIR/openclaw.json"
    ;;

  health)
    curl -sf "http://127.0.0.1:${OPENCLAW_GATEWAY_PORT:-18789}/health" 2>/dev/null && echo " OK" || echo "UNREACHABLE"
    ;;

  backup)
    BACKUP="$OPENCLAW_DIR/backups/$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$BACKUP"
    cp "$OPENCLAW_DIR/openclaw.json" "$BACKUP/"
    cp "$OPENCLAW_DIR/cron/jobs.json" "$BACKUP/"
    cp -r "$OPENCLAW_DIR/workspace/"*.md "$BACKUP/" 2>/dev/null
    echo "Backed up to $BACKUP"
    ;;

  *)
    echo "Usage: oc {status|logs|errors|restart|start|stop|cron|sessions|config|health|backup}"
    ;;
esac
OCEOF
  chmod +x "$SCRIPTS_DIR/oc"

  # -- Add to PATH --
  if ! grep -q "openclaw/scripts" "$OPENCLAW_HOME/.bashrc" 2>/dev/null; then
    echo 'export PATH="$HOME/scripts:$PATH"' >> "$OPENCLAW_HOME/.bashrc"
  fi

  # Symlink to /usr/local/bin for global access
  ln -sf "$SCRIPTS_DIR/oc" /usr/local/bin/oc 2>/dev/null || true

  success "Phase 10 complete - management scripts ready (use 'oc' command)"
}

# ============================================================================
# PHASE 11: FIX PERMISSIONS
# ============================================================================
fix_permissions() {
  step "Phase 11: Fixing Permissions"

  chown -R "$OPENCLAW_USER:$OPENCLAW_USER" "$OPENCLAW_HOME"
  chmod 700 "$OPENCLAW_DIR"
  chmod 600 "$OPENCLAW_DIR/.env"
  chmod 600 "$OPENCLAW_DIR/openclaw.json"
  find "$CRED_DIR" -type f -exec chmod 600 {} \;

  success "Phase 11 complete - permissions secured"
}

# ============================================================================
# PHASE 12: LAUNCH
# ============================================================================
launch_assistant() {
  step "Phase 12: Launch"
  echo

  echo -e "${BOLD}How would you like to run OpenClaw?${NC}"
  echo "  1) Docker Compose (recommended for production)"
  echo "  2) Systemd service (native, no Docker overhead)"
  echo "  3) Don't start now (manual later)"
  echo -en "${BLUE}? ${NC}Choose [1]: "
  read -r launch_choice

  case "${launch_choice:-1}" in
    1)
      info "Building and starting Docker container..."
      cd "$OPENCLAW_HOME/openclaw-deploy"
      docker compose build
      docker compose up -d
      sleep 5
      if docker ps --format '{{.Names}}' | grep -q openclaw-gateway; then
        success "OpenClaw is running in Docker!"
      else
        warn "Container may still be starting. Check: docker logs openclaw-gateway"
      fi
      ;;
    2)
      info "Starting systemd service..."
      systemctl enable openclaw
      systemctl start openclaw
      sleep 3
      if systemctl is-active --quiet openclaw; then
        success "OpenClaw is running via systemd!"
      else
        warn "Service may have issues. Check: journalctl -u openclaw -f"
      fi
      ;;
    3)
      info "Skipping launch. Start manually with:"
      echo "  Docker:  cd $OPENCLAW_HOME/openclaw-deploy && docker compose up -d"
      echo "  Systemd: sudo systemctl enable --now openclaw"
      echo "  Direct:  su - openclaw -c 'openclaw gateway'"
      ;;
  esac
}

# ============================================================================
# SUMMARY
# ============================================================================
show_summary() {
  echo
  divider
  echo -e "${BOLD}${GREEN}"
  cat << 'DONE'

  Setup Complete!

DONE
  echo -e "${NC}"
  divider
  echo
  echo -e "${BOLD}Configuration Summary${NC}"
  echo
  echo -e "  ${CYAN}Agent${NC}:          ${AGENT_NAME} ${AGENT_EMOJI}"
  echo -e "  ${CYAN}Owner${NC}:          ${OWNER_NAME} (${OWNER_TZ})"
  echo -e "  ${CYAN}Model${NC}:          ${PRIMARY_MODEL}"
  echo -e "  ${CYAN}Telegram${NC}:       ${TELEGRAM_BOT_NAME} (${TELEGRAM_DM_POLICY} mode)"
  echo -e "  ${CYAN}Gateway${NC}:        http://127.0.0.1:${GATEWAY_PORT}"
  echo

  echo -e "${BOLD}Integrations${NC}"
  echo
  echo -e "  Telegram:      ${GREEN}ACTIVE${NC}"
  [[ "$GMAIL_ENABLED" == "true" ]]      && echo -e "  Gmail:         ${GREEN}ACTIVE${NC} ($GMAIL_ADDRESS)" || echo -e "  Gmail:         ${DIM}disabled${NC}"
  [[ "$CALENDAR_ENABLED" == "true" ]]   && echo -e "  Calendar:      ${GREEN}ACTIVE${NC}" || echo -e "  Calendar:      ${DIM}disabled${NC}"
  [[ "$GITHUB_ENABLED" == "true" ]]     && echo -e "  GitHub:        ${GREEN}ACTIVE${NC} ($GITHUB_ORG)" || echo -e "  GitHub:        ${DIM}disabled${NC}"
  [[ "$LINEAR_ENABLED" == "true" ]]     && echo -e "  Linear:        ${GREEN}ACTIVE${NC} ($LINEAR_TEAM)" || echo -e "  Linear:        ${DIM}disabled${NC}"
  [[ "$VERCEL_ENABLED" == "true" ]]     && echo -e "  Vercel:        ${GREEN}ACTIVE${NC}" || echo -e "  Vercel:        ${DIM}disabled${NC}"
  [[ "$BROWSER_ENABLED" == "true" ]]    && echo -e "  Browser:       ${GREEN}ACTIVE${NC}" || echo -e "  Browser:       ${DIM}disabled${NC}"
  [[ -n "${BRAVE_API_KEY:-}" ]]         && echo -e "  Brave Search:  ${GREEN}ACTIVE${NC}" || echo -e "  Brave Search:  ${DIM}disabled${NC}"
  [[ "$PERPLEXITY_ENABLED" == "true" ]] && echo -e "  Perplexity:    ${GREEN}ACTIVE${NC}" || echo -e "  Perplexity:    ${DIM}disabled${NC}"
  echo

  echo -e "${BOLD}Cron Jobs${NC}"
  echo
  [[ "$MORNING_BRIEF_ENABLED" == "true" ]]     && echo -e "  Morning Brief:        ${MORNING_BRIEF_TIME} ${OWNER_TZ}"
  [[ "$PRODUCTHUNT_BRIEF_ENABLED" == "true" ]]  && echo -e "  Product Hunt Brief:   ${PRODUCTHUNT_BRIEF_TIME} ${OWNER_TZ}"
  [[ "$EMAIL_TRIAGE_ENABLED" == "true" ]]       && echo -e "  Email Triage:         every 5 min"
  [[ "$WEEKLY_REVIEW_ENABLED" == "true" ]]      && echo -e "  Weekly Review:        Mondays ${WEEKLY_REVIEW_TIME} ${OWNER_TZ}"
  echo -e "  Onboarding timers:    24h, 48h, 3d, 14d check-ins"
  echo

  echo -e "${BOLD}File Locations${NC}"
  echo
  echo -e "  Config:     ${OPENCLAW_DIR}/openclaw.json"
  echo -e "  Env:        ${OPENCLAW_DIR}/.env"
  echo -e "  Workspace:  ${WORKSPACE_DIR}/"
  echo -e "  Cron:       ${CRON_DIR}/jobs.json"
  echo -e "  Logs:       ${LOG_DIR}/"
  echo -e "  Deploy:     ${OPENCLAW_HOME}/openclaw-deploy/"
  echo

  echo -e "${BOLD}Quick Commands${NC}"
  echo
  echo -e "  ${CYAN}oc status${NC}    - Check everything"
  echo -e "  ${CYAN}oc logs${NC}      - Stream gateway logs"
  echo -e "  ${CYAN}oc errors${NC}    - Recent errors"
  echo -e "  ${CYAN}oc restart${NC}   - Restart gateway"
  echo -e "  ${CYAN}oc cron${NC}      - List cron jobs"
  echo -e "  ${CYAN}oc sessions${NC}  - Recent sessions"
  echo -e "  ${CYAN}oc config${NC}    - Edit config"
  echo -e "  ${CYAN}oc backup${NC}    - Backup config files"
  echo -e "  ${CYAN}oc health${NC}    - Health check"
  echo

  if [[ "$GMAIL_ENABLED" == "true" ]]; then
    echo -e "${YELLOW}Next Steps for Gmail:${NC}"
    echo -e "  1. Run: ${CYAN}su - openclaw -c 'bash ~/setup-gmail-pubsub.sh'${NC}"
    echo -e "  2. Complete OAuth2 flow in GCP Console"
    echo -e "  3. Restart: ${CYAN}oc restart${NC}"
    echo
  fi

  echo -e "${BOLD}Send a message to your Telegram bot to get started!${NC}"
  echo
  divider
}

# ============================================================================
# MAIN
# ============================================================================
main() {
  show_banner
  check_root

  echo -e "${BOLD}This script will:${NC}"
  echo "  1. Install system dependencies (Docker, Node.js, Chromium, etc.)"
  echo "  2. Create an 'openclaw' system user"
  echo "  3. Install OpenClaw globally"
  echo "  4. Walk you through configuring all integrations"
  echo "  5. Generate all config, workspace, and cron files"
  echo "  6. Set up Docker Compose or systemd deployment"
  echo "  7. Launch your AI assistant"
  echo
  if ! prompt_yes_no "Ready to begin?"; then
    echo "Aborted."
    exit 0
  fi

  install_system_deps
  setup_user
  install_openclaw
  collect_config
  generate_config_files
  generate_cron_jobs
  generate_docker_compose
  generate_systemd_service
  generate_gmail_setup
  generate_management_scripts
  fix_permissions
  launch_assistant
  show_summary
}

main "$@"
