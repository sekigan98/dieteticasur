export type SaleItem={productId:string;variantId?:string;variantName?:string;productName?:string;name:string;category:string;categories?:string[];basis:'weight'|'unit';priceCents:number;baseGrams:number;quantity:number;totalCents:number};
export type FinanceSettings={openingCents:number;qrBps:number|null;debitBps:number|null;creditFirstBps:number|null;creditSecondBps:number|null};
export type Payment={method:string;grossCents:number;feeCents:number;rates:number[]};
export type FinanceEntry={id:string;date:string;precision:'day'|'month';kind:'sale'|'income'|'expense';saleScope?:'single'|'daily';items?:SaleItem[];customer?:string;title:string;category:string;amountCents:number;payments:Payment[];notes:string;sourceKey?:string;source?:string;voided?:boolean;createdAt?:string;updatedAt?:string;history?:{at:string;previous:FinanceEntry}[]};
export type MonthlySales={amountCents:number;basis:'gross'|'net';source:string};
export type FinanceState={year:number;generation?:string;version:string;updatedAt:string|null;settings:FinanceSettings;entries:FinanceEntry[];monthlySales:Record<string,MonthlySales>;monthSources:Record<string,string>;budgets:{month:string;category:string;targetCents:number}[]};
export type FinanceImport={kind:string;payload:{entries:FinanceEntry[];monthlySales:Record<string,MonthlySales>;settings:FinanceSettings};warnings:string[];year:number;source:string};
