export type CodeFindingSeverity = 'note' | 'warning';

export interface CodeFinding {
  id: string;
  line: number;
  severity: CodeFindingSeverity;
  message: string;
  suggestion: string;
}

const MAX_LINE_LENGTH = 120;
const followUpMarker = /(?:\/\/|#|<!--|\/\*|\*)\s*(TODO|FIXME|HACK)\b/i;

export function inspectCode(code: string, language: string): CodeFinding[] {
  const findings: CodeFinding[] = [];
  const lines = code.split(/\r\n|\r|\n/);
  const isJavaScript = ['javascript', 'typescript', 'jsx', 'tsx'].includes(language.toLowerCase());
  const isPython = language.toLowerCase() === 'python';

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const marker = line.match(followUpMarker);

    if (marker) {
      findings.push({
        id: `follow-up-${lineNumber}`,
        line: lineNumber,
        severity: 'note',
        message: `${marker[1].toUpperCase()} marker needs follow-up.`,
        suggestion: 'Resolve the note or keep it as an intentional reminder.',
      });
    }

    if (/[ \t]+$/.test(line)) {
      findings.push({
        id: `trailing-space-${lineNumber}`,
        line: lineNumber,
        severity: 'note',
        message: 'Trailing whitespace.',
        suggestion: 'Remove spaces or tabs at the end of this line.',
      });
    }

    if (line.length > MAX_LINE_LENGTH) {
      findings.push({
        id: `long-line-${lineNumber}`,
        line: lineNumber,
        severity: 'note',
        message: `Long line (${line.length} characters).`,
        suggestion: `Consider wrapping this line near ${MAX_LINE_LENGTH} characters for easier review.`,
      });
    }

    if (isJavaScript && /\bconsole\.(?:log|debug)\s*\(/.test(line)) {
      findings.push({
        id: `console-debug-${lineNumber}`,
        line: lineNumber,
        severity: 'warning',
        message: 'Console debug output in snippet.',
        suggestion: 'Remove it or replace it with the logging approach used by the host application.',
      });
    }

    if (isJavaScript && /\bdebugger\s*;?/.test(line)) {
      findings.push({
        id: `debugger-${lineNumber}`,
        line: lineNumber,
        severity: 'warning',
        message: 'Debugger statement pauses execution.',
        suggestion: 'Remove the statement before reusing this code.',
      });
    }

    if (isPython && /^\s*except\s*:\s*(?:#.*)?$/.test(line)) {
      findings.push({
        id: `bare-except-${lineNumber}`,
        line: lineNumber,
        severity: 'warning',
        message: 'Bare except catches every exception.',
        suggestion: 'Catch the specific exception types this snippet expects.',
      });
    }
  });

  return findings;
}
