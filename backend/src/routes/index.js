const express = require("express");
const tradersRoutes = require("./traders.routes");
const billsRoutes = require("./bills.routes");
const deductionsRoutes = require("./deductions.routes");
const duesRoutes = require("./dues.routes");
const historyRoutes = require("./history.routes");
const accountingRoutes = require("./accounting.routes");

const router = express.Router();

router.use("/traders", tradersRoutes);
router.use("/bills", billsRoutes);
router.use("/dues", duesRoutes);
router.use("/history", historyRoutes);
router.use("/", deductionsRoutes);
router.use("/", accountingRoutes);

module.exports = router;
