import fs from 'node:fs';

export function buildOscApplySequence(themeEntry) {
  if (!themeEntry) return '';
  const fg = themeEntry.fg || '#e9f4f2';
  const bg = themeEntry.panel || themeEntry.sky || '#0b1520';
  const cursor = themeEntry.accent || fg;
  return `\x1b]10;${fg}\x07\x1b]11;${bg}\x07\x1b]12;${cursor}\x07`;
}

export function buildOscResetSequence() {
  return '\x1b]110\x07\x1b]111\x07\x1b]112\x07';
}

export function writeOscToTty(sequence, ttyPath) {
  if (!sequence) return false;
  const targets = ttyPath
    ? [ttyPath]
    : process.platform === 'win32'
      ? ['\\\\.\\CONOUT$']
      : ['/dev/tty'];

  for (const target of targets) {
    try {
      const fd = fs.openSync(target, ttyPath ? 'a' : 'w');
      try {
        fs.writeSync(fd, sequence, null, 'utf8');
      } finally {
        fs.closeSync(fd);
      }
      return true;
    } catch {
      // ignore unavailable tty
    }
  }
  return false;
}
