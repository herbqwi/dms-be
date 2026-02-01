/* eslint-disable no-console */
import { eq } from 'drizzle-orm';

import { auth } from '../src/config/auth';
import { db } from '../src/db';
import * as schema from '../src/db/schema';
import {
  addMinutes,
  daysFromNow,
  DEMO_BRANCHES,
  DEMO_DENTISTS,
  DEMO_PATIENTS,
  DEMO_PROCEDURES,
  DEMO_STOCK_ITEMS,
  generateInvoiceNumber,
  generatePaymentReference,
  generateTeethData,
  randomElement,
  randomElements,
  randomInt,
  randomPastDate,
  randomPaymentMethod,
  randomToothNumber,
  randomWorkingHour,
  setTimeOnDate,
  TREATMENT_PLAN_TEMPLATES,
} from './demo-data';

const DEMO_ORG_ID = 'demo-organization';
const DEMO_ORG_SLUG = 'demo-clinic';
const DEMO_ORG_NAME = process.env.DEMO_ORG_NAME || 'عيادة الابتسامة التجريبية';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'Demo123!';

interface SeededData {
  organizationId: string;
  branchIds: string[];
  userIds: string[];
  dentistIds: string[];
  patientIds: string[];
  treatmentPlanIds: string[];
  procedureIds: string[];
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
  treatmentPlanIds: [],
  procedureIds: [],
  appointmentIds: [],
  invoiceIds: [],
  paymentIds: [],
  stockItemIds: [],
  expenseIds: [],
};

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

    const role = i === 0 ? 'owner' : 'member';
    await db.insert(schema.member).values({
      id: `demo-member-${i + 1}`,
      userId,
      organizationId: DEMO_ORG_ID,
      role,
    });

    const [dentist] = await db
      .insert(schema.dentist)
      .values({
        userId,
        organizationId: DEMO_ORG_ID,
        licenseNumber: dentistData.licenseNumber,
        specialization: dentistData.specialization,
        phone: dentistData.phone,
        bio: dentistData.bio,
        commissionRate: dentistData.commissionRate,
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
        notes: patientData.notes,
        primaryDentistId,
        organizationId: DEMO_ORG_ID,
      })
      .returning();

    seededData.patientIds.push(patient!.id);
  }

  console.log(`  ✓ Created ${DEMO_PATIENTS.length} patients`);
}

async function seedTreatmentPlans() {
  console.log('📋 Creating treatment plans...');

  const procedureStatuses: schema.ProcedureStatus[] = ['pending', 'in_progress', 'completed'];

  const selectedPatients = randomElements(seededData.patientIds, 15);

  for (let i = 0; i < selectedPatients.length; i++) {
    const patientId = selectedPatients[i]!;
    const template = randomElement(TREATMENT_PLAN_TEMPLATES);
    const dentistId = randomElement(seededData.dentistIds);
    const branchId = randomElement(seededData.branchIds);

    let status: schema.TreatmentPlanStatus;
    if (i < 3) {
      status = 'completed';
    } else if (i < 8) {
      status = 'in_progress';
    } else if (i < 13) {
      status = 'pending';
    } else {
      status = 'cancelled';
    }

    let estimatedCost = 0;
    const procedureNames = template.procedures;
    for (const procName of procedureNames) {
      const proc = DEMO_PROCEDURES.find((p) => p.name === procName);
      if (proc) {
        estimatedCost += proc.cost;
      }
    }

    const [treatmentPlan] = await db
      .insert(schema.treatmentPlan)
      .values({
        patientId,
        dentistId,
        branchId,
        organizationId: DEMO_ORG_ID,
        title: template.title,
        description: template.description,
        status,
        estimatedCost,
        createdAt: randomPastDate(90),
      })
      .returning();

    seededData.treatmentPlanIds.push(treatmentPlan!.id);

    for (let j = 0; j < procedureNames.length; j++) {
      const procName = procedureNames[j]!;
      const procData = DEMO_PROCEDURES.find((p) => p.name === procName);
      if (!procData) continue;

      let procStatus: schema.ProcedureStatus;
      if (status === 'completed') {
        procStatus = 'completed';
      } else if (status === 'cancelled') {
        procStatus = randomElement(['pending', 'cancelled'] as const);
      } else if (status === 'in_progress') {
        procStatus = j < procedureNames.length / 2 ? 'completed' : randomElement(procedureStatuses);
      } else {
        procStatus = 'pending';
      }

      const toothNumbers = procData.typicalTeeth
        ? randomElements(procData.typicalTeeth, randomInt(1, 3))
        : [randomToothNumber()];

      const teethData = procData.typicalTeeth ? generateTeethData(toothNumbers) : null;

      const [procedure] = await db
        .insert(schema.treatmentProcedure)
        .values({
          treatmentPlanId: treatmentPlan!.id,
          dentistId,
          name: procData.name,
          description: procData.description,
          toothNumber: toothNumbers.join(','),
          teethData,
          status: procStatus,
          stepOrder: j + 1,
          cost: procData.cost,
        })
        .returning();

      seededData.procedureIds.push(procedure!.id);
    }
  }

  console.log(`  ✓ Created ${seededData.treatmentPlanIds.length} treatment plans`);
  console.log(`  ✓ Created ${seededData.procedureIds.length} procedures`);
}

