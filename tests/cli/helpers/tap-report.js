export const countLines = (text, re) => text.split(/\r?\n/).filter(line => re.test(line)).length;

// A TAP report by file, from each `# start: FILE:` line to its `# finish: FILE:`;
// what falls outside every file is filed under ''.
export const byFile = stdout => {
  const sections = {'': ''};
  let current = '';
  for (const line of stdout.split(/\r?\n/)) {
    const start = /^# start: FILE: \/(.*)$/.exec(line);
    if (start) {
      current = start[1].replace(/\\/g, '/');
      sections[current] ??= '';
      continue;
    }
    if (/^# finish: FILE: /.test(line)) {
      current = '';
      continue;
    }
    sections[current] += line + '\n';
  }
  return sections;
};
