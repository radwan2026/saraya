const P: Record<string, string> = {
  home: "M4 11 12 4l8 7v9h-5v-6H9v6H4z",
  part: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
  pulse: "M2 13h5l2.5-8 4 15 3-9 1.5 2h4",
  wrench: "M14.5 6.5a4.5 4.5 0 0 1 5.8-1.2l-3 3 .4 2 2 .4 3-3a4.5 4.5 0 0 1-6.2 5.7L8 21.5 3 16.5l8.5-8.5",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.5 3.5-7 8-7s8 2.5 8 7",
  bell: "M6 17V11a6 6 0 1 1 12 0v6l1.5 2h-15zM10 21h4",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 1 0 6 0V6a3 3 0 0 0-3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21",
  camera: "M4 8h4l1.5-2.5h5L16 8h4v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  text: "M4 5h16v11H11l-5 4v-4H4zM8 9h8M8 12h5",
  code: "M4 6h16v12H4zM7 14v-4h2v4zM12 10h2.5v2H12v2h2.5M17 10v4",
  phone: "M6 3h4l1.5 5-2.5 1.5a12 12 0 0 0 5.5 5.5L16 12.5l5 1.5v4c0 1.5-1 3-3 3C10 21 3 14 3 6c0-2 1.5-3 3-3z",
  map: "M12 21s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  alert: "M12 3 2 20.5h20zM12 10v5M12 17.5v.5",
  close: "M5 5l14 14M19 5 5 19",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 21 21",
  star: "M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9L6.7 20l1.1-6-4.4-4.2 6-.8z",
  car: "M4 16v-4l2-5.5h12l2 5.5v4zM4 12h16M6 16v2.5M18 16v2.5M7 14h1.5M15.5 14H17",
};

export function Icon({ name, className = "icon" }: { name: string; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d={P[name]} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/** رموز لمبات العدادات كما تظهر في السيارة. */
const L: Record<string, React.ReactNode> = {
  check_engine: <path d="M9 9V6h8v3M13 6V4M10 4h6M9 9H6v3H3m0-3v7m0-3.5h3V16h3l2 3h8v-3h2v2h2v-8h-2v2h-2V9z" />,
  oil_pressure: <path d="M2 10l3-1 3 2h6l7-3-4 9H7v-5L4 11.5M10 11V8.5M8 8.5h4M22.5 12.5c.8 1.3 1 1.8 1 2.3a1 1 0 0 1-2 0c0-.5.2-1 1-2.3z" />,
  temperature: <path d="M12 3v10.5M12 5h3M12 8h3M12 11h3M12 13.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM3 16c1.3-1.3 2.7-1.3 4 0M17 16c1.3 1.3 2.7 1.3 4 0M3 20.5c1.5-1.3 3-1.3 4.5 0s3 1.3 4.5 0 3-1.3 4.5 0 3 1.3 4.5 0" />,
  battery: <path d="M3 8h18v11H3zM5.5 8V5.5h3V8M15.5 8V5.5h3V8M6 13h4M14 13h4M16 11v4" />,
  brake: <path d="M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 8.5v4.5M12 15.5v.3M4 5.5c-3 4-3 9 0 13M20 5.5c3 4 3 9 0 13" />,
  abs: <><path d="M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM4 5.5c-3 4-3 9 0 13M20 5.5c3 4 3 9 0 13" /><text x="12" y="14.3">ABS</text></>,
  airbag: <path d="M8 4.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 10.5l-2 6h7l3 4M8 10.5l4 3M17 7a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" />,
  tire: <path d="M7 4c-4 5-4 9-1.5 14h13C21 13 21 9 17 4M12 7v6M12 15.5v.3M6 21v-3M10 21v-3M14 21v-3M18 21v-3" />,
  steering: <path d="M10 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM10 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM3 12h5M12 12h5M10 14v5M21.5 7v6M21.5 16v.3" />,
  glow: <path d="M2 12h4c0-6 6-6 6 0s-6 6-3 0 9-6 9 0-6 6-3 0h7" />,
  traction: <path d="M7 5h10l2 5v5H5v-5zM5 10h14M8 17c3 1-2 3 1 5M15 17c3 1-2 3 1 5" />,
  fuel: <path d="M5 21V4h9v17zM3 21h13M7.5 7h4v4h-4zM14 10h2.5v7a1.7 1.7 0 0 0 3.5 0V9l-3-3" />,
};

export function LightIcon({ name }: { name: string }) {
  return <svg className="light-icon" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{L[name]}</g></svg>;
}

/** نبضة الشعار، تُستخدم لإظهار تقدم الكشف. */
export function Pulse({ progress = 1, className = "" }: { progress?: number; className?: string }) {
  const d = "M0 40H150l10-6 8 10 14-34 16 60 13-42 9 12H400l12-8 9 14 17-46 18 72 14-50 10 18H800";
  return (
    <svg className={`pulse ${className}`} viewBox="0 0 800 80" preserveAspectRatio="none" aria-hidden="true">
      <path className="pulse-base" d={d} pathLength={100} />
      <path className="pulse-live" d={d} pathLength={100} style={{ strokeDasharray: "100 100", strokeDashoffset: 100 - progress * 100 }} />
    </svg>
  );
}
