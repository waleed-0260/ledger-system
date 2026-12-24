const express = require("express");
const controller = require("../controllers/payments.controller");

const router = express.Router();

router.get("/traders/:id/open-bills", controller.openTraderBills);
router.post("/traders/:id/payments", controller.recordTraderPayment);
router.get("/bills/:id/payments", controller.listForBill);
router.post("/bills/:id/payments", controller.record);
router.patch("/bills/:id/due-date", controller.setDueDate);
router.get("/payments/:id", controller.get);
router.post("/payments/:id/reverse", controller.reverse);

module.exports = router;
