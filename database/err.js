const FATAL_CONNECTION_CODES = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
]);

function isConnectionBroken(err) {
  if (!err) return false;
  return (
    FATAL_CONNECTION_CODES.has(err.code) ||
    (typeof err.message === 'string' &&
      err.message.toLowerCase().includes('connection terminated unexpectedly'))
  );
}

async function runInTransaction(work) {
  const client = await pool.connect();
  let brokenConnection = false;

  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    brokenConnection = isConnectionBroken(err);

    // Only attempt ROLLBACK if the connection isn't already dead
    if (!brokenConnection) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        if (isConnectionBroken(rollbackErr)) {
          brokenConnection = true;
        } else {
          console.error('Rollback failed:', rollbackErr.message);
        }
      }
    }

    throw err;
  } finally {
    // Passing an error destroys the bad client; passing nothing/false returns it to the pool
    client.release(brokenConnection ? new Error('Discarding broken pg client') : undefined);
  }
}