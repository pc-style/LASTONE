import * as p from "@clack/prompts"
import pc from "picocolors"
import { exec } from "./utils"
import type { SetupConfig } from "./types"

interface ConfigCategory {
  id: string
  name: string
  description: string
  icon: string
  examples: string[]
}

const CONFIG_CATEGORIES: ConfigCategory[] = [
  {
    id: "identity",
    name: "Agent Identity",
    description: "Name, emoji, personality theme",
    icon: "🤖",
    examples: ["change my bot name to Jarvis", "set emoji to :fox:", "make bot speak in pirate voice"],
  },
  {
    id: "models",
    name: "AI Models",
    description: "Primary model, fallbacks, API keys",
    icon: "🧠",
    examples: ["switch to GPT-4", "add OpenAI as fallback", "use Claude Opus as primary"],
  },
  {
    id: "telegram",
    name: "Telegram",
    description: "Bot settings, DM policy, commands",
    icon: "✈️",
    examples: ["enable group chats", "change DM policy to allowlist", "add custom command /status"],
  },
  {
    id: "integrations",
    name: "Integrations",
    description: "Gmail, Calendar, GitHub, Linear, etc.",
    icon: "🔗",
    examples: ["enable Gmail", "add GitHub integration", "set up Linear with team ENG"],
  },
  {
    id: "scheduling",
    name: "Scheduling",
    description: "Cron jobs, heartbeat, automation",
    icon: "⏰",
    examples: ["add morning brief at 8am", "disable heartbeat", "add weekly review on Fridays"],
  },
  {
    id: "security",
    name: "Security",
    description: "Gateway, tokens, ports",
    icon: "🔐",
    examples: ["change gateway port", "regenerate tokens", "bind to localhost only"],
  },
  {
    id: "workspace",
    name: "Workspace",
    description: "Personality, behavior, memory",
    icon: "📁",
    examples: ["edit personality prompt", "update memory instructions", "change conversation style"],
  },
]

interface QuickAction {
  label: string
  value: string
  hint: string
}

const QUICK_ACTIONS: QuickAction[] = [
  { label: "🔧 Modify specific setting", value: "modify", hint: "Change one particular config value" },
  { label: "📋 Show current config", value: "show", hint: "View entire configuration" },
  { label: "📊 Compare vs Running", value: "compare", hint: "See running state vs config" },
  { label: "➕ Add cron job", value: "add_cron", hint: "Schedule a new automated task" },
  { label: "➖ Remove cron job", value: "remove_cron", hint: "Delete an existing cron job" },
  { label: "🔄 Enable/disable feature", value: "toggle", hint: "Turn something on or off" },
  { label: "📝 Edit workspace files", value: "workspace", hint: "Modify personality, behavior, memory" },
  { label: "🔑 Manage API keys", value: "keys", hint: "Add or update API credentials" },
  { label: "❓ Ask a question", value: "ask", hint: "Get help understanding your config" },
  { label: "↩️ Undo last change", value: "undo", hint: "Revert to previous configuration" },
  { label: "✅ Done", value: "done", hint: "Exit configuration mode" },
]

export async function runNaturalLanguageConfig(
  config: SetupConfig,
  homeDir: string,
): Promise<void> {
  const OC = `${homeDir}/.openclaw`

  console.log()
  p.intro(pc.bgMagenta(pc.black(" Natural Language Config ")))

  const mode = await p.select({
    message: "How would you like to configure OpenClaw?",
    options: [
      { value: "guided", label: "🎯 Guided Menu", hint: "Select from categorized options" },
      { value: "freeform", label: "💬 Natural Language", hint: "Describe what you want in plain English" },
      { value: "interactive", label: "🔀 Mixed Mode", hint: "Guided + natural language (recommended)" },
    ],
  })

  if (p.isCancel(mode)) {
    p.log.success("Natural language config session ended.")
    return
  }

  const modeId = mode as string
  if (modeId === "guided") {
    await runGuidedMode(config, homeDir)
  } else if (modeId === "freeform") {
    await runFreeformMode(config, homeDir)
  } else {
    await runMixedMode(config, homeDir)
  }
}

async function runGuidedMode(config: SetupConfig, homeDir: string): Promise<void> {
  const OC = `${homeDir}/.openclaw`
  let lastBackup = ""

  while (true) {
    const category = await p.select({
      message: `${pc.cyan(config.identity.name)} config ${pc.dim(">")} Select a category to modify:`,
      options: CONFIG_CATEGORIES.map((c) => ({
        value: c.id,
        label: `${c.icon} ${c.name}`,
        hint: c.description,
      })),
    })

    if (p.isCancel(category) || category === "done") break
    const categoryId = category as string

    const cat = CONFIG_CATEGORIES.find((c) => c.id === categoryId)
    if (!cat) continue

    await handleCategory(categoryId, cat, config, OC)
  }

  p.log.success("Guided configuration session ended.")
}

