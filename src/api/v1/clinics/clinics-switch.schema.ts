import { z } from 'zod';

export const switchClinicSchema = z.object({
  clinicId: z.uuid('Invalid clinic ID format'),
});

export type SwitchClinicInput = z.infer<typeof switchClinicSchema>;
