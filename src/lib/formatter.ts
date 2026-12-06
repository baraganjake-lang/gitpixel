export function formatCode(content: string, language: string): string {
  const lang = language.toLowerCase();

  if (lang === 'json') {
    try {
      return JSON.stringify(JSON.parse(content), null, 2) + '\n';
    } catch {
      return content;
    }
  }

  if (lang === 'css') {
    let out = content
      .replace(/\s*{\s*/g, ' {\n  ')
      .replace(/;\s*/g, ';\n  ')
      .replace(/\s*}\s*/g, '\n}\n\n')
      .replace(/\n\s+\n}/g, '\n}')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return out + '\n';
  }

  if (lang === 'html' || lang === 'xml') {
    const tokens = content
      .replace(/>\s+</g, '><')
      .replace(/</g, '\n<')
      .replace(/>/g, '>\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const voidTags = new Set(['meta', 'link', 'img', 'input', 'br', 'hr', 'source', '!doctype']);
    let indent = 0;
    const lines: string[] = [];

    for (const token of tokens) {
      if (token.startsWith('</')) {
        indent = Math.max(0, indent - 1);
      }
      lines.push('  '.repeat(indent) + token);
      if (
        token.startsWith('<') &&
        !token.startsWith('</') &&
        !token.startsWith('<!') &&
        !token.endsWith('/>')
      ) {
        const tagMatch = token.match(/^<([a-zA-Z0-9-]+)/);
        const tag = tagMatch ? tagMatch[1].toLowerCase() : '';
        if (tag && !voidTags.has(tag)) {
          indent += 1;
        }
      }
    }
    return lines.join('\n') + '\n';
  }

  // Brace-based languages (JS, TS, Java, C++, C#, PHP, Rust, Go)
  if (
    ['javascript', 'typescript', 'java', 'cpp', 'csharp', 'php', 'rust', 'go'].includes(lang)
  ) {
    const rawLines = content.replace(/\r\n/g, '\n').split('\n');
    let indent = 0;
    const formatted: string[] = [];

    for (const rawLine of rawLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (formatted.length > 0 && formatted[formatted.length - 1] !== '') {
          formatted.push('');
        }
        continue;
      }

      if (trimmed.startsWith('}') || trimmed.startsWith(']') || trimmed.startsWith(')')) {
        indent = Math.max(0, indent - 1);
      }

      formatted.push('  '.repeat(indent) + trimmed);

      const opens = (trimmed.match(/[{[(]/g) || []).length;
      const closes = (trimmed.match(/[}\])]/g) || []).length;
      const startsWithClose =
        trimmed.startsWith('}') || trimmed.startsWith(']') || trimmed.startsWith(')');
      const net = opens - closes + (startsWithClose ? 1 : 0);
      indent = Math.max(0, indent + net);
    }

    return formatted.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
  }

  // Fallback: normalize line endings & trailing whitespace
  return (
    content
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.replace(/\s+$/, ''))
      .join('\n')
      .trimEnd() + '\n'
  );
}