async function handleCategory(
  categoryId: string,
  cat: ConfigCategory,
  config: SetupConfig,
  ocDir: string,
): Promise<void> {
  p.log.info(pc.bold(`\n${cat.icon} ${cat.name}`))

  const examples = cat.examples.map((e) => pc.dim(`  • ${e}`)).join("\n")
  p.log.message(pc.dim(`Example changes:\n${examples}\n`))

  const action = await p.select({
    message: `What would you like to do with ${cat.name}?`,
    options: [
      { value: "nl", label: "💬 Describe in natural language", hint: "Type what you want" },
      { value: "show", label: "👀 View current settings", hint: "See what's configured" },
      ...(categoryId === "scheduling"
        ? [
            { value: "add_cron", label: "➕ Add new cron job", hint: "Schedule a new task" },
            { value: "remove_cron", label: "➖ Remove cron job", hint: "Delete existing job" },
          ]
        : []),
      ...(categoryId === "integrations"
        ? [
            { value: "enable", label: "✅ Enable integration", hint: "Turn on a service" },
            { value: "disable", label: "❌ Disable integration", hint: "Turn off a service" },
          ]
        : []),
      { value: "back", label: "← Back to categories", hint: "Return to main menu" },
    ],
  })

  if (p.isCancel(action) || action === "back") return
  const actionId = action as string

  if (actionId === "show") {
    await showCategoryConfig(categoryId, ocDir)
    return
  }

  if (actionId === "add_cron") {
    await addCronJob(ocDir)
    return
  }

  if (actionId === "remove_cron") {
    await removeCronJob(ocDir)
    return
  }

  if (actionId === "enable" || actionId === "disable") {
    await toggleIntegration(ocDir, actionId === "enable")
    return
  }

  const input = await p.text({
    message: `${pc.cyan(config.identity.name)} config ${pc.dim(`(${cat.name})`)}>`,
    placeholder: cat.examples[0],
  })

  if (p.isCancel(input) || !input.trim()) return

  await processConfigChange(input, ocDir)
}

async function showCategoryConfig(categoryId: string, ocDir: string): Promise<void> {
  const jqPaths: Record<string, string> = {
    identity: ".identity",
    models: ".agents.defaults.model",
    telegram: ".channels.telegram",
    integrations: ".hooks",
    scheduling: ".cron",
    security: ".gateway",
    workspace: ".workspace",
  }

  const path = jqPaths[categoryId]
  if (!path) {
    p.log.warn("Unable to display this category")
    return
  }

  const { stdout } = await exec(`jq '${path}' ${ocDir}/openclaw.json`, { silent: true })
  console.log(pc.dim(stdout || "{}"))
}

async function addCronJob(ocDir: string): Promise<void> {
  const name = await p.text({
    message: "Job name:",
    placeholder: "My Custom Job",
  })
  if (p.isCancel(name) || !name.trim()) {
    p.log.warn("Cron job requires a name")
    return
  }

  const schedule = await p.select({
    message: "Schedule:",
    options: [
      { value: "0 9 * * *", label: "Daily at 9am" },
      { value: "0 9 * * 1-5", label: "Weekdays at 9am" },
      { value: "0 14 * * 1-5", label: "Weekdays at 2pm" },
      { value: "0 9 * * 5", label: "Weekly on Friday" },
      { value: "custom", label: "Custom cron expression" },
    ],
  })
  if (p.isCancel(schedule)) return

  let cronExpr = schedule as string
  if (schedule === "custom") {
    const customCron = await p.text({
      message: "Cron expression (min hour dom mon dow):",
      placeholder: "0 9 * * 1-5",
    })
    if (p.isCancel(customCron)) return
    cronExpr = (customCron ?? "").trim()
  }

  const prompt = await p.text({
    message: "What should the agent do?",
    placeholder: "Check X for updates and summarize",
  })
  if (p.isCancel(prompt) || !prompt.trim()) {
    p.log.warn("Cron job requires name and prompt")
    return
  }

  const job = {
    id: crypto.randomUUID(),
    name,
    enabled: true,
    category: "custom",
    schedule: { kind: "cron", cron: cronExpr, tz: "UTC" },
    payload: {
      message: prompt,
      channel: "telegram",
      to: "",
      sessionTarget: "isolated",
    },
    state: { lastStatus: null, lastRunAtMs: null, nextRunAtMs: null },
  }

  await exec(
    `jq '.jobs += [${JSON.stringify(job)}]' ${ocDir}/cron/jobs.json > /tmp/newjobs.json && mv /tmp/newjobs.json ${ocDir}/cron/jobs.json`,
  )

  p.log.success(`Added cron job: ${name}`)
}

