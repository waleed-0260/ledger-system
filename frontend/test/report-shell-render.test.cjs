/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

function compileTypeScript(module, filename) {
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  module._compile(output, filename);
}

require.extensions[".ts"] = compileTypeScript;
require.extensions[".tsx"] = compileTypeScript;

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");
const { ReportShell } = require("../components/report-shell.tsx");

test("ReportShell renders a dummy report with shared controls", () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(["report-settings"], { cycle_start_weekday: 1 });

  const markup = renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(
        ReportShell,
        {
          title: "Dummy report",
          from: "2025-01-01",
          to: "2025-01-01",
          onRangeChange: () => {},
        },
        React.createElement("p", null, "Dummy report content")
      )
    )
  );

  assert.match(markup, /Dummy report/);
  assert.match(markup, /Dummy report content/);
  assert.match(markup, /موجودہ دورانیہ/);
  assert.match(markup, /گزشتہ سات دن/);
  assert.doesNotMatch(markup, /Download Report/);
  assert.match(markup, /رپورٹ محفوظ کریں/);

  queryClient.clear();
});
