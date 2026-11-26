require("dotenv").config();
const axios = require("axios");

const pool = require("../config/db");
const SQL = require('sql-template-strings');
const {normalizePhone} = require("../utils/nomalizePhoneNo");

const { getAccessToken } = require("../utils/mpesaAccessToken");

const accoutBalance = async (req, res) => {
  try {
    const token = await getAccessToken();

    const response = await axios.post(
      `${BASE_URL}/mpesa/accountbalance/v1/query`,
      {
        Initiator: process.env.MPESA_INITIATOR_NAME,
        SecurityCredential: process.env.MPESA_SECURITY_CREDENTIAL,

        CommandID: "AccountBalance",

        PartyA: process.env.MPESA_SHORTCODE,

        IdentifierType: "4",

        Remarks: "Paybill balance inquiry",

        QueueTimeOutURL:
          process.env.MPESA_BALANCE_TIMEOUT_URL,

        ResultURL:
          process.env.MPESA_BALANCE_RESULT_URL
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        }
      }
    );

    return res.json({
      success: true,
      message: "Balance request submitted successfully",
      data: response.data
    });

  } catch (error) {
    console.error(
      "Balance API error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      success: false,
      message: "Unable to check Paybill balance"
    });
  }
};

const verifyTransId = async (req, res) => {
  try {
    const { transId } = req.body;

    if (!transId) {
      return res.status(400).json({
        success: false,
        message: "M-Pesa transaction ID is required"
      });
    }

    const token = await getAccessToken();

    const response = await axios.post(
      `${BASE_URL}/mpesa/transactionstatus/v1/query`,
      {
        Initiator: process.env.MPESA_INITIATOR_NAME,
        SecurityCredential:
          process.env.MPESA_SECURITY_CREDENTIAL,
        CommandID: "TransactionStatusQuery",
        TransactionID: transId,
        PartyA: process.env.MPESA_SHORTCODE,
        IdentifierType: "4",
        Remarks: "Customer payment verification",
        Occasion: "Payment verification",
        QueueTimeOutURL:
          process.env.MPESA_TIMEOUT_URL,
        ResultURL:
          process.env.MPESA_RESULT_URL
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        }
      }
    );

    return res.json({
      success: true,
      message: "Transaction verification request submitted",
      data: response.data
    });

  } catch (error) {
    console.error(
      "Daraja Error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      success: false,
      message: "Unable to submit transaction verification"
    });
  }
};

module.exports = {
    accoutBalance,
    verifyTransId
}