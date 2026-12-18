import { LABELS, LABELS_PROPOSED, type LabelKey } from "./labels";

type LabelMode = "both" | "en" | "ur";

function getLabelMode(): LabelMode {
  const value = process.env.NEXT_PUBLIC_LABEL_MODE;
  return value === "en" || value === "ur" ? value : "both";
}

function getLabelPair(k: LabelKey): readonly [string, string] {
  const pair = (LABELS as Record<string, readonly [string, string]>)[k] ?? (LABELS_PROPOSED as Record<string, readonly [string, string]>)[k];
  if (!pair) {
    throw new Error(`Unknown label key: ${String(k)}`);
  }
  return pair;
}

export function biText(k: LabelKey): string {
  const [english, urdu] = getLabelPair(k);
  const mode = getLabelMode();
  if (mode === "en") return english;
  if (mode === "ur") return urdu;
  return `${english} / ${urdu}`;
}

export function Bi({
  k,
  layout = "inline",
}: {
  k: LabelKey;
  layout?: "inline" | "stacked";
}) {
  const [english, urdu] = getLabelPair(k);
  const mode = getLabelMode();

  if (mode === "en") {
    return (
      <span className="bi">
        <span className="bi-en">{english}</span>
      </span>
    );
  }

  if (mode === "ur") {
    return (
      <span className="bi">
        <span className="bi-ur" lang="ur" dir="rtl">
          {urdu}
        </span>
      </span>
    );
  }

  if (layout === "stacked") {
    return (
      <span className="bi bi-stacked">
        <span className="bi-en">{english}</span>
        <span className="bi-ur" lang="ur" dir="rtl">
          {urdu}
        </span>
      </span>
    );
  }

  return (
    <span className="bi">
      <span className="bi-en">{english}</span>
      <span className="bi-sep"> / </span>
      <span className="bi-ur" lang="ur" dir="rtl">
        {urdu}
      </span>
    </span>
  );
}
