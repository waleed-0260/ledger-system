const express = require("express");
const controller = require("../controllers/bills.controller");

const router = express.Router();

router.get("/", controller.list);
router.post("/", controller.create);
router.get("/:id", controller.get);
router.patch("/:id", controller.update);
router.post("/:id/cancel", controller.cancel);
router.post("/:id/recalculate", controller.recalculate);
router.get("/:id/posting-preview", controller.postingPreview);
router.get("/:id/history", controller.history);
router.post("/:id/confirm", controller.confirm);
router.post("/:id/void", controller.voidBill);

router.post("/:id/items", controller.addItem);
router.patch("/:id/items/:itemId", controller.updateItem);
router.delete("/:id/items/:itemId", controller.deleteItem);

router.post("/:id/deductions", controller.addDeduction);
router.patch("/:id/deductions/:deductionId", controller.updateDeduction);
router.delete("/:id/deductions/:deductionId", controller.deleteDeduction);

module.exports = router;
