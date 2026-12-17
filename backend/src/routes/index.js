const express = require("express");
const tradersRoutes = require("./traders.routes");
const billsRoutes = require("./bills.routes");
const deductionsRoutes = require("./deductions.routes");
const duesRoutes = require("./dues.routes");
const historyRoutes = require("./history.routes");
const accountingRoutes = require("./accounting.routes");
const paymentsRoutes = require("./payments.routes");
const cashbookRoutes = require("./cashbook.routes");
const expenseLedgerRoutes = require("./expenseLedger.routes");
const purchaserRoutes = require("./purchasers.routes");
const purchaserApiRoutes = require("./purchasers.api.routes");
const stockRoutes = require("./stock.routes");
const reportsRoutes = require("./reports.routes");

const router = express.Router();

router.use("/traders", tradersRoutes);
router.use("/bills", billsRoutes);
router.use("/dues", duesRoutes);
router.use("/history", historyRoutes);
router.use("/", deductionsRoutes);
router.use("/", accountingRoutes);
router.use("/", paymentsRoutes);
router.use("/", cashbookRoutes);
router.use("/", expenseLedgerRoutes);
router.use("/ledgers/purchasers", purchaserRoutes);
router.use("/purchasers", purchaserApiRoutes);
router.use("/stock", stockRoutes);
router.use("/", reportsRoutes);

module.exports = router;
