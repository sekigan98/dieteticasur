const iso=date=>date.toISOString().slice(0,10);
export function calendarDate(value){
 if(typeof value!=='string'||!/^(?:20\d{2}|2100)-\d{2}-\d{2}$/.test(value))throw Error('Elegí una fecha válida.');
 const date=new Date(value+'T12:00:00Z');
 if(Number.isNaN(date.getTime())||iso(date)!==value)throw Error('Elegí una fecha válida.');
 return date;
}
export function dateRange(from,to){
 calendarDate(from);calendarDate(to);
 if(from>to)throw Error('La fecha Desde debe ser anterior o igual a Hasta.');
 if(from<'2020-01-01'||to>'2100-12-31')throw Error('Elegí fechas entre los años 2020 y 2100.');
 return {from,to};
}
export function weekRange(anchor){
 const first=calendarDate(anchor),offset=(first.getUTCDay()+6)%7;first.setUTCDate(first.getUTCDate()-offset);
 const last=new Date(first);last.setUTCDate(last.getUTCDate()+6);return dateRange(iso(first),iso(last));
}
export function shiftDate(date,days){const value=calendarDate(date);value.setUTCDate(value.getUTCDate()+days);return iso(value);}
export function rangeYears(range){const {from,to}=dateRange(range.from,range.to);return Array.from({length:Number(to.slice(0,4))-Number(from.slice(0,4))+1},(_,i)=>Number(from.slice(0,4))+i);}
export function monthBounds(month){const first=month+'-01',last=iso(new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0,12)));return {from:first,to:last};}
export function fullMonthInRange(month,range){const bounds=monthBounds(month);return range.from<=bounds.from&&range.to>=bounds.to;}
export function monthInPeriod(month,year,period='all'){
 if(period&&typeof period==='object'){const bounds=monthBounds(month);return bounds.from<=period.to&&bounds.to>=period.from;}
 return period==='all'||(period.length===10?month===period.slice(0,7):month===`${year}-${period}`);
}
export function entryInPeriod(entry,year,period='all'){
 if(!entry.date.startsWith(`${year}-`))return false;
 if(period&&typeof period==='object')return entry.date>=period.from&&entry.date<=period.to&&(entry.precision!=='month'||fullMonthInRange(entry.date.slice(0,7),period));
 return period==='all'||(period.length===10?entry.date===period&&entry.precision!=='month':entry.date.slice(5,7)===period);
}
