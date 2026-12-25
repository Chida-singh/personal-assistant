import { Fragment } from "react";

const INLINE_RE =
  /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*)|\[[^\]]+\]\([^)]+\))/g;

function renderInline(text, keyPrefix) {
  const parts = [];
  let lastIndex = 0;
  let match;
  INLINE_RE.lastIndex = 0;

  while ((match = INLINE_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const k = `${keyPrefix}-${match.index}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code key={k} className="md-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      (token.startsWith("**") && token.endsWith("**")) ||
      (token.startsWith("__") && token.endsWith("__"))
    ) {
      parts.push(
        <strong key={k} className="md-strong">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={k} className="md-em">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("[")) {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (m && /^(https?:\/\/|mailto:)/i.test(m[2].trim())) {
        parts.push(
          <a
            key={k}
            href={m[2].trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {m[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export default function MarkdownText({ text }) {
  if (!text) return null;

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith("```")) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <pre key={`pre-${i}`} className="md-pre">
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      blocks.push(<div key={`sp-${i}`} className="md-spacer" />);
      i++;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(
        <div key={`h-${i}`} className={`md-h md-h${level}`}>
          {renderInline(headingMatch[2], `h${i}`)}
        </div>
      );
      i++;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={`q-${i}`} className="md-quote">
          {quoteLines.map((ql, idx) => (
            <Fragment key={idx}>
              {idx > 0 && <br />}
              {renderInline(ql, `q${i}-${idx}`)}
            </Fragment>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list / checklist
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*[-*]\s+/, "");
        const checkMatch = content.match(/^\[([ xX])\]\s+(.*)$/);
        if (checkMatch) {
          const checked = checkMatch[1].toLowerCase() === "x";
          items.push(
            <li key={`li-${i}`} className="md-li md-check-item">
              <span className={`md-checkbox${checked ? " checked" : ""}`} aria-hidden="true">
                {checked ? "✓" : ""}
              </span>
              <span className={checked ? "md-check-done" : ""}>
                {renderInline(checkMatch[2], `c${i}`)}
              </span>
            </li>
          );
        } else {
          items.push(
            <li key={`li-${i}`} className="md-li">
              {renderInline(content, `ul${i}`)}
            </li>
          );
        }
        i++;
      }
      const isChecklist = items.some((el) => el.props.className.includes("md-check-item"));
      blocks.push(
        <ul key={`ul-${i}`} className={`md-ul${isChecklist ? " md-checklist" : ""}`}>
          {items}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*\d+\.\s+/, "");
        items.push(
          <li key={`oli-${i}`} className="md-li">
            {renderInline(content, `ol${i}`)}
          </li>
        );
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="md-ol">
          {items}
        </ol>
      );
      continue;
    }

    // Plain paragraph line
    blocks.push(
      <div key={`p-${i}`} className="md-p">
        {renderInline(line, `p${i}`)}
      </div>
    );
    i++;
  }

  return <div className="md-content">{blocks}</div>;
}
