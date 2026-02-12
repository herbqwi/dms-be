import { eq, sql } from 'drizzle-orm';

import { auth } from '../src/auth';
import { SYSTEM_ROLES } from '../src/config/constants';
import { db } from '../src/db';
import * as schema from '../src/db/schema';
import {
  DEMO_ALLERGIES,
  DEMO_BRANCHES,
  DEMO_DENTISTS,
  DEMO_PATIENTS,
  DEMO_PROCEDURES,
  DEMO_STOCK_ITEMS,
  generateInvoiceNumber,
  generatePaymentReference,
  randomElement,
  randomElements,
  randomInt,
  randomPaymentMethod,
  randomToothNumber,
  setTimeOnDate,
  TREATMENT_PLAN_TEMPLATES,
} from './demo-data';
import { assignPermissionsToRoles, seedPermissions, seedSystemRoles } from './seed-rbac';

const DEMO_ORG_ID = 'demo-organization';
const DEMO_ORG_SLUG = 'demo-clinic';
const DEMO_ORG_NAME = process.env.DEMO_ORG_NAME || 'عيادة تجريبية';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo123!';

interface SeededData {
  organizationId: string;
  branchIds: string[];
  userIds: string[];
  dentistIds: string[];
  patientIds: string[];
  allergyIds: string[];
  patientAllergyCount: number;
  treatmentIds: string[];
  visitIds: string[];
  toothTreatmentIds: string[];
  invoiceIds: string[];
  paymentIds: string[];
  stockItemIds: string[];
  expenseIds: string[];
}

const seededData: SeededData = {
  organizationId: DEMO_ORG_ID,
  branchIds: [],
  userIds: [],
  dentistIds: [],
  patientIds: [],
  allergyIds: [],
  patientAllergyCount: 0,
  treatmentIds: [],
  visitIds: [],
  toothTreatmentIds: [],
  invoiceIds: [],
  paymentIds: [],
  stockItemIds: [],
  expenseIds: [],
};

const visitCostMap = new Map<string, number>();

const TREATMENT_COLORS = [
  '#3B82F6',
  '#EF4444',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#F97316',
  '#6366F1',
  '#14B8A6',
  '#D946EF',
  '#84CC16',
  '#0EA5E9',
  '#F43F5E',
  '#A855F7',
];

const VISIT_FOCUS_YEAR = 2026;
const VISIT_FOCUS_MONTH_INDEX = 1;
const VISIT_FOCUS_DAY = 10;
const VISIT_DAY_START_HOUR = 9;
const VISIT_DAY_END_HOUR = 17;
const VISIT_SLOT_MINUTES = 30;

interface VisitWindow {
  start: Date;
  end: Date;
}

function getFocusedVisitDay(status: schema.VisitStatus): number {
  if (status === 'completed') {
    return randomElement([7, 8, 9, VISIT_FOCUS_DAY - 1]);
  }
  if (status === 'in_progress') {
    return randomElement([7, 8, 9, VISIT_FOCUS_DAY - 1]);
  }
  if (status === 'scheduled') {
    return randomElement([7, 8, 9, VISIT_FOCUS_DAY - 1, VISIT_FOCUS_DAY]);
  }
  return randomElement([8, 9, VISIT_FOCUS_DAY - 1, VISIT_FOCUS_DAY]);
}

function buildFocusedVisitDate(status: schema.VisitStatus): Date {
  return new Date(VISIT_FOCUS_YEAR, VISIT_FOCUS_MONTH_INDEX, getFocusedVisitDay(status));
}

function getVisitSchedulingPriority(status: schema.VisitStatus): number {
  if (status === 'completed') return 0;
  if (status === 'in_progress') return 1;
  if (status === 'scheduled') return 2;
  if (status === 'confirmed') return 3;
  if (status === 'late') return 4;
  if (status === 'draft') return 5;
  if (status === 'no_show') return 6;
  if (status === 'cancelled') return 7;
  return 8;
}

