/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

function compileTypeScript(module, filename) {
  const source = fs.readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  module._compile(output, filename);
}

require.extensions[".ts"] = compileTypeScript;
require.extensions[".tsx"] = compileTypeScript;

const frontendRoot = path.resolve(__dirname, "..");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");

const Link = ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children);
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "next/link") return Link;
  if (request === "next/navigation") return { usePathname: () => "/ledgers/stock" };
  return originalLoad.call(this, request, parent, isMain);
};

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request.startsWith("@/")) {
    return originalResolve.call(this, path.join(frontendRoot, request.slice(2)), parent, ...rest);
  }
  return originalResolve.call(this, request, parent, ...rest);
};

const { StockLedgerView } = require("../components/stock-ledger-view.tsx");
const { NavLinks } = require("../components/nav-links.tsx");

test("Stock page merges product setup and stock-in into one form requiring trader", () => {
  const product = {
    id: "2",
    code: "MIRCH",
    name_en: "Mirch",
    name_ur: null,
    category: "Spice",
    default_unit_id: "1",
    unit_code: "nag",
    unit_name: "Nags",
    low_stock_threshold: "10.000",
    current_stock: "50.000",
    trader_breakdown: [{ trader_id: "5", trader_name: "Trader A", quantity: "50.000" }],
    unallocated_stock: "0.000",
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(["stock-products", "", 1], { rows: [product], total: 1, page: 1, limit: 20 });
  queryClient.setQueryData(["stock-products", "setup-selector"], { rows: [product], total: 1, page: 1, limit: 100 });
  queryClient.setQueryData(["stock-settings"], { allow_negative_stock: false });
  queryClient.setQueryData(["stock-units"], [{ id: "1", code: "nag", name: "Nags" }]);
  queryClient.setQueryData(["traders", "active", "stock-setup"], {
    rows: [{ id: "5", trader_code: "T-1", name: "Trader A" }],
    total: 1,
    page: 1,
    limit: 100,
  });

  const markup = renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(StockLedgerView)
    )
  );

  assert.match(markup, /Add Product \/ Stock In/);
  assert.match(markup, /Select trader/);
  assert.match(markup, /Quantity received/);
  assert.match(markup, /Create product &amp; record stock|Create product & record stock/);
  assert.match(markup, /Negative stock/);
  assert.match(markup, /href="\/ledgers\/stock\/2"/);
  // merged: no separate stock-in/receiving section or separate product-setup form
  assert.doesNotMatch(markup, /Record receiving/);
  assert.doesNotMatch(markup, /Set up a stock product/);
  assert.doesNotMatch(markup, /href="\/receiving"/);

  queryClient.clear();
});

test("Navigation has no separate Stock In menu option", () => {
  const markup = renderToStaticMarkup(React.createElement(NavLinks));
  assert.match(markup, /href="\/ledgers\/stock"/);
  assert.doesNotMatch(markup, /href="\/receiving"/);
  assert.equal(fs.existsSync(path.join(frontendRoot, "app/receiving/page.tsx")), false);
});