async function seedAppointments() {
  console.log('📅 Creating appointments...');

  for (let i = 0; i < 50; i++) {
    const patientId = randomElement(seededData.patientIds);
    const dentistId = randomElement(seededData.dentistIds);
    const branchId = randomElement(seededData.branchIds);

    let appointmentDate: Date;
    let status: schema.AppointmentStatus;

    if (i < 35) {
      appointmentDate = randomPastDate(90);
      const pastStatuses: schema.AppointmentStatus[] = ['completed', 'cancelled', 'no_show', 'completed', 'completed'];
      status = randomElement(pastStatuses);
    } else {
      appointmentDate = daysFromNow(randomInt(1, 30));
      status = randomElement(['scheduled', 'confirmed']);
    }

    const hour = randomWorkingHour();
    const startTime = setTimeOnDate(appointmentDate, hour, randomElement([0, 30]));
    const duration = randomElement([30, 60, 90]);
    const endTime = addMinutes(startTime, duration);

    const procedure = randomElement(DEMO_PROCEDURES);

    const [appointment] = await db
      .insert(schema.appointment)
      .values({
        patientId,
        dentistId,
        branchId,
        organizationId: DEMO_ORG_ID,
        title: procedure.name,
        startTime,
        endTime,
        status,
        notes: status === 'cancelled' ? 'تم الإلغاء بناءً على طلب المريض' : undefined,
        cancellationReason: status === 'cancelled' ? 'طلب المريض' : undefined,
      })
      .returning();

    seededData.appointmentIds.push(appointment!.id);
  }

  console.log(`  ✓ Created ${seededData.appointmentIds.length} appointments`);
}

