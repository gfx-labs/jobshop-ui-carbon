import { Fragment, memo, useMemo } from "react";
import { parseInlineLinks, type JobshopLinkKind } from "@/lib/jobshopLinks";

interface InlineTextProps {
  text: string | undefined | null;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
}

export const InlineText = memo(function InlineText({ text, onJobshopLink }: InlineTextProps) {
  const parts = useMemo(() => parseInlineLinks(text), [text]);
  if (parts.length === 0) return null;

  return (
    <>
      {parts.map((part, idx) => {
        if (!part.link) {
          if (part.code) {
            return (
              <code key={idx} className="js-inline-code">
                {part.text}
              </code>
            );
          }
          return <Fragment key={idx}>{part.text}</Fragment>;
        }
        const { href, external, jobshop } = part.link;
        const label = part.code ? <code className="js-inline-code">{part.text}</code> : part.text;
        if (jobshop) {
          return (
            <a
              key={idx}
              href={href}
              className="js-inline-link js-mono"
              data-jobshop-kind={jobshop.kind}
              data-jobshop-id={jobshop.id}
              onClick={(e) => {
                e.stopPropagation();
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                if (onJobshopLink) {
                  e.preventDefault();
                  onJobshopLink(jobshop.kind, jobshop.id);
                }
              }}
            >
              {label}
            </a>
          );
        }
        return (
          <a
            key={idx}
            href={href}
            target={external ? "_blank" : undefined}
            rel={external ? "noopener noreferrer" : undefined}
            className="js-inline-link"
            onClick={(e) => e.stopPropagation()}
          >
            {label}
          </a>
        );
      })}
    </>
  );
});
