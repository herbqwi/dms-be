import { stockItem } from '../../../db/schema';
import { createAccessChecker, ensureOrganizationAccess } from '../../../lib/access-control';
import type { FilterRegistry } from '../../../lib/filters';

export { ensureOrganizationAccess };

export const STOCK_FILTER_REGISTRY: FilterRegistry = {
  name: { type: 'text', column: stockItem.name, searchable: true, sortable: true },
  category: { type: 'text', column: stockItem.category, searchable: true, sortable: true },
  sku: { type: 'text', column: stockItem.sku, searchable: true, sortable: true },
  vendor: { type: 'text', column: stockItem.vendor, searchable: true, sortable: true },
  assetValue: { type: 'number', column: stockItem.assetValue, sortable: true },
  createdAt: { type: 'date', column: stockItem.createdAt, sortable: true },
};

export const checkStockItemAccess = createAccessChecker('Stock item', async (db, stockItemId) =>
  db.query.stockItem.findFirst({
    where: (s, { eq }) => eq(s.id, stockItemId),
    columns: { id: true, organizationId: true },
  })
);

export const checkBranchStockAccess = createAccessChecker(
  'Branch stock',
  async (db, branchStockId) =>
    db.query.branchStock
      .findFirst({
        where: (bs, { eq }) => eq(bs.id, branchStockId),
        with: {
          stockItem: {
            columns: { organizationId: true },
          },
        },
      })
      .then((result) =>
        result
          ? {
              id: result.id,
              organizationId: result.stockItem.organizationId,
            }
          : undefined
      )
);
