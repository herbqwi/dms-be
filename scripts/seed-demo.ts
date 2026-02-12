/* eslint-disable no-console */
import { eq, sql } from 'drizzle-orm';

import { auth } from '../src/auth';
import { SYSTEM_ROLES } from '../src/config/constants';
import { db } from '../src/db';
import * as schema from '../src/db/schema';
import {
  addMinutes,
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
  randomPastDate,
  randomPaymentMethod,
  randomToothNumber,
  setTimeOnDate,
  TREATMENT_PLAN_TEMPLATES,
} from './demo-data';
import { assignPermissionsToRoles, seedPermissions, seedSystemRoles } from './seed-rbac';

const DEMO_ORG_ID = 'demo-organization';
const DEMO_ORG_SLUG = 'demo-clinic';
const DEMO_ORG_NAME = process.env.DEMO_ORG_NAME || 'عيادة فلسطين لطب الأسنان';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo123!';

interface SeededData {
  organizationId: string;
  branchIds: string[];
  userIds: string[];
  dentistIds: string[];
  patientIds: string[];
  treatmentIds: string[];
  visitIds: string[];
  toothTreatmentIds: string[];
  appointmentIds: string[];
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
  treatmentIds: [],
  visitIds: [],
  toothTreatmentIds: [],
  appointmentIds: [],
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

    seededData.branchIds.push(branch!.id);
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

    const roleMap = [
      SYSTEM_ROLES.OWNER,
      SYSTEM_ROLES.ADMIN,
      SYSTEM_ROLES.DENTIST,
      SYSTEM_ROLES.RECEPTIONIST,
    ];
    const role = roleMap[i] ?? SYSTEM_ROLES.DENTIST;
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
        memberId: memberRecord!.id,
        licenseNumber: dentistData.licenseNumber,
        specialization: dentistData.specialization,
        phone: dentistData.phone,
        bio: dentistData.bio,
        commissionRate: dentistData.commissionRate,
        color: dentistData.color,
      })
      .returning();

    seededData.dentistIds.push(dentist!.id);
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
      })
      .returning();

    seededData.patientIds.push(patient!.id);
  }

  console.log(`  ✓ Created ${DEMO_PATIENTS.length} patients`);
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

    seededData.treatmentIds.push(treatmentRecord!.id);
  }

  console.log(`  ✓ Created ${seededData.treatmentIds.length} treatments`);
}

async function seedVisits() {
  console.log('📋 Creating visits...');

  const selectedPatients = randomElements(seededData.patientIds, 15);

  for (let i = 0; i < selectedPatients.length; i++) {
    const patientId = selectedPatients[i]!;
    const template = randomElement(TREATMENT_PLAN_TEMPLATES);
    const dentistId = randomElement(seededData.dentistIds);
    const branchId = randomElement(seededData.branchIds);

    let status: schema.VisitStatus;
    if (i < 3) {
      status = 'completed';
    } else if (i < 8) {
      status = 'in_progress';
    } else if (i < 13) {
      status = 'scheduled';
    } else {
      status = 'cancelled';
    }

    let dayOffset: number;
    if (status === 'completed') {
      dayOffset = -randomInt(1, 5);
    } else if (status === 'in_progress') {
      dayOffset = randomInt(-1, 0);
    } else if (status === 'scheduled') {
      dayOffset = randomInt(0, 5);
    } else {
      dayOffset = randomInt(-3, 3);
    }
    const scheduledAt = new Date(2026, 1, 8 + dayOffset);
    const createdAt = new Date(scheduledAt);
    createdAt.setDate(createdAt.getDate() - randomInt(2, 7));

    const [visitRecord] = await db
      .insert(schema.visit)
      .values({
        patientId,
        dentistId,
        branchId,
        organizationId: DEMO_ORG_ID,
        title: template.title,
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

    seededData.visitIds.push(visitRecord!.id);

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
            visitId: visitRecord!.id,
            toothNumber,
            treatmentId,
            organizationId: DEMO_ORG_ID,
          })
          .returning();

        seededData.toothTreatmentIds.push(toothTreatmentRecord!.id);
        visitTotalCost += procData.cost;
      }
    }

    visitCostMap.set(visitRecord!.id, visitTotalCost);
  }

  console.log(`  ✓ Created ${seededData.visitIds.length} visits`);
  console.log(`  ✓ Created ${seededData.toothTreatmentIds.length} tooth treatments`);
}

