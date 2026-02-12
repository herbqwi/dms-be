import { and, eq, sql } from 'drizzle-orm';

import { logger } from '../../config/logger';
import type { Database } from '../../db';
import { currencyConversionBatch, organization } from '../../db/schema';

const MONETARY_TABLES: {
  name: string;
  sqlTable: string;
  monetaryColumns: string[];
  orgColumn: string;
  pkColumn: string;
}[] = [
  {
    name: 'treatment',
    sqlTable: 'treatment',
    monetaryColumns: ['price'],
    orgColumn: 'organization_id',
    pkColumn: 'id',
  },
  {
    name: 'tooth_treatment',
    sqlTable: 'tooth_treatment',
    monetaryColumns: ['price_override'],
    orgColumn: 'organization_id',
    pkColumn: 'id',
  },
  {
    name: 'invoice',
    sqlTable: 'invoice',
    monetaryColumns: ['total_amount'],
    orgColumn: 'organization_id',
    pkColumn: 'id',
  },
  {
    name: 'payment',
    sqlTable: 'payment',
    monetaryColumns: ['amount'],
    orgColumn: 'organization_id',
    pkColumn: 'id',
  },
  {
    name: 'payment_distribution',
    sqlTable: 'payment_distribution',
    monetaryColumns: ['amount', 'dentist_share', 'clinic_share'],
    orgColumn: '',
    pkColumn: 'id',
  },
  {
    name: 'expense',
    sqlTable: 'expense',
    monetaryColumns: ['total_amount'],
    orgColumn: 'organization_id',
    pkColumn: 'id',
  },
  {
    name: 'expense_item',
    sqlTable: 'expense_item',
    monetaryColumns: ['unit_price', 'total_price'],
    orgColumn: '',
    pkColumn: 'id',
  },
  {
    name: 'visit_stock_item',
    sqlTable: 'visit_stock_item',
    monetaryColumns: ['unit_price'],
    orgColumn: 'organization_id',
    pkColumn: 'id',
  },
  {
    name: 'stock_item',
    sqlTable: 'stock_item',
    monetaryColumns: ['asset_value'],
    orgColumn: 'organization_id',
    pkColumn: 'id',
  },
];

const buildSnapshotAndUpdateForDirectOrg = (
  tableName: string,
  monetaryColumns: string[],
  orgColumn: string,
  pkColumn: string,
  organizationId: string,
  rate: string,
  batchId: string
): string => {
  const setClause = monetaryColumns
    .map((col) => {
      if (tableName === 'tooth_treatment' && col === 'price_override') {
        return `"${col}" = CASE WHEN "${col}" IS NOT NULL THEN "${col}" * ${rate}::numeric(30,12) ELSE NULL END`;
      }
      return `"${col}" = "${col}" * ${rate}::numeric(30,12)`;
    })
    .join(', ');

  return `
    WITH rows_to_convert AS (
      SELECT * FROM "${tableName}" WHERE "${orgColumn}" = '${organizationId}'
    ),
    snapshot_insert AS (
      INSERT INTO "currency_conversion_snapshot" ("batch_id", "table_name", "row_pk", "previous_row")
      SELECT '${batchId}', '${tableName}', "${pkColumn}"::text, to_jsonb(rows_to_convert.*)
      FROM rows_to_convert
    )
    UPDATE "${tableName}" SET ${setClause}
    WHERE "${orgColumn}" = '${organizationId}'
  `;
};

const buildPaymentDistributionConversion = (
  organizationId: string,
  rate: string,
  batchId: string
): string => {
  return `
    WITH org_payments AS (
      SELECT pd.* FROM "payment_distribution" pd
      INNER JOIN "payment" p ON pd."payment_id" = p."id"
      WHERE p."organization_id" = '${organizationId}'
    ),
    snapshot_insert AS (
      INSERT INTO "currency_conversion_snapshot" ("batch_id", "table_name", "row_pk", "previous_row")
      SELECT '${batchId}', 'payment_distribution', org_payments."id"::text, to_jsonb(org_payments.*)
      FROM org_payments
    )
    UPDATE "payment_distribution" SET
      "amount" = "payment_distribution"."amount" * ${rate}::numeric(30,12),
      "dentist_share" = "payment_distribution"."dentist_share" * ${rate}::numeric(30,12),
      "clinic_share" = "payment_distribution"."clinic_share" * ${rate}::numeric(30,12)
    FROM "payment" p
    WHERE "payment_distribution"."payment_id" = p."id"
      AND p."organization_id" = '${organizationId}'
  `;
};

