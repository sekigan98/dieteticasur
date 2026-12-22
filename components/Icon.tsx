export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    external: <><path d="M13 3h8v8m0-8-10 10M21 14v7H3V3h7"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m5 4h3m3 0h3m-9 3h3"/></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    tag: <><path d="M3 3h9l9 9-9 9-9-9V3Z"/><circle cx="7.5" cy="7.5" r="1"/></>,
    settings: <><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="currentColor"/><circle cx="16" cy="12" r="2" fill="currentColor"/><circle cx="10" cy="18" r="2" fill="currentColor"/></>,
    barcode: <path d="M3 5v14m3-14v14m4-14v14m2-14v14m4-14v14m2-14v14m3-14v14"/>,
    arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
    bag: <><path d="m5 7-1 14h16L19 7H5Z" /><path d="M8 8V6a4 4 0 0 1 8 0v2" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    receipt: <path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21V3Zm4 5h6m-6 4h6" />,
    minus: <path d="M5 12h14" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    pin: <><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    leaf: <><path d="M20 3C7 2 2 9 6 16c7 4 14-1 14-13Z" /><path d="M4 21 16 9" /></>,
    truck: <><path d="M3 5h11v12H3zM14 9h4l3 4v4h-7" /><circle cx="7" cy="18" r="2" /><circle cx="18" cy="18" r="2" /></>,
    stall: <><path d="M3 9 5 3h14l2 6M4 9v12h16V9M9 21v-8h6v8" /><path d="M3 9c0 3 4 3 4 0 0 3 5 3 5 0 0 3 5 3 5 0 0 3 4 3 4 0" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    upload: <><path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5" /></>,
    trash: <><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" /></>,
    edit: <><path d="m4 15 11-11 5 5L9 20l-6 1 1-6ZM13 6l5 5" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" /></>,
    whatsapp: <><path d="M21 11.5a9 9 0 0 1-13.4 7.8L3 21l1.5-4.7A9 9 0 1 1 21 11.5Z" /><path d="M8 7c-3 3 6 12 9 7l-3-2-1 1c-2-1-3-2-3-3l1-1-2-3Z" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.leaf}</svg>;
}
export function ProductArt({ category }: { category: string }) {
  const index = /frutos/i.test(category) ? 0 : /granola|cereal|harina/i.test(category) ? 1 : /semilla|legumbre/i.test(category) ? 2 : /condimento/i.test(category) ? 3 : /chocol|dulce|alfajor|gallet/i.test(category) ? 4 : 5;
  return <svg className={`product-art art-${index}`} viewBox="0 0 120 96" aria-hidden="true">
    {index===0 ? <g fill="#b77b45" stroke="#86512b" strokeWidth="1.2"><ellipse cx="43" cy="48" rx="15" ry="26" transform="rotate(-35 43 48)"/><ellipse cx="75" cy="51" rx="15" ry="26" transform="rotate(25 75 51)"/><path d="M30 30 55 65M66 75l18-46" fill="none" stroke="#dfb07b"/><path d="m36 31 17 26m-18-18 15 23m21 7 12-31m-16 29 12-30" stroke="#d6a16c"/></g> : index===1 ? <g fill="#c48a46"><path d="M22 46h76c-2 31-74 33-76 0" fill="#e0b882"/><path d="M26 46h68" stroke="#946d42" strokeWidth="3"/>{[0,1,2,3,4,5,6].map(i=><ellipse key={i} cx={32+i*9} cy={38-(i%3)*5} rx="7" ry="4" transform={`rotate(${i*19} ${32+i*9} ${38-(i%3)*5})`}/>)}</g> : index===2 ? <g fill="#6f824c" stroke="#4c6535" strokeWidth="1">{[0,1,2,3,4,5,6,7].map(i=><ellipse key={i} cx={30+(i%4)*20} cy={33+Math.floor(i/4)*26} rx="7" ry="12" transform={`rotate(${i*23} ${30+(i%4)*20} ${33+Math.floor(i/4)*26})`}/>)}</g> : index===3 ? <g><path d="M24 73h73L61 25Z" fill="#c7753d"/><path d="M35 64h49L60 36Z" fill="#d98d4b"/><path d="m76 32 20-16" stroke="#a47a50" strokeWidth="7" strokeLinecap="round"/><path d="M85 25 61 46" stroke="#d7b482" strokeWidth="4"/></g> : index===4 ? <g fill="#735141" stroke="#50392f" strokeWidth="1.3"><ellipse cx="43" cy="38" rx="14" ry="12"/><ellipse cx="73" cy="42" rx="16" ry="13"/><ellipse cx="52" cy="62" rx="15" ry="12"/><ellipse cx="82" cy="64" rx="13" ry="11"/></g> : <g><rect x="35" y="18" width="51" height="64" rx="5" fill="#b7c3a2"/><path d="M36 28h49M35 72h51" stroke="#869570" strokeWidth="3"/><circle cx="60" cy="50" r="14" fill="#f3ead5"/><path d="M55 58c-6-13 5-21 14-19 0 13-5 19-14 19Z" fill="#65824c"/></g>}
  </svg>;
}
