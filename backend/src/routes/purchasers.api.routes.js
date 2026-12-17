const express = require("express");
const purchaserRoutes = require("./purchasers.routes");
const router = express.Router();
router.use("/", purchaserRoutes);
module.exports = router;
