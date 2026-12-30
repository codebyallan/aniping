import { useMemo } from "react";
import Markdown, { type Components, type UrlTransform } from "react-markdown";

import { isSafeHttpsUrl } from "@/services/url";

const ALLOWED_ELEMENTS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "ul",
  "ol",
  "li",
  "strong",
  "em",
  "code",
  "pre",
  "a",
  "blockquote",
  "br",
  "hr",
] as const;

const safeUrlTransform: UrlTransform = (url) => (isSafeHttpsUrl(url) ? url : "");

interface ReleaseNotesMarkdownProps {
  notes: string;
  onOpenLink: (url: string) => void;
}

export function ReleaseNotesMarkdown({ notes, onOpenLink }: ReleaseNotesMarkdownProps) {
  const components = useMemo<Components>(
    () => ({
      h1: ({ node: _node, children }) => (
        <h1 className="mt-3 mb-1.5 text-sm font-semibold text-foreground [overflow-wrap:anywhere] first:mt-0">
          {children}
        </h1>
      ),
      h2: ({ node: _node, children }) => (
        <h2 className="mt-3 mb-1.5 text-sm font-semibold text-foreground [overflow-wrap:anywhere] first:mt-0">
          {children}
        </h2>
      ),
      h3: ({ node: _node, children }) => (
        <h3 className="mt-2.5 mb-1 text-xs font-semibold text-foreground [overflow-wrap:anywhere] first:mt-0">
          {children}
        </h3>
      ),
      h4: ({ node: _node, children }) => (
        <h4 className="mt-2.5 mb-1 text-xs font-medium text-foreground/90 [overflow-wrap:anywhere] first:mt-0">
          {children}
        </h4>
      ),
      h5: ({ node: _node, children }) => (
        <h5 className="mt-2 mb-1 text-xs font-medium text-foreground/90 [overflow-wrap:anywhere] first:mt-0">
          {children}
        </h5>
      ),
      h6: ({ node: _node, children }) => (
        <h6 className="mt-2 mb-1 text-xs font-medium text-foreground/85 [overflow-wrap:anywhere] first:mt-0">
          {children}
        </h6>
      ),
      p: ({ node: _node, children }) => (
        <p className="my-1.5 [overflow-wrap:anywhere] first:mt-0 last:mb-0">{children}</p>
      ),
      ul: ({ node: _node, children }) => (
        <ul className="my-1.5 list-disc space-y-1 pl-4 first:mt-0 last:mb-0 [&_ol]:mt-1 [&_ul]:mt-1">
          {children}
        </ul>
      ),
      ol: ({ node: _node, children }) => (
        <ol className="my-1.5 list-decimal space-y-1 pl-4 first:mt-0 last:mb-0 [&_ol]:mt-1 [&_ul]:mt-1">
          {children}
        </ol>
      ),
      li: ({ node: _node, children }) => (
        <li className="[overflow-wrap:anywhere] marker:text-muted-foreground/70">
          {children}
        </li>
      ),
      strong: ({ node: _node, children }) => (
        <strong className="font-semibold text-foreground">{children}</strong>
      ),
      em: ({ node: _node, children }) => <em className="italic">{children}</em>,
      code: ({ node: _node, children }) => (
        <code className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[11px] text-foreground [overflow-wrap:anywhere]">
          {children}
        </code>
      ),
      pre: ({ node: _node, children }) => (
        <pre className="my-2 max-w-full overflow-x-auto rounded-lg border border-border/80 bg-background/70 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-foreground first:mt-0 last:mb-0 [&_code]:rounded-none [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-[11px] [&_code]:leading-relaxed [&_code]:whitespace-pre [&_code]:[overflow-wrap:normal]">
          {children}
        </pre>
      ),
      blockquote: ({ node: _node, children }) => (
        <blockquote className="my-2 border-l-2 border-primary/50 pl-3 text-muted-foreground [overflow-wrap:anywhere] first:mt-0 last:mb-0">
          {children}
        </blockquote>
      ),
      hr: ({ node: _node }) => <hr className="my-3 border-border/70" />,
      a: ({ node: _node, href, children }) => {
        if (typeof href !== "string" || !isSafeHttpsUrl(href)) {
          return <span className="[overflow-wrap:anywhere]">{children}</span>;
        }
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            title={href}
            onClick={(event) => {
              event.preventDefault();
              onOpenLink(href);
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault();
                onOpenLink(href);
              }
            }}
            className="rounded-sm text-primary underline decoration-primary/50 underline-offset-2 transition-colors [overflow-wrap:anywhere] hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none"
          >
            {children}
          </a>
        );
      },
    }),
    [onOpenLink],
  );

  return (
    <div className="min-w-0 max-w-full text-xs leading-relaxed text-muted-foreground">
      <Markdown
        allowedElements={ALLOWED_ELEMENTS}
        skipHtml
        urlTransform={safeUrlTransform}
        components={components}
      >
        {notes}
      </Markdown>
    </div>
  );
}
