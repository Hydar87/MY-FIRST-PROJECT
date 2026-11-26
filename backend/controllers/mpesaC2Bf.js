require("dotenv").config();
const axios = require("axios");

const pool = require("../config/db");
const SQL = require('sql-template-strings');
const {normalizePhone} = require("../utils/nomalizePhoneNo");

const { getAccessToken } = require("../utils/mpesaAccessToken");

const BASE_URLS = {
    sandbox: "https://sandbox.safaricom.co.ke",
    production: "https://api.safaricom.co.ke",
};

const registerC2B = async (req, res) => {

    try {

        const env = process.env.MPESA_ENV === "production"
            ? "production"
            : "sandbox";

        const baseUrl = BASE_URLS[env];

        const token = await getAccessToken();

        const payload = {
            ShortCode: String(process.env.C2B_MPESA_SHORTCODE),
            ResponseType: process.env.MPESA_RESPONSE_TYPE,
            ConfirmationURL: process.env.MPESA_CONFIRMATION_URL,
            ValidationURL: process.env.MPESA_VALIDATION_URL,
        };

        const { data } = await axios.post(
            `${baseUrl}/mpesa/c2b/v1/registerurl`,
            payload,
            {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json",
                },
            }
        );

        return res.status(200).json({
            message: "C2B URLs registered successfully",
            environment: env,
            data
        });

    } catch (error) {

        console.error(
            "C2B registration error:",
            error.response?.data || error.message
        );

        return res.status(
            error.response?.status || 500
        ).json({
            message: "C2B URL registration failed",
            error: error.response?.data || error.message
        });

    }
};

    const formatMpesaDate = (transTime) => {
    const value = String(transTime);

    if (!/^\d{14}$/.test(value)) {
        throw new Error("Invalid M-Pesa transaction date");
    }

    const year = value.substring(0, 4);
    const month = value.substring(4, 6);
    const day = value.substring(6, 8);
    const hour = value.substring(8, 10);
    const minute = value.substring(10, 12);
    const second = value.substring(12, 14);

    return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
};

const c2bConfirmation = async (req, res) => {
  const {
    TransactionType,
    TransID,
    TransTime,
    TransAmount,
    BusinessShortCode,
    BillRefNumber,
    InvoiceNumber,
    OrgAccountBalance,
    ThirdPartyTransID,
    MSISDN,
    FirstName,
    MiddleName,
    LastName,
  } = req.body || {};

  if (!TransID) {
    return res.status(400).json({
      ResultCode: "C2B00011",
      ResultDesc: "Missing TransID",
    });
  }

  const parsedAmount = Number(TransAmount);
  if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({
      ResultCode: "C2B00013",
      ResultDesc: "Invalid transaction amount",
    });
  }

  const normalizedRef = String(BillRefNumber || "").trim();
  const normalizedPhone = normalizePhone(MSISDN);
  const fullName = [FirstName, MiddleName, LastName]
    .map((part) => (part ? String(part).trim() : ""))
    .filter(Boolean)
    .join(" ") || null;

const time = formatMpesaDate(TransTime);

  const client = await pool.connect();
  let committed = false;

  try {
    await client.query("BEGIN");

    const insertResult = await client.query(
      `
        INSERT INTO c2b_transactions (
          transaction_type,
          trans_id,
          trans_time,
          trans_amount,
          business_shortcode,
          bill_ref_number,
          invoice_number,
          org_account_balance,
          third_party_trans_id,
          msisdn,
          customer_name,
          status,
          raw_payload
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'received', $12)
        ON CONFLICT (trans_id) DO NOTHING
        RETURNING id
      `,
      [
        TransactionType || null,
        String(TransID).trim(),
        time,
        parsedAmount,
        BusinessShortCode ? BusinessShortCode : null,
        normalizedRef || null,
        InvoiceNumber ? String(InvoiceNumber).trim() : null,
        OrgAccountBalance !== undefined && OrgAccountBalance !== null
          ? String(OrgAccountBalance)
          : null,
        ThirdPartyTransID ? String(ThirdPartyTransID).trim() : null,
        normalizedPhone,
        fullName,
        JSON.stringify(req.body),
      ]
    );

    await client.query("COMMIT");
    committed = true;

    return res.status(200).json({
      ResultCode: 0,
      ResultDesc: "Confirmation received successfully",
    });
  } catch (error) {
    if (!committed) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackErr) {
        console.error("C2B confirmation rollback error:", rollbackErr);
      }
    }

    if (error.code === "23505" && error.constraint === "c2b_transactions_trans_id_key") {
      return res.status(200).json({
        ResultCode: 0,
        ResultDesc: "Confirmation received successfully",
      });
    }

    console.error("C2B confirmation error:", error);
    return res.status(500).json({
      ResultCode: "C2B00016",
      ResultDesc: "Other Error",
    });
  } finally {
    client.release();
  }
};


const c2bValidation = async (req, res) => {
  const client = await pool.connect();

    try {
        const { TransAmount, BillRefNumber } = req.body || {};

        const amount = Number(TransAmount);

        if (!Number.isFinite(amount) || amount <= 0) {
            return res.status(200).json({
                ResultCode: "C2B00013",
                ResultDesc: "Invalid amount"
            });
        }

        const billRef = String(BillRefNumber || "").trim();

        if (!billRef) {
            return res.status(200).json({
                ResultCode: "C2B00012",
                ResultDesc: "Invalid account number"
            });
        }

        const { rows } = await client.query(
            `
            SELECT bill_ref_number
            FROM bill_ref
            WHERE bill_ref_number = $1
            LIMIT 1
            `,
            [billRef]
        );

        if (rows.length === 0) {
            return res.status(200).json({
                ResultCode: "C2B00012",
                ResultDesc: "Invalid account number"
            });
        }

        return res.status(200).json({
            ResultCode: "0",
            ResultDesc: "Accepted"
        });

    } catch (error) {
        console.error("C2B validation error:", error);

        return res.status(200).json({
            ResultCode: "C2B00016",
            ResultDesc: "Other error"
        });
    }finally{
      client.release();
    }
};

module.exports = { 
    registerC2B,
    c2bValidation,
    c2bConfirmation 
};
