const { INAYAT_CONFIG } = require("../config/inayatConfig");

function serializeCustomerBill(data) {
  const useActualRates = INAYAT_CONFIG.PRINT_RATE_MODE === "actual";
  const printItems = data.items.map((item) => ({
    item_name: item.item_name,
    quantity: item.quantity,
    unit: item.unit,
    rate: useActualRates
      ? (item.actual_sales_rate ?? item.rate)
      : item.rate_with_inayat,
    amount: useActualRates
      ? item.actual_sales_amount
      : item.displayed_sales_amount,
  }));

  return {
    bill_no: data.bill_no,
    bill_date: data.bill_date,
    direction: data.direction,
    status: data.status,
    trader: {
      trader_code: data.trader.trader_code,
      name: data.trader.name,
      marka: data.trader.marka,
      phone: data.trader.phone,
    },
    items: printItems,
    sales_total: useActualRates
      ? data.actual_sales_total
      : data.displayed_sales_total,
    deductions: data.deductions.map((deduction) => ({
      type_name: deduction.type_name,
      amount: deduction.amount,
      note: deduction.note,
    })),
    total_deductions: data.total_deductions,
    net_amount: data.net_amount,
  };
}

module.exports = { serializeCustomerBill };
