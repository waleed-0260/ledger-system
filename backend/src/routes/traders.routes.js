const express = require("express");
const controller = require("../controllers/traders.controller");

const router = express.Router();

router.get("/", controller.list);
router.post("/", controller.create);
router.get("/:id", controller.get);
router.patch("/:id", controller.update);

module.exports = router;
