import { Link, useParams } from "react-router";
import { useResource } from "../api/context.ts";
import { usePreferences } from "../app/preferences.tsx";
import { Page } from "../components/layout/Page.tsx";
import { DemoTag, IncidentStatusTag, Service } from "../components/ui/Indicators.tsx";
import { Markdown } from "../components/ui/Markdown.tsx";
import { Panel } from "../components/ui/Panel.tsx";
import { Load } from "../components/ui/States.tsx";
import { articleCategoryLabel } from "../lib/articles.ts";
import { shortDate } from "../lib/format.ts";

export default function ArticlePage() {
  const { slug = "" } = useParams();
  const { workspaceId } = usePreferences().preferences;
  const resource = useResource(`article:${workspaceId}:${slug}`, async (api) => {
    const article = await api.getArticle(slug);
    const { items } = await api.listIncidents({ workspaceId, pageSize: 100 });
    const related = items.filter((i) =>
      i.affectedServices.some((service) => article.services.includes(service)),
    );
    return { article, related: related.slice(0, 5) };
  });
  return (
    <Page
      title={resource.data?.article.title ?? (resource.error ? "Article not found" : "Article")}
      crumbs={[{ to: "/knowledge", label: "Knowledge Base" }]}
    >
      <Load resource={resource} back={{ to: "/knowledge", label: "All articles" }}>
        {({ article, related }) => (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 xl:grid-cols-[minmax(0,44rem)_18rem] xl:justify-center">
            <article>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-fg-3">
                <DemoTag>Sample content</DemoTag>
                <span>{articleCategoryLabel[article.category]}</span>
                <span>Updated {shortDate(article.updatedAt)}</span>
              </div>
              <p className="mt-4 mb-6 border-b border-line pb-6 text-lg text-fg-2">
                {article.summary}
              </p>
              <Markdown>{article.body}</Markdown>
            </article>
            <aside aria-label="Related information" className="space-y-5">
              <Panel title="Services">
                <p className="flex flex-wrap gap-1.5">
                  {article.services.map((name) => (
                    <Service key={name} name={name} />
                  ))}
                </p>
              </Panel>
              <Panel title="Incidents on these services">
                {related.length ? (
                  <ul className="-mx-2 -mb-1">
                    {related.map((incident) => (
                      <li key={incident.id}>
                        <Link
                          to={`/incidents/${incident.id}`}
                          className="block rounded-md px-2 py-2 text-sm hover:bg-hover"
                        >
                          <span className="block font-medium">{incident.title}</span>
                          <span className="mt-0.5 flex items-center gap-3 text-xs text-fg-3">
                            {incident.ref} <IncidentStatusTag status={incident.status} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-fg-3">None in this workspace.</p>
                )}
              </Panel>
            </aside>
          </div>
        )}
      </Load>
    </Page>
  );
}
