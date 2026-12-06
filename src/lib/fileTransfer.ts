import JSZip from 'jszip';
import type { RepoFile } from '../types';

const BINARY_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'ico',
  'bmp',
  'tiff',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'pdf',
  'exe',
  'dll',
  'so',
  'dylib',
  'bin',
  'dat',
  'mp3',
  'wav',
  'ogg',
  'mp4',
  'webm',
  'mov',
  'avi',
  'zip',
  'tar',
  'gz',
  '7z',
  'rar',
  'pyc',
  'class',
  'jar',
  'wasm',
]);

const SKIP_SEGMENTS = new Set(['__MACOSX', '.git', 'node_modules', '.DS_Store', 'Thumbs.db']);

function isIgnoredEntry(entryPath: string): boolean {
  const normalized = entryPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.endsWith('/')) return true;
  const parts = normalized.split('/');
  if (parts.some((p) => SKIP_SEGMENTS.has(p))) return true;
  const ext = normalized.split('.').pop()?.toLowerCase() || '';
  if (ext && BINARY_EXTENSIONS.has(ext) && parts[parts.length - 1].includes('.')) {
    return true;
  }
  return false;
}

function hasNullBytes(text: string): boolean {
  return text.includes('\u0000');
}

export interface ParsedImportResult {
  files: Array<{ path: string; content: string }>;
  skippedCount: number;
  sourceSummary: string;
}

export async function parseImportedFiles(
  fileList: FileList | File[]
): Promise<ParsedImportResult> {
  const inputFiles = Array.from(fileList);
  const collected: Array<{ path: string; content: string }> = [];
  let skippedCount = 0;
  const labels: string[] = [];

  for (const file of inputFiles) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      labels.push(file.name);
      const buffer = await file.arrayBuffer();
      const zip = await JSZip.loadAsync(buffer);
      const zipEntries: Array<{ rawPath: string; entry: JSZip.JSZipObject }> = [];

      zip.forEach((relativePath, zipEntry) => {
        if (zipEntry.dir || isIgnoredEntry(relativePath)) {
          if (!zipEntry.dir) skippedCount += 1;
          return;
        }
        zipEntries.push({
          rawPath: relativePath.replace(/\\/g, '/').replace(/^\/+/, ''),
          entry: zipEntry,
        });
      });

      // Strip single shared root wrapper folder if every file sits inside it (e.g., repo-main/index.html)
      let sharedPrefix = '';
      if (zipEntries.length > 0 && zipEntries.every((e) => e.rawPath.includes('/'))) {
        const firstSeg = zipEntries[0].rawPath.split('/')[0];
        if (firstSeg && zipEntries.every((e) => e.rawPath.startsWith(`${firstSeg}/`))) {
          sharedPrefix = `${firstSeg}/`;
        }
      }

      for (const item of zipEntries) {
        if (collected.length >= 150) {
          skippedCount += 1;
          continue;
        }
        const cleanPath = sharedPrefix
          ? item.rawPath.slice(sharedPrefix.length)
          : item.rawPath;
        if (!cleanPath) continue;

        try {
          const text = await item.entry.async('string');
          if (text.length > 1_000_000 || hasNullBytes(text)) {
            skippedCount += 1;
            continue;
          }
          collected.push({ path: cleanPath, content: text });
        } catch {
          skippedCount += 1;
        }
      }
    } else {
      if (file.size > 1_000_000) {
        skippedCount += 1;
        continue;
      }
      const ext = lower.split('.').pop() || '';
      if (ext && BINARY_EXTENSIONS.has(ext) && file.name.includes('.')) {
        skippedCount += 1;
        continue;
      }
      try {
        const text = await file.text();
        if (hasNullBytes(text)) {
          skippedCount += 1;
          continue;
        }
        const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
        const cleanPath = (rel || file.name).replace(/\\/g, '/').replace(/^\/+/, '');
        collected.push({ path: cleanPath, content: text });
        labels.push(file.name);
      } catch {
        skippedCount += 1;
      }
    }
  }

  const deduped = new Map<string, { path: string; content: string }>();
  for (const f of collected) {
    deduped.set(f.path, f);
  }

  return {
    files: Array.from(deduped.values()),
    skippedCount,
    sourceSummary: labels.slice(0, 3).join(', ') + (labels.length > 3 ? ` +${labels.length - 3}` : ''),
  };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportProjectAsZip(
  repoName: string,
  branch: string,
  files: RepoFile[]
): Promise<void> {
  const zip = new JSZip();
  for (const file of files) {
    const cleanPath = file.path.replace(/^\/+/, '');
    if (!cleanPath) continue;
    zip.file(cleanPath, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const safeName = repoName.replace(/[^a-z0-9._-]+/gi, '-');
  const safeBranch = branch.replace(/[^a-z0-9._-]+/gi, '-');
  triggerDownload(blob, `${safeName}-${safeBranch}.zip`);
}

export function exportBundledHtml(
  repoName: string,
  files: RepoFile[],
  activeFile: RepoFile | null
): void {
  const fileMap = new Map(files.map((f) => [f.path.replace(/^(\.\/|\/)+/, ''), f]));
  const htmlFile =
    (activeFile?.language === 'html' ? activeFile : null) ||
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.language === 'html');

  let output = '';
  let downloadName = `${repoName}.html`;

  if (htmlFile) {
    output = htmlFile.content;
    const baseName = htmlFile.path.split('/').pop() || `${repoName}.html`;
    downloadName = baseName.toLowerCase().endsWith('.html') ? baseName : `${baseName}.html`;

    output = output.replace(
      /<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi,
      (match, href: string) => {
        if (/^https?:\/\//i.test(href)) return match;
        const cleanHref = href.replace(/^(\.\/|\/)+/, '');
        const cssFile = fileMap.get(cleanHref);
        if (!cssFile) return match;
        return `<style>\n${cssFile.content}\n</style>`;
      }
    );

    output = output.replace(
      /<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
      (match, src: string) => {
        if (/^https?:\/\//i.test(src)) return match;
        const cleanSrc = src.replace(/^(\.\/|\/)+/, '');
        const jsFile = fileMap.get(cleanSrc);
        if (!jsFile) return match;
        return `<script>\n${jsFile.content}\n</script>`;
      }
    );
  } else {
    const cssBlocks = files
      .filter((f) => f.language === 'css')
      .map((f) => `/* ${f.path} */\n${f.content}`)
      .join('\n\n');
    const jsBlocks = files
      .filter((f) => f.language === 'javascript')
      .map((f) => `// ${f.path}\n${f.content}`)
      .join('\n\n');
    output = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${repoName}</title>
  <style>
${cssBlocks}
  </style>
</head>
<body>
  <script>
${jsBlocks}
  </script>
</body>
</html>`;
  }

  triggerDownload(new Blob([output], { type: 'text/html;charset=utf-8' }), downloadName);
}

export function exportSingleFile(file: RepoFile): void {
  const filename = file.path.split('/').pop() || 'code.txt';
  triggerDownload(new Blob([file.content], { type: 'text/plain;charset=utf-8' }), filename);
}
