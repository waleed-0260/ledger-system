// Shared bill recalculation (Boxes 6 and 7). The caller must already hold the
// bill row lock (SELECT ... FOR UPDATE) inside its transaction. All sums and
// rounding happen in SQL numeric so no float arithmetic touches money.
async function recalculateBill(client, billId) {
  // 1) gross
  await client.$executeRawUnsafe(
    `UPDATE bills b
        SET gross_amount = COALESCE(
              (SELECT SUM(amount) FROM bill_items WHERE bill_id = b.id), 0
            )
      WHERE b.id = $1::bigint`,
    billId
  );

  // 2) every deduction amount (percent deductions follow gross)
  await client.$executeRawUnsafe(
    `UPDATE bill_deductions d
        SET amount = CASE d.calc_method
                       WHEN 'percent' THEN round(b.gross_amount * d.value / 100, 2)
                       ELSE round(d.value, 2)
                     END,
            updated_at = now()
       FROM bills b
      WHERE d.bill_id = b.id AND b.id = $1::bigint`,
    billId
  );

  // 3) totals and net
  const rows = await client.$queryRawUnsafe(
    `UPDATE bills b
        SET total_deductions = COALESCE(
              (SELECT SUM(amount) FROM bill_deductions WHERE bill_id = b.id), 0
            ),
            net_amount = b.gross_amount - COALESCE(
              (SELECT SUM(amount) FROM bill_deductions WHERE bill_id = b.id), 0
            ),
            updated_at = now()
      WHERE b.id = $1::bigint
      RETURNING gross_amount::text AS gross_amount,
                total_deductions::text AS total_deductions,
                net_amount::text AS net_amount`,
    billId
  );
  return rows[0] ?? null;
}

module.exports = { recalculateBill };
