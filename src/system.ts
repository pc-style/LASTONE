import * as p from "@clack/prompts"
import pc from "picocolors"
import { exec, commandExists } from "./utils"

interface DepStatus {
  name: string
  installed: boolean
  version: string
}

function shQuote(s: string): string {
  // Safe single-quote wrapper for shell args.
  return `'${s.replace(/'/g, `'\"'\"'`)}'`
}

async function linkOpenClawBinary(): Promise<void> {
  // Bun global installs are per-user (~/.bun/bin). We link into /usr/bin so
  // systemd and other users can run `openclaw` without PATH gymnastics.
  const { stdout: binDir, exitCode } = await exec("bun pm bin -g", {
    silent: true,
  })
  if (exitCode !== 0 || !binDir.trim()) {
    throw new Error("Could not determine Bun global bin dir (bun pm bin -g)")
  }

  const src = `${binDir.trim()}/openclaw`
  const { exitCode: ok } = await exec(`test -x ${shQuote(src)}`, {
    silent: true,
  })
  if (ok !== 0) {
    throw new Error(`OpenClaw binary not found at ${src}`)
  }

  await exec(`ln -sf ${shQuote(src)} /usr/bin/openclaw`)
}

export async function checkSystemDeps(): Promise<DepStatus[]> {
  const deps: DepStatus[] = []

  const checks = [
    { name: "docker", cmd: "docker --version" },
    { name: "docker-compose", cmd: "docker compose version" },
    { name: "node", cmd: "node --version" },
    { name: "bun", cmd: "bun --version" },
    { name: "git", cmd: "git --version" },
    { name: "jq", cmd: "jq --version" },
    { name: "sqlite3", cmd: "sqlite3 --version" },
    { name: "chromium", cmd: "chromium-browser --version || chromium --version" },
    { name: "gcloud", cmd: "gcloud --version 2>/dev/null | head -1" },
    { name: "curl", cmd: "curl --version | head -1" },
    { name: "openclaw", cmd: "openclaw --version" },
  ]

  for (const check of checks) {
    const { stdout, exitCode } = await exec(check.cmd, { silent: true })
    deps.push({
      name: check.name,
      installed: exitCode === 0,
      version: exitCode === 0 ? stdout.split("\n")[0] ?? "" : "",
    })
  }

  return deps
}

export async function installSystemDeps(deps: DepStatus[]): Promise<void> {
  const missing = deps.filter((d) => !d.installed)

  if (missing.length === 0) {
    p.log.success("All system dependencies already installed")
    return
  }

  p.log.info(`Missing: ${missing.map((d) => pc.yellow(d.name)).join(", ")}`)

  const toInstall = await p.multiselect({
    message: "Select dependencies to install:",
    required: false,
    options: missing.map((d) => ({
      value: d.name,
      label: d.name,
      hint: getInstallHint(d.name),
    })),
    initialValues: missing.map((d) => d.name),
  })

  if (p.isCancel(toInstall)) {
    p.cancel("Skipping dependency installation")
    return
  }

  const s = p.spinner()

  for (const dep of toInstall) {
    s.start(`Installing ${dep}...`)
    try {
      await installDep(dep)
      s.stop(`${dep} installed`)
    } catch {
      s.stop(`Failed to install ${dep}`, 1)
      p.log.warn(`You may need to install ${dep} manually`)
    }
  }
}

function getInstallHint(dep: string): string {
  const hints: Record<string, string> = {
    docker: "Container runtime for deployment",
    "docker-compose": "Multi-container orchestration",
    node: "Node.js 22 (required by OpenClaw)",
    bun: "Fast JS runtime (this script uses it)",
    git: "Version control",
    jq: "JSON processor for config editing",
    sqlite3: "Memory database inspection",
    chromium: "Headless browser for web tasks",
    gcloud: "GCP CLI for Gmail Pub/Sub, Calendar",
    curl: "HTTP client",
    openclaw: "The AI gateway itself",
  }
  return hints[dep] ?? ""
}

async function installDep(dep: string): Promise<void> {
  if (dep === "openclaw") {
    const ok = await installOpenClaw()
    if (!ok) throw new Error("OpenClaw install failed")
    return
  }

  const commands: Record<string, string> = {
    docker: "curl -fsSL https://get.docker.com | sh && systemctl enable docker && systemctl start docker",
    "docker-compose": "apt-get install -y docker-compose-plugin",
    node: "curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs",
    bun: "curl -fsSL https://bun.sh/install | bash",
    git: "apt-get install -y git",
    jq: "apt-get install -y jq",
    sqlite3: "apt-get install -y sqlite3",
    chromium:
      "apt-get install -y chromium-browser fonts-liberation libappindicator3-1 libasound2 libatk-bridge2.0-0 libatk1.0-0 libcups2 libdbus-1-3 libgdk-pixbuf2.0-0 libnspr4 libnss3 libx11-xcb1 libxcomposite1 libxdamage1 libxrandr2 xdg-utils 2>/dev/null || apt-get install -y chromium",
    gcloud:
      'echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" > /etc/apt/sources.list.d/google-cloud-sdk.list && curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg | gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg && apt-get update && apt-get install -y google-cloud-cli',
    curl: "apt-get install -y curl",
  }

  const cmd = commands[dep]
  if (!cmd) throw new Error(`Unknown dependency: ${dep}`)

  const { exitCode, stderr } = await exec(cmd)
  if (exitCode !== 0) throw new Error(stderr)
}

export async function installOpenClaw(): Promise<boolean> {
  if (await commandExists("openclaw")) {
    const { stdout } = await exec("openclaw --version", { silent: true })
    p.log.success(`OpenClaw already installed: ${stdout}`)

    const update = await p.confirm({
      message: "Update to latest version?",
      initialValue: false,
    })

    if (!p.isCancel(update) && update) {
      const s = p.spinner()
      s.start("Updating OpenClaw...")
      const { exitCode } = await exec("bun add -g openclaw@latest")
      if (exitCode !== 0) {
        s.stop("OpenClaw update failed", 1)
        p.log.error("Try manually: bun add -g openclaw@latest")
        return false
      }
      try {
        await linkOpenClawBinary()
      } catch (e) {
        s.stop("OpenClaw update failed (link)", 1)
        p.log.error(String(e))
        return false
      }
      s.stop("OpenClaw updated")
    }
    return true
  }

  const s = p.spinner()
  s.start("Installing OpenClaw globally...")

  const { exitCode } = await exec("bun add -g openclaw@latest")
  if (exitCode !== 0) {
    s.stop("OpenClaw installation failed", 1)
    p.log.error("Try manually: bun add -g openclaw@latest")
    return false
  }

  try {
    await linkOpenClawBinary()
  } catch (e) {
    s.stop("OpenClaw installation failed (link)", 1)
    p.log.error(String(e))
    return false
  }

  s.stop("OpenClaw installed")
  return true
}

export async function createSystemUser(): Promise<string> {
  const user = "openclaw"
  const home = `/home/${user}`

  const { exitCode } = await exec(`id ${user}`, { silent: true })
  if (exitCode === 0) {
    p.log.success(`System user '${user}' already exists`)
  } else {
    await exec(`useradd -m -s /bin/bash -G docker ${user}`)
    p.log.success(`Created system user '${user}'`)
  }

  await exec(`usermod -aG docker ${user} 2>/dev/null || true`, { silent: true })

  return home
}
