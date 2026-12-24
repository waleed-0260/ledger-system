"use client";

import type { Purchaser } from "@/lib/api/purchasers";
import type { BillItem } from "@/lib/api/types";
import type { PurchaserSale } from "@/lib/api/bills";
import { formatPKR } from "@/lib/format";
import { Bi, biText } from "@/lib/i18n/bi";
import { PurchaserCombobox } from "./purchaser-combobox";
import { btnDanger, btnSecondary, card, input, label } from "./ui";

type Row = Omit<PurchaserSale, "purchaser_id"> & { key: number };
export type BuyerGroup = { key: number; cash: boolean; buyer: Purchaser | null; rows: Row[] };

function emptyRow(key: number): Row {
  return { key, bill_item_id: "", product_id: "", quantity: "", rate: "" };
}

function cents(row: Row) {
  if (!/^\d{1,11}(\.\d{1,3})?$/.test(row.quantity) ||
      !/^\d{1,12}(\.\d{1,2})?$/.test(row.rate)) return 0;
  const units = BigInt(Math.round(Number(row.quantity) * 1000));
  const price = BigInt(Math.round(Number(row.rate) * 100));
  return Number((units * price + BigInt(500)) / BigInt(1000));
}

function total(group: BuyerGroup) {
  return formatPKR((group.rows.reduce((sum, row) => sum + cents(row), 0) / 100).toFixed(2));
}

export function saleInputs(groups: BuyerGroup[]): PurchaserSale[] {
  return groups.flatMap(({ cash, buyer, rows }) => rows.map(({ bill_item_id, product_id, quantity, rate }) => ({
    purchaser_id: cash ? null : buyer?.id ?? "", bill_item_id, product_id, quantity, rate,
  })));
}

export function saleError(groups: BuyerGroup[], items: BillItem[]) {
  const buyers = new Set<string>();
  const used = new Map<string, number>();
  for (const group of groups) {
    if (!group.cash) {
      if (!group.buyer) return biText("billpage.selectActivePurchaser");
      if (buyers.has(group.buyer.id)) return biText("billpage.purchaserGroupExists");
      buyers.add(group.buyer.id);
    }
    for (const row of group.rows) {
      const item = items.find(i => i.id === row.bill_item_id && i.product_id === row.product_id && i.payment_type === "cash");
      if (!item) return biText("billpage.selectProduct");
      if (cents(row) <= 0 || cents(row) >= 1e14) return "Enter a positive quantity and rate for " + item.item_name;
      const qty = (used.get(item.id) ?? 0) + Math.round(Number(row.quantity) * 1000);
      if (qty > Math.round(Number(item.quantity) * 1000)) return "Not enough stock for " + item.item_name;
      used.set(item.id, qty);
    }
  }
  return null;
}

export function BuyerTotals({ groups }: { groups: BuyerGroup[] }) {
  return groups.map(group => (
    <div className="flex justify-between gap-4 text-sm" key={group.key}>
      <span>{group.cash ? "Naqad / Cash in" : `${group.buyer?.name} - Debit`}</span>
      <strong className="tabular-nums">{total(group)}</strong>
    </div>
  ));
}

export function VehicleBillSalesSection({ items, groups, onChange }: {
  items: BillItem[];
  groups: BuyerGroup[];
  onChange: (groups: BuyerGroup[]) => void;
}) {
  const products = items.filter(item => item.product_id && item.payment_type === "cash");
  const error = saleError(groups, items);
  function addGroup(cash: boolean) {
    onChange([...groups, { key: (groups.at(-1)?.key ?? 0) + 1, cash, buyer: null, rows: [emptyRow(1)] }]);
  }
  function change(group: BuyerGroup, fields: Partial<BuyerGroup>) {
    onChange(groups.map(g => g === group ? { ...g, ...fields } : g));
  }
  return (
    <section className={card + " space-y-3 p-4 print:hidden"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold"><Bi k="billpage.purchaserWiseSales" /></h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnSecondary} disabled={!products.length} onClick={() => addGroup(false)}>
            + <Bi k="billpage.addPurchaserGroup" />
          </button>
          <button type="button" className={btnSecondary} disabled={!products.length} onClick={() => addGroup(true)}>
            + Naqad sale / نقد فروخت
          </button>
        </div>
      </div>
      <p className="text-sm text-text-secondary">
        {products.length ? "Only Naqad rows count as cash. Unsold units stay in stock. صرف نقد فروخت میں درج مقدار اور نرخ کے مطابق رقم وصولی میں شامل ہوگی۔ باقی مال اسٹاک میں رہے گا۔" : "Add a vehicle product first."}
      </p>
      {groups.map(group => (
        <div key={group.key} className="space-y-3 rounded-xl border bg-surface-muted p-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-60 flex-1">
              {group.cash ? <strong>Naqad sale / نقد فروخت</strong> :
                <PurchaserCombobox value={group.buyer} onChange={buyer => change(group, { buyer })} />}
            </div>
            <strong className="py-2 tabular-nums">{group.cash ? "Cash in" : "Debit"} {total(group)}</strong>
            <button type="button" className={btnDanger} onClick={() => onChange(groups.filter(g => g !== group))}>{biText("screen.removeGroup")}</button>
          </div>
          {(group.cash || group.buyer) && group.rows.map(row => {
            function edit(fields: Partial<Row>) {
              change(group, { rows: group.rows.map(r => r === row ? { ...r, ...fields } : r) });
            }
            return (
              <div key={row.key} className="grid items-end gap-2 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
                <label><span className={label}><Bi k="billpage.product" /></span>
                  <select className={input} value={row.bill_item_id} onChange={event => {
                    const item = products.find(i => i.id === event.target.value);
                    edit({ bill_item_id: item?.id ?? "", product_id: item?.product_id ?? "", rate: item?.rate ?? "" });
                  }}>
                    <option value="">{biText("billpage.selectProduct")}</option>
                    {products.map((item, index) => (
                      <option key={item.id} value={item.id}>{index + 1}. {item.item_name} - {item.quantity} {item.unit} @ {item.rate}</option>
                    ))}
                  </select>
                </label>
                <label><span className={label}><Bi k="billpage.quantity" /></span>
                  <input type="number" min="0.001" step="0.001" className={input} value={row.quantity} onChange={e => edit({ quantity: e.target.value })} />
                </label>
                <label><span className={label}><Bi k="billpage.rate" /></span>
                  <input type="number" min="0.01" step="0.01" className={input} value={row.rate} onChange={e => edit({ rate: e.target.value })} />
                </label>
                <span className="py-2 text-right tabular-nums">{formatPKR((cents(row) / 100).toFixed(2))}</span>
                <button type="button" className={btnDanger} disabled={group.rows.length === 1}
                  onClick={() => change(group, { rows: group.rows.filter(r => r !== row) })}>{biText("billpage.removeItemConfirm")}</button>
              </div>
            );
          })}
          {(group.cash || group.buyer) && <button type="button" className={btnSecondary}
            onClick={() => change(group, { rows: [...group.rows, emptyRow((group.rows.at(-1)?.key ?? 0) + 1)] })}>+ Add product</button>}
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </section>
  );
}
