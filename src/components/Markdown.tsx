import { memo, useMemo, type MouseEvent } from "react";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import { renderMarkdown } from "@/lib/markdown";

interface MarkdownProps {
  content: string;
  onJobshopLink?: (kind: JobshopLinkKind, id: string) => void;
}

export const Markdown = memo(function Markdown({ content, onJobshopLink }: MarkdownProps) {
  const html = useMemo(() => renderMarkdown(content), [content]);

  function handleClick(e: MouseEvent<HTMLDivElement>) {
    if (!onJobshopLink) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const anchor = (e.target as HTMLElement | null)?.closest("a");
    if (!anchor) return;
    const kind = anchor.getAttribute("data-jobshop-kind") as JobshopLinkKind | null;
    const id = anchor.getAttribute("data-jobshop-id");
    if (kind && id) {
      e.preventDefault();
      onJobshopLink(kind, id);
    }
  }

  return (
    <div className="js-markdown" onClick={handleClick} dangerouslySetInnerHTML={{ __html: html }} />
  );
});