function getVisitDayCandidates(status: schema.VisitStatus): number[] {
  if (status === 'completed') {
    return [7, 8, 9, VISIT_FOCUS_DAY - 1, 6];
  }
  if (status === 'in_progress') {
    return [7, 8, 9, VISIT_FOCUS_DAY - 1];
  }
  if (status === 'scheduled' || status === 'confirmed') {
    return [7, 8, 9, VISIT_FOCUS_DAY - 1, VISIT_FOCUS_DAY];
  }
  if (status === 'late' || status === 'no_show') {
    return [7, 8, 9, VISIT_FOCUS_DAY - 1];
  }
  if (status === 'cancelled') {
    return [8, 9, VISIT_FOCUS_DAY, 11, 12, 13, 14];
  }
  return [VISIT_FOCUS_DAY, 11, 12, 13, 14];
}

function getVisitDurationMinutes(status: schema.VisitStatus): number {
  if (status === 'completed') {
    return randomElement([60, 90]);
  }
  if (status === 'in_progress') {
    return randomElement([60, 90]);
  }
  return 60;
}

function hasWindowOverlap(start: Date, end: Date, windows: VisitWindow[]): boolean {
  return windows.some((window) => start < window.end && end > window.start);
}

function reserveVisitWindow(
  windowsByResource: Map<string, VisitWindow[]>,
  resourceId: string,
  window: VisitWindow
): void {
  const existing = windowsByResource.get(resourceId) ?? [];
  existing.push(window);
  windowsByResource.set(resourceId, existing);
}

function findNonOverlappingVisitWindow(
  status: schema.VisitStatus,
  dentistId: string,
  patientId: string,
  dentistWindows: Map<string, VisitWindow[]>,
  patientWindows: Map<string, VisitWindow[]>
): VisitWindow {
  const durationMinutes = getVisitDurationMinutes(status);
  const candidateDays = [
    ...getVisitDayCandidates(status),
    ...Array.from({ length: 10 }, (_, index) => VISIT_FOCUS_DAY + index),
  ];

  for (const day of candidateDays) {
    for (let hour = VISIT_DAY_START_HOUR; hour <= VISIT_DAY_END_HOUR; hour++) {
      for (const minute of [0, VISIT_SLOT_MINUTES]) {
        const start = setTimeOnDate(
          new Date(VISIT_FOCUS_YEAR, VISIT_FOCUS_MONTH_INDEX, day),
          hour,
          minute
        );
        const end = new Date(start.getTime() + durationMinutes * 60000);

        const dentistHasOverlap = hasWindowOverlap(start, end, dentistWindows.get(dentistId) ?? []);
        const patientHasOverlap = hasWindowOverlap(start, end, patientWindows.get(patientId) ?? []);

        if (!dentistHasOverlap && !patientHasOverlap) {
          return { start, end };
        }
      }
    }
  }

  throw new Error(`Unable to find non-overlapping slot for visit (${status})`);
}

async function checkExistingDemoOrg(): Promise<boolean> {
  const existing = await db.query.organization.findFirst({
    where: eq(schema.organization.id, DEMO_ORG_ID),
  });
  return !!existing;
}

async function seedOrganization() {
  console.log('🏢 Creating demo organization...');

  await db.insert(schema.organization).values({
    id: DEMO_ORG_ID,
    name: DEMO_ORG_NAME,
    slug: DEMO_ORG_SLUG,
  });

  const periodEnd = new Date();
  periodEnd.setFullYear(periodEnd.getFullYear() + 1);

  await db.insert(schema.subscription).values({
    id: `sub-${DEMO_ORG_ID}`,
    plan: 'enterprise',
    referenceId: DEMO_ORG_ID,
    status: 'active',
    periodStart: new Date(),
    periodEnd,
  });

  console.log(`  ✓ Created organization: ${DEMO_ORG_NAME}`);
}

