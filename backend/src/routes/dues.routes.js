const express = require("express");
const controller = require("../controllers/dues.controller");

const router = express.Router();

router.get("/summary", controller.summary);
router.get("/", controller.list);

module.exports = router;
