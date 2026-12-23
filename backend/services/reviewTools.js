import { readRepositoryFile, searchRepositoryCode } from "./githubService.js";
import { chunkDiff } from "../utils/chunkDiff.js";
import { lintJavaScript } from "../utils/lintJavaScript.js";

const maxReadLines = 200;
const maxEslintFiles = 5;

export const reviewTools = [
  {
    type: "function",
    name: "get_diff",
    description: "Read a chunk of the PR diff. Continue from nextStartLine until it is null.",
    parameters: {
      type: "object",
      properties: {
        startLine: { type: "integer", description: "1-based line offset in the diff." }
      }
    }
  },
  {
    type: "function",
    name: "read_file",
    description: "Read lines from a file at the PR head commit.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "Repository-relative file path." },
        startLine: { type: "integer", description: "1-based file line to start at." },
        maxLines: { type: "integer", description: "Number of lines to read, up to 200." }
      },
      required: ["path"]
    }
  },
  {
    type: "function",
    name: "search_repo",
    description: "Search the repository for code matching a short text query.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Code symbols or text to search for." }
      },
      required: ["query"]
    }
  },
  {
    type: "function",
    name: "run_eslint",
    description: "Lint up to five changed JavaScript files using isolated built-in rules.",
    parameters: {
      type: "object",
      properties: {
        files: {
          type: "array",
          items: { type: "string" },
          description: "Changed JavaScript paths to lint. Defaults to changed JavaScript files."
        }
      }
    }
  }
];

function isValidRepositoryPath(filePath) {
  return typeof filePath === "string" &&
    filePath.trim().length > 0 &&
    !filePath.startsWith("/") &&
    !filePath.includes("\\") &&
    !filePath.split("/").some((part) => part === ".." || part === "");
}

function getPositiveInteger(value, defaultValue, maximum) {
  if (value === undefined) {
    return defaultValue;
  }
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new Error(`Value must be an integer between 1 and ${maximum}.`);
  }
  return value;
}

function formatFileChunk(content, startLine, maxLines) {
  const lines = content.split(/\r?\n/);
  const start = startLine - 1;
  if (start >= lines.length) {
    throw new Error("startLine is outside the file.");
  }

  const selected = [];
  let characters = 0;
  for (let index = start; index < lines.length && selected.length < maxLines; index += 1) {
    const line = `${index + 1}: ${lines[index]}`;
    if (selected.length > 0 && characters + line.length + 1 > 12000) {
      break;
    }

    const safeLine = line.length > 12000 ? `${line.slice(0, 12000)} [line truncated]` : line;
    selected.push(safeLine);
    characters += safeLine.length + 1;
  }

  return {
    startLine,
    endLine: start + selected.length,
    totalLines: lines.length,
    nextStartLine: start + selected.length < lines.length ? start + selected.length + 1 : null,
    content: selected.join("\n")
  };
}

function getChangedJavaScriptFiles(changedFiles) {
  return changedFiles.filter((filePath) => /\.(?:js|jsx|mjs|cjs)$/i.test(filePath));
}

export async function executeReviewTool(name, args, context) {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw new Error("Tool arguments must be an object.");
  }

  switch (name) {
    case "get_diff": {
      const startLine = getPositiveInteger(args.startLine, 1, context.diff.split(/\r?\n/).length);
      return chunkDiff(context.diff, startLine);
    }
    case "read_file": {
      if (!isValidRepositoryPath(args.path)) {
        throw new Error("A repository-relative file path is required.");
      }
      const startLine = getPositiveInteger(args.startLine, 1, Number.MAX_SAFE_INTEGER);
      const maxLines = getPositiveInteger(args.maxLines, maxReadLines, maxReadLines);
      const file = await readRepositoryFile({ ...context.repositoryInfo, path: args.path });
      return { path: args.path, ...formatFileChunk(file.content, startLine, maxLines) };
    }
    case "search_repo": {
      if (typeof args.query !== "string" || !args.query.trim()) {
        throw new Error("A non-empty search query is required.");
      }
      return searchRepositoryCode({ ...context.repositoryInfo, query: args.query });
    }
    case "run_eslint": {
      const changedJavaScriptFiles = getChangedJavaScriptFiles(context.changedFiles);
      const files = args.files === undefined ? changedJavaScriptFiles.slice(0, maxEslintFiles) : args.files;
      if (!Array.isArray(files) || files.length > maxEslintFiles) {
        throw new Error(`Select no more than ${maxEslintFiles} files.`);
      }

      const results = [];
      for (const filePath of files) {
        if (!changedJavaScriptFiles.includes(filePath)) {
          results.push({ file: filePath, error: "File is not a changed JavaScript file in this PR." });
          continue;
        }

        try {
          const file = await readRepositoryFile({
            ...context.repositoryInfo,
            path: filePath
          });
          results.push({
            file: filePath,
            ...(await lintJavaScript(file.content, filePath))
          });
        } catch (error) {
          results.push({ file: filePath, error: error.message });
        }
      }

      return { files: results };
    }
    default:
      throw new Error(`Unknown review tool: ${name}.`);
  }
}