async function removeCronJob(ocDir: string): Promise<void> {
  const { stdout } = await exec(
    `jq -r '.jobs[] | "\(.id)|\(.name)|\(.schedule.cron // .schedule.everyMs)"' ${ocDir}/cron/jobs.json`,
    { silent: true },
  )

  const jobs = stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, name, schedule] = line.split("|")
      return { id, name, schedule }
    })

  if (jobs.length === 0) {
    p.log.info("No cron jobs to remove")
    return
  }

  const selected = await p.select({
    message: "Select job to remove:",
    options: jobs.map((j) => ({
      value: j.id,
      label: j.name,
      hint: j.schedule,
    })),
  })

  if (p.isCancel(selected)) return

  await exec(
    `jq '.jobs |= map(select(.id != "${selected as string}"))' ${ocDir}/cron/jobs.json > /tmp/newjobs.json && mv /tmp/newjobs.json ${ocDir}/cron/jobs.json`,
  )

  p.log.success("Cron job removed")
}

async function toggleIntegration(ocDir: string, enable: boolean): Promise<void> {
  const integration = await p.select({
    message: `Select integration to ${enable ? "enable" : "disable"}:`,
    options: [
      { value: "gmail", label: "Gmail", hint: "Email monitoring" },
      { value: "calendar", label: "Google Calendar", hint: "Meeting integration" },
      { value: "github", label: "GitHub", hint: "PRs and issues" },
      { value: "linear", label: "Linear", hint: "Issue tracking" },
      { value: "vercel", label: "Vercel", hint: "Deployments" },
      { value: "browser", label: "Headless Browser", hint: "Web scraping" },
      { value: "slack", label: "Slack", hint: "Messaging" },
      { value: "discord", label: "Discord", hint: "Messaging" },
    ],
  })

  if (p.isCancel(integration)) return

  const integ = integration as string
  const hookPath = `.hooks.${integ}.enabled`
  await exec(
    `jq '${hookPath} = ${enable}' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
  )

  p.log.success(`${enable ? "Enabled" : "Disabled"} ${integ}`)
}

async function runFreeformMode(config: SetupConfig, homeDir: string): Promise<void> {
  const OC = `${homeDir}/.openclaw`

  p.log.info(pc.bold("Natural Language Mode"))
  p.log.message(
    pc.dim(
      "Describe what you want in plain English. OpenClaw will understand and apply your changes.\n" +
        '  Type "help" for examples, "done" to exit.',
    ),
  )

  let lastBackup = ""

  while (true) {
    const input = await p.text({
      message: `${pc.cyan(config.identity.name)} config>`,
      placeholder: 'e.g., "add a cron job that checks Hacker News at 3pm"',
    })

    if (p.isCancel(input) || input === "done" || input === "exit" || input === "quit") {
      break
    }

    const cmd = input.trim().toLowerCase()
    await handleBuiltInCommand(cmd, input, config, OC, lastBackup).then((result) => {
      if (result?.backup) lastBackup = result.backup
    })
  }

  p.log.success("Natural language config session ended.")
}

async function runMixedMode(config: SetupConfig, homeDir: string): Promise<void> {
  const OC = `${homeDir}/.openclaw`
  let lastBackup = ""
  let sessionActive = true

  while (sessionActive) {
    const action = await p.select({
      message: `${pc.cyan(config.identity.name)} config ${pc.dim(">")} Choose action:`,
      options: QUICK_ACTIONS,
    })

    if (p.isCancel(action) || action === "done") {
      sessionActive = false
      break
    }

    switch (action as string) {
      case "modify": {
        const input = await p.text({
          message: "Describe the change:",
          placeholder: 'e.g., "change morning brief to 8:30am"',
        })
        if (!p.isCancel(input) && input.trim()) {
          const result = await handleConfigChangeWithFeedback(input, OC, config)
          if (result?.backup) lastBackup = result.backup
        }
        break
      }
      case "show": {
        await showFullConfig(OC)
        break
      }
      case "add_cron": {
        await addCronJob(OC)
        break
      }
      case "remove_cron": {
        await removeCronJob(OC)
        break
      }
      case "toggle": {
        const feature = await p.select({
          message: "What to toggle?",
          options: [
            { value: "heartbeat", label: "Heartbeat", hint: "Periodic health checks" },
            { value: "groups", label: "Group chats", hint: "Telegram group support" },
            { value: "stream", label: "Response streaming", hint: "Stream AI responses" },
          ],
        })
        if (!p.isCancel(feature)) {
          await toggleFeature(OC, feature as string)
        }
        break
      }
      case "workspace": {
        await editWorkspaceFiles(OC, config)
        break
      }
      case "keys": {
        await manageApiKeys(OC)
        break
      }
      case "ask": {
        await askQuestion(config)
        break
      }
      case "undo": {
        if (lastBackup) {
          await exec(`cp ${lastBackup} ${OC}/openclaw.json`)
          p.log.success("Reverted to previous config")
          lastBackup = ""
        } else {
          p.log.warn("Nothing to undo")
        }
        break
      }
      case "compare": {
        await compareConfigVsRunning(OC, config)
        break
      }
    }
  }

  p.log.success("Configuration session ended.")
}

async function toggleFeature(ocDir: string, feature: string): Promise<void> {
  const toggles: Record<string, [string, boolean]> = {
    heartbeat: [".agents.defaults.heartbeat.enabled", true],
    groups: [".channels.telegram.groupPolicy", true],
    stream: [".channels.telegram.streamMode", true],
  }

  const [path, defaultVal] = toggles[feature] ?? ["", false]

  if (feature === "stream") {
    const mode = await p.select({
      message: "Streaming mode:",
      options: [
        { value: "partial", label: "Partial", hint: "Stream chunks as they come" },
        { value: "full", label: "Full", hint: "Send complete response at once" },
        { value: "off", label: "Off", hint: "No streaming" },
      ],
    })
    if (!p.isCancel(mode)) {
      await exec(
        `jq '.channels.telegram.streamMode = "${mode as string}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
      )
      p.log.success(`Streaming set to ${mode}`)
    }
  } else if (feature === "groups") {
    const policy = await p.select({
      message: "Group policy:",
      options: [
        { value: "allowlist", label: "Allowlist", hint: "Only approved groups" },
        { value: "open", label: "Open", hint: "Any group when mentioned" },
      ],
    })
    if (!p.isCancel(policy)) {
      await exec(
        `jq '.channels.telegram.groupPolicy = "${policy as string}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
      )
      p.log.success(`Group policy set to ${policy}`)
    }
  } else {
    await exec(
      `jq '${path} = ${defaultVal}' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
    )
    p.log.success(`${feature} toggled`)
  }
}

