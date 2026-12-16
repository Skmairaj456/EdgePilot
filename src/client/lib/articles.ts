import type { Article } from "../api/types.ts";

export const articleCategoryLabel: Record<Article["category"], string> = {
  playbook: "Playbook",
  troubleshooting: "Troubleshooting",
  service: "Service guide",
};
