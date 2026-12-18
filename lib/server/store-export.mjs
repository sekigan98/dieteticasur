import {fail} from './validation.mjs';

export async function exportStore(db,storeId) {
 return db.transaction(async tx=>{
  await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  const store=(await tx.query('SELECT id,slug,data,revision FROM deltha_stores WHERE id=$1',[storeId])).rows[0];
  if(!store)fail('Tienda no encontrada.',404);
  const read=async sql=>(await tx.query(sql,[storeId])).rows;
  const sales=(await read('SELECT data FROM deltha_sales WHERE store_id=$1 ORDER BY created_at,id')).map(row=>row.data);
  const documents=(await read('SELECT id,sale_id,kind,environment,type,number,status,draft,result FROM deltha_fiscal_documents WHERE store_id=$1'))
   .map(({sale_id,...document})=>({...document,saleId:sale_id}));
  return {
   version:7,exportedAt:new Date().toISOString(),store,sales,documents,
   fiscalCustomers:await read('SELECT id,name,document_type,document_number,vat_condition,data,active,created_at,updated_at FROM deltha_fiscal_customers WHERE store_id=$1 ORDER BY created_at,id'),
   quotes:await read('SELECT * FROM deltha_quotes WHERE store_id=$1 ORDER BY number'),
   saleAccounts:await read('SELECT * FROM deltha_sale_accounts WHERE store_id=$1'),
   accountReceipts:await read('SELECT * FROM deltha_account_receipts WHERE store_id=$1 ORDER BY number'),
   deliveryRecords:await read('SELECT * FROM deltha_delivery_records WHERE store_id=$1 ORDER BY number'),
   billingReminders:await read('SELECT * FROM deltha_billing_reminders WHERE store_id=$1'),
   reminderDrafts:await read('SELECT d.* FROM deltha_reminder_drafts d JOIN deltha_billing_reminders r ON r.id=d.reminder_id WHERE r.store_id=$1'),
   businessProfiles:await read('SELECT * FROM deltha_business_profiles WHERE store_id=$1'),
   businessChanges:await read('SELECT id,reason,origin,destination,status,created_at,reviewed_at,review_reason FROM deltha_business_changes WHERE store_id=$1 ORDER BY created_at,id'),
   serviceSettings:await read('SELECT * FROM deltha_service_settings WHERE store_id=$1'),
   serviceItems:await read('SELECT * FROM deltha_service_items WHERE store_id=$1'),
   professionals:await read('SELECT * FROM deltha_service_professionals WHERE store_id=$1'),
   resources:await read('SELECT * FROM deltha_service_resources WHERE store_id=$1'),
   availability:await read('SELECT * FROM deltha_service_availability WHERE store_id=$1'),
   serviceCases:await read('SELECT * FROM deltha_service_cases WHERE store_id=$1'),
   serviceCaseEvents:await read('SELECT * FROM deltha_service_case_events WHERE store_id=$1'),
   serviceCaseQuotes:await read('SELECT * FROM deltha_service_case_quotes WHERE store_id=$1'),
   bookingSettings:await read('SELECT data,revision,updated_at FROM deltha_booking_settings WHERE store_id=$1'),
   bookingExceptions:await read('SELECT * FROM deltha_booking_exceptions WHERE store_id=$1'),
   bookingEvents:await read('SELECT id,booking_id,actor_id,action,data,created_at FROM deltha_booking_events WHERE store_id=$1'),
   serviceBookings:await read('SELECT * FROM deltha_service_bookings WHERE store_id=$1'),
   serviceOperations:{
    supplies:await read('SELECT * FROM deltha_service_supplies WHERE store_id=$1'),
    recipes:await read('SELECT * FROM deltha_service_recipes WHERE store_id=$1'),
    closures:await read('SELECT * FROM deltha_service_closures WHERE store_id=$1'),
    supplyMovements:await read('SELECT * FROM deltha_service_supply_movements WHERE store_id=$1'),
    teamRules:await read('SELECT * FROM deltha_service_team_rules WHERE store_id=$1'),
    teamCommissions:await read('SELECT * FROM deltha_service_team_commissions WHERE store_id=$1'),
    teamActions:await read('SELECT * FROM deltha_service_team_actions WHERE store_id=$1'),
   },
   coupons:await read('SELECT id,code,data,revision FROM deltha_coupons WHERE store_id=$1'),
   discountClaims:await read('SELECT source_type,source_id,status,data,expires_at,sale_id FROM deltha_discount_claims WHERE store_id=$1'),
   drawers:await read('SELECT * FROM deltha_drawers WHERE store_id=$1'),
   purchases:await read('SELECT id,data,created_at FROM deltha_purchases WHERE store_id=$1'),
   team:await read('SELECT u.name,u.email,m.role,m.active FROM deltha_members m JOIN deltha_users u ON u.id=m.user_id WHERE m.store_id=$1'),
   cashMovements:await read('SELECT id,data,status,created_at FROM deltha_cash_movements WHERE store_id=$1'),
   tables:await read('SELECT * FROM deltha_tables WHERE store_id=$1'),
   tableSessions:await read('SELECT * FROM deltha_table_sessions WHERE store_id=$1'),
   tableOrders:await read('SELECT id,session_id,source,status,data,created_at FROM deltha_table_orders WHERE store_id=$1'),
   orders:await read('SELECT reference,status,sale_id,data,created_at,updated_at FROM deltha_orders WHERE store_id=$1 ORDER BY created_at,id'),
  };
 });
}
