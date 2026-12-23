import { ESLint } from "eslint";

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: {
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        AbortSignal: "readonly",
        Buffer: "readonly",
        clearTimeout: "readonly",
        console: "readonly",
        document: "readonly",
        fetch: "readonly",
        localStorage: "readonly",
        module: "readonly",
        navigator: "readonly",
        process: "readonly",
        setTimeout: "readonly",
        window: "readonly",
        URL: "readonly"
      }
    },
    rules: {
      eqeqeq: ["error", "always"],
      "no-undef": "error",
      "no-unreachable": "error",
      "no-unused-vars": ["warn", { args: "none", varsIgnorePattern: "^_" }]
    }
  }
});

export async function lintJavaScript(source, filePath) {
  const [result] = await eslint.lintText(source, { filePath });
  return {
    errorCount: result.errorCount,
    warningCount: result.warningCount,
    messages: result.messages.slice(0, 20).map((message) => ({
      line: message.line,
      column: message.column,
      severity: message.severity,
      ruleId: message.ruleId,
      message: message.message
    }))
  };
}