async function seedBranches() {
  console.log('🏥 Creating branches...');

  for (const branchData of DEMO_BRANCHES) {
    const [branch] = await db
      .insert(schema.branch)
      .values({
        ...branchData,
        isActive: true,
        organizationId: DEMO_ORG_ID,
      })
      .returning();

    seededData.branchIds.push(branch?.id);
    console.log(`  ✓ Created branch: ${branchData.name}`);
  }
}

async function seedUsersAndDentists() {
  console.log('👨‍⚕️ Creating dentists with login credentials...');
  console.log(`  📧 Default password: ${DEMO_PASSWORD}`);

  for (let i = 0; i < DEMO_DENTISTS.length; i++) {
    const dentistData = DEMO_DENTISTS[i]!;

    const signUpResult = await auth.api.signUpEmail({
      body: {
        name: dentistData.name,
        email: dentistData.email,
        password: DEMO_PASSWORD,
      },
    });

    if (!signUpResult.user) {
      throw new Error(`Failed to create user: ${dentistData.email}`);
    }

    const userId = signUpResult.user.id;
    seededData.userIds.push(userId);

    await db.update(schema.user).set({ emailVerified: true }).where(eq(schema.user.id, userId));

    const roleMap = [SYSTEM_ROLES.OWNER, SYSTEM_ROLES.ADMIN, SYSTEM_ROLES.DENTIST];
    const role = dentistData.role ?? roleMap[i] ?? SYSTEM_ROLES.DENTIST;
    await db.insert(schema.member).values({
      id: `demo-member-${i + 1}`,
      userId,
      organizationId: DEMO_ORG_ID,
      role,
    });

    const memberRecord = await db.query.member.findFirst({
      where: (m, { and, eq }) => and(eq(m.userId, userId), eq(m.organizationId, DEMO_ORG_ID)),
      columns: { id: true },
    });

    const [dentist] = await db
      .insert(schema.dentist)
      .values({
        memberId: memberRecord?.id,
        licenseNumber: dentistData.licenseNumber,
        specialization: dentistData.specialization,
        phone: dentistData.phone,
        bio: dentistData.bio,
        commissionRate: dentistData.commissionRate,
        color: dentistData.color,
      })
      .returning();

    seededData.dentistIds.push(dentist?.id);
    console.log(`  ✓ Created dentist: ${dentistData.name} (${dentistData.email})`);
  }

  console.log('\n  🔐 Login credentials for all dentists:');
  for (const dentistData of DEMO_DENTISTS) {
    console.log(`     - ${dentistData.email} / ${DEMO_PASSWORD}`);
  }
}

async function seedPatients() {
  console.log('👥 Creating patients...');

  for (let i = 0; i < DEMO_PATIENTS.length; i++) {
    const patientData = DEMO_PATIENTS[i]!;
    const primaryDentistId = randomElement(seededData.dentistIds);

    const [patient] = await db
      .insert(schema.patient)
      .values({
        customId: `P${String(i + 1).padStart(4, '0')}`,
        firstName: patientData.firstName,
        lastName: patientData.lastName,
        dateOfBirth: patientData.dateOfBirth,
        gender: patientData.gender,
        email: patientData.email,
        phone: patientData.phone,
        address: patientData.address,
        city: patientData.city,
        state: patientData.state,
        country: patientData.country,
        notes: patientData.notes,
        primaryDentistId,
        organizationId: DEMO_ORG_ID,
        linkCode: `DEMO${String(i + 1).padStart(4, '0')}`,
        linkToken: crypto.randomUUID(),
      })
      .returning();

    seededData.patientIds.push(patient?.id);
  }

  console.log(`  ✓ Created ${DEMO_PATIENTS.length} patients`);
}

