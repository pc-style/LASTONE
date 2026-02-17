import pc from "picocolors"

export const BANNER = `
  ${pc.cyan(pc.bold("   ___                    ____ _"))}
  ${pc.cyan(pc.bold("  / _ \\ _ __   ___ _ __  / ___| | __ ___      __"))}
  ${pc.cyan(pc.bold(" | | | | '_ \\ / _ \\ '_ \\| |   | |/ _\` \\ \\ /\\ / /"))}
  ${pc.cyan(pc.bold(" | |_| | |_) |  __/ | | | |___| | (_| |\\ V  V /"))}
  ${pc.cyan(pc.bold("  \\___/| .__/ \\___|_| |_|\\____|_|\\__,_| \\_/\\_/"))}
  ${pc.cyan(pc.bold("       |_|"))}

  ${pc.dim("Personal AI Assistant - Interactive VPS Setup")}
`

export async function exec(
  cmd: string,
  opts?: { cwd?: string; silent?: boolean; env?: Record<string, string> },
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const proc = Bun.spawn(["bash", "-c", cmd], {
    cwd: opts?.cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...opts?.env },
  })

  const stdout = await new Response(proc.stdout).text()
  const stderr = await new Response(proc.stderr).text()
  const exitCode = await proc.exited

  if (!opts?.silent && exitCode !== 0 && stderr) {
    console.error(pc.dim(stderr.trim()))
  }

  return { stdout: stdout.trim(), stderr: stderr.trim(), exitCode }
}

export async function commandExists(cmd: string): Promise<boolean> {
  const { exitCode } = await exec(`command -v ${cmd}`, { silent: true })
  return exitCode === 0
}

export function generateToken(length = 48): string {
  const bytes = new Uint8Array(length / 2)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

export function generateUUID(): string {
  return crypto.randomUUID()
}

export function parseTime(time: string): { hour: string; minute: string } {
  const [hour, minute] = time.split(":")
  return { hour: hour ?? "07", minute: minute ?? "00" }
}

export function formatTable(
  rows: Array<[string, string]>,
  opts?: { indent?: number },
): string {
  const indent = " ".repeat(opts?.indent ?? 2)
  const maxKey = Math.max(...rows.map(([k]) => k.length))
  return rows
    .map(([key, value]) => {
      const pad = " ".repeat(maxKey - key.length + 2)
      return `${indent}${pc.cyan(key)}${pad}${value}`
    })
    .join("\n")
}

export function statusBadge(enabled: boolean): string {
  return enabled ? pc.green(pc.bold("ACTIVE")) : pc.dim("disabled")
}

export const TIMEZONES = [
  { value: "America/New_York", label: "Eastern US (New York)" },
  { value: "America/Chicago", label: "Central US (Chicago)" },
  { value: "America/Denver", label: "Mountain US (Denver)" },
  { value: "America/Los_Angeles", label: "Pacific US (Los Angeles)" },
  { value: "America/Sao_Paulo", label: "Brazil (Sao Paulo)" },
  { value: "Europe/London", label: "UK (London)" },
  { value: "Europe/Paris", label: "Central Europe (Paris)" },
  { value: "Europe/Berlin", label: "Central Europe (Berlin)" },
  { value: "Europe/Warsaw", label: "Central Europe (Warsaw)" },
  { value: "Europe/Istanbul", label: "Turkey (Istanbul)" },
  { value: "Asia/Dubai", label: "Gulf (Dubai)" },
  { value: "Asia/Kolkata", label: "India (Kolkata)" },
  { value: "Asia/Singapore", label: "Singapore" },
  { value: "Asia/Tokyo", label: "Japan (Tokyo)" },
  { value: "Asia/Shanghai", label: "China (Shanghai)" },
  { value: "Australia/Sydney", label: "Australia (Sydney)" },
  { value: "Pacific/Auckland", label: "New Zealand (Auckland)" },
]

export const MODELS = [
  {
    value: "anthropic/claude-sonnet-4-5",
    label: "Claude Sonnet 4.5",
    hint: "fast, cost-effective, great all-rounder",
  },
  {
    value: "anthropic/claude-opus-4-6",
    label: "Claude Opus 4.6",
    hint: "powerful reasoning, best for complex tasks",
  },
  {
    value: "openai/gpt-5.2",
    label: "GPT 5.2",
    hint: "latest OpenAI, strong at code",
  },
  {
    value: "openai/gpt-4o-mini",
    label: "GPT 4o mini",
    hint: "cheap + fast fallback",
  },
  {
    value: "openrouter/meta-llama/llama-3.3-70b-instruct:free",
    label: "Llama 3.3 70B (free via OpenRouter)",
    hint: "free tier, good for light tasks",
  },
  {
    value: "google/gemini-3-pro-preview",
    label: "Gemini 3 Pro (preview)",
    hint: "Google, strong general model",
  },
  {
    value: "google/gemini-3-flash-preview",
    label: "Gemini 3 Flash (preview)",
    hint: "Google, fast + cheap",
  },
]

export const PERSONALITY_PRESETS = [
  {
    value: "professional",
    label: "Professional Assistant",
    hint: "formal, structured, enterprise-ready",
    theme: "professional, structured, enterprise-grade executive assistant",
    style:
      "Use proper grammar. Formal tone in all channels. Structure responses with headers and bullet points.",
  },
  {
    value: "casual",
    label: "Casual Helper",
    hint: "lowercase, friendly, minimal",
    theme: "casual, friendly, gets things done without fuss",
    style:
      "Lowercase casual. Short sentences. Skip formalities. Use emojis sparingly but naturally.",
  },
  {
    value: "hacker",
    label: "Hacker/Dev Mode",
    hint: "technical, terse, code-first",
    theme: "technical, terse, code-first systems operator",
    style:
      "Terse. Code blocks over prose. Terminal-style output. No fluff. Prefer showing over telling.",
  },
  {
    value: "editorial",
    label: "Editorial/Creative",
    hint: "thoughtful, nuanced, writes well",
    theme: "thoughtful editorial voice with creative flair",
    style:
      "Write with care. Vary sentence length. Have opinions. Be direct but not blunt. No corporate speak.",
  },
  {
    value: "custom",
    label: "Custom (describe your own)",
    hint: "define personality from scratch",
    theme: "",
    style: "",
  },
]

export const INTEGRATION_CATEGORIES = [
  {
    value: "communication",
    label: "Communication",
    hint: "Telegram, Slack, Discord",
    icon: ">>",
  },
  {
    value: "email-calendar",
    label: "Email & Calendar",
    hint: "Gmail, Google Calendar",
    icon: ">>",
  },
  {
    value: "dev-tools",
    label: "Dev & Project Tools",
    hint: "GitHub, Linear, Vercel",
    icon: ">>",
  },
  {
    value: "research",
    label: "Research & Search",
    hint: "Brave, Perplexity, Browser",
    icon: ">>",
  },
  {
    value: "productivity",
    label: "Productivity",
    hint: "Notion, Dropbox, Notes",
    icon: ">>",
  },
]
