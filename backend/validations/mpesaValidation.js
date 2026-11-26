const Joi = require("joi");

const stkPushSchema = Joi.object({
    phoneNumber: Joi.string()
        .trim()
        .pattern(/^(\+254|254|0)(7|1)\d{8}$/)
        .required()
        .messages({
            "string.empty": "Phone number is required",
            "string.pattern.base": "Invalid Kenyan phone number",
            "any.required": "Phone number is required",
        }),

    package_id: Joi.number()
        .integer()
        .positive()
        .required()
        .messages({
            "number.base": "Package ID must be a number",
            "number.integer": "Package ID must be an integer",
            "number.positive": "Package ID must be greater than zero",
            "any.required": "Package ID is required",
        }),
});

const callbackItemSchema = Joi.object({
  Name: Joi.string().required(),
  Value: Joi.alternatives().try(Joi.string(), Joi.number()).optional(),
});

const stkCallbackSchema = Joi.object({
  MerchantRequestID: Joi.string().trim().required(),
  CheckoutRequestID: Joi.string().trim().required(),
  ResultCode: Joi.number().integer().required(),
  ResultDesc: Joi.string().required(),
  CallbackMetadata: Joi.object({
    Item: Joi.array().items(callbackItemSchema).min(1).required(),
  }).when("ResultCode", {
    is: 0,
    then: Joi.required(),
    otherwise: Joi.optional().allow(null),
  }),
}).required();

const mpesaCallbackSchema = Joi.object({
  Body: Joi.object({
    stkCallback: stkCallbackSchema,
  }).required(),
});


const c2bCommonSchema = Joi.object({
    TransactionType: Joi.string().allow("", null),

    TransID: Joi.string().trim().required(),

    TransTime: Joi.string()
        .pattern(/^\d{14}$/)
        .required(),

    TransAmount: Joi.number()
        .positive()
        .required(),

    BusinessShortCode: Joi.string().required(),

    BillRefNumber: Joi.string().allow("", null),

    InvoiceNumber: Joi.string().allow("", null),

    OrgAccountBalance: Joi.number()
        .min(0)
        .allow(null),

    ThirdPartyTransID: Joi.string().allow("", null),

    MSISDN: Joi.string()
        .pattern(/^254\d{9}$/)
        .required(),

    FirstName: Joi.string().allow("", null),

    MiddleName: Joi.string().allow("", null),

    LastName: Joi.string().allow("", null)
});

const mpesaTransIdSchema = Joi.object({
    transId: Joi.string()
        .trim()
        .uppercase()
        .pattern(/^[A-Z0-9]{10}$/)
        .required()
        .messages({
            "string.empty": "M-Pesa transaction ID is required",
            "string.pattern.base": "Invalid M-Pesa transaction ID format",
            "any.required": "M-Pesa transaction ID is required"
        })
});


module.exports = {
  stkPushSchema,
  mpesaCallbackSchema,
  c2bCommonSchema,
  mpesaTransIdSchema,
};