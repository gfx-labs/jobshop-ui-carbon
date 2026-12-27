import { Fragment } from "react";
import { parseInlineLinks, type JobshopLinkKind } from "@/lib/jobshopLinks";

interface InlineTextProps {
  text: string | undefined | null;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
}

export function InlineText({ text, onJobshopLink }: InlineTextProps) {
  const parts = parseInlineLinks(text);
  if (parts.length === 0) return null;

  return (
    <>
      {parts.map((part, idx) => {
        if (!part.link) {
          return <Fragment key={idx}>{part.text}</Fragment>;
        }
        const { href, external, jobshop } = part.link;
        if (jobshop) {
          return (
            <a
              key={idx}
              href={href}
              className="js-inline-link js-mono"
              data-jobshop-kind={jobshop.kind}
              data-jobshop-id={jobshop.id}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                if (onJobshopLink) {
                  e.preventDefault();
                  onJobshopLink(jobshop.kind, jobshop.id);
                }
              }}
            >
              {part.text}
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
          >
            {part.text}
          </a>
        );
      })}
    </>
  );
}