async function showFullConfig(ocDir: string): Promise<void> {
  const view = await p.select({
    message: "What to view?",
    options: [
      { value: "config", label: "Full config", hint: "Entire openclaw.json" },
      { value: "cron", label: "Cron jobs", hint: "Scheduled tasks" },
      { value: "channels", label: "Channels", hint: "Telegram, Slack, Discord" },
      { value: "hooks", label: "Integrations", hint: "Gmail, GitHub, etc." },
      { value: "agents", label: "Agent settings", hint: "Models, behavior" },
    ],
  })

  if (p.isCancel(view)) return

  const paths: Record<string, string> = {
    config: ".",
    cron: ".cron",
    channels: ".channels",
    hooks: ".hooks",
    agents: ".agents",
  }

  const { stdout } = await exec(
    `jq '${paths[view as string]}' ${ocDir}/openclaw.json`,
    { silent: true },
  )
  console.log(pc.dim(stdout.slice(0, 5000)))
  if (stdout.length > 5000) console.log(pc.dim("... (truncated)"))
}

async function editWorkspaceFiles(ocDir: string, config: SetupConfig): Promise<void> {
  const file = await p.select({
    message: "Which workspace file?",
    options: [
      { value: "personality", label: "Personality", hint: "How the bot presents itself" },
      { value: "behavior", label: "Behavior", hint: "Instructions for responses" },
      { value: "memory", label: "Memory", hint: "Long-term memory context" },
      { value: "system", label: "System prompt", hint: "Core instructions" },
    ],
  })

  if (p.isCancel(file)) return

  const files: Record<string, string> = {
    personality: `${ocDir}/workspace/personality.md`,
    behavior: `${ocDir}/workspace/behavior.md`,
    memory: `${ocDir}/workspace/memory.md`,
    system: `${ocDir}/workspace/system.md`,
  }

  const filePath = files[file as string]
  const fileExists = await Bun.file(filePath).exists()

  if (!fileExists) {
    p.log.warn(`File not found: ${filePath}`)
    return
  }

  const content = await Bun.file(filePath).text()

  const action = await p.select({
    message: `Edit ${file}?`,
    options: [
      { value: "view", label: "View content", hint: "See current file" },
      { value: "edit", label: "Edit with prompts", hint: "Guided editing" },
      { value: "replace", label: "Replace entirely", hint: "Paste new content" },
    ],
  })

  if (p.isCancel(action)) return
  const actionId = action as string

  if (actionId === "view") {
    console.log(pc.dim(content.slice(0, 3000)))
    return
  }

  if (actionId === "replace") {
    const newContent = await p.text({
      message: "Paste new content:",
      placeholder: content.slice(0, 100),
    })
    if (!p.isCancel(newContent) && newContent.trim()) {
      await Bun.write(filePath, newContent)
      p.log.success(`${file} updated`)
    }
  }

  if (actionId === "edit") {
    p.log.message("For complex edits, use: nano " + filePath)
    console.log(pc.dim(content.slice(0, 500)))
  }
}

