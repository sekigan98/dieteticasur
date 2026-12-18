import type {InquiryConfig,InquiryStage,RepairStage} from './inquiry-types';
import type {AppointmentStatus,BookingFields} from './booking-types';

export type OperatingType='commerce'|'hospitality'|'services';
export type ServiceMode='appointments'|'meetings'|'inquiries';
export type ServiceCapability=ServiceMode|'products'|'team'|'supplies';
export type Attendance='onsite'|'remote'|'both';
export type ServicePrice='fixed'|'estimate'|'consult'|'free';
export type ServicePreferences={
  enabled:ServiceCapability[];
  publicModes:ServiceMode[];
  attendance:Attendance;
  workStyle:'solo'|'team';
  priceVisibility:'byService'|'visible'|'hidden'|'onRequest';
};
export type ServiceSettings={
  registered:boolean;operations?:boolean;
  preview:boolean;
  revision:number;
  granted:ServiceCapability[];
  enabled:ServiceCapability[];
  preferences:ServicePreferences;
};
export type BusinessSelection={operatingType:OperatingType;industry:string};
export type BusinessProfile=BusinessSelection&{revision:number;legacy:boolean;confirmedAt:string|null};
export type BusinessContext={
  profile:BusinessProfile;
  retail:boolean;
  settings?:ServiceSettings;
  history?:Partial<Record<ServiceMode|'services'|'orders'|'team'|'supplies',boolean>>;
};
export type BusinessChange={
  id:string;storeId:string;name?:string;slug?:string;origin:BusinessProfile;destination:BusinessSelection;
  reason:string;status:'pending'|'approved'|'rejected'|'withdrawn';createdAt:string;reviewedAt?:string;reviewReason?:string;
};
export type ImpactPreview={previewToken:string;impact:Record<string,number>;unpublish:boolean;warnings?:string[];blockers?:string[]};
export type ServiceDefinition={
  name:string;description:string;attendance:Attendance|'inherit';priceKind:ServicePrice;priceCents:number|null;
  durationMinutes:number|null;showPrice:boolean;active:boolean;modes:ServiceMode[];publicModes:ServiceMode[];booking?:BookingFields;inquiry?:InquiryConfig;
};
export type ServiceItem=ServiceDefinition&{id:string;revision:number};
export type ServicePersonOrResource={id:string;name:string;member_id?:string|null;capacity?:number;kind?:'room'|'equipment'|'other';active:boolean;revision:number};
export type AvailabilityWindow={
  id:string;weekday:number;start_minute:number;end_minute:number;active:boolean;revision:number;
  professional_id:string|null;resource_id:string|null;assigned_to:string|null;
};
export type CaseStatus='open'|'waiting'|'closed'|'cancelled';
export type WorkStatus='none'|'pending'|'in_progress'|'completed'|'cancelled';
type Snapshot={
  client:{id:string;name:string;email?:string;phone?:string};
  service:{id:string;name:string;attendance:Attendance;priceKind:ServicePrice;priceCents:number|null;durationMinutes:number|null;mode:ServiceMode};
};
export type ServiceCase={
  id:string;customer_id:string;service_id:string;revision:number;status:CaseStatus;work_status:WorkStatus;parent_case_id?:string|null;
  quote_id?:string;quote_number?:number;quote_status?:string;sale_id?:string;payment_status?:string;
  data:Snapshot&{description:string;attendance:'onsite'|'remote'|null;subject?:string;publicPrice?:string;kind?:string;
    answers?:{label:string;value:string}[];repair?:{stage:RepairStage;equipment:string;diagnosis:string};
    agreement?:{quoteId:string|null;totalCents:number;authorizedOn?:string}};
  created_at:string;updated_at:string;stage:InquiryStage;customer_user_id?:string;archived_at?:string;
  assigned_professional_id?:string;assigned_name?:string;last_reply_at?:string;last_reply_by?:'customer'|'business';
};
export type CaseDetails={
  record:ServiceCase;
  events:{id:string;created_at:string;visibility:'private'|'shared';kind:string;data:{note?:string;message?:string;author?:string;privateNote?:string}}[];
  bookings:(Pick<ServiceBooking,'id'|'mode'|'status'|'starts_at'|'ends_at'>&{approval_expires_at?:string})[];
  versions:{id:string;number:number;version:number;status:string;valid_until:string;shared_at?:string;retired_at?:string}[];
  related?:{id:string;status:CaseStatus;name:string;parent:boolean}[];
};
export type ServiceBooking={
  id:string;case_id?:string;revision:number;mode:'appointments'|'meetings';status:AppointmentStatus;
  starts_at:string;ends_at:string;
  data:Snapshot&{attendance:'onsite'|'remote';professional:string|null;resource:string|null;note:string;closure?:{reason:string}};
};
