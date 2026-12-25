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
const { Bi, biText } = require("../lib/i18n/bi.tsx");

const originalMode = process.env.NEXT_PUBLIC_LABEL_MODE;

function setMode(mode) {
  if (mode === undefined) {
    delete process.env.NEXT_PUBLIC_LABEL_MODE;
  } else {
    process.env.NEXT_PUBLIC_LABEL_MODE = mode;
  }
}

test.afterEach(() => {
  setMode(originalMode);
});

test("Urdu is the default", () => {
  setMode(undefined);
  assert.equal(biText("trader.name"), "بیوپاری کا نام");
});

test("both mode renders English / Urdu", () => {
  setMode("both");
  assert.equal(biText("trader.name"), "Trader Name / بیوپاری کا نام");

  const markup = renderToStaticMarkup(React.createElement(Bi, { k: "trader.name" }));
  assert.ok(markup.includes('class="bi"'));
  assert.ok(markup.includes('class="bi-en">Trader Name</span>'));
  assert.ok(markup.includes('class="bi-sep"> / </span>'));
  assert.ok(markup.includes('class="bi-ur" lang="ur" dir="rtl"'));
});

test("en mode renders English only", () => {
  setMode("en");
  assert.equal(biText("trader.name"), "Trader Name");

  const markup = renderToStaticMarkup(React.createElement(Bi, { k: "trader.name" }));
  assert.ok(markup.includes('class="bi-en">Trader Name</span>'));
  assert.ok(!markup.includes('class="bi-ur"'));
  assert.ok(!markup.includes('class="bi-sep"'));
});

test("ur mode renders Urdu only", () => {
  setMode("ur");
  assert.equal(biText("trader.name"), "بیوپاری کا نام");

  const markup = renderToStaticMarkup(React.createElement(Bi, { k: "trader.name" }));
  assert.ok(markup.includes('class="bi-ur" lang="ur" dir="rtl">بیوپاری کا نام</span>'));
  assert.ok(!markup.includes('class="bi-en"'));
  assert.ok(!markup.includes('class="bi-sep"'));
});

test("stacked layout has no separator", () => {
  setMode("both");
  const markup = renderToStaticMarkup(
    React.createElement(Bi, { k: "trader.name", layout: "stacked" })
  );
  assert.ok(markup.includes('class="bi bi-stacked"'));
  assert.ok(!markup.includes('class="bi-sep"'));
});

test("unknown label keys throw", () => {
  assert.throws(() => biText("not.a.label"), /Unknown label key/);
});

test("purchaser recovery labels include Urdu references", () => {
  setMode("both");
  assert.equal(biText("purchaser.recoverPayment"), "Recover Payment / وصولی درج کریں");
  assert.equal(biText("pay.slipNumber"), "Slip Number / سلپ نمبر");
});

test("money labels omit currency and whole-amount decimals without rounding away cents", () => {
  const { formatPKR, displayDecimal } = require("../lib/format.ts");
  assert.equal(formatPKR("1250.00"), "1,250");
  assert.equal(formatPKR("-2000.50"), "-2,000.50");
  assert.equal(formatPKR("0.01"), "0.01");
  assert.equal(formatPKR(null), "0");
  assert.equal(formatPKR("-0.00"), "0");
  assert.equal(displayDecimal("1250.00"), "1250");
  assert.equal(displayDecimal("1250.000"), "1250");
  assert.equal(displayDecimal("0.001"), "0.001");
});
