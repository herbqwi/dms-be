import { z } from '@hono/zod-openapi';

export const organizationWithOwnerSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  logo: z.string().nullable(),
  ownerName: z.string().nullable(),
  createdAt: z.string(),
});

export const organizationListResponseSchema = z.array(organizationWithOwnerSchema);

export type OrganizationWithOwner = z.infer<typeof organizationWithOwnerSchema>;
