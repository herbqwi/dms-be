import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';

export { ensureOrganizationAccess };

export const checkStockItemAccess = createAccessChecker('Stock item', async (db, stockItemId) =>
  db.query.stockItem.findFirst({
    where: (s, { eq }) => eq(s.id, stockItemId),
    columns: { id: true, organizationId: true },
  })
);

export const checkBranchStockAccess = createAccessChecker('Branch stock', async (db, branchStockId) =>
  db.query.branchStock.findFirst({
    where: (bs, { eq }) => eq(bs.id, branchStockId),
    with: {
      stockItem: {
        columns: { organizationId: true },
      },
    },
  }).then((result) =>
    result
      ? {
          id: result.id,
          organizationId: result.stockItem.organizationId,
        }
      : undefined
  )
);
