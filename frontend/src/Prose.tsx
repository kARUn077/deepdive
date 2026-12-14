import Markdown from "react-markdown";

/** Turns "[1]" or "[1, 2]" in model output into buttons that jump to the evidence. */
const linkCitations = (text: string) =>
  // The space before a citation is dropped so the number never wraps onto its own line.
  text.replace(/[ \t]*\[(\d+(?:\s*,\s*\d+)*)\]/g, (_, list: string) =>
    list
      .split(",")
      .map((n) => `[${n.trim()}](#cite-${n.trim()})`)
      .join(""),
  );

export default function Prose({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  return (
    <Markdown
      // Images are blocked: a web page being summarised must not be able to make us load URLs.
      disallowedElements={["img"]}
      components={{
        a({ href, children }) {
          const cite = href?.match(/^#cite-(\d+)$/);
          if (cite) {
            return (
              <button type="button" className="cite" aria-label={`Show citation ${cite[1]}`} onClick={() => onCite?.(Number(cite[1]))}>
                {children}
              </button>
            );
          }
          return (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          );
        },
      }}
    >
      {onCite ? linkCitations(text) : text}
    </Markdown>
  );
}
