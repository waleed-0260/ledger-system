const express = require("express");
const tradersRoutes = require("./traders.routes");
const billsRoutes = require("./bills.routes");

const router = express.Router();

router.use("/traders", tradersRoutes);
router.use("/bills", billsRoutes);

module.exports = router;
