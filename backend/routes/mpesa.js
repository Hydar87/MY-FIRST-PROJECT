const express = require("express");
const router = express.Router();

const { validate } = require("../middleware/validate");

const {
    stkPush,
    mpesaCallback,
} = require("../controllers/mpesaStk");

const {
    registerC2B,
    c2bValidation,
    c2bConfirmation
} = require("../controllers/mpesaC2Bf");

const {
    accoutBalance,
    verifyTransId
} = require("../controllers/mpesaver")

const {
    stkPushSchema,
    mpesaCallbackSchema,
    c2bCommonSchema,
    mpesaTransIdSchema,
    } = require("../validations/mpesaValidation");

router.post("/stk-push", validate(stkPushSchema), stkPush);
router.post("/callback", validate(mpesaCallbackSchema), mpesaCallback);

router.post("/c2b-register", registerC2B);
router.post("/c2b-validation",validate(c2bCommonSchema) , c2bValidation );
router.post("/c2b-confirmation",validate(c2bCommonSchema) , c2bConfirmation );

router.post("/balance", accoutBalance);
router.post("/verfy-trans",validate(mpesaTransIdSchema), verifyTransId);

module.exports = router;
