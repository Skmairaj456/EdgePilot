import { BookOpen, SearchX, ServerCog, Wrench } from "lucide-react";
import { Link } from "react-router";
import { useResource } from "../api/context.ts";
import type { Article } from "../api/types.ts";
import { Page } from "../components/layout/Page.tsx";
import { Button } from "../components/ui/Button.tsx";
import { SearchInput, Segmented } from "../components/ui/Fields.tsx";
import { Service } from "../components/ui/Indicators.tsx";
import { EmptyState, Load } from "../components/ui/States.tsx";
import { matches } from "../lib/analytics.ts";
import { ago } from "../lib/format.ts";
import { useFilters } from "../lib/useFilters.ts";

const icons = { playbook: BookOpen, troubleshooting: Wrench, service: ServerCog };
const categories: { value: Article["category"] | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "playbook", label: "Playbooks" },
  { value: "troubleshooting", label: "Troubleshooting" },
  { value: "service", label: "Services" },
];

function ArticleRow({ article }: { article: Article }) {
  const Icon = icons[article.category];
  return (
    <li className="relative flex gap-4 bg-panel p-4 transition-colors hover:bg-raised">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fg-3" />
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 className="font-medium">
          <Link
            to={`/knowledge/${article.slug}`}
            className="outline-offset-[-2px] after:absolute after:inset-0"
          >
            {article.title}
          </Link>
        </h2>
        <p className="mt-1 mb-3 text-sm text-fg-2">{article.summary}</p>
        <p className="mt-auto flex flex-wrap items-center gap-2 text-xs text-fg-3">
          {article.services.map((name) => (
            <Service key={name} name={name} />
          ))}
          <span className="ml-auto">Updated {ago(article.updatedAt).toLowerCase()}</span>
        </p>
      </div>
    </li>
  );
}

export default function KnowledgePage() {
  const filters = useFilters();
  const category = categories.find((c) => c.value === filters.get("category"))?.value ?? "all";
  const resource = useResource("articles", (api) => api.listArticles());
  return (
    <Page title="Knowledge Base">
      <div className="flex flex-wrap items-center gap-3">
        <SearchInput
          label="Search articles"
          value={filters.q}
          onChange={(value) => filters.set("q", value || null)}
          className="w-full sm:w-72"
        />
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label="Category"
            value={category}
            options={categories}
            onChange={(value) => filters.set("category", value === "all" ? null : value)}
          />
        </div>
      </div>
      <p className="text-sm text-fg-3">
        Sample content. These articles and commands describe a made-up company.
      </p>
      <Load resource={resource}>
        {(articles) => {
          const shown = articles.filter(
            (a) =>
              (category === "all" || a.category === category) &&
              matches(filters.q, a.title, a.summary, a.body, ...a.services),
          );
          return shown.length ? (
            <ul className="grid gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-2 lg:[&>:last-child:nth-child(odd)]:col-span-2">
              {shown.map((article) => (
                <ArticleRow key={article.slug} article={article} />
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border border-line bg-panel">
              <EmptyState
                icon={SearchX}
                title="No articles match"
                action={<Button onClick={filters.clear}>Clear search</Button>}
              >
                Search looks at titles, services, and the full text.
              </EmptyState>
            </div>
          );
        }}
      </Load>
    </Page>
  );
}
