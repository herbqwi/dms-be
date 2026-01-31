import { PERMISSIONS } from '../../../config/constants';
import type { Database } from '../../../db';
import { createOpenAPIRouter } from '../../../lib/route-factory';
import { requireParam, withOrganizationAndPermission } from '../../../lib/route-helpers';
import { requireAuth } from '../../../middlewares/auth';
import {
  addBranchStockRoute,
  bulkRestockRoute,
  createStockItemRoute,
  deleteStockItemRoute,
  getBranchStocksRoute,
  getCategoriesRoute,
  getStockItemRoute,
  getStockItemsRoute,
  getVendorsRoute,
  updateBranchStockRoute,
  updateStockItemRoute,
} from './stock.openapi';
import { StockService } from './stock.service';

export const stockRoutes = (db: Database) => {
  const app = createOpenAPIRouter();
  const stockService = new StockService(db);

  app.use('*', requireAuth);

  // Autocomplete routes (must be before parameterized routes)
  app.openapi(getCategoriesRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_READ);
    const categories = await stockService.getCategories(organizationId);
    return c.json({ data: categories }, 200);
  });

  app.openapi(getVendorsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_READ);
    const vendors = await stockService.getVendors(organizationId);
    return c.json({ data: vendors }, 200);
  });

  app.openapi(bulkRestockRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_UPDATE);
    const input = c.req.valid('json');
    const result = await stockService.bulkRestock(organizationId, input);
    return c.json(result, 200);
  });

  // Stock item CRUD routes
  app.openapi(createStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_CREATE);
    const input = c.req.valid('json');
    const stockItem = await stockService.createStockItem(organizationId, input);
    return c.json(stockItem, 201);
  });

  app.openapi(getStockItemsRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_READ);
    const { page, limit, ...query } = c.req.valid('query');
    const stockItems = await stockService.getStockItems(organizationId, page, limit, query);
    return c.json(stockItems, 200);
  });

  app.openapi(getStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_READ);
    const params = c.req.valid('param');
    const stockItemId = requireParam(params, 'stockItemId');
    const stockItem = await stockService.getStockItem(organizationId, stockItemId);
    return c.json(stockItem, 200);
  });

  app.openapi(updateStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_UPDATE);
    const params = c.req.valid('param');
    const stockItemId = requireParam(params, 'stockItemId');
    const input = c.req.valid('json');
    const stockItem = await stockService.updateStockItem(organizationId, stockItemId, input);
    return c.json(stockItem, 200);
  });

  app.openapi(deleteStockItemRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_DELETE);
    const params = c.req.valid('param');
    const stockItemId = requireParam(params, 'stockItemId');
    await stockService.deleteStockItem(organizationId, stockItemId);
    return c.body(null, 204);
  });

  // Branch stock routes
  app.openapi(getBranchStocksRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_READ);
    const params = c.req.valid('param');
    const stockItemId = requireParam(params, 'stockItemId');
    const branchStocks = await stockService.getBranchStocks(organizationId, stockItemId);
    return c.json({ data: branchStocks }, 200);
  });

  app.openapi(addBranchStockRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_CREATE);
    const params = c.req.valid('param');
    const stockItemId = requireParam(params, 'stockItemId');
    const input = c.req.valid('json');
    const branchStock = await stockService.addBranchStock(organizationId, stockItemId, input);
    return c.json(branchStock, 201);
  });

  app.openapi(updateBranchStockRoute, async (c) => {
    const organizationId = withOrganizationAndPermission(c, PERMISSIONS.STOCK_UPDATE);
    const params = c.req.valid('param');
    const stockItemId = requireParam(params, 'stockItemId');
    const branchId = requireParam(params, 'branchId');
    const input = c.req.valid('json');
    const branchStock = await stockService.updateBranchStock(
      organizationId,
      stockItemId,
      branchId,
      input
    );
    return c.json(branchStock, 200);
  });

  return app;
};
