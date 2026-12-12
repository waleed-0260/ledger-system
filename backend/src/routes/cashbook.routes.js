const express = require("express");
const controller = require("../controllers/cashbook.controller");

const router = express.Router();

router.get("/cash-book", controller.get);

module.exports = router;
