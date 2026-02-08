import { and, eq } from 'drizzle-orm';

import * as schema from '../../src/db/schema';
import {
  cleanTestOrganization,
  cleanupTestUsers,
  createTestDb,
  type TestDatabase,
} from './test-db';

let counter = 0;
const uniqueId = () => `${Date.now()}-${++counter}`;

export const createTestUser = async (db: TestDatabase, overrides?: Partial<schema.NewUser>) => {
  const id = uniqueId();
  const userId = overrides?.id || `user-${id}`;
  const [user] = await db
    .insert(schema.user)
    .values({
      id: userId,
      name: overrides?.name || `Test User ${id}`,
      email: overrides?.email || `test-${id}@example.com`,
      emailVerified: true,
      ...overrides,
    })
    .returning();

  return user!;
};

export const createTestBranch = async (
  db: TestDatabase,
  organizationId: string,
  overrides?: Partial<schema.NewBranch>
) => {
  const id = uniqueId();
  const [branch] = await db
    .insert(schema.branch)
    .values({
      name: overrides?.name || `Test Branch ${id}`,
      code: overrides?.code || `BR${id}`,
      phone: '+1234567890',
      email: `branch-${id}@example.com`,
      address: '123 Test St',
      city: 'Test City',
      state: 'Test State',
      postalCode: '12345',
      country: 'Test Country',
      isMain: overrides?.isMain ?? false,
      isActive: true,
      organizationId,
      ...overrides,
    })
    .returning();

  return branch!;
};

export const createTestDentist = async (
  db: TestDatabase,
  organizationId: string,
  userId?: string,
  overrides?: Partial<schema.NewDentist>
) => {
  const id = uniqueId();

  let dentistUserId = userId;
  if (!dentistUserId) {
    const user = await createTestUser(db, {
      name: `Dr. Test ${id}`,
      email: `dentist-${id}@example.com`,
    });
    dentistUserId = user.id;
  }

  let memberRecord = await db.query.member.findFirst({
    where: and(eq(schema.member.userId, dentistUserId), eq(schema.member.organizationId, organizationId)),
    columns: { id: true },
  });

  if (!memberRecord) {
    const [newMember] = await db
      .insert(schema.member)
      .values({
        id: `member-${id}`,
        userId: dentistUserId,
        organizationId,
        role: 'dentist',
      })
      .returning({ id: schema.member.id });
    memberRecord = newMember!;
  }

  const [dentist] = await db
    .insert(schema.dentist)
    .values({
      memberId: memberRecord.id,
      licenseNumber: overrides?.licenseNumber || `LIC-${id}`,
      specialization: overrides?.specialization || 'General Dentistry',
      phone: '+1234567890',
      bio: 'Test dentist bio',
      ...overrides,
    })
    .returning();

  return dentist!;
};

export const createTestPatient = async (
  db: TestDatabase,
  organizationId: string,
  overrides?: Partial<schema.NewPatient>
) => {
  const id = uniqueId();
  const [patient] = await db
    .insert(schema.patient)
    .values({
      firstName: overrides?.firstName || 'Test',
      lastName: overrides?.lastName || `Patient ${id}`,
      email: `patient-${id}@example.com`,
      phone: '+1234567890',
      dateOfBirth: '1990-01-01',
      gender: 'male',
      address: '456 Patient St',
      city: 'Patient City',
      state: 'Patient State',
      postalCode: '54321',
      country: 'Test Country',
      organizationId,
      ...overrides,
    })
    .returning();

  return patient!;
};

export const createTestAppointment = async (
  db: TestDatabase,
  organizationId: string,
  patientId: string,
  dentistId: string,
  overrides?: Partial<schema.NewAppointment>
) => {
  const startTime = overrides?.startTime || new Date(Date.now() + 24 * 60 * 60 * 1000);
  const endTime = overrides?.endTime || new Date(startTime.getTime() + 60 * 60 * 1000);

  const [appointment] = await db
    .insert(schema.appointment)
    .values({
      patientId,
      dentistId,
      organizationId,
      startTime,
      endTime,
      status: 'scheduled',
      notes: 'Test appointment',
      ...overrides,
    })
    .returning();

  return appointment!;
};

export const createTestTreatmentPlan = async (
  db: TestDatabase,
  organizationId: string,
  patientId: string,
  dentistId: string,
  overrides?: Partial<schema.NewTreatmentPlan>
) => {
  const id = uniqueId();
  const [treatmentPlan] = await db
    .insert(schema.treatmentPlan)
    .values({
      patientId,
      dentistId,
      organizationId,
      title: overrides?.title || `Treatment Plan ${id}`,
      description: 'Test treatment plan description',
      status: 'pending',
      estimatedCost: 50000,
      ...overrides,
    })
    .returning();

  return treatmentPlan!;
};

export const createTestProcedure = async (
  db: TestDatabase,
  treatmentPlanId: string,
  overrides?: Partial<schema.NewTreatmentProcedure>
) => {
  const id = uniqueId();
  const [procedure] = await db
    .insert(schema.treatmentProcedure)
    .values({
      treatmentPlanId,
      name: overrides?.name || `Procedure ${id}`,
      description: 'Test procedure description',
      status: 'pending',
      stepOrder: 1,
      cost: 10000,
      ...overrides,
    })
    .returning();

  return procedure!;
};