async function seedAllergies() {
  console.log('⚠️ Creating allergies and assigning them to patients...');

  const allergyIdByKey = new Map<string, string>();

  for (const allergyData of DEMO_ALLERGIES) {
    const [allergyRecord] = await db
      .insert(schema.allergy)
      .values({
        organizationId: DEMO_ORG_ID,
        name: allergyData.name,
        description: allergyData.description,
        dangerLevel: allergyData.dangerLevel,
      })
      .returning();

    if (!allergyRecord?.id) {
      continue;
    }

    allergyIdByKey.set(allergyData.key, allergyRecord.id);
    seededData.allergyIds.push(allergyRecord.id);
  }

  let patientAllergyCount = 0;

  for (let i = 0; i < DEMO_PATIENTS.length; i++) {
    const patientData = DEMO_PATIENTS[i]!;
    const patientId = seededData.patientIds[i];

    if (!patientId || !patientData.allergyKeys?.length) {
      continue;
    }

    const uniqueAllergyKeys = new Set(patientData.allergyKeys);

    for (const allergyKey of uniqueAllergyKeys) {
      const allergyId = allergyIdByKey.get(allergyKey);
      if (!allergyId) {
        continue;
      }

      await db.insert(schema.patientAllergy).values({
        patientId,
        allergyId,
        organizationId: DEMO_ORG_ID,
      });
      patientAllergyCount++;
    }
  }

  seededData.patientAllergyCount = patientAllergyCount;

  console.log(`  ✓ Created ${seededData.allergyIds.length} allergies`);
  console.log(`  ✓ Linked ${seededData.patientAllergyCount} allergy records to patients`);
}

async function seedTreatments() {
  console.log('🦷 Creating treatments...');

  for (let i = 0; i < DEMO_PROCEDURES.length; i++) {
    const proc = DEMO_PROCEDURES[i]!;
    const [treatmentRecord] = await db
      .insert(schema.treatment)
      .values({
        organizationId: DEMO_ORG_ID,
        name: proc.name,
        description: proc.description,
        color: TREATMENT_COLORS[i % TREATMENT_COLORS.length]!,
        price: String(proc.cost),
        sortOrder: i,
      })
      .returning();

    seededData.treatmentIds.push(treatmentRecord?.id);
  }

  console.log(`  ✓ Created ${seededData.treatmentIds.length} treatments`);
}

async function seedVisits() {
  console.log('📋 Creating visits...');

  const selectedPatients = randomElements(seededData.patientIds, 15);

  const patients = await db.query.patient.findMany({
    where: eq(schema.patient.organizationId, DEMO_ORG_ID),
    columns: { id: true, firstName: true, lastName: true },
  });
  const patientMap = new Map(patients.map((p) => [p.id, p]));

  for (let i = 0; i < selectedPatients.length; i++) {
    const patientId = selectedPatients[i]!;
    const template = randomElement(TREATMENT_PLAN_TEMPLATES);
    const dentistId = randomElement(seededData.dentistIds);
    const branchId = randomElement(seededData.branchIds);

    const patient = patientMap.get(patientId);
    const patientFullName = patient ? `${patient.firstName} ${patient.lastName}` : null;

    let status: schema.VisitStatus;
    if (i < 3) {
      status = 'completed';
    } else if (i < 6) {
      status = 'in_progress';
    } else if (i < 10) {
      status = 'scheduled';
    } else if (i < 13) {
      status = 'confirmed';
    } else {
      status = 'cancelled';
    }

    const scheduledAt = buildFocusedVisitDate(status);
    const createdAt = new Date(scheduledAt);
    createdAt.setDate(createdAt.getDate() - randomInt(2, 7));

    const [visitRecord] = await db
      .insert(schema.visit)
      .values({
        patientId,
        dentistId,
        branchId,
        organizationId: DEMO_ORG_ID,
        title: patientFullName ?? template.title,
        notes: template.description,
        status,
        scheduledAt,
        completedAt:
          status === 'completed'
            ? new Date(scheduledAt.getTime() + randomInt(30, 120) * 60000)
            : undefined,
        createdAt,
      })
      .returning();

    seededData.visitIds.push(visitRecord?.id);

    let visitTotalCost = 0;
    const procedureNames = template.procedures;

    for (const procName of procedureNames) {
      const procData = DEMO_PROCEDURES.find((p) => p.name === procName);
      if (!procData) continue;

      const treatmentIndex = DEMO_PROCEDURES.indexOf(procData);
      const treatmentId = seededData.treatmentIds[treatmentIndex];
      if (!treatmentId) continue;

      const toothNumbers = procData.typicalTeeth
        ? randomElements(procData.typicalTeeth, randomInt(1, 3))
        : [randomToothNumber()];

      for (const toothNumber of toothNumbers) {
        const [toothTreatmentRecord] = await db
          .insert(schema.toothTreatment)
          .values({
            visitId: visitRecord?.id,
            toothNumber,
            treatmentId,
            organizationId: DEMO_ORG_ID,
          })
          .returning();

        seededData.toothTreatmentIds.push(toothTreatmentRecord?.id);
        visitTotalCost += procData.cost;
      }
    }

    visitCostMap.set(visitRecord?.id, visitTotalCost);
  }

  console.log(`  ✓ Created ${seededData.visitIds.length} visits`);
  console.log(`  ✓ Created ${seededData.toothTreatmentIds.length} tooth treatments`);
}

