#!/usr/bin/env bun

import * as p from "@clack/prompts"
import pc from "picocolors"
import type { SetupConfig } from "./types"
import { BANNER, exec, statusBadge, formatTable } from "./utils"
import { PRESETS } from "./presets"
import {
  checkSystemDeps,
  installSystemDeps,
  installOpenClaw,
  createSystemUser,
} from "./system"
import {
  selectPreset,
  promptIdentity,
  promptOwner,
  promptModels,
  promptTelegram,
  promptIntegrations,
  promptScheduling,
  promptSecurity,
  promptDeployment,
} from "./prompts"
import { generateAllFiles } from "./generator"
import { runNaturalLanguageConfig } from "./nlconfig"

async function main() {
  console.log(BANNER)

  p.intro(pc.bgCyan(pc.black(" OpenClaw Setup Wizard ")))

  // -----------------------------------------------------------------------
  // Phase 0: What to do?
  // -----------------------------------------------------------------------
  const isRoot = process.getuid?.() === 0
  const action = await p.select({
    message: "What would you like to do?",
    options: [
      {
        value: "full",
        label: "Full Setup",
        hint: "install everything from scratch on this VPS",
      },
      {
        value: "configure",
        label: "Configure Only",
        hint: "OpenClaw is installed, just generate config files",
      },
      {
        value: "modify",
        label: "Modify Existing",
        hint: "use natural language to change current config",
      },
      {
        value: "check",
        label: "Health Check",
        hint: "verify current installation",
      },
    ],
  })

  if (p.isCancel(action)) {
    p.cancel("Setup cancelled.")
    process.exit(0)
  }

  // Health check mode
  if (action === "check") {
    await runHealthCheck()
    process.exit(0)
  }

  // Everything except health-check requires root, since we write under /home/openclaw
  // and may install system deps / create users / manage services.
  if (!isRoot) {
    p.log.error("This action must be run as root (sudo).")
    p.log.message(pc.dim("  Run: sudo bun run src/index.ts"))
    process.exit(1)
  }

  // Modify mode -- jump straight to NL config
  if (action === "modify") {
    const homeDir = `/home/openclaw`
    const config = await loadExistingConfig(homeDir)
    if (!config) {
      p.log.error("No existing config found. Run full setup first.")
      process.exit(1)
    }
    await runNaturalLanguageConfig(config, homeDir)
    p.outro("Done!")
    process.exit(0)
  }

  // -----------------------------------------------------------------------
  // Phase 2: System dependencies (full setup only)
  // -----------------------------------------------------------------------
  let homeDir = "/home/openclaw"

  if (action === "full") {
    p.log.step(pc.bold("Phase 1: System Dependencies"))
    const s = p.spinner()
    s.start("Scanning installed packages...")
    const deps = await checkSystemDeps()
    s.stop("Scan complete")

    const installed = deps.filter((d) => d.installed)
    const missing = deps.filter((d) => !d.installed)

    p.log.info(
      `${pc.green(`${installed.length} installed`)}, ${pc.yellow(`${missing.length} missing`)}`,
    )

    for (const dep of deps) {
      const icon = dep.installed ? pc.green("*") : pc.red("x")
      const ver = dep.installed ? pc.dim(` (${dep.version.slice(0, 40)})`) : ""
      console.log(`  ${icon} ${dep.name}${ver}`)
    }
    console.log()

    if (missing.length > 0) {
      await installSystemDeps(deps)
    }

    // -----------------------------------------------------------------------
    // Phase 3: Create user
    // -----------------------------------------------------------------------
    p.log.step(pc.bold("Phase 2: System User"))
    homeDir = await createSystemUser()

    // -----------------------------------------------------------------------
    // Phase 4: Install OpenClaw
    // -----------------------------------------------------------------------
    p.log.step(pc.bold("Phase 3: Install OpenClaw"))
    const ok = await installOpenClaw()
    if (!ok) {
      p.log.error("Cannot continue without OpenClaw. Install manually and re-run.")
      process.exit(1)
    }
  }

  // -----------------------------------------------------------------------
  // Phase 5: Interactive Configuration
  // -----------------------------------------------------------------------
  p.log.step(pc.bold("Phase 4: Configuration"))

  // Preset selection
  const presetName = await selectPreset()
  const preset = PRESETS.find((pr) => pr.name === presetName)
  const presetConfig = preset?.config ?? {}

  // Identity
  const identity = await promptIdentity(presetConfig.identity)

  // Owner
  const owner = await promptOwner(presetConfig.owner as any)

  // Models
  const models = await promptModels(presetConfig.models as any)

  // Telegram
  const telegram = await promptTelegram(presetConfig.telegram as any)

  // Integrations (drill-down by category)
  const partialConfig: Partial<SetupConfig> = {
    identity,
    owner,
    models,
    telegram,
    ...presetConfig,
  }
  const integrations = await promptIntegrations(partialConfig)

  // Scheduling & Cron
  const fullPartial: Partial<SetupConfig> = {
    ...partialConfig,
    ...integrations,
  }
  const scheduling = await promptScheduling(fullPartial)

  // Security
  const security = await promptSecurity()

  // Deployment
  const deployment = await promptDeployment()

  // -----------------------------------------------------------------------
  // Review before generating
  // -----------------------------------------------------------------------
  const config: SetupConfig = {
    identity,
    owner,
    models,
    telegram,
    gmail: integrations.gmail,
    calendar: integrations.calendar,
    github: integrations.github,
    linear: integrations.linear,
    vercel: integrations.vercel,
    browser: integrations.browser,
    search: integrations.search,
    heartbeat: scheduling.heartbeat,
    security,
    deployment,
    cronJobs: scheduling.cronJobs,
    extras: integrations.extras,
  }

  await showReview(config)

  const proceed = await p.confirm({
    message: "Generate all files and deploy?",
    initialValue: true,
  })

  if (p.isCancel(proceed) || !proceed) {
    const save = await p.confirm({
      message: "Save config to a JSON file for later?",
      initialValue: true,
    })
    if (!p.isCancel(save) && save) {
      const path = `${process.cwd()}/openclaw-config-${Date.now()}.json`
      await Bun.write(path, JSON.stringify(config, null, 2))
      p.log.success(`Config saved to ${path}`)
    }
    p.outro("Setup paused. Re-run when ready.")
    process.exit(0)
  }

  // -----------------------------------------------------------------------
  // Phase 6: Generate everything
  // -----------------------------------------------------------------------
  p.log.step(pc.bold("Phase 5: Generating Files"))
  await generateAllFiles(config, homeDir)

  // -----------------------------------------------------------------------
  // Phase 7: Launch
  // -----------------------------------------------------------------------
  p.log.step(pc.bold("Phase 6: Launch"))
  await launchOpenClaw(config, homeDir)

  // -----------------------------------------------------------------------
  // Phase 8: Post-install natural language config
  // -----------------------------------------------------------------------
  const nlConfig = await p.confirm({
    message: "Enter natural language config mode? (modify config with plain English)",
    initialValue: true,
  })

  if (!p.isCancel(nlConfig) && nlConfig) {
    // Wait for gateway to come up
    const s = p.spinner()
    s.start("Waiting for gateway to start...")
    let retries = 0
    while (retries < 15) {
      const { exitCode } = await exec(
        `curl -sf http://127.0.0.1:${config.security.gatewayPort}/health`,
        { silent: true },
      )
      if (exitCode === 0) break
      await Bun.sleep(2000)
      retries++
    }
    s.stop(retries < 15 ? "Gateway is ready" : "Gateway may still be starting")

    await runNaturalLanguageConfig(config, homeDir)
  }

  // -----------------------------------------------------------------------
  // Summary
  // -----------------------------------------------------------------------
  showFinalSummary(config, homeDir)
  p.outro("Send a message to your Telegram bot to get started!")
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------
async function showReview(c: SetupConfig): Promise<void> {
  p.log.info(pc.bold("Configuration Review"))
  console.log()

  console.log(
    formatTable([
      ["Agent", `${c.identity.name} ${c.identity.emoji}`],
      ["Personality", c.identity.theme],
      ["Owner", `${c.owner.name} (${c.owner.timezone})`],
      ["Model", c.models.primary],
      ["Telegram", `${c.telegram.botName} (${c.telegram.dmPolicy} mode)`],
      ["Gateway", `port ${c.security.gatewayPort}`],
    ]),
  )
  console.log()

  console.log(pc.bold("  Integrations"))
  console.log(
    formatTable(
      [
        ["Telegram", statusBadge(true)],
        ["Gmail", statusBadge(c.gmail.enabled)],
        ["Calendar", statusBadge(c.calendar.enabled)],
        ["GitHub", statusBadge(c.github.enabled)],
        ["Linear", statusBadge(c.linear.enabled)],
        ["Vercel", statusBadge(c.vercel.enabled)],
        ["Browser", statusBadge(c.browser.enabled)],
        ["Brave Search", statusBadge(!!c.search.braveApiKey)],
        ["Perplexity", statusBadge(c.search.perplexityEnabled)],
        ["Slack", statusBadge(c.extras.slack.enabled)],
        ["Discord", statusBadge(c.extras.discord.enabled)],
      ],
      { indent: 4 },
    ),
  )
  console.log()

  console.log(pc.bold("  Cron Jobs"))
  for (const job of c.cronJobs) {
    const sched =
      job.schedule.cron ?? (job.schedule.everyMs ? `every ${job.schedule.everyMs / 1000}s` : "one-shot")
    console.log(`    ${pc.green("*")} ${job.name} ${pc.dim(`(${sched})`)}`)
  }
  console.log()

  console.log(pc.bold("  Deployment"))
  console.log(
    formatTable(
      [
        ["Mode", c.deployment.type],
        ["HTTPS", c.deployment.enableCaddy ? `Caddy (${c.deployment.domain})` : "none"],
        [
          "Heartbeat",
          c.heartbeat.intervalMinutes > 0
            ? `every ${c.heartbeat.intervalMinutes}min (${c.heartbeat.activeStart}-${c.heartbeat.activeEnd})`
            : "disabled",
        ],
      ],
      { indent: 4 },
    ),
  )
  console.log()
}

// ---------------------------------------------------------------------------
// Launch
// ---------------------------------------------------------------------------
async function launchOpenClaw(
  config: SetupConfig,
  homeDir: string,
): Promise<void> {
  if (config.deployment.type === "docker") {
    const s = p.spinner()
    s.start("Building and starting Docker container...")
    const { exitCode, stderr } = await exec(
      "docker compose build && docker compose up -d",
      { cwd: `${homeDir}/openclaw-deploy` },
    )
    if (exitCode === 0) {
      s.stop("OpenClaw running in Docker")
    } else {
      s.stop("Docker launch failed", 1)
      p.log.warn(stderr)
    }
  } else if (config.deployment.type === "systemd") {
    await exec("systemctl enable openclaw && systemctl start openclaw")
    p.log.success("OpenClaw running via systemd")
  } else {
    p.log.info("Manual deployment selected. Start with:")
    p.log.message(
      pc.dim(
        `  su - openclaw -c 'openclaw gateway --bind ${config.security.gatewayBind} --port ${config.security.gatewayPort}'`,
      ),
    )
  }
}

// ---------------------------------------------------------------------------
// Health Check
// ---------------------------------------------------------------------------
async function runHealthCheck(): Promise<void> {
  p.log.step(pc.bold("Health Check"))
  const s = p.spinner()

  s.start("Checking system...")
  const deps = await checkSystemDeps()
  s.stop("System checked")

  for (const dep of deps) {
    const icon = dep.installed ? pc.green("*") : pc.red("x")
    console.log(`  ${icon} ${dep.name}`)
  }

  console.log()
  s.start("Checking OpenClaw...")
  const OC = "/home/openclaw/.openclaw"
  const gwPort = await getExistingGatewayPort(OC)

  const { exitCode: jsonOk } = await exec(
    `python3 -m json.tool ${OC}/openclaw.json > /dev/null 2>&1`,
    { silent: true },
  )
  console.log(
    `  ${jsonOk === 0 ? pc.green("*") : pc.red("x")} openclaw.json ${jsonOk === 0 ? "valid" : "BROKEN"}`,
  )

  const { exitCode: gwOk } = await exec(
    `curl -sf http://127.0.0.1:${gwPort}/health`,
    { silent: true },
  )
  console.log(
    `  ${gwOk === 0 ? pc.green("*") : pc.red("x")} gateway ${gwOk === 0 ? "responding" : "NOT RESPONDING"}`,
  )

  const { stdout: cronCount } = await exec(
    `jq '.jobs | length' ${OC}/cron/jobs.json 2>/dev/null`,
    { silent: true },
  )
  console.log(`  ${pc.green("*")} ${cronCount || "0"} cron jobs`)

  const { stdout: memCount } = await exec(
    `sqlite3 ${OC}/memory/main.sqlite "SELECT COUNT(*) FROM chunks;" 2>/dev/null`,
    { silent: true },
  )
  console.log(`  ${pc.green("*")} ${memCount || "0"} memory chunks`)

  s.stop("Health check complete")
}

async function getExistingGatewayPort(openclawDir: string): Promise<number> {
  try {
    const cfg = await Bun.file(`${openclawDir}/openclaw.json`).json()
    const port = cfg?.gateway?.port
    return typeof port === "number" && Number.isFinite(port) ? port : 18789
  } catch {
    return 18789
  }
}

// ---------------------------------------------------------------------------
// Load existing config (for modify mode)
// ---------------------------------------------------------------------------
async function loadExistingConfig(
  homeDir: string,
): Promise<SetupConfig | null> {
  const configPath = `${homeDir}/.openclaw/openclaw.json`
  const file = Bun.file(configPath)
  if (!(await file.exists())) return null

  try {
    const raw = await file.json()
    // Build a minimal SetupConfig from the existing openclaw.json
    return {
      identity: {
        name: raw.identity?.name ?? "Bot",
        emoji: raw.identity?.emoji ?? ":robot:",
        theme: raw.identity?.theme ?? "",
      },
      owner: {
        name: "",
        email: "",
        timezone: raw.agents?.defaults?.userTimezone ?? "UTC",
        city: "",
        job: "",
        company: "",
        interests: [],
      },
      models: {
        primary: raw.agents?.defaults?.model?.primary ?? "",
        fallbacks: raw.agents?.defaults?.model?.fallbacks ?? [],
        anthropicKey: "",
        openaiKey: "",
        openrouterKey: "",
        googleKey: "",
      },
      telegram: {
        enabled: true,
        botToken: raw.channels?.telegram?.botToken ?? "",
        botName: raw.identity?.name ?? "",
        userId: raw.channels?.telegram?.allowFrom?.[0] ?? "",
        dmPolicy: raw.channels?.telegram?.dmPolicy ?? "pairing",
        groupsEnabled: raw.channels?.telegram?.groupPolicy !== "disabled",
        groupPolicy: raw.channels?.telegram?.groupPolicy ?? "disabled",
        webhookMode: !!raw.channels?.telegram?.webhookUrl,
        webhookUrl: raw.channels?.telegram?.webhookUrl ?? "",
        streamMode: raw.channels?.telegram?.streamMode ?? "partial",
        customCommands: raw.channels?.telegram?.customCommands ?? [],
      },
      gmail: { enabled: !!raw.hooks?.gmail?.enabled } as any,
      calendar: { enabled: false, prepMinutes: 0 },
      github: { enabled: false } as any,
      linear: { enabled: false } as any,
      vercel: { enabled: false } as any,
      browser: { enabled: raw.browser?.enabled ?? false } as any,
      search: { braveApiKey: "", perplexityEnabled: false, perplexityApiKey: "" },
      heartbeat: {
        intervalMinutes: parseInt(raw.agents?.defaults?.heartbeat?.every ?? "0"),
        activeStart: raw.agents?.defaults?.heartbeat?.activeHours?.start ?? "08:00",
        activeEnd: raw.agents?.defaults?.heartbeat?.activeHours?.end ?? "23:00",
        checks: [],
      },
      security: {
        gatewayToken: raw.gateway?.auth?.password ?? "",
        hookToken: raw.hooks?.token ?? "",
        gatewayPort: raw.gateway?.port ?? 18789,
        gatewayBind: raw.gateway?.bind ?? "0.0.0.0",
      },
      deployment: { type: "manual", enableCaddy: false, domain: "" },
      cronJobs: [],
      extras: {
        dropbox: { enabled: false, token: "" },
        notion: { enabled: false, token: "" },
        slack: { enabled: !!raw.channels?.slack?.enabled, botToken: "", appToken: "" },
        discord: { enabled: !!raw.channels?.discord?.enabled, token: "" },
      },
    }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Final summary
// ---------------------------------------------------------------------------
function showFinalSummary(c: SetupConfig, homeDir: string): void {
  const OC = `${homeDir}/.openclaw`
  console.log()
  p.note(
    [
      `${pc.bold("Agent")}: ${c.identity.name} ${c.identity.emoji}`,
      `${pc.bold("Owner")}: ${c.owner.name} (${c.owner.timezone})`,
      `${pc.bold("Model")}: ${c.models.primary}`,
      `${pc.bold("Telegram")}: ${c.telegram.botName}`,
      `${pc.bold("Gateway")}: http://127.0.0.1:${c.security.gatewayPort}`,
      "",
      pc.bold("Quick Commands:"),
      `  ${pc.cyan("oc status")}    - Check everything`,
      `  ${pc.cyan("oc logs")}      - Stream logs`,
      `  ${pc.cyan("oc restart")}   - Restart gateway`,
      `  ${pc.cyan("oc ask")}       - Natural language config (interactive)`,
      `  ${pc.cyan("oc ask '...'")} - Natural language config (single command)`,
      `  ${pc.cyan("oc modify")}    - Modify existing config`,
      `  ${pc.cyan("oc compare")}   - Compare config vs running state`,
      `  ${pc.cyan("oc backup")}    - Backup config files`,
      "",
      pc.bold("Files:"),
      `  Config:    ${OC}/openclaw.json`,
      `  Workspace: ${OC}/workspace/`,
      `  Cron:      ${OC}/cron/jobs.json`,
      `  Logs:      ${OC}/logs/`,
      "",
      c.gmail.enabled
        ? `${pc.yellow("Gmail setup needed:")} su - openclaw -c 'bash ~/setup-gmail-pubsub.sh'`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
    "Setup Complete",
  )
}

main().catch((err) => {
  p.log.error(err.message ?? String(err))
  process.exit(1)
})
