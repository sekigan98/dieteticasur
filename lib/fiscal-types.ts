export type FiscalBuyer={name:string;address:string;document:string;documentType:number;vatCondition:number};
export type FiscalIssuer={cuit:string;pointOfSale:number;name:string;address:string;iibb:string;startedOn:string;vatCondition:string};
export type FiscalInvoice={key:string;saleId:string;generation:string;year:number;environment:'production'|'homologation';status:'authorized'|'pending'|'rejected';number:number;type:number;date:string;saleDate:string;totalCents:number;buyer:FiscalBuyer;issuer:FiscalIssuer;lines:{name:string;quantity:string;totalCents:number}[];cae?:string;caeExpiresOn?:string;observations?:string[];message?:string};
export type FiscalMovementStatus=Pick<FiscalInvoice,'saleId'|'year'|'environment'>&{status:'authorized'|'pending'|'rejected';label:string|null;needsRecovery:boolean;message?:string};
export type FiscalMovementStatuses={environment:FiscalInvoice['environment'];records:FiscalMovementStatus[]};
export type FiscalBillingSummary={from:string;to:string;totalCents:number;invoiceCount:number;environment:'production';status:'authorized';currency:'ARS'};
export type FiscalConfig={identificationThresholdCents?:number;environment:'production'|'homologation';configured:boolean;enabled:boolean;cuit:string;pointOfSale:number;name:string;address:string;iibb:string;startedOn:string;missing:string[]};

export type FiscalSettingsResponse={version:string;activeEnvironment:'homologation'|'production';config:FiscalConfig;hasCertificate:boolean;hasPrivateKey:boolean;certificate:{fingerprint:string;validFrom:string;validTo:string}|null;canActivate:boolean;lastCheckedAt:string|null;connectionWarning?:string|null;pendingCSR:{csr:string;createdAt:string;cuit:string}|null};