const buildExpenseItemConversion = (
  organizationId: string,
  rate: string,
  batchId: string
): string => {
  return `
    WITH org_expense_items AS (
      SELECT ei.* FROM "expense_item" ei
      INNER JOIN "expense" e ON ei."expense_id" = e."id"
      WHERE e."organization_id" = '${organizationId}'
    ),
    snapshot_insert AS (
      INSERT INTO "currency_conversion_snapshot" ("batch_id", "table_name", "row_pk", "previous_row")
      SELECT '${batchId}', 'expense_item', org_expense_items."id"::text, to_jsonb(org_expense_items.*)
      FROM org_expense_items
    )
    UPDATE "expense_item" SET
      "unit_price" = "expense_item"."unit_price" * ${rate}::numeric(30,12),
      "total_price" = "expense_item"."total_price" * ${rate}::numeric(30,12)
    FROM "expense" e
    WHERE "expense_item"."expense_id" = e."id"
      AND e."organization_id" = '${organizationId}'
  `;
};

const claimNextConversionBatch = async (
  db: Database
): Promise<typeof currencyConversionBatch.$inferSelect | null> => {
  return db.transaction(async (tx) => {
    const result = await tx.execute<{ id: string }>(sql`
      SELECT id
      FROM currency_conversion_batch
      WHERE status = 'pending'
      ORDER BY requested_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `);

    const candidate = result[0];
    if (!candidate) {
      return null;
    }

    const [claimed] = await tx
      .update(currencyConversionBatch)
      .set({ status: 'processing', startedAt: new Date(), errorMessage: null })
      .where(
        and(
          eq(currencyConversionBatch.id, candidate.id),
          eq(currencyConversionBatch.status, 'pending')
        )
      )
      .returning();

    return claimed ?? null;
  });
};

const executeConversion = async (
  db: Database,
  batch: typeof currencyConversionBatch.$inferSelect
): Promise<Record<string, number>> => {
  const affectedRowCounts: Record<string, number> = {};

  await db.transaction(async (tx) => {
    for (const tableConfig of MONETARY_TABLES) {
      let sqlStatement: string;

      if (tableConfig.name === 'payment_distribution') {
        sqlStatement = buildPaymentDistributionConversion(
          batch.organizationId,
          batch.rate,
          batch.id
        );
      } else if (tableConfig.name === 'expense_item') {
        sqlStatement = buildExpenseItemConversion(batch.organizationId, batch.rate, batch.id);
      } else {
        sqlStatement = buildSnapshotAndUpdateForDirectOrg(
          tableConfig.name,
          tableConfig.monetaryColumns,
          tableConfig.orgColumn,
          tableConfig.pkColumn,
          batch.organizationId,
          batch.rate,
          batch.id
        );
      }

      const result = await tx.execute(sql.raw(sqlStatement));
      affectedRowCounts[tableConfig.name] = Number(
        (result as unknown as { rowCount?: number }).rowCount ?? 0
      );
    }

    await tx
      .update(organization)
      .set({ currency: batch.toCurrency as 'ILS' | 'USD' })
      .where(eq(organization.id, batch.organizationId));
  });

  return affectedRowCounts;
};

const markBatchCompleted = async (
  db: Database,
  batchId: string,
  affectedRowCounts: Record<string, number>
): Promise<void> => {
  await db
    .update(currencyConversionBatch)
    .set({
      status: 'completed',
      completedAt: new Date(),
      affectedRowCounts,
    })
    .where(
      and(eq(currencyConversionBatch.id, batchId), eq(currencyConversionBatch.status, 'processing'))
    );
};

const markBatchFailed = async (
  db: Database,
  batchId: string,
  errorMessage: string
): Promise<void> => {
  await db
    .update(currencyConversionBatch)
    .set({
      status: 'failed',
      completedAt: new Date(),
      errorMessage,
    })
    .where(
      and(eq(currencyConversionBatch.id, batchId), eq(currencyConversionBatch.status, 'processing'))
    );
};

const processClaimedBatch = async (
  db: Database,
  batch: typeof currencyConversionBatch.$inferSelect
): Promise<void> => {
  try {
    logger.info('[CurrencyConversion] Processing batch', {
      batchId: batch.id,
      organizationId: batch.organizationId,
      from: batch.fromCurrency,
      to: batch.toCurrency,
      rate: batch.rate,
    });

    const affectedRowCounts = await executeConversion(db, batch);

    await markBatchCompleted(db, batch.id, affectedRowCounts);

    logger.info('[CurrencyConversion] Batch completed', {
      batchId: batch.id,
      organizationId: batch.organizationId,
      affectedRowCounts,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Failed to process currency conversion';

    await markBatchFailed(db, batch.id, message);

    logger.error('[CurrencyConversion] Batch failed', {
      batchId: batch.id,
      organizationId: batch.organizationId,
      message,
    });
  }
};

export const processNextConversionJob = async (db: Database): Promise<boolean> => {
  const batch = await claimNextConversionBatch(db);
  if (!batch) {
    return false;
  }

  await processClaimedBatch(db, batch);
  return true;
};
