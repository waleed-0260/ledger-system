const express = require("express");
const controller = require("../controllers/purchasers.controller");
const router = express.Router();

router.get("/summary", controller.summary);
router.get("/outstanding", controller.outstanding);
router.post("/recalculate", controller.recalculate);
router.get("/", controller.list);
router.post("/", controller.create);
router.get("/:id/details", controller.details);
router.get("/:id/statement", controller.statement);
router.get("/:id", controller.get);
router.patch("/:id", controller.update);
router.post("/:id/deactivate", controller.deactivate);
router.post("/:id/reactivate", controller.reactivate);
router.post("/:id/receipt", controller.receipt);
router.post("/:id/adjustment", controller.adjustment);
router.post("/:id/return-refund", controller.returnRefund);

module.exports = router;
