import type { PresetProfile } from "./types"

export const PRESETS: PresetProfile[] = [
  {
    name: "Solo Founder",
    description:
      "Full-stack assistant for solo founders. Email triage, calendar prep, GitHub/Linear monitoring, daily briefs, Product Hunt scout. All integrations enabled.",
    config: {
      identity: { name: "Javis", emoji: ":crab:", theme: "resourceful founder's right hand" },
      gmail: { enabled: true, triageLabels: ["URGENT", "TO_RESPOND", "FYI", "NEWSLETTERS"], urgentSenders: [] } as any,
      calendar: { enabled: true, prepMinutes: 30 },
      github: { enabled: true } as any,
      linear: { enabled: true } as any,
      vercel: { enabled: true } as any,
      browser: { enabled: true, headless: true } as any,
      heartbeat: {
        intervalMinutes: 30,
        activeStart: "07:00",
        activeEnd: "23:00",
        checks: ["email", "calendar", "linear", "github"],
      },
    },
  },
  {
    name: "Dev Team Lead",
    description:
      "PR reviews, CI monitoring, Linear sprint tracking, daily standups. Less email, more code.",
    config: {
      identity: { name: "Claw", emoji: ":wrench:", theme: "senior engineering lead, code-first" },
      gmail: { enabled: false } as any,
      calendar: { enabled: true, prepMinutes: 15 },
      github: { enabled: true } as any,
      linear: { enabled: true } as any,
      vercel: { enabled: true } as any,
      browser: { enabled: true, headless: true } as any,
      heartbeat: {
        intervalMinutes: 15,
        activeStart: "09:00",
        activeEnd: "22:00",
        checks: ["github", "linear", "vercel"],
      },
    },
  },
  {
    name: "Research Assistant",
    description:
      "Focused on web research, content curation, Product Hunt scouting, and report generation. Minimal dev integrations.",
    config: {
      identity: { name: "Scout", emoji: ":mag:", theme: "research analyst and content scout" },
      gmail: { enabled: false } as any,
      calendar: { enabled: false, prepMinutes: 0 },
      github: { enabled: false } as any,
      linear: { enabled: false } as any,
      vercel: { enabled: false } as any,
      browser: { enabled: true, headless: true } as any,
      search: { perplexityEnabled: true } as any,
      heartbeat: {
        intervalMinutes: 60,
        activeStart: "08:00",
        activeEnd: "22:00",
        checks: [],
      },
    },
  },
  {
    name: "Minimal (Telegram Only)",
    description:
      "Just Telegram + AI. No integrations. Add features later using natural language config.",
    config: {
      identity: { name: "Bot", emoji: ":robot:", theme: "helpful and concise" },
      gmail: { enabled: false } as any,
      calendar: { enabled: false, prepMinutes: 0 },
      github: { enabled: false } as any,
      linear: { enabled: false } as any,
      vercel: { enabled: false } as any,
      browser: { enabled: false, headless: true } as any,
      heartbeat: {
        intervalMinutes: 0,
        activeStart: "00:00",
        activeEnd: "23:59",
        checks: [],
      },
    },
  },
  {
    name: "Custom (Build from scratch)",
    description: "Pick and choose every integration, schedule, and behavior yourself.",
    config: {},
  },
]
