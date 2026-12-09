const express = require("express");
const controller = require("../controllers/deductions.controller");

const router = express.Router();

router.get("/deduction-types", controller.listTypes);
router.post("/deduction-types", controller.createType);
router.patch("/deduction-types/:id", controller.updateType);
router.get("/accounts", controller.listAccounts);

module.exports = router;
