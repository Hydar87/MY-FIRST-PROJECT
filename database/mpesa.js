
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