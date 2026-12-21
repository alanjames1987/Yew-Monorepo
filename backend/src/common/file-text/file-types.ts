// Formats with their own parser. Everything else is read as plain text.
export type DocumentFormat = 'pdf' | 'docx' | 'xlsx' | 'pptx';

const DOCUMENT_MIME_TYPES: Record<DocumentFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const TEXT_EXTENSIONS = new Set([
  // Plain text and documentation
  'txt',
  'text',
  'md',
  'markdown',
  'mdx',
  'rst',
  'asciidoc',
  'adoc',

  // Subtitles and captions
  'srt',
  'sub',
  'vtt',
  'sbv',
  'ass',
  'ssa',

  // Data formats
  'csv',
  'tsv',
  'json',
  'jsonl',
  'ndjson',
  'xml',
  'yaml',
  'yml',
  'toml',

  // Configuration files
  'ini',
  'conf',
  'config',
  'cfg',
  'properties',
  'env',
  'envrc',

  // Web development
  'html',
  'htm',
  'xhtml',
  'css',
  'scss',
  'sass',
  'less',
  'js',
  'jsx',
  'ts',
  'tsx',
  'vue',
  'svelte',

  // Programming languages
  'py',
  'pyw',
  'pyi',
  'java',
  'c',
  'cpp',
  'cc',
  'cxx',
  'h',
  'hpp',
  'cs',
  'go',
  'rs',
  'rb',
  'php',
  'pl',
  'pm',
  'swift',
  'kt',
  'kts',
  'scala',
  'groovy',
  'lua',
  'r',
  'm',
  'mm',
  'dart',
  'ex',
  'exs',

  // Shell scripts
  'sh',
  'bash',
  'zsh',
  'fish',
  'csh',
  'tcsh',
  'ksh',
  'bat',
  'cmd',
  'ps1',

  // Database and query languages
  'sql',
  'psql',
  'mysql',
  'sqlite',
  'cql',
  'hql',

  // Markup and templates
  'svg',
  'mustache',
  'hbs',
  'handlebars',
  'ejs',
  'pug',
  'jade',
  'twig',
  'jinja',
  'jinja2',
  'liquid',

  // Documentation and notes
  'log',
  'readme',
  'changelog',
  'license',
  'authors',
  'contributors',

  // Other common text formats
  'diff',
  'patch',
  'dockerfile',
  'dockerignore',
  'gitignore',
  'editorconfig',
  'tfvars',
  'tf',
  'hcl',
  'proto',
  'graphql',
  'gql',
  'prisma',
  'makefile',
  'cmake',
  'gradle',
  'maven',
  'pom',
]);

const TEXT_MIME_TYPES: Record<string, string> = {
  // Plain text and documentation
  txt: 'text/plain',
  text: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  rst: 'text/x-rst',

  // Subtitles
  srt: 'text/srt',
  vtt: 'text/vtt',
  sub: 'text/plain',

  // Data formats
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  jsonl: 'application/jsonlines',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  toml: 'application/toml',

  // Configuration
  ini: 'text/plain',
  conf: 'text/plain',
  config: 'text/plain',
  cfg: 'text/plain',
  properties: 'text/plain',
  env: 'text/plain',

  // Web
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  jsx: 'text/javascript',
  ts: 'text/typescript',
  tsx: 'text/typescript',

  // Programming languages
  py: 'text/x-python',
  java: 'text/x-java',
  c: 'text/x-c',
  cpp: 'text/x-c++',
  h: 'text/x-c',
  cs: 'text/x-csharp',
  go: 'text/x-go',
  rs: 'text/x-rust',
  rb: 'text/x-ruby',
  php: 'text/x-php',

  // Shell scripts
  sh: 'text/x-shellscript',
  bash: 'text/x-shellscript',
  bat: 'text/x-batch',
  ps1: 'text/x-powershell',

  // Database
  sql: 'application/sql',

  // Logs
  log: 'text/plain',

  // Other
  svg: 'image/svg+xml',
  diff: 'text/x-diff',
  patch: 'text/x-patch',
};

/** Lowercase, without the period. Empty when the name has no extension. */
export function fileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot === -1) {
    return '';
  }
  return filename.slice(lastDot + 1).toLowerCase();
}

/**
 * Which parser a file needs, or null for plain text. The name wins; the MIME
 * type is for sources whose files don't always have an extension, like Drive.
 */
export function documentFormat(
  filename: string,
  mimeType?: string,
): DocumentFormat | null {
  const extension = fileExtension(filename);
  const formats = Object.keys(DOCUMENT_MIME_TYPES) as DocumentFormat[];
  const byName = formats.find((format) => {
    return format === extension;
  });
  if (byName) {
    return byName;
  }

  const byMimeType = formats.find((format) => {
    return DOCUMENT_MIME_TYPES[format] === mimeType;
  });
  return byMimeType ?? null;
}

/** Whether a file is worth downloading, judged by its name alone. */
export function isReadableFilename(filename: string): boolean {
  return (
    documentFormat(filename) !== null ||
    TEXT_EXTENSIONS.has(fileExtension(filename))
  );
}

export function mimeTypeForFilename(filename: string): string {
  const format = documentFormat(filename);
  if (format) {
    return DOCUMENT_MIME_TYPES[format];
  }
  return TEXT_MIME_TYPES[fileExtension(filename)] ?? 'text/plain';
}
