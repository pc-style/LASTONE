#!/usr/bin/env bun

import * as p from "@clack/prompts"
import pc from "picocolors"
import { exec, BANNER } from "./utils"
import { runNaturalLanguageConfig } from "./nlconfig"
import type { SetupConfig } from "./types"

async function loadExistingConfig(homeDir: string): Promise<SetupConfig | null> {
  const configPath = `${homeDir}/.openclaw/openclaw.json`
  const file = Bun.file(configPath)
  if (!(await file.exists())) return null

  try {
    const raw = await file.json()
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

async function main() {
  const args = process.argv.slice(2)

  console.log(BANNER)

  if (args.length === 0) {
    p.intro(pc.bgMagenta(pc.black(" OpenClaw Config CLI ")))
    console.log()
    p.log.info("Usage:")
    console.log("  oc-ask                    # Interactive mode")
    console.log("  oc-ask 'change port to 8080'  # Single command")
    console.log("  oc-ask --help              # Show help")
    console.log()
    console.log(pc.dim("  Also available: oc ask (if installed)"))
    process.exit(0)
  }

  if (args[0] === "--help" || args[0] === "-h") {
    p.intro(pc.bgMagenta(pc.black(" OpenClaw Config Help ")))
    console.log()
    p.log.info(pc.bold("Commands:"))
    console.log("  oc-ask                    Enter interactive config mode")
    console.log("  oc-ask '<request>'       Apply a single natural language change")
    console.log()
    p.log.info(pc.bold("Examples:"))
    console.log("  oc-ask 'change my name to Jarvis'")
    console.log("  oc-ask 'enable Gmail integration'")
    console.log("  oc-ask 'add cron job at 3pm daily to check email'")
    console.log("  oc-ask 'set quiet hours to 10pm-7am'")
    console.log()
    p.log.info(pc.bold("Interactive Mode:"))
    console.log("  In interactive mode you can:")
    console.log("  • Browse config categories (identity, models, etc.)")
    console.log("  • Add/remove cron jobs")
    console.log("  • Enable/disable integrations")
    console.log("  • Edit workspace files")
    console.log("  • Manage API keys")
    console.log("  • Ask questions about your config")
    console.log("  • View current settings")
    console.log("  • Undo changes")
    process.exit(0)
  }

  const homeDir = "/home/openclaw"
  const config = await loadExistingConfig(homeDir)

  if (!config) {
    p.log.error("OpenClaw not found. Run openclaw-setup first.")
    p.log.message(pc.dim("  Or run: sudo bun run src/index.ts"))
    process.exit(1)
  }

  const request = args.join(" ")

  const OC = `${homeDir}/.openclaw`
  const backup = `${OC}/openclaw.json.nlbak`
  await exec(`cp ${OC}/openclaw.json ${backup}`)

  const { exitCode: gwCheck } = await exec(
    `curl -sf http://127.0.0.1:${config.security.gatewayPort}/health`,
    { silent: true },
  )

  const prompt = `Configuration change request: "${request}"

Instructions:
1. Read ~/.openclaw/openclaw.json
2. Make the requested changes
3. Write the updated config back
4. If the request involves cron jobs, also update ~/.openclaw/cron/jobs.json
5. Report exactly what you changed in a brief summary`

  if (gwCheck === 0) {
    const s = p.spinner()
    s.start("Processing...")

    const { stdout, exitCode } = await exec(
      `openclaw gateway wake --text '${prompt.replace(/'/g, "'\\''")}' --mode now 2>&1`,
      { silent: true },
    )

    if (exitCode === 0) {
      s.stop("Done!")
      console.log(pc.green(stdout?.slice(0, 500) || "Config updated."))
    } else {
      s.stop("Gateway command failed, trying pattern match...")
      await applyWithPatterns(request, OC)
    }
  } else {
    await applyWithPatterns(request, OC)
  }

  p.outro("Done!")
}

async function applyWithPatterns(request: string, ocDir: string): Promise<void> {
  const lower = request.toLowerCase()

  const patterns: Array<{ match: RegExp; apply: (m: RegExpMatchArray) => Promise<void> }> = [
    {
      match: /(?:change|set)\s+(?:the\s+)?(?:primary\s+)?model\s+to\s+(.+)/,
      apply: async (m) => {
        const modelMap: Record<string, string> = {
          "claude sonnet": "anthropic/claude-sonnet-4-5",
          "claude opus": "anthropic/claude-opus-4-6",
          sonnet: "anthropic/claude-sonnet-4-5",
          opus: "anthropic/claude-opus-4-6",
          "gpt-4o": "openai/gpt-4o",
          gemini: "google/gemini-2.5-pro",
        }
        const resolved = modelMap[m[1]?.trim() ?? ""] ?? m[1] ?? ""
        await exec(
          `jq '.agents.defaults.model.primary = "${resolved}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
        )
        p.log.success(`Model set to ${resolved}`)
      },
    },
    {
      match: /quiet\s+hours?\s+(?:to\s+)?(\d{1,2}(?::\d{2})?)\s*-\s*(\d{1,2}(?::\d{2})?)/,
      apply: async (m) => {
        const start = m[1]?.includes(":") ? m[1] : `${m[1]}:00`
        const end = m[2]?.includes(":") ? m[2] : `${m[2]}:00`
        await exec(
          `jq '.agents.defaults.heartbeat.activeHours = {"start": "${start}", "end": "${end}"}' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
        )
        p.log.success(`Quiet hours set to ${start} - ${end}`)
      },
    },
    {
      match: /(?:change|set)\s+(?:the\s+)?(?:bot\s+)?name\s+to\s+(.+)/,
      apply: async (m) => {
        const name = m[1]?.trim() ?? ""
        await exec(
          `jq '.identity.name = "${name}"' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
        )
        p.log.success(`Name changed to ${name}`)
      },
    },
    {
      match: /(?:enable|disable)\s+(?:the\s+)?(.+?)(?:\s+integration)?$/,
      apply: async (m) => {
        const enable = lower.startsWith("enable")
        const name = m[1]?.trim().toLowerCase() ?? ""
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
        } else {
          p.log.warn(`Unknown integration: ${name}`)
        }
      },
    },
    {
      match: /(?:change|set)\s+(?:the\s+)?(?:gateway\s+)?port\s+to\s+(\d+)/,
      apply: async (m) => {
        const port = m[1] ?? "18789"
        await exec(
          `jq '.gateway.port = ${port}' ${ocDir}/openclaw.json > /tmp/oc.json && mv /tmp/oc.json ${ocDir}/openclaw.json`,
        )
        p.log.success(`Gateway port changed to ${port}`)
      },
    },
  ]

  for (const { match, apply } of patterns) {
    const m = lower.match(match)
    if (m) {
      await apply(m)
      return
    }
  }

  p.log.warn("Could not understand that request automatically.")
  p.log.message("Try running without arguments for interactive mode.")
}

main().catch((err) => {
  p.log.error(err.message ?? String(err))
  process.exit(1)
})
