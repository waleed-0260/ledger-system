const express = require("express");
const controller = require("../controllers/accounting.controller");

const router = express.Router();

router.get("/traders/:id/ledger", controller.traderLedger);
router.get("/ledger/accounts/:accountId", controller.accountLedger);
router.get("/journal-entries/:entryId", controller.journalEntry);
router.get("/reports/trial-balance", controller.trialBalance);

module.exports = router;