export const createTestTreatment = async (
  db: TestDatabase,
  organizationId: string,
  overrides?: Partial<schema.NewTreatment>
) => {
  const id = uniqueId();
  const [createdTreatment] = await db
    .insert(schema.treatment)
    .values({
      organizationId,
      name: overrides?.name || `Treatment ${id}`,
      code: overrides?.code || `TR-${id}`,
      description: overrides?.description ?? null,
      color: overrides?.color || '#3B82F6',
      price: overrides?.price ?? 0,
      sortOrder: overrides?.sortOrder ?? 0,
      isActive: overrides?.isActive ?? true,
      ...overrides,
    })
    .returning();

  return createdTreatment!;
};

export const createTestInvoice = async (
  db: TestDatabase,
  organizationId: string,
  patientId: string,
  overrides?: Partial<schema.NewInvoice>
) => {
  const id = uniqueId();
  const [invoice] = await db
    .insert(schema.invoice)
    .values({
      invoiceNumber: overrides?.invoiceNumber || `INV-${id}`,
      patientId,
      organizationId,
      title: overrides?.title || `Invoice ${id}`,
      totalAmount: overrides?.totalAmount ?? 50000,
      status: 'pending',
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ...overrides,
    })
    .returning();

  return invoice!;
};

export const createTestPayment = async (
  db: TestDatabase,
  invoiceId: string,
  overrides?: Partial<schema.NewPayment>
) => {
  const invoiceRecord = await db.query.invoice.findFirst({
    where: (invoices, { eq }) => eq(invoices.id, invoiceId),
    columns: { organizationId: true },
  });
  const organizationId = overrides?.organizationId ?? invoiceRecord?.organizationId;
  if (!organizationId) {
    throw new Error(`Invoice ${invoiceId} not found for payment creation`);
  }

  let paymentNumber = overrides?.paymentNumber;
  if (!paymentNumber) {
    const lastPayment = await db.query.payment.findFirst({
      where: (payments, { eq }) => eq(payments.organizationId, organizationId),
      orderBy: (payments, { desc }) => [desc(payments.paymentNumber)],
      columns: { paymentNumber: true },
    });
    paymentNumber = (lastPayment?.paymentNumber ?? 0) + 1;
  }

  const [payment] = await db
    .insert(schema.payment)
    .values({
      invoiceId,
      organizationId,
      paymentNumber,
      amount: overrides?.amount ?? 10000,
      paymentMethod: 'cash',
      reference: `PAY-${uniqueId()}`,
      ...overrides,
    })
    .returning();

  return payment!;
};

export const createTestPermission = async (
  db: TestDatabase,
  name: string,
  resource: string,
  action: string
) => {
  const [permission] = await db
    .insert(schema.permission)
    .values({
      name,
      description: `Permission for ${name}`,
      resource,
      action,
    })
    .returning();

  return permission!;
};

export const createTestRole = async (
  db: TestDatabase,
  organizationId: string | null,
  overrides?: Partial<schema.NewRole>
) => {
  const id = uniqueId();
  const [role] = await db
    .insert(schema.role)
    .values({
      name: overrides?.name || `test-role-${id}`,
      description: overrides?.description || `Test Role ${id}`,
      organizationId,
      isSystem: overrides?.isSystem ?? false,
      ...overrides,
    })
    .returning();

  return role!;
};

export const assignPermissionToRole = async (
  db: TestDatabase,
  roleId: string,
  permissionId: string
) => {
  const [rolePermission] = await db
    .insert(schema.rolePermission)
    .values({
      roleId,
      permissionId,
    })
    .returning();

  return rolePermission!;
};

export interface TestContext {
  db: TestDatabase;
  organization: schema.Organization;
  user: schema.User;
  cleanup: () => Promise<void>;
}

export const createFullTestContext = async (
  db: TestDatabase,
  options?: {
    plan?: 'starter' | 'professional' | 'enterprise';
    withBranch?: boolean;
    withDentist?: boolean;
    withPatient?: boolean;
  }
): Promise<
  TestContext & {
    branch?: schema.Branch;
    dentist?: schema.Dentist;
    patient?: schema.Patient;
  }
> => {
  const id = uniqueId();

  const user = await createTestUser(db, {
    name: `Test User ${id}`,
    email: `context-${id}@example.com`,
  });

  const [organization] = await db
    .insert(schema.organization)
    .values({
      id: `org-${id}`,
      name: `Test Organization ${id}`,
      slug: `test-org-${id}`,
    })
    .returning();

  await db.insert(schema.member).values({
    id: `member-${id}`,
    userId: user.id,
    organizationId: organization!.id,
    role: 'owner',
  });

  const periodEnd = new Date();
  periodEnd.setMonth(periodEnd.getMonth() + 1);

  const plan = options?.plan || 'professional';
  await db.insert(schema.subscription).values({
    id: `sub-${id}`,
    plan,
    referenceId: organization!.id,
    status: 'active',
    periodStart: new Date(),
    periodEnd,
  });

  let branch: schema.Branch | undefined;
  let dentist: schema.Dentist | undefined;
  let patient: schema.Patient | undefined;

  if (options?.withBranch) {
    branch = await createTestBranch(db, organization!.id, { isMain: true });
  }

  if (options?.withDentist) {
    dentist = await createTestDentist(db, organization!.id, user.id);
  }

  if (options?.withPatient) {
    patient = await createTestPatient(db, organization!.id);
  }

  const cleanup = async () => {
    const { db: cleanupDb, client: cleanupClient } = createTestDb();
    try {
      await cleanTestOrganization(cleanupDb, organization!.id);
      await cleanupTestUsers(cleanupDb, [user.id]);
    } finally {
      await cleanupClient.end();
    }
  };

  return {
    db,
    organization: organization!,
    user,
    branch,
    dentist,
    patient,
    cleanup,
  };
};
