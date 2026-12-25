const express = require("express");
const controller = require("../controllers/reports.controller");

const router = express.Router();

router.get("/reports/reconciliation", controller.reconciliation);
router.get("/reports/settings", controller.getSettings);
router.patch("/reports/settings", controller.updateSettings);
router.get("/reports/daily-sales", controller.dailySales);
router.get("/reports/vehicle-expense-saafi", controller.vehicleExpenseSaafi);
router.get("/reports/daily-cash", controller.dailyCash);

module.exports = router;
