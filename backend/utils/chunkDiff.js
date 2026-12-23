const maxChunkLines = 200;
const maxChunkCharacters = 12000;

export function chunkDiff(diff, startLine = 1) {
  const lines = diff.split(/\r?\n/);
  if (!Number.isInteger(startLine) || startLine < 1 || startLine > Math.max(lines.length, 1)) {
    throw new Error("startLine is outside the diff.");
  }

  const chunk = [];
  let characters = 0;
  let index = startLine - 1;

  while (index < lines.length && chunk.length < maxChunkLines) {
    const line = lines[index];
    if (chunk.length > 0 && characters + line.length + 1 > maxChunkCharacters) {
      break;
    }

    const safeLine = line.length > maxChunkCharacters
      ? `${line.slice(0, maxChunkCharacters)} [line truncated]`
      : line;
    chunk.push(safeLine);
    characters += safeLine.length + 1;
    index += 1;
  }

  return {
    startLine,
    endLine: index,
    totalLines: lines.length,
    nextStartLine: index < lines.length ? index + 1 : null,
    content: chunk.join("\n")
  };
}
