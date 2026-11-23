const axios = require("axios");

const pool = require("../config/db");
const SQL = require('sql-template-strings'); 

const { getAccessToken } = require("../utils/mpesaAccessToken");
const {normalizePhone} = require("../utils/nomalizePhoneNo");

const stkPush = async (req, res) => {

     const client = await pool.connect();
        let committed = false;
    try {

        const { phoneNumber, package_id  } = req.body;
        const formattedPhone = normalizePhone(phoneNumber);
    
        await client.query('BEGIN');
        const {rows :packageDetails} = await client.query(SQL`
            SELECT * FROM packages WHERE package_id = ${package_id}`)

            if(packageDetails.length===0){
                await client.query('ROLLBACK');
                return res.status(403).json({
                    message:"package not found "
                })
            }

            const package = packageDetails[0];
            const amount = package.amount;
            const purpose = "subscribe";

            const {rows :insertedRows} = await client.query(SQL`
                INSERT INTO stk_request ( phone_number, package_id, amount, purpose) 
                VALUES(${formattedPhone},${package_id},${amount},${purpose})
                RETURNING * 
                `)
                
                console.log(insertedRows)
                const stkRequestId = insertedRows[0].stk_request_id; 

            const token = await getAccessToken();

            const date = new Date();

            const timestamp =
                date.getFullYear().toString() +
                String(date.getMonth() + 1).padStart(2, "0") +
                String(date.getDate()).padStart(2, "0") +
                String(date.getHours()).padStart(2, "0") +
                String(date.getMinutes()).padStart(2, "0") +
                String(date.getSeconds()).padStart(2, "0");

            const shortcode = process.env.MPESA_SHORTCODE;
            const passkey = process.env.MPESA_PASSKEY;

            const password = Buffer.from(
                shortcode + passkey + timestamp
            ).toString("base64");

            const url =
                process.env.MPESA_ENV === "production"
                    ? "https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest"
                    : "https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest";

                const response = await axios.post(
                    url,
                    {
                        BusinessShortCode: shortcode,
                        Password: password,
                        Timestamp: timestamp,
                        TransactionType: "CustomerPayBillOnline",

                        Amount: amount,
                        PartyA: formattedPhone,
                        PartyB: shortcode,

                        PhoneNumber: formattedPhone,

                        CallBackURL: process.env.MPESA_CALLBACK_URL,

                        AccountReference: purpose,

                        TransactionDesc: "Payment for subscription or purchase"
                    },
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                            "Content-Type": "application/json"
                        }
                    }
                );

                const {
                    MerchantRequestID,
                    CheckoutRequestID,
                    ResponseCode,
                    ResponseDescription
                } = response.data;

                const storeStkRes = await client.query(SQL`
                    UPDATE stk_request SET
                    checkout_request_id = ${CheckoutRequestID},
                    merchant_request_id = ${MerchantRequestID},

                    response_code = ${ResponseCode},
                    response_description = ${ResponseDescription},
                    stk_response = ${JSON.stringify(response.data)}
                    
                    WHERE stk_request_id = ${stkRequestId}
                    RETURNING stk_request_id, checkout_request_id, merchant_request_id
                    `)
                    console.log("Updated STK request:", storeStkRes.rows);

                    await client.query('COMMIT');
                    committed = true;

            console.log("🔥🔥 RENDER STK PUSH ROUTE EXECUTED 🔥🔥");
            return res.status(200).json({
                message: "STK Push initiated successfully",

                purpose,

                data: response.data
            });

        } catch (error) {
            console.log("Error in stkPush:", error);

            return res.status(500).json({
                message: "STK Push failed",
                error: error.response?.data || error.message
            });
        }
};


const mpesaCallback = async (req, res) => {
    const client = await pool.connect();
    let committed = false;

    try {
        const callback = req.body?.Body?.stkCallback;

        if (!callback) {
            return res.status(400).json({
                message: "Invalid callback payload"
            });
        }

        const {
            MerchantRequestID,
            CheckoutRequestID,
            ResultCode,
            ResultDesc,
            CallbackMetadata
        } = callback;

        const items = CallbackMetadata?.Item || [];

        const getMetadata = (name) => {
            return items.find(item => item.Name === name)?.Value ?? null;
        };

        const amount = getMetadata("Amount");
        const receiptNumber = getMetadata("MpesaReceiptNumber");
        const phoneNumber = getMetadata("PhoneNumber");
        const currentTime = new Date(Date.now());

        const status = ResultCode === 0 ? "completed" : "failed";

        const callbackData = JSON.stringify(callback);

        await client.query("BEGIN");

        const { rows: data } = await client.query(SQL`
            SELECT *
            FROM stk_request
            WHERE checkout_request_id = ${CheckoutRequestID}
            FOR UPDATE
        `);

        if (data.length > 0 && data[0].status === "completed") {

            await client.query("COMMIT");
            committed = true;

            return res.status(200).json({
                ResultCode: 0,
                ResultDesc: "Already processed"
            });
        }

        if (data.length === 0) {

            const purpose = "unknown";

            await client.query(SQL`
                INSERT INTO stk_request (
                    checkout_request_id,
                    merchant_request_id,
                    result_code,
                    result_description,
                    mpesa_receipt_number,
                    amount,
                    purpose,
                    phone_number,
                    status,
                    callback_data,
                    updated_at
                )
                VALUES (
                    ${CheckoutRequestID},
                    ${MerchantRequestID},
                    ${ResultCode},
                    ${ResultDesc},
                    ${receiptNumber},
                    ${amount},
                    ${purpose},
                    ${phoneNumber},
                    ${status},
                    ${callbackData}::jsonb,
                    ${currentTime}
                )
            `);

        } else {

            await client.query(SQL`
                UPDATE stk_request SET

                    result_code = ${ResultCode},
                    result_description = ${ResultDesc},

                    mpesa_receipt_number = ${receiptNumber},

                    status = ${status},

                    callback_data = ${callbackData}::jsonb,
                    updated_at = ${currentTime}

                WHERE checkout_request_id = ${CheckoutRequestID}
            `);
        }

        await client.query("COMMIT");
        committed = true;

        return res.status(200).json({
            ResultCode: 0,
            ResultDesc: "Accepted"
        });

    } catch (error) {

        console.error("Callback error:", error);

        if (!committed) {
            await client.query("ROLLBACK").catch(console.error);
        }

        return res.status(500).json({
            ResultCode: 1,
            ResultDesc: "Callback processing failed"
        });

    } finally {
        client.release();
    }
};

module.exports = { 
    stkPush,
    mpesaCallback
};