export function parseDiff(diff) {
  const changedLines = new Map();
  let currentPath = null;
  let currentLine = null;

  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith("diff --git ")) {
      currentPath = null;
      currentLine = null;
      continue;
    }

    if (currentLine === null && line.startsWith("+++ ")) {
      const path = line.slice(4);
      currentPath = path === "/dev/null" ? null : path.replace(/^b\//, "");
      if (currentPath && !changedLines.has(currentPath)) {
        changedLines.set(currentPath, new Set());
      }
      continue;
    }

    if (line.startsWith("@@")) {
      const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      currentLine = hunk ? Number(hunk[1]) : null;
      continue;
    }

    if (!currentPath || currentLine === null || line.startsWith("\\")) {
      continue;
    }

    if (line.startsWith("+")) {
      changedLines.get(currentPath).add(currentLine);
      currentLine += 1;
    } else if (line.startsWith("-")) {
      continue;
    } else if (line.startsWith(" ")) {
      changedLines.get(currentPath).add(currentLine);
      currentLine += 1;
    }
  }

  return changedLines;
}
