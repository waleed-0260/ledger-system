const express = require("express");
const controller = require("../controllers/stock.controller");

const router = express.Router();

router.get("/units", controller.units);
router.get("/settings", controller.getSettings);
router.patch("/settings", controller.updateSettings);
router.get("/products", controller.listProducts);
router.post("/products", controller.createProduct);
router.get("/products/:id/ledger", controller.productLedger);
router.post("/receivings", controller.createReceiving);
router.post("/adjustments", controller.createAdjustment);

module.exports = router;
