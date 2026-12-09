const express = require("express");
const controller = require("../controllers/bills.controller");

const router = express.Router();

router.get("/", controller.list);
router.post("/", controller.create);
router.get("/:id", controller.get);
router.patch("/:id", controller.update);
router.post("/:id/cancel", controller.cancel);
router.post("/:id/recalculate", controller.recalculate);

router.post("/:id/items", controller.addItem);
router.patch("/:id/items/:itemId", controller.updateItem);
router.delete("/:id/items/:itemId", controller.deleteItem);

module.exports = router;