async function seedAppointments() {
  console.log('📅 Creating appointments...');

  const visits = await db.query.visit.findMany({
    where: eq(schema.visit.organizationId, DEMO_ORG_ID),
    columns: { id: true, patientId: true, dentistId: true, branchId: true, status: true },
  });

  if (visits.length === 0) {
    console.log('  ⚠️ No visits found, skipping appointments');
    return;
  }

  const dentistSlots: Map<string, Array<{ start: Date; end: Date }>> = new Map();
  const patientSlots: Map<string, Array<{ start: Date; end: Date }>> = new Map();

  const hasOverlap = (
    slots: Array<{ start: Date; end: Date }> | undefined,
    start: Date,
    end: Date
  ): boolean => {
    if (!slots) return false;
    return slots.some((slot) => start < slot.end && end > slot.start);
  };

  const addSlot = (
    map: Map<string, Array<{ start: Date; end: Date }>>,
    id: string,
    start: Date,
    end: Date
  ) => {
    const existing = map.get(id) || [];
    existing.push({ start, end });
    map.set(id, existing);
  };

  const febDate = (day: number) => new Date(2026, 1, day);

  const appointmentConfigs: Array<{ date: Date; status: schema.AppointmentStatus }> = [];

  for (let i = 0; i < 8; i++) {
    appointmentConfigs.push({
      date: febDate(randomInt(4, 7)),
      status: randomElement(['completed', 'completed', 'completed', 'cancelled', 'no_show']),
    });
  }

  for (let i = 0; i < 14; i++) {
    appointmentConfigs.push({
      date: febDate(8),
      status: randomElement(['scheduled', 'confirmed', 'in_progress']),
    });
  }

  for (let i = 0; i < 10; i++) {
    appointmentConfigs.push({
      date: febDate(9),
      status: randomElement(['scheduled', 'confirmed']),
    });
  }

  for (let i = 0; i < 8; i++) {
    appointmentConfigs.push({
      date: febDate(randomInt(10, 12)),
      status: randomElement(['scheduled', 'confirmed']),
    });
  }

  for (let i = 0; i < 5; i++) {
    appointmentConfigs.push({
      date: febDate(randomInt(13, 15)),
      status: 'scheduled',
    });
  }

  for (const config of appointmentConfigs) {
    const shuffledVisits = [...visits].sort(() => Math.random() - 0.5);
    let created = false;

    for (const visitRecord of shuffledVisits) {
      const timeSlots = [
        { hour: 9, minute: 0 },
        { hour: 9, minute: 30 },
        { hour: 10, minute: 0 },
        { hour: 10, minute: 30 },
        { hour: 11, minute: 0 },
        { hour: 11, minute: 30 },
        { hour: 12, minute: 0 },
        { hour: 14, minute: 0 },
        { hour: 14, minute: 30 },
        { hour: 15, minute: 0 },
        { hour: 15, minute: 30 },
        { hour: 16, minute: 0 },
        { hour: 16, minute: 30 },
        { hour: 17, minute: 0 },
      ].sort(() => Math.random() - 0.5);

      for (const slot of timeSlots) {
        const startTime = setTimeOnDate(config.date, slot.hour, slot.minute);
        const duration = randomElement([30, 60]);
        const endTime = addMinutes(startTime, duration);

        const dentistBusy = hasOverlap(dentistSlots.get(visitRecord.dentistId), startTime, endTime);
        const patientBusy = hasOverlap(patientSlots.get(visitRecord.patientId), startTime, endTime);

        if (!dentistBusy && !patientBusy) {
          const procedure = randomElement(DEMO_PROCEDURES);

          const [appointment] = await db
            .insert(schema.appointment)
            .values({
              patientId: visitRecord.patientId,
              dentistId: visitRecord.dentistId,
              branchId: visitRecord.branchId,
              visitId: visitRecord.id,
              organizationId: DEMO_ORG_ID,
              title: procedure.name,
              startTime,
              endTime,
              status: config.status,
              notes: config.status === 'cancelled' ? 'تم الإلغاء بناءً على طلب المريض' : undefined,
              cancellationReason: config.status === 'cancelled' ? 'طلب المريض' : undefined,
            })
            .returning();

          seededData.appointmentIds.push(appointment!.id);
          addSlot(dentistSlots, visitRecord.dentistId, startTime, endTime);
          addSlot(patientSlots, visitRecord.patientId, startTime, endTime);
          created = true;
          break;
        }
      }

      if (created) break;
    }
  }

  console.log(`  ✓ Created ${seededData.appointmentIds.length} appointments`);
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
  const recentDate = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d;
  };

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

    const isRecentInvoice = visitIndex < 5;
    const createdAt = isRecentInvoice ? recentDate(randomInt(0, 5)) : recentDate(randomInt(3, 10));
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

    seededData.invoiceIds.push(invoice!.id);

    if (paidAmount > 0) {
      const numPayments = status === 'paid' ? randomInt(1, 3) : randomInt(1, 2);
      let remainingPaid = paidAmount;

      for (let p = 0; p < numPayments && remainingPaid > 0; p++) {
        const paymentAmount =
          p === numPayments - 1 ? remainingPaid : Math.floor(remainingPaid / (numPayments - p));
        remainingPaid -= paymentAmount;

        paymentIndex++;

        const paymentDate = isRecentInvoice
          ? recentDate(randomInt(0, 2))
          : (() => {
              const d = new Date(createdAt);
              d.setDate(d.getDate() + randomInt(1, 20) + p * 7);
              return d;
            })();

        const [payment] = await db
          .insert(schema.payment)
          .values({
            invoiceId: invoice!.id,
            organizationId: DEMO_ORG_ID,
            paymentNumber: paymentIndex,
            amount: String(paymentAmount),
            paymentMethod: randomPaymentMethod(),
            reference: generatePaymentReference(paymentIndex),
            receivedAt: paymentDate,
          })
          .returning();

        seededData.paymentIds.push(payment!.id);

        const dentistId = randomElement(seededData.dentistIds);
        const dentist = await db.query.dentist.findFirst({
          where: eq(schema.dentist.id, dentistId),
          columns: { commissionRate: true },
        });

        const commissionRate = dentist?.commissionRate ?? 40;
        const dentistShare = Math.round(((paymentAmount * commissionRate) / 100) * 100) / 100;
        const clinicShare = Math.round((paymentAmount - dentistShare) * 100) / 100;

        await db.insert(schema.paymentDistribution).values({
          paymentId: payment!.id,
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

    seededData.stockItemIds.push(stockItem!.id);

    for (const branchId of seededData.branchIds) {
      const quantityMultiplier = branchId === seededData.branchIds[0] ? 1 : randomInt(5, 8) / 10;
      const quantity = Math.floor(stockData.initialQuantity * quantityMultiplier);

      await db.insert(schema.branchStock).values({
        stockItemId: stockItem!.id,
        branchId,
        quantity,
      });
    }
  }

  console.log(`  ✓ Created ${seededData.stockItemIds.length} stock items`);

  console.log('💸 Creating expenses...');

  const today = new Date();
  const recentDate = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d;
  };

  for (let i = 0; i < 10; i++) {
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
      const stockItem = await db.query.stockItem.findFirst({
        where: eq(schema.stockItem.id, stockItemId),
        columns: { assetValue: true },
      });

      const quantity = randomInt(10, 50);
      const unitPriceNum = stockItem?.assetValue ? Number(stockItem.assetValue) : 100;
      const totalPrice = quantity * unitPriceNum;
      totalAmount += totalPrice;

      expenseItemsData.push({
        stockItemId,
        quantity,
        unitPrice: unitPriceNum,
        totalPrice,
      });
    }

    const isRecentExpense = i < 4;
    const expenseDate = isRecentExpense ? recentDate(randomInt(0, 1)) : randomPastDate(60);

    const [expense] = await db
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

    seededData.expenseIds.push(expense!.id);

    for (const itemData of expenseItemsData) {
      await db.insert(schema.expenseItem).values({
        expenseId: expense!.id,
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

  // Delete branch stock before stock items and branches
  await db.delete(schema.branchStock);
  console.log('  ✓ Deleted branch stock');

  await db.delete(schema.stockItem).where(eq(schema.stockItem.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted stock items');

  // Delete payments before invoices (payment_distributions cascade from payment delete)
  await db.delete(schema.payment).where(eq(schema.payment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted payments');

  await db.delete(schema.invoice).where(eq(schema.invoice.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted invoices');

  await db.delete(schema.appointment).where(eq(schema.appointment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted appointments');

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
    await seedTreatments();
    await seedVisits();
    await seedAppointments();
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
    console.log(`  - Treatments: ${seededData.treatmentIds.length}`);
    console.log(`  - Visits: ${seededData.visitIds.length}`);
    console.log(`  - Tooth Treatments: ${seededData.toothTreatmentIds.length}`);
    console.log(`  - Appointments: ${seededData.appointmentIds.length}`);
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
