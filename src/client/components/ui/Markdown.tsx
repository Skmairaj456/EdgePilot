import { lazy, Suspense } from "react";

const MarkdownContent = lazy(() => import("./MarkdownContent.tsx"));

/** The Markdown library is large, so it loads on first use and the plain text shows meanwhile. */
export function Markdown({ children }: { children: string }) {
  return (
    <Suspense fallback={<div className="prose whitespace-pre-wrap">{children}</div>}>
      <MarkdownContent>{children}</MarkdownContent>
    </Suspense>
  );
}