async function seedVisitSchedules() {
  console.log('📅 Scheduling visits...');

  const visits = await db.query.visit.findMany({
    where: eq(schema.visit.organizationId, DEMO_ORG_ID),
    columns: { id: true, patientId: true, dentistId: true, status: true, createdAt: true },
  });

  if (visits.length === 0) {
    console.log('  ⚠️ No visits found, skipping scheduling');
    return;
  }

  const dentistWindows = new Map<string, VisitWindow[]>();
  const patientWindows = new Map<string, VisitWindow[]>();

  visits.sort((a, b) => {
    const priorityDiff = getVisitSchedulingPriority(a.status) - getVisitSchedulingPriority(b.status);
    if (priorityDiff !== 0) {
      return priorityDiff;
    }
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  let scheduled = 0;

  for (const visitRecord of visits) {
    const window = findNonOverlappingVisitWindow(
      visitRecord.status,
      visitRecord.dentistId,
      visitRecord.patientId,
      dentistWindows,
      patientWindows
    );

    reserveVisitWindow(dentistWindows, visitRecord.dentistId, window);
    reserveVisitWindow(patientWindows, visitRecord.patientId, window);

    await db
      .update(schema.visit)
      .set({
        scheduledAt: window.start,
        endTime: window.end,
        completedAt: visitRecord.status === 'completed' ? window.end : null,
      })
      .where(eq(schema.visit.id, visitRecord.id));
    scheduled++;
  }

  console.log(`  ✓ Scheduled ${scheduled} visits`);
}

async function seedInvoicesAndPayments() {
  console.log('💰 Creating invoices and payments...');

  let invoiceIndex = 0;
  let paymentIndex = 0;

  const visitsForInvoices = await db.query.visit.findMany({
    where: eq(schema.visit.organizationId, DEMO_ORG_ID),
    columns: { id: true, patientId: true, status: true },
  });

  const today = new Date();
  const daysAgoDate = (days: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - days);
    return d;
  };

  const WEEKS_SPREAD = 10;
  const nonCancelledCount = visitsForInvoices.filter((v) => v.status !== 'cancelled').length;
  let visitIndex = 0;

  for (const visitRecord of visitsForInvoices) {
    if (visitRecord.status === 'cancelled') continue;

    let status: schema.InvoiceStatus;
    if (visitRecord.status === 'completed') {
      status = randomElement(['paid', 'paid', 'paid', 'partial']);
    } else if (visitRecord.status === 'in_progress') {
      status = randomElement(['partial', 'pending', 'partial']);
    } else {
      status = 'pending';
    }

    const totalAmount = visitCostMap.get(visitRecord.id) ?? 0;
    let paidAmount = 0;

    if (status === 'paid') {
      paidAmount = totalAmount;
    } else if (status === 'partial') {
      paidAmount = Math.floor(totalAmount * (randomInt(30, 70) / 100));
    }

    const invoiceNumber = generateInvoiceNumber(invoiceIndex);
    invoiceIndex++;

    const weeksAgo = Math.floor((visitIndex / nonCancelledCount) * WEEKS_SPREAD);
    const createdAt = daysAgoDate(weeksAgo * 7 + randomInt(0, 6));
    const dueDate = new Date(createdAt);
    dueDate.setDate(dueDate.getDate() + 30);

    const [invoice] = await db
      .insert(schema.invoice)
      .values({
        invoiceNumber,
        patientId: visitRecord.patientId,
        visitId: visitRecord.id,
        organizationId: DEMO_ORG_ID,
        title: `فاتورة علاج - ${invoiceNumber}`,
        totalAmount: String(totalAmount),
        status,
        dueDate,
        createdAt,
      })
      .returning();

    seededData.invoiceIds.push(invoice?.id);

    if (paidAmount > 0) {
      const numPayments = status === 'paid' ? randomInt(1, 2) : 1;
      let remainingPaid = paidAmount;

      for (let p = 0; p < numPayments && remainingPaid > 0; p++) {
        const paymentAmount =
          p === numPayments - 1 ? remainingPaid : Math.floor(remainingPaid / (numPayments - p));
        remainingPaid -= paymentAmount;

        paymentIndex++;

        const paymentDate = new Date(createdAt);
        paymentDate.setDate(paymentDate.getDate() + randomInt(0, 4) + p * 3);

        const [payment] = await db
          .insert(schema.payment)
          .values({
            invoiceId: invoice?.id,
            organizationId: DEMO_ORG_ID,
            paymentNumber: paymentIndex,
            amount: String(paymentAmount),
            paymentMethod: randomPaymentMethod(),
            reference: generatePaymentReference(paymentIndex),
            receivedAt: paymentDate,
          })
          .returning();

        seededData.paymentIds.push(payment?.id);

        const dentistId = randomElement(seededData.dentistIds);
        const foundDentist = await db.query.dentist.findFirst({
          where: eq(schema.dentist.id, dentistId),
          columns: { commissionRate: true },
        });

        const commissionRate = foundDentist?.commissionRate ?? 40;
        const dentistShare = Math.round(((paymentAmount * commissionRate) / 100) * 100) / 100;
        const clinicShare = Math.round((paymentAmount - dentistShare) * 100) / 100;

        await db.insert(schema.paymentDistribution).values({
          paymentId: payment?.id,
          dentistId,
          amount: String(paymentAmount),
          commissionRate,
          dentistShare: String(dentistShare),
          clinicShare: String(clinicShare),
        });
      }
    }

    visitIndex++;
  }

  console.log(`  ✓ Created ${seededData.invoiceIds.length} invoices`);
  console.log(`  ✓ Created ${seededData.paymentIds.length} payments`);
}

async function seedStockAndExpenses() {
  console.log('📦 Creating stock items...');

  for (const stockData of DEMO_STOCK_ITEMS) {
    const [stockItem] = await db
      .insert(schema.stockItem)
      .values({
        organizationId: DEMO_ORG_ID,
        name: stockData.name,
        category: stockData.category,
        sku: stockData.sku,
        vendor: stockData.vendor,
        description: stockData.description,
        assetValue: String(stockData.assetValue),
        tags: stockData.tags,
        lowStockThreshold: stockData.lowStockThreshold,
      })
      .returning();

    seededData.stockItemIds.push(stockItem?.id);

    for (const branchId of seededData.branchIds) {
      const quantityMultiplier = branchId === seededData.branchIds[0] ? 1 : randomInt(5, 8) / 10;
      const quantity = Math.floor(stockData.initialQuantity * quantityMultiplier);

      await db.insert(schema.branchStock).values({
        stockItemId: stockItem?.id,
        branchId,
        quantity,
      });
    }
  }

  console.log(`  ✓ Created ${seededData.stockItemIds.length} stock items`);

  console.log('💸 Creating expenses...');

  const EXPENSE_COUNT = 10;
  const EXPENSE_WEEKS_SPREAD = 10;

  for (let i = 0; i < EXPENSE_COUNT; i++) {
    const branchId = randomElement(seededData.branchIds);
    const selectedItems = randomElements(seededData.stockItemIds, randomInt(2, 5));

    let totalAmount = 0;
    const expenseItemsData: {
      stockItemId: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
    }[] = [];

    for (const stockItemId of selectedItems) {
      const foundStockItem = await db.query.stockItem.findFirst({
        where: eq(schema.stockItem.id, stockItemId),
        columns: { assetValue: true },
      });

      const quantity = randomInt(10, 50);
      const unitPrice = foundStockItem?.assetValue ? Number(foundStockItem.assetValue) : 100;
      const totalPrice = quantity * unitPrice;
      totalAmount += totalPrice;

      expenseItemsData.push({
        stockItemId,
        quantity,
        unitPrice,
        totalPrice,
      });
    }

    const weeksAgo = Math.floor((i / EXPENSE_COUNT) * EXPENSE_WEEKS_SPREAD);
    const expenseDate = new Date();
    expenseDate.setDate(expenseDate.getDate() - weeksAgo * 7 - randomInt(0, 6));

    const [expenseRecord] = await db
      .insert(schema.expense)
      .values({
        organizationId: DEMO_ORG_ID,
        branchId,
        category: 'stock_purchase',
        totalAmount: String(totalAmount),
        notes: `طلب شراء مستلزمات - ${i + 1}`,
        createdAt: expenseDate,
      })
      .returning();

    seededData.expenseIds.push(expenseRecord?.id);

    for (const itemData of expenseItemsData) {
      await db.insert(schema.expenseItem).values({
        expenseId: expenseRecord?.id,
        stockItemId: itemData.stockItemId,
        quantity: itemData.quantity,
        unitPrice: String(itemData.unitPrice),
        totalPrice: String(itemData.totalPrice),
      });
    }
  }

  console.log(`  ✓ Created ${seededData.expenseIds.length} expenses`);
}

async function clearDemoData() {
  console.log('🗑️  Clearing demo data...');

  const org = await db.query.organization.findFirst({
    where: eq(schema.organization.id, DEMO_ORG_ID),
  });

  if (!org) {
    console.log('  - No demo organization found');
    return;
  }

  // Delete audit logs and notifications first (no cascading dependencies)
  await db.delete(schema.auditLog).where(eq(schema.auditLog.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted audit logs');

  await db.delete(schema.notification).where(eq(schema.notification.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted notifications');

  // Delete patient attachments
  await db
    .delete(schema.patientAttachment)
    .where(eq(schema.patientAttachment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted patient attachments');

  // Delete expenses (expense_items cascade from expense delete)
  await db.delete(schema.expense).where(eq(schema.expense.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted expenses');

  await db
    .delete(schema.branchStock)
    .where(
      sql`${schema.branchStock.stockItemId} IN (SELECT id FROM stock_item WHERE organization_id = ${DEMO_ORG_ID})`
    );
  console.log('  ✓ Deleted branch stock');

  await db.delete(schema.stockItem).where(eq(schema.stockItem.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted stock items');

  // Delete payments before invoices (payment_distributions cascade from payment delete)
  await db.delete(schema.payment).where(eq(schema.payment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted payments');

  await db.delete(schema.invoice).where(eq(schema.invoice.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted invoices');

  await db.delete(schema.patientAllergy).where(eq(schema.patientAllergy.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted patient allergies');

  await db.delete(schema.allergy).where(eq(schema.allergy.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted allergies');

  await db
    .delete(schema.toothTreatment)
    .where(eq(schema.toothTreatment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted tooth treatments');

  await db.delete(schema.visit).where(eq(schema.visit.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted visits');

  await db.delete(schema.treatment).where(eq(schema.treatment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted treatments');

  await db.delete(schema.patient).where(eq(schema.patient.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted patients');

  await db
    .delete(schema.dentist)
    .where(
      sql`${schema.dentist.memberId} IN (SELECT id FROM member WHERE organization_id = ${DEMO_ORG_ID})`
    );
  console.log('  ✓ Deleted dentists');

  await db.delete(schema.branch).where(eq(schema.branch.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted branches');

  await db.delete(schema.member).where(eq(schema.member.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted members');

  // Delete demo users, their sessions, and accounts
  const demoUsers = await db.query.user.findMany({
    where: (users, { like }) => like(users.email, '%@demo.com'),
    columns: { id: true, email: true },
  });

  for (const demoUser of demoUsers) {
    await db.delete(schema.session).where(eq(schema.session.userId, demoUser.id));
    await db.delete(schema.account).where(eq(schema.account.userId, demoUser.id));
    await db.delete(schema.user).where(eq(schema.user.id, demoUser.id));
  }
  console.log(`  ✓ Deleted ${demoUsers.length} demo users and their sessions/accounts`);

  await db.delete(schema.subscription).where(eq(schema.subscription.referenceId, DEMO_ORG_ID));
  console.log('  ✓ Deleted subscription');

  await db.delete(schema.organization).where(eq(schema.organization.id, DEMO_ORG_ID));
  console.log('  ✓ Deleted organization');

  console.log('\n✅ Demo data cleared successfully!');
}

async function main() {
  const args = process.argv.slice(2);
  const shouldClear = args.includes('--clear');

  console.log('\n========================================');
  console.log('  Demo Data Seed Script');
  console.log('========================================\n');

  try {
    if (shouldClear) {
      await clearDemoData();
      process.exit(0);
    }

    const exists = await checkExistingDemoOrg();
    if (exists) {
      console.log('⚠️  Demo organization already exists!');
      console.log('   Run with --clear flag to remove existing data first.');
      console.log('   Example: bun run scripts/seed-demo.ts --clear\n');
      process.exit(1);
    }

    // Ensure permissions and system roles exist (idempotent)
    console.log('🔐 Ensuring RBAC (permissions & roles) are seeded...\n');
    await seedPermissions();
    await seedSystemRoles();
    await assignPermissionsToRoles();

    await seedOrganization();
    await seedBranches();
    await seedUsersAndDentists();
    await seedPatients();
    await seedAllergies();
    await seedTreatments();
    await seedVisits();
    await seedVisitSchedules();
    await seedInvoicesAndPayments();
    await seedStockAndExpenses();

    console.log('\n========================================');
    console.log('  ✅ Demo data seeding completed!');
    console.log('========================================');
    console.log('\nSummary:');
    console.log(`  - Organization: ${DEMO_ORG_NAME}`);
    console.log(`  - Branches: ${seededData.branchIds.length}`);
    console.log(`  - Dentists: ${seededData.dentistIds.length}`);
    console.log(`  - Patients: ${seededData.patientIds.length}`);
    console.log(`  - Allergies: ${seededData.allergyIds.length}`);
    console.log(`  - Patient Allergy Links: ${seededData.patientAllergyCount}`);
    console.log(`  - Treatments: ${seededData.treatmentIds.length}`);
    console.log(`  - Visits: ${seededData.visitIds.length}`);
    console.log(`  - Tooth Treatments: ${seededData.toothTreatmentIds.length}`);
    console.log(`  - Invoices: ${seededData.invoiceIds.length}`);
    console.log(`  - Payments: ${seededData.paymentIds.length}`);
    console.log(`  - Stock Items: ${seededData.stockItemIds.length}`);
    console.log(`  - Expenses: ${seededData.expenseIds.length}`);
    console.log('\n');
  } catch (error) {
    console.error('\n❌ Error seeding demo data:', error);
    process.exit(1);
  }

  process.exit(0);
}

main();
