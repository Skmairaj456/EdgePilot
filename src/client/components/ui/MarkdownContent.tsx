import ReactMarkdown from "react-markdown";
import { Link } from "react-router";
import remarkGfm from "remark-gfm";

/** Load through Markdown.tsx. Raw HTML stays text, and images are dropped, so a reply cannot track readers. */
export default function MarkdownContent({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        disallowedElements={["img"]}
        components={{
          h1: ({ children: text }) => <h2>{text}</h2>,
          a: ({ href = "", children: text }) =>
            href.startsWith("/") ? (
              <Link to={href}>{text}</Link>
            ) : (
              <a href={href} target="_blank" rel="noreferrer">
                {text}
              </a>
            ),
          // Wide tables and code scroll on their own, and the keyboard has to be able to reach them.
          table: ({ children: rows }) => (
            <div className="overflow-x-auto" tabIndex={0}>
              <table>{rows}</table>
            </div>
          ),
          pre: ({ children: code }) => <pre tabIndex={0}>{code}</pre>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
