const express = require("express");
const controller = require("../controllers/bills.controller");

const router = express.Router();

router.get("/reports/inayat-sale", controller.inayatReport);
router.get("/", controller.list);
router.post("/", controller.create);
router.get("/:id/purchaser-summary", controller.purchaserSummary);
router.get("/:id", controller.get);
router.patch("/:id", controller.update);
router.post("/:id/cancel", controller.cancel);
router.post("/:id/recalculate", controller.recalculate);
router.post("/:id/preview-totals", controller.recalculate);
router.get("/:id/posting-preview", controller.postingPreview);
router.post("/:id/posting-preview", controller.postingPreview);
router.get("/:id/history", controller.history);
router.post("/:id/confirm", controller.confirm);
router.post("/:id/void", controller.voidBill);
router.get("/:id/print", controller.printBill);
router.patch("/:id/inayat", controller.updateInayat);
router.post("/:id/inayat/apply", controller.applyInayat);
router.post("/:id/inayat/preview", controller.previewInayat);

router.post("/:id/incoming-items", controller.addIncomingItem);
router.patch("/:id/incoming-items/:itemId", controller.updateIncomingItem);
router.delete("/:id/incoming-items/:itemId", controller.deleteIncomingItem);
router.post("/:id/items", controller.addItem);
router.patch("/:id/items/:itemId", controller.updateItem);
router.delete("/:id/items/:itemId", controller.deleteItem);

router.post("/:id/deductions", controller.addDeduction);
router.patch("/:id/deductions/:deductionId", controller.updateDeduction);
router.delete("/:id/deductions/:deductionId", controller.deleteDeduction);

module.exports = router;