async function seedInvoicesAndPayments() {
  console.log('💰 Creating invoices and payments...');

  let invoiceIndex = 0;
  let paymentIndex = 0;

  const patientsWithPlans = await db.query.treatmentPlan.findMany({
    where: eq(schema.treatmentPlan.organizationId, DEMO_ORG_ID),
    columns: { id: true, patientId: true, estimatedCost: true, status: true },
  });

  for (const plan of patientsWithPlans) {
    if (plan.status === 'cancelled') continue;

    let status: schema.InvoiceStatus;
    if (plan.status === 'completed') {
      status = randomElement(['paid', 'paid', 'paid', 'partial']);
    } else if (plan.status === 'in_progress') {
      status = randomElement(['partial', 'pending', 'partial']);
    } else {
      status = randomElement(['pending', 'pending', 'draft']);
    }

    const totalAmount = plan.estimatedCost;
    let paidAmount = 0;

    if (status === 'paid') {
      paidAmount = totalAmount;
    } else if (status === 'partial') {
      paidAmount = Math.floor(totalAmount * (randomInt(30, 70) / 100));
    }

    const invoiceNumber = generateInvoiceNumber(invoiceIndex);
    invoiceIndex++;

    const createdAt = randomPastDate(90);
    const dueDate = new Date(createdAt);
    dueDate.setDate(dueDate.getDate() + 30);

    const [invoice] = await db
      .insert(schema.invoice)
      .values({
        invoiceNumber,
        patientId: plan.patientId,
        treatmentPlanId: plan.id,
        organizationId: DEMO_ORG_ID,
        title: `فاتورة علاج - ${invoiceNumber}`,
        totalAmount,
        paidAmount,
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
        const paymentAmount = p === numPayments - 1 ? remainingPaid : Math.floor(remainingPaid / (numPayments - p));
        remainingPaid -= paymentAmount;

        paymentIndex++;

        const paymentDate = new Date(createdAt);
        paymentDate.setDate(paymentDate.getDate() + randomInt(1, 20) + p * 7);

        const [payment] = await db
          .insert(schema.payment)
          .values({
            invoiceId: invoice!.id,
            organizationId: DEMO_ORG_ID,
            paymentNumber: paymentIndex,
            amount: paymentAmount,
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
        const dentistShare = Math.floor(paymentAmount * (commissionRate / 100));
        const clinicShare = paymentAmount - dentistShare;

        await db.insert(schema.paymentDistribution).values({
          paymentId: payment!.id,
          dentistId,
          amount: paymentAmount,
          commissionRate,
          dentistShare,
          clinicShare,
        });
      }
    }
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
        assetValue: stockData.assetValue,
        tags: stockData.tags,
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
        lowStockThreshold: stockData.lowStockThreshold,
      });
    }
  }

  console.log(`  ✓ Created ${seededData.stockItemIds.length} stock items`);

  console.log('💸 Creating expenses...');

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
      const unitPrice = stockItem?.assetValue ?? 1000;
      const totalPrice = quantity * unitPrice;
      totalAmount += totalPrice;

      expenseItemsData.push({
        stockItemId,
        quantity,
        unitPrice,
        totalPrice,
      });
    }

    const [expense] = await db
      .insert(schema.expense)
      .values({
        organizationId: DEMO_ORG_ID,
        branchId,
        category: 'stock_purchase',
        totalAmount,
        notes: `طلب شراء مستلزمات - ${i + 1}`,
        createdAt: randomPastDate(60),
      })
      .returning();

    seededData.expenseIds.push(expense!.id);

    for (const itemData of expenseItemsData) {
      await db.insert(schema.expenseItem).values({
        expenseId: expense!.id,
        stockItemId: itemData.stockItemId,
        quantity: itemData.quantity,
        unitPrice: itemData.unitPrice,
        totalPrice: itemData.totalPrice,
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

  await db.delete(schema.expense).where(eq(schema.expense.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted expenses');

  await db.delete(schema.branchStock);
  console.log('  ✓ Deleted branch stock');

  await db.delete(schema.stockItem).where(eq(schema.stockItem.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted stock items');

  await db.delete(schema.payment).where(eq(schema.payment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted payments');

  await db.delete(schema.invoice).where(eq(schema.invoice.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted invoices');

  await db.delete(schema.appointment).where(eq(schema.appointment.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted appointments');

  await db.delete(schema.treatmentPlan).where(eq(schema.treatmentPlan.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted treatment plans');

  await db.delete(schema.patient).where(eq(schema.patient.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted patients');

  await db.delete(schema.dentist).where(eq(schema.dentist.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted dentists');

  await db.delete(schema.branch).where(eq(schema.branch.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted branches');

  await db.delete(schema.member).where(eq(schema.member.organizationId, DEMO_ORG_ID));
  console.log('  ✓ Deleted members');

  const demoUserEmails = DEMO_DENTISTS.map((d) => d.email);
  const demoUsers = await db.query.user.findMany({
    where: (users, { inArray }) => inArray(users.email, demoUserEmails),
    columns: { id: true, email: true },
  });

  for (const demoUser of demoUsers) {
    await db.delete(schema.account).where(eq(schema.account.userId, demoUser.id));
    await db.delete(schema.user).where(eq(schema.user.id, demoUser.id));
  }
  console.log(`  ✓ Deleted ${demoUsers.length} demo users and their accounts`);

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

    await seedOrganization();
    await seedBranches();
    await seedUsersAndDentists();
    await seedPatients();
    await seedTreatmentPlans();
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
    console.log(`  - Treatment Plans: ${seededData.treatmentPlanIds.length}`);
    console.log(`  - Procedures: ${seededData.procedureIds.length}`);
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
