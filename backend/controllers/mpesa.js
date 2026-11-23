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
                RETURNING stk_request_id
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
                    
                    WHERE stk_request_id = ${stkRequestId}`)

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

/* MPESA CALLBACK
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

       await client.query('BEGIN');
       const {
            MerchantRequestID,
            CheckoutRequestID,
            ResultCode,
            ResultDesc,
            CallbackMetadata
        } = req.body.Body.stkCallback;

        const items = CallbackMetadata?.Item || [];

        const getMetadata = (name) => {
            return items.find(item => item.Name === name)?.Value ?? null;
        };

        const amount = getMetadata("Amount");
        const receiptNumber = getMetadata("MpesaReceiptNumber");
        const phoneNumber = getMetadata("PhoneNumber");


        if(ResultCode===0){
            const {rows : data} = await client.query(SQL`
            SELECT * FROM stk_request 
            WHERE checkout_request_id = ${CheckoutRequestID}
            FOR UPDATE
             `);

        if(data.length===0){
            const status = "completed";
            const purpose = "unknown"
            await client.query(SQL`
                INSERT INTO stk_request(
                checkout_request_id , 
                merchant_request_id ,

                result_code,
                result_description,
                
                mpesa_receipt_number,
                amount,
                
                purpose,
                phone_number,

                status,
                callback_data
                ) VALUES 
            (${CheckoutRequestID},${MerchantRequestID},${ResultCode},${ResultDesc})
            ${receiptNumber},${amount},${purpose},${phoneNumber}, ${status} , ${JSON.stringify(CallbackMetadata)}`);
            
            await client.query('COMMIT');
            committed = true;

             res.status(200).json({
                  ResultCode: 0,
                  ResultDesc: "Accepted"
                 })
        }else{
            if(data[0].status == "completed"){
                await client.query('COMMIT');
                committed = true;
                res.status(200).json({
                  ResultCode: 0,
                  ResultDesc: "Accepted"
                 })

            }else{
            const status = "completed";
            await client.query(SQL`
                UPDATE stk_request SET
                result_code = ${ResultCode},
                result_description = ${ResultDesc},
                
                mpesa_receipt_number = ${receiptNumber},
                amount = ${amount},

                phone_number = ${phoneNumber},
                status = ${status},

                callback_data = ${JSON.stringify(CallbackMetadata)}

                WHERE checkout_request_id = ${CheckoutRequestID}
                `)

                await client.query('COMMIT');
                committed = true;

                 res.status(200).json({
                  ResultCode: 0,
                  ResultDesc: "Accepted"
                 })

        }
    }

        } else {
            const status = "failed";
            await client.query(SQL`
                UPDATE stk_request SET
                result_code = ${ResultCode},
                result_description = ${ResultDesc},

                status = ${status},

                callback_data = ${JSON.stringify(CallbackMetadata)}

                WHERE checkout_request_id = ${CheckoutRequestID}
                `)

                await client.query('COMMIT');
                committed = true;

                 res.status(200).json({
                  ResultCode: 0,
                  ResultDesc: "Accepted"
                 })

        }
        await client.query('COMMIT');
        committed = true

        return res.status(200).json({
            ResultCode: 0,
            ResultDesc: "Accepted"
        });

    } catch (error) {
        console.error("Callback error:", error);

        return res.status(500).json({
            ResultCode: 1,
            ResultDesc: "Callback processing failed"
        });
    }
};

-- 1. Remove the existing constraint
ALTER TABLE stk_request
DROP CONSTRAINT valid_payment_reference;

-- 2. Recreate it with unknown payment support
ALTER TABLE stk_request
ADD CONSTRAINT valid_payment_reference
CHECK (
    (
        purpose = 'buy'
        AND product_id IS NOT NULL
        AND package_id IS NULL
    )
    OR
    (
        purpose = 'subscribe'
        AND package_id IS NOT NULL
        AND product_id IS NULL
    )
    OR
    (
        purpose = 'unknown'
        AND product_id IS NULL
        AND package_id IS NULL
    )
);
ALTER TABLE stk_request
DROP CONSTRAINT stk_request_purpose_check;

ALTER TABLE stk_request
ADD CONSTRAINT stk_request_purpose_check
CHECK (
    purpose IN ('buy', 'subscribe', 'unknown')
);
{
  "Body": {
    "stkCallback": {
      "MerchantRequestID": "8653-4975-8760-51c441456f37688308",
      "CheckoutRequestID": "ws_CO_231120261056042115561991",
      "ResultCode": 0,
      "ResultDesc": "The service request is processed successfully.",
      "CallbackMetadata": {
        "Item": [
          {
            "Name": "Amount",
            "Value": 10
          },
          {
            "Name": "MpesaReceiptNumber",
            "Value": "TEST123456"
          },
          {
            "Name": "TransactionDate",
            "Value": 20261121100000
          },
          {
            "Name": "PhoneNumber",
            "Value": 254115561991
          }
        ]
      }
    }
  }
}
*/


const mpesaCallback = async (req, res) => {
    const client = await pool.connect();
    let committed = false;

    try {
        // 1. Retrieve callback
        const callback = req.body?.Body?.stkCallback;

        if (!callback) {
            return res.status(400).json({
                message: "Invalid callback payload"
            });
        }

        // 2. Extract stkCallback
        const {
            MerchantRequestID,
            CheckoutRequestID,
            ResultCode,
            ResultDesc,
            CallbackMetadata
        } = callback;

        // 3. Extract metadata
        const items = CallbackMetadata?.Item || [];

        const getMetadata = (name) => {
            return items.find(item => item.Name === name)?.Value ?? null;
        };

        const amount = getMetadata("Amount");
        const receiptNumber = getMetadata("MpesaReceiptNumber");
        const phoneNumber = getMetadata("PhoneNumber");

        // 4. Determine status
        const status = ResultCode === 0 ? "completed" : "failed";

        // Store entire callback
        const callbackData = JSON.stringify(callback);

        // 5. Begin transaction
        await client.query("BEGIN");

        // 6. Find original STK request
        const { rows: data } = await client.query(SQL`
            SELECT *
            FROM stk_request
            WHERE checkout_request_id = ${CheckoutRequestID}
            FOR UPDATE
        `);

        // 7. Prevent duplicate successful processing
        if (data.length > 0 && data[0].status === "completed") {

            await client.query("COMMIT");
            committed = true;

            return res.status(200).json({
                ResultCode: 0,
                ResultDesc: "Already processed"
            });
        }

        if (data.length === 0) {

            // 8. Unknown transaction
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
                    callback_data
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
                    ${callbackData}::jsonb
                )
            `);

        } else {

            // 9. Known transaction
            await client.query(SQL`
                UPDATE stk_request SET

                    result_code = ${ResultCode},
                    result_description = ${ResultDesc},

                    mpesa_receipt_number = ${receiptNumber},
                    amount = ${amount},
                    phone_number = ${phoneNumber},

                    status = ${status},

                    callback_data = ${callbackData}::jsonb

                WHERE checkout_request_id = ${CheckoutRequestID}
            `);
        }

        // 10. Commit transaction
        await client.query("COMMIT");
        committed = true;

        // 11. Log callback
        console.log("\n========== M-PESA CALLBACK ==========");
        console.log("MerchantRequestID:", MerchantRequestID);
        console.log("CheckoutRequestID:", CheckoutRequestID);
        console.log("ResultCode:", ResultCode);
        console.log("ResultDesc:", ResultDesc);
        console.log("Amount:", amount);
        console.log("Receipt:", receiptNumber);
        console.log("Phone:", phoneNumber);
        console.log("Status:", status);
        console.log(
            "Purpose:",
            data.length > 0 ? data[0].purpose : "unknown"
        );
        console.log("=====================================\n");

        return res.status(200).json({
            ResultCode: 0,
            ResultDesc: "Accepted"
        });

    } catch (error) {

        console.error("Callback error:", error);

        if (transactionStarted) {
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