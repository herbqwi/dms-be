import type { auth } from '../config/auth';

export type AppVariables = {
  user: typeof auth.$Infer.Session.user | null;
  session: typeof auth.$Infer.Session.session | null;
  activeOrganizationId: string | null;
};
