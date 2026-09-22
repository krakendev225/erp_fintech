import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Phase 15A Accounting & Stock Foundation...');

  // 1. Account Types (Level: TYPE)
  const types = [
    { code: '1', name: 'Asset', accountType: 'ASSET' },
    { code: '2', name: 'Liability', accountType: 'LIABILITY' },
    { code: '3', name: 'Equity', accountType: 'EQUITY' },
    { code: '4', name: 'Income', accountType: 'INCOME' },
    { code: '5', name: 'Expense', accountType: 'EXPENSE' },
  ];

  const typeMap = {};
  for (const t of types) {
    const created = await prisma.account.upsert({
      where: { code: t.code },
      update: { name: t.name, accountType: t.accountType, level: 'TYPE' },
      create: {
        code: t.code,
        name: t.name,
        level: 'TYPE',
        accountType: t.accountType,
      },
    });
    typeMap[t.code] = created.id;
  }

  // 2. SubTypes (Level: SUB_TYPE)
  const subTypes = [
    { code: '11', name: 'Current Assets', accountType: 'ASSET', parentCode: '1' },
    { code: '12', name: 'Fixed Assets', accountType: 'ASSET', parentCode: '1' },
    { code: '21', name: 'Current Liabilities', accountType: 'LIABILITY', parentCode: '2' },
    { code: '31', name: 'Capital & Reserves', accountType: 'EQUITY', parentCode: '3' },
    { code: '41', name: 'Sales & Revenue', accountType: 'INCOME', parentCode: '4' },
    { code: '51', name: 'Operating Expenses', accountType: 'EXPENSE', parentCode: '5' },
    { code: '52', name: 'Cost of Sales / Purchases', accountType: 'EXPENSE', parentCode: '5' },
  ];

  const subTypeMap = {};
  for (const st of subTypes) {
    const created = await prisma.account.upsert({
      where: { code: st.code },
      update: { name: st.name, accountType: st.accountType, level: 'SUB_TYPE', parentId: typeMap[st.parentCode] },
      create: {
        code: st.code,
        name: st.name,
        level: 'SUB_TYPE',
        accountType: st.accountType,
        parentId: typeMap[st.parentCode],
      },
    });
    subTypeMap[st.code] = created.id;
  }

  // 3. Control Accounts (Level: CONTROL)
  const controlAccounts = [
    { code: '111', name: 'Cash & Bank Control', accountType: 'ASSET', parentCode: '11' },
    { code: '112', name: 'Inventory Control', accountType: 'ASSET', parentCode: '11' },
    { code: '113', name: 'Receivables Control', accountType: 'ASSET', parentCode: '11' },
    { code: '211', name: 'Payables Control', accountType: 'LIABILITY', parentCode: '21' },
    { code: '311', name: 'Equity Control', accountType: 'EQUITY', parentCode: '31' },
    { code: '411', name: 'Sales Control', accountType: 'INCOME', parentCode: '41' },
    { code: '511', name: 'General & Admin Expenses', accountType: 'EXPENSE', parentCode: '51' },
    { code: '521', name: 'Purchases Control', accountType: 'EXPENSE', parentCode: '52' },
  ];

  const controlMap = {};
  for (const c of controlAccounts) {
    const created = await prisma.account.upsert({
      where: { code: c.code },
      update: { name: c.name, accountType: c.accountType, level: 'CONTROL', parentId: subTypeMap[c.parentCode] },
      create: {
        code: c.code,
        name: c.name,
        level: 'CONTROL',
        accountType: c.accountType,
        parentId: subTypeMap[c.parentCode],
      },
    });
    controlMap[c.code] = created.id;
  }

  // 4. Transactional Accounts (Level: TRANSACTIONAL)
  const transactionalAccounts = [
    { code: '1110001', name: 'Cash in Hand', accountType: 'ASSET', parentCode: '111', normalBalance: 'DEBIT', reportRole: 'ASSET' },
    { code: '1110002', name: 'Bank Account', accountType: 'ASSET', parentCode: '111', normalBalance: 'DEBIT', reportRole: 'ASSET' },
    { code: '1130001', name: 'Walk in Customer', accountType: 'ASSET', parentCode: '113', normalBalance: 'DEBIT', reportRole: 'ASSET' },
    { code: '2110001', name: 'Al Jannat Enterprises', accountType: 'LIABILITY', parentCode: '211', normalBalance: 'CREDIT', reportRole: 'LIABILITY' },
    { code: '2110002', name: 'Kanji Trading', accountType: 'LIABILITY', parentCode: '211', normalBalance: 'CREDIT', reportRole: 'LIABILITY' },
    { code: '3110001', name: 'Owner / Directors Account', accountType: 'EQUITY', parentCode: '311', normalBalance: 'CREDIT', reportRole: 'CAPITAL' },
    { code: '4110001', name: 'Sales Account', accountType: 'INCOME', parentCode: '411', normalBalance: 'CREDIT', reportRole: 'REVENUE' },
    { code: '4110002', name: 'Sales Returns Account', accountType: 'INCOME', parentCode: '411', normalBalance: 'DEBIT', reportRole: 'CONTRA_REVENUE' },
    { code: '5210001', name: 'Purchases Account', accountType: 'EXPENSE', parentCode: '521', normalBalance: 'DEBIT', reportRole: 'PURCHASE' },
    { code: '5210002', name: 'Purchase Returns Account', accountType: 'EXPENSE', parentCode: '521', normalBalance: 'CREDIT', reportRole: 'CONTRA_PURCHASE' },
    { code: '5110001', name: 'Repair & Maintenance', accountType: 'EXPENSE', parentCode: '511', normalBalance: 'DEBIT', reportRole: 'EXPENSE' },
    { code: '5110002', name: 'Salaries Expense', accountType: 'EXPENSE', parentCode: '511', normalBalance: 'DEBIT', reportRole: 'EXPENSE' },
    { code: '5110003', name: 'Conveyance Expense', accountType: 'EXPENSE', parentCode: '511', normalBalance: 'DEBIT', reportRole: 'EXPENSE' },
  ];

  for (const ta of transactionalAccounts) {
    await prisma.account.upsert({
      where: { code: ta.code },
      update: {
        name: ta.name,
        accountType: ta.accountType,
        level: 'TRANSACTIONAL',
        parentId: controlMap[ta.parentCode],
        normalBalance: ta.normalBalance,
        reportRole: ta.reportRole,
        isActive: true,
      },
      create: {
        code: ta.code,
        name: ta.name,
        level: 'TRANSACTIONAL',
        accountType: ta.accountType,
        parentId: controlMap[ta.parentCode],
        normalBalance: ta.normalBalance,
        reportRole: ta.reportRole,
        isActive: true,
      },
    });
  }

  // 5. Initial Voucher Sequences
  const voucherTypes = ['PV', 'RV', 'JV', 'PST', 'SST', 'PRT', 'SRT'];
  for (const vt of voucherTypes) {
    await prisma.voucherSequence.upsert({
      where: { voucherType: vt },
      update: {},
      create: { voucherType: vt, currentSequence: 0 },
    });
  }

  // 6. Exact 5 Master Stock Items
  const stockItems = [
    { itemCode: '101001', itemName: 'TV LED 32 inch', unit: 'Pcs', purchaseRate: 35000, saleRate: 42000, openingQuantity: 10, openingRate: 35000, reorderLevel: 5 },
    { itemCode: '101002', itemName: 'TV LED 40 inch', unit: 'Pcs', purchaseRate: 55000, saleRate: 68000, openingQuantity: 5, openingRate: 55000, reorderLevel: 3 },
    { itemCode: '101003', itemName: 'Fridge Medium', unit: 'Pcs', purchaseRate: 72000, saleRate: 85000, openingQuantity: 8, openingRate: 72000, reorderLevel: 4 },
    { itemCode: '101004', itemName: 'Electric Oven', unit: 'Pcs', purchaseRate: 18000, saleRate: 23000, openingQuantity: 12, openingRate: 18000, reorderLevel: 5 },
    { itemCode: '101005', itemName: 'Washing Machine', unit: 'Pcs', purchaseRate: 45000, saleRate: 54000, openingQuantity: 6, openingRate: 45000, reorderLevel: 3 },
  ];

  for (const item of stockItems) {
    await prisma.stockItem.upsert({
      where: { itemCode: item.itemCode },
      update: {
        itemName: item.itemName,
        unit: item.unit,
        purchaseRate: item.purchaseRate,
        saleRate: item.saleRate,
        openingQuantity: item.openingQuantity,
        openingRate: item.openingRate,
        reorderLevel: item.reorderLevel,
        isActive: true,
      },
      create: {
        itemCode: item.itemCode,
        itemName: item.itemName,
        unit: item.unit,
        purchaseRate: item.purchaseRate,
        saleRate: item.saleRate,
        openingQuantity: item.openingQuantity,
        openingRate: item.openingRate,
        reorderLevel: item.reorderLevel,
        isActive: true,
      },
    });
  }

  console.log('Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
