// Skill registry - the installable capabilities agents can learn at runtime.
// Seeded from the user's curated list; each pack is credited to its source.

import type { Skill, SkillCategory } from "./types";

export const CATEGORY_META: Record<SkillCategory, { label: string; tone: string }> = {
  developer: { label: "Developer", tone: "paused" },
  design: { label: "Design", tone: "review" },
  marketing: { label: "Marketing", tone: "accent" },
  social: { label: "Social", tone: "working" },
  finance: { label: "Finance", tone: "awaiting" },
  operations: { label: "Small Business", tone: "idle" },
  legal: { label: "Legal", tone: "blocked" },
};

function s(
  id: string, name: string, pack: string, packUrl: string,
  category: SkillCategory, blurb: string,
): Skill {
  return { id, name, pack, packUrl, category, blurb };
}

export const SKILLS: Skill[] = [
  // ---- Developer (single-purpose skills) ----
  s("superpowers", "Superpowers", "obra/superpowers", "https://github.com/obra/superpowers",
    "developer", "Battle-tested workflow superpowers: TDD, debugging, planning, and review discipline."),
  s("context7", "Context7", "upstash/context7", "https://github.com/upstash/context7",
    "developer", "Pulls fresh, version-accurate library docs into the agent's context window."),
  s("skill-creator", "Skill Creator", "anthropics/skills", "https://github.com/anthropics/skills",
    "developer", "Writes new agent skills from a description, with proper structure and triggers."),
  s("mcp-builder", "MCP Builder", "anthropics/skills", "https://github.com/anthropics/skills",
    "developer", "Designs and scaffolds MCP servers so agents gain new tools safely."),
  s("webapp-testing", "Webapp Testing", "anthropics/skills", "https://github.com/anthropics/skills",
    "developer", "Drives a real browser to test web apps end to end and report failures."),
  s("claude-mem", "Claude-Mem", "thedotmack/claude-mem", "https://github.com/thedotmack/claude-mem",
    "developer", "Persistent memory across sessions: decisions, gotchas, and project lore."),

  // ---- Design ----
  s("ui-ux-pro-max", "UI UX Pro Max", "nextlevelbuilder/ui-ux-pro-max-skill", "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill",
    "design", "Senior product-designer judgment: layout, hierarchy, and interaction critique."),
  s("taste", "Taste", "Leonxlnx/taste-skill", "https://github.com/Leonxlnx/taste-skill",
    "design", "Anti-generic design enforcement: kills default-looking UI on sight."),
  s("frontend-design", "Frontend Design", "Leonxlnx/taste-skill", "https://github.com/Leonxlnx/taste-skill",
    "design", "Distinctive, production-grade frontend builds with real polish."),
  s("transitions", "Transitions", "Jakubantalik/transitions.dev", "https://github.com/Jakubantalik/transitions.dev",
    "design", "Motion vocabulary: page and element transitions that feel physical."),
  s("web-artifacts", "Web Artifacts", "anthropics/skills", "https://github.com/anthropics/skills",
    "design", "Builds self-contained interactive web artifacts and prototypes."),
  s("brand-guidelines", "Brand Guidelines", "anthropics/skills", "https://github.com/anthropics/skills",
    "design", "Codifies and enforces brand systems: color, type, voice, usage rules."),

  // ---- Marketing (representative skills from the 45-skill suite) ----
  s("copywriting", "Copywriting", "Marketing Suite - 45 skills", "https://github.com/coreyhaines31/marketingskills",
    "marketing", "Landing pages, ads, and email copy that sounds like a person wrote it."),
  s("seo-audit", "SEO Audit", "Marketing Suite - 45 skills", "https://github.com/coreyhaines31/marketingskills",
    "marketing", "Technical and content SEO review with prioritized fixes."),
  s("lead-magnet", "Lead Magnet Builder", "Marketing Suite - 45 skills", "https://github.com/coreyhaines31/marketingskills",
    "marketing", "Designs and drafts lead magnets that convert readers to subscribers."),
  s("positioning", "Positioning Sprint", "Marketing Suite - 45 skills", "https://github.com/coreyhaines31/marketingskills",
    "marketing", "Sharpens category, wedge, and messaging against named competitors."),
  s("launch-plan", "Launch Plan", "Marketing Suite - 45 skills", "https://github.com/coreyhaines31/marketingskills",
    "marketing", "Coordinates channels, assets, and timing for a product launch."),

  // ---- Social (representative skills from the 17-skill suite) ----
  s("post-writer", "Post Writer", "Social Media Suite - 17 skills", "https://github.com/charlie947/social-media-skills",
    "social", "Writes platform-native posts in the company's voice, with hooks."),
  s("reels-script", "Reels Scriptwriter", "Social Media Suite - 17 skills", "https://github.com/charlie947/social-media-skills",
    "social", "30-second video scripts: hook, beat sheet, and caption."),
  s("thumbnail-brief", "Thumbnail Brief", "Social Media Suite - 17 skills", "https://github.com/charlie947/social-media-skills",
    "social", "Art-directs thumbnails with composition and contrast notes."),
  s("content-calendar", "Content Calendar", "Social Media Suite - 17 skills", "https://github.com/charlie947/social-media-skills",
    "social", "Plans a week of cross-platform posts tied to launches and moments."),

  // ---- Finance pack ----
  s("statement-import", "Statement Import", "Finance Pack - 8 skills", "https://claude.com/plugins/finance",
    "finance", "Parses bank and card statements into clean ledgers."),
  s("reconciliation", "Reconciliation", "Finance Pack - 8 skills", "https://claude.com/plugins/finance",
    "finance", "Matches payouts to invoices and flags discrepancies."),
  s("audit-prep", "Audit Prep", "Finance Pack - 8 skills", "https://claude.com/plugins/finance",
    "finance", "Assembles the evidence pack auditors ask for, before they ask."),

  // ---- Small business pack ----
  s("cash-flow", "Cash Flow Forecast", "Small Business Pack - 31 skills", "https://claude.com/plugins/small-business",
    "operations", "Rolling 13-week cash forecast with runway alerts."),
  s("payroll", "Payroll Run", "Small Business Pack - 31 skills", "https://claude.com/plugins/small-business",
    "operations", "Prepares payroll: hours, withholdings, and approval summary."),
  s("invoicing", "Invoicing", "Small Business Pack - 31 skills", "https://claude.com/plugins/small-business",
    "operations", "Drafts, sends, and chases invoices with polite persistence."),

  // ---- Legal pack ----
  s("contract-review", "Contract Review", "Legal Pack - 9 skills", "https://claude.com/plugins/legal",
    "legal", "Redlines contracts against your playbook and flags odd clauses."),
  s("nda-draft", "NDA Drafting", "Legal Pack - 9 skills", "https://claude.com/plugins/legal",
    "legal", "Produces mutual or one-way NDAs from your standard template."),
  s("compliance-check", "Compliance Check", "Legal Pack - 9 skills", "https://claude.com/plugins/legal",
    "legal", "Maps a feature or campaign against the regulations that touch it."),
];

export function skillByName(name: string): Skill | undefined {
  return SKILLS.find((x) => x.name === name);
}
