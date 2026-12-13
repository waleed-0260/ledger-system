const express = require("express");
const controller = require("../controllers/expenseLedger.controller");

const router = express.Router();

router.get("/ledgers/expenses/daily-summary", controller.dailySummary);
router.get("/ledgers/expenses", controller.list);
router.post("/ledgers/expenses", controller.createManual);
router.post("/ledgers/expenses/recalculate", controller.recalculate);

module.exports = router;