async function manageApiKeys(ocDir: string): Promise<void> {
  const key = await p.select({
    message: "Which API key?",
    options: [
      { value: "anthropic", label: "Anthropic (Claude)", hint: "claude-api-key" },
      { value: "openai", label: "OpenAI (GPT)", hint: "sk-..." },
      { value: "google", label: "Google AI (Gemini)", hint: "google-api-key" },
      { value: "github", label: "GitHub token", hint: "ghp_..." },
      { value: "linear", label: "Linear API key", hint: "lin_api_..." },
    ],
  })

  if (p.isCancel(key)) return
  const keyId = key as string

  const action = await p.select({
    message: `Manage ${keyId} key:`,
    options: [
      { value: "view", label: "View current key", hint: "Show (masked) key" },
      { value: "set", label: "Set new key", hint: "Add or update key" },
      { value: "clear", label: "Remove key", hint: "Delete the key" },
    ],
  })

  if (p.isCancel(action)) return
  const actionId = action as string

  const paths: Record<string, string> = {
    anthropic: ".agents.defaults.model.anthropicKey",
    openai: ".agents.defaults.model.openaiKey",
    google: ".agents.defaults.model.googleKey",
    github: ".hooks.github.token",
    linear: ".hooks.linear.apiKey",
  }

  if (actionId === "view") {
    const path = paths[keyId] ?? ""
    const { stdout } = await exec(
      `jq -r '${path}' ${ocDir}/openclaw.json`,
      { silent: true },
    )
    const trimmed = stdout?.trim() ?? ""
    const masked = trimmed ? `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}` : "(not set)"
    console.log(`${keyId}: ${pc.dim(masked)}`)
    return
  }

  if (actionId === "clear") {
    await exec(
      `jq '${paths[keyId]} = ""' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
    )
    p.log.success(`${keyId} key removed`)
    return
  }

  const newKey = await p.password({
    message: `Enter ${keyId} API key:`,
    mask: "*",
  })

  if (p.isCancel(newKey) || !newKey) return

  await exec(
    `jq '${paths[keyId]} = "${newKey}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
  )
  p.log.success(`${keyId} key updated`)
}

async function askQuestion(config: SetupConfig): Promise<void> {
  const question = await p.text({
    message: "Ask a question about your config:",
    placeholder: "e.g., What integrations am I using?",
  })

  if (p.isCancel(question) || !question.trim()) return

  const q = question.toLowerCase()

  if (q.includes("integration") || (q.includes("what") && q.includes("using"))) {
    p.log.info("Currently enabled integrations:")
    console.log(pc.dim("  • Telegram (always)"))
    console.log(pc.dim("  • Check openclaw.json for others"))
    return
  }

  if (q.includes("model") || q.includes("which ai")) {
    p.log.info(`Primary model: ${config.models.primary}`)
    p.log.info(`Fallbacks: ${config.models.fallbacks.join(", ") || "none"}`)
    return
  }

  if (q.includes("cron") || q.includes("schedule")) {
    p.log.info("Use 'show cron' to see scheduled jobs")
    return
  }

  p.log.message(
    "I'm not sure how to answer that. Try asking about:\n" +
      "  • integrations / what am I using\n" +
      "  • model / which AI\n" +
      "  • cron / schedule\n" +
      "  • Or make a change directly, e.g., 'enable Gmail'",
  )
}

async function handleBuiltInCommand(
  cmd: string,
  fullInput: string,
  config: SetupConfig,
  ocDir: string,
  lastBackup: string,
): Promise<{ backup: string } | null> {
  if (cmd === "show config" || cmd === "config") {
    const { stdout } = await exec(`jq '.' ${ocDir}/openclaw.json`, { silent: true })
    console.log(pc.dim(stdout.slice(0, 3000)))
    if (stdout.length > 3000) console.log(pc.dim("... (truncated)"))
    return null
  }

  if (cmd === "show cron" || cmd === "cron") {
    const { stdout } = await exec(
      `jq -r '.jobs[] | "\(if .enabled then "ON " else "OFF" end) | \(.name) | \(.schedule.cron // .schedule.everyMs // .schedule.atMs)"' ${ocDir}/cron/jobs.json`,
      { silent: true },
    )
    console.log(stdout || pc.dim("No cron jobs"))
    return null
  }

  if (cmd === "show workspace" || cmd === "workspace") {
    const { stdout } = await exec(`ls -la ${ocDir}/workspace/`, { silent: true })
    console.log(stdout)
    return null
  }

  if (cmd === "show channels" || cmd === "channels") {
    const { stdout } = await exec(`jq '.channels' ${ocDir}/openclaw.json`, { silent: true })
    console.log(pc.dim(stdout))
    return null
  }

  if (cmd === "undo") {
    if (lastBackup) {
      await exec(`cp ${lastBackup} ${ocDir}/openclaw.json`)
      p.log.success("Reverted to previous config")
      return { backup: "" }
    } else {
      p.log.warn("Nothing to undo")
      return null
    }
  }

  if (cmd === "help") {
    console.log(
      [
        "",
        pc.bold("  Available commands:"),
        "",
        `  ${pc.cyan("show config")}     - View current openclaw.json`,
        `  ${pc.cyan("show cron")}       - View cron jobs`,
        `  ${pc.cyan("show channels")}   - View channel configs`,
        `  ${pc.cyan("show workspace")}  - List workspace files`,
        `  ${pc.cyan("undo")}            - Revert last AI change`,
        `  ${pc.cyan("done")}            - Exit config mode`,
        "",
        pc.bold("  Example changes:"),
        `  ${pc.cyan("change the primary model to Claude Opus")}`,
        `  ${pc.cyan("add a cron job that checks Hacker News at 3pm")}`,
        `  ${pc.cyan("enable Discord integration")}`,
        `  ${pc.cyan("set quiet hours to 11pm-7am")}`,
        "",
      ].join("\n"),
    )
    return null
  }

  return await handleConfigChangeWithFeedback(fullInput, ocDir, config)
}

async function handleConfigChangeWithFeedback(
  input: string,
  ocDir: string,
  config: SetupConfig,
): Promise<{ backup: string } | null> {
  const backup = `${ocDir}/openclaw.json.nlbak`
  await exec(`cp ${ocDir}/openclaw.json ${backup}`)

  const s = p.spinner()
  s.start("Processing your request...")

  const { exitCode: gwCheck } = await exec(
    `curl -sf http://127.0.0.1:${config.security.gatewayPort}/health`,
    { silent: true },
  )

  if (gwCheck === 0) {
    try {
      const { stdout, exitCode } = await exec(
        `openclaw gateway wake --text ${escapeShellArg(buildConfigPrompt(input))} --mode now 2>&1`,
        { silent: true },
      )
      if (exitCode === 0) {
        s.stop("Change applied")
        p.log.success(stdout.slice(0, 500) || "Config updated. Use 'show config' to verify.")
        return { backup }
      }
    } catch {
      // Fall through to jq handling
    }
  }

  s.stop("Applying change...")

  const success = await handleWithPatternMatching(input, ocDir)

  if (success) {
    p.log.success("Change applied. Use 'show config' to verify.")
  } else {
    p.log.warn(
      "Could not automatically apply this change.\n" +
        "  Try: 'oc edit' for manual editing\n" +
        "  Or: start the gateway and use natural language",
    )
    await exec(`cp ${backup} ${ocDir}/openclaw.json`)
    return null
  }

  return { backup }
}

async function processConfigChange(input: string, ocDir: string): Promise<void> {
  const backup = `${ocDir}/openclaw.json.nlbak`
  await exec(`cp ${ocDir}/openclaw.json ${backup}`)

  const success = await handleWithPatternMatching(input, ocDir)

  if (success) {
    p.log.success("Change applied")
  } else {
    p.log.warn("Could not understand that request. Try a simpler description.")
    await exec(`cp ${backup} ${ocDir}/openclaw.json`)
  }
}

async function handleWithPatternMatching(input: string, ocDir: string): Promise<boolean> {
  const lower = input.toLowerCase()

  // Model changes
  const modelMatch = lower.match(
    /(?:change|set|switch|use)\s+(?:the\s+)?(?:primary\s+)?model\s+to\s+(.+)/,
  )
  if (modelMatch) {
    const model = modelMatch[1]?.trim() ?? ""
    const modelMap: Record<string, string> = {
      "claude sonnet": "anthropic/claude-sonnet-4-5",
      "claude opus": "anthropic/claude-opus-4-6",
      sonnet: "anthropic/claude-sonnet-4-5",
      opus: "anthropic/claude-opus-4-6",
      "gpt-5": "openai/gpt-5.2",
      "gpt-4o": "openai/gpt-4o",
      "gpt 5": "openai/gpt-5.2",
      gemini: "google/gemini-2.5-pro",
    }
    const resolved = modelMap[model] ?? model
    await exec(
      `jq '.agents.defaults.model.primary = "${resolved}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
    )
    p.log.success(`Primary model changed to ${resolved}`)
    return true
  }

  // Heartbeat/quiet hours
  const quietMatch = lower.match(
    /quiet\s+hours?\s+(?:to\s+)?(\d{1,2}(?::\d{2})?)\s*-\s*(\d{1,2}(?::\d{2})?)/,
  )
  if (quietMatch) {
    const end = quietMatch[1]?.includes(":") ? quietMatch[1] : `${quietMatch[1]}:00`
    const start = quietMatch[2]?.includes(":") ? quietMatch[2] : `${quietMatch[2]}:00`
    await exec(
      `jq '.agents.defaults.heartbeat.activeHours = {"start": "${start}", "end": "${end}"}' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
    )
    p.log.success(`Quiet hours set to ${end} - ${start}`)
    return true
  }

  // Enable/disable cron job
  const cronToggle = lower.match(
    /(?:enable|disable)\s+(?:the\s+)?(.+?)\s+(?:cron\s+)?job/,
  )
  if (cronToggle) {
    const enable = lower.startsWith("enable")
    const jobName = cronToggle[1]?.trim() ?? ""
    await exec(
      `jq '(.jobs[] | select(.name | test("${jobName}"; "i"))).enabled = ${enable}' ${ocDir}/cron/jobs.json > /tmp/cron.json && mv /tmp/cron.json ${ocDir}/cron/jobs.json`,
    )
    p.log.success(`${enable ? "Enabled" : "Disabled"} jobs matching "${jobName}"`)
    return true
  }

  // Enable/disable integration
  const integrationToggle = lower.match(
    /(?:enable|disable|turn\s+(?:on|off))\s+(?:the\s+)?(.+?)(?:\s+integration)?$/,
  )
  if (integrationToggle) {
    const enable = lower.startsWith("enable") || lower.includes("turn on")
    const name = integrationToggle[1]?.trim().toLowerCase() ?? ""
    const hookMap: Record<string, string> = {
      gmail: ".hooks.gmail.enabled",
      calendar: ".hooks.calendar.enabled",
      github: ".hooks.github.enabled",
      linear: ".hooks.linear.enabled",
      vercel: ".hooks.vercel.enabled",
      browser: ".browser.enabled",
      slack: ".channels.slack.enabled",
      discord: ".channels.discord.enabled",
    }
    const path = hookMap[name]
    if (path) {
      await exec(
        `jq '${path} = ${enable}' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
      )
      p.log.success(`${enable ? "Enabled" : "Disabled"} ${name}`)
      return true
    }
  }

  // Change name
  const nameMatch = lower.match(/(?:change|set)\s+(?:the\s+)?(?:bot\s+)?name\s+to\s+(.+)/)
  if (nameMatch) {
    const name = nameMatch[1]?.trim() ?? ""
    await exec(
      `jq '.identity.name = "${name}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
    )
    p.log.success(`Bot name changed to ${name}`)
    return true
  }

  // Change emoji
  const emojiMatch = lower.match(/(?:change|set)\s+(?:the\s+)?emoji\s+to\s+(.+)/)
  if (emojiMatch) {
    const emoji = emojiMatch[1]?.trim() ?? ""
    await exec(
      `jq '.identity.emoji = "${emoji}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
    )
    p.log.success(`Emoji changed to ${emoji}`)
    return true
  }

  // Change port
  const portMatch = lower.match(/(?:change|set)\s+(?:the\s+)?(?:gateway\s+)?port\s+to\s+(\d+)/)
  if (portMatch) {
    const port = portMatch[1] ?? "18789"
    await exec(
      `jq '.gateway.port = ${port}' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
    )
    p.log.success(`Gateway port changed to ${port}`)
    return true
  }

  // Morning brief time
  const morningMatch = lower.match(
    /(?:change|set)\s+(?:the\s+)?morning\s+brief(?:\s+time)?\s+(?:to\s+)?(?:at\s+)?(\d{1,2}(?::\d{2})?)/,
  )
  if (morningMatch) {
    const time = morningMatch[1] ?? "07:00"
    await exec(
      `jq '(.jobs[] | select(.name | test("Morning"; "i"))).schedule.cron = "0 ${time.replace(":", " ")} * * *"' ${ocDir}/cron/jobs.json > /tmp/cron.json && mv /tmp/cron.json ${ocDir}/cron/jobs.json`,
    )
    p.log.success(`Morning brief time changed to ${time}`)
    return true
  }

  return false
}

function buildConfigPrompt(request: string): string {
  return (
    `Configuration change request: "${request}"\n\n` +
    `Instructions:\n` +
    `1. Read ~/.openclaw/openclaw.json\n` +
    `2. Make the requested changes\n` +
    `3. Write the updated config back\n` +
    `4. If the request involves cron jobs, also update ~/.openclaw/cron/jobs.json\n` +
    `5. If the request involves workspace files (personality, behavior), update the relevant .md file\n` +
    `6. Report exactly what you changed in a brief summary`
  )
}

function escapeShellArg(s: string): string {
  return "'" + s.replace(/'/g, "'\\''") + "'"
}

async function compareConfigVsRunning(ocDir: string, config: SetupConfig): Promise<void> {
  p.log.step(pc.bold("Comparing Config vs Running State"))

  const port = config.security.gatewayPort

  console.log()
  p.log.info(pc.bold("Gateway Status:"))

  const { exitCode: gwCheck } = await exec(
    `curl -sf http://127.0.0.1:${port}/health`,
    { silent: true },
  )

  if (gwCheck === 0) {
    console.log(`  ${pc.green("✓")} Gateway running on port ${port}`)
  } else {
    console.log(`  ${pc.red("✗")} Gateway NOT running on port ${port}`)
  }

  console.log()
  p.log.info(pc.bold("Config File vs Environment:"))

  const { stdout: configPort } = await exec(
    `jq -r '.gateway.port' ${ocDir}/openclaw.json`,
    { silent: true },
  )
  console.log(`  Gateway Port: config=${pc.blue(configPort?.trim() || "N/A")}, running=${pc.yellow(String(port))}`)

  const { stdout: configModel } = await exec(
    `jq -r '.agents.defaults.model.primary' ${ocDir}/openclaw.json`,
    { silent: true },
  )
  console.log(`  Primary Model: config=${pc.blue(configModel?.trim() || "N/A")}, selected=${pc.yellow(config.models.primary)}`)

  const { stdout: configJobs } = await exec(
    `jq '.jobs | length' ${ocDir}/cron/jobs.json`,
    { silent: true },
  )
  console.log(`  Cron Jobs: ${pc.blue(configJobs?.trim() || "0")} in config`)

  const { stdout: activeJobs } = await exec(
    `jq '[.jobs[] | select(.enabled)] | length' ${ocDir}/cron/jobs.json`,
    { silent: true },
  )
  console.log(`             ${pc.green(activeJobs?.trim() || "0")} enabled`)

  console.log()
  p.log.info(pc.bold("Integrations Status:"))

  const integrations = [
    { name: "Gmail", path: ".hooks.gmail.enabled" },
    { name: "Calendar", path: ".hooks.calendar.enabled" },
    { name: "GitHub", path: ".hooks.github.enabled" },
    { name: "Linear", path: ".hooks.linear.enabled" },
    { name: "Vercel", path: ".hooks.vercel.enabled" },
    { name: "Browser", path: ".browser.enabled" },
    { name: "Slack", path: ".channels.slack.enabled" },
    { name: "Discord", path: ".channels.discord.enabled" },
  ]

  for (const integ of integrations) {
    const { stdout } = await exec(
      `jq -r '${integ.path}' ${ocDir}/openclaw.json`,
      { silent: true },
    )
    const enabled = stdout?.trim() === "true"
    const icon = enabled ? pc.green("✓") : pc.red("✗")
    console.log(`  ${icon} ${integ.name}: ${enabled ? pc.green("enabled") : pc.red("disabled")}`)
  }

  console.log()
  p.log.info(pc.bold("Quick Actions:"))
  console.log(`  ${pc.cyan("restart")} - Restart gateway to apply config changes`)
  console.log(`  ${pc.cyan("reload")}  - Reload config without restarting`)

  const action = await p.select({
    message: "Take action?",
    options: [
      { value: "restart", label: "🔄 Restart gateway", hint: "Restart to apply config changes" },
      { value: "reload", label: "📄 Reload config", hint: "Reload config without full restart" },
      { value: "done", label: "Done", hint: "Return to menu" },
    ],
  })

  if (p.isCancel(action) || action === "done") return

  const actionId = action as string
  if (actionId === "restart") {
    const s = p.spinner()
    s.start("Restarting gateway...")
    await exec("systemctl restart openclaw 2>/dev/null || pkill -f 'openclaw gateway'")
    await Bun.sleep(3000)
    s.stop("Gateway restarted")
  } else if (actionId === "reload") {
    p.log.info("Sending reload signal to gateway...")
    await exec(`curl -sf -X POST http://127.0.0.1:${port}/reload`)
    p.log.success("Config reloaded")
  }
}
