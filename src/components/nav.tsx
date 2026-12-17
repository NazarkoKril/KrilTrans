"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const NAV = [
  { href: "/", label: "Сьогодні", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { href: "/routes", label: "Напрямки", icon: "M4 17h16M4 7h16M8 3v18M16 3v18" },
  { href: "/fleet", label: "Автопарк", icon: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z" },
  { href: "/stock", label: "Склад", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v5M12 16v5M3 12h5M16 12h5" },
  { href: "/drivers", label: "Водії", icon: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0" },
  { href: "/payroll", label: "Зарплата", icon: "M4 6h16v12H4zM12 15a3 3 0 100-6 3 3 0 000 6zM7 9v.01M17 15v.01" },
  { href: "/documents", label: "Документи", icon: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" },
  { href: "/expenses", label: "Гроші", icon: "M3 7h18v12H3zM3 11h18M7 15h3" },
  { href: "/inbox", label: "Вхідні", icon: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z" },
  { href: "/calendar", label: "Календар", icon: "M4 6h16v15H4zM4 10h16M9 3v5M15 3v5" },
  { href: "/telegram", label: "Telegram", icon: "M21 4 3 11l6 2 2 6 3-4 5 4zM9 13l8-6" },
  { href: "/gps", label: "GPS", icon: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" },
];

// На телефоні внизу вміщується 5 пунктів (GPS — посередині, бо найпотрібніший); решта — у верхньому меню.
const MOBILE = ["/", "/fleet", "/gps", "/drivers", "/documents"];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** Легкий відгук на дотик (Android; на iPhone браузер цього не дає). */
export function haptic(ms = 8) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* не підтримується */
  }
}

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

// Головні розділи браузер вантажить наперед, тож клік відкриває їх миттєво.
const PRELOAD = new Set(["/", "/gps", "/routes", "/fleet", "/stock", "/drivers", "/payroll", "/documents", "/calendar"]);

/** Пункт меню підсвічується одразу після кліку, не чекаючи сервера. */
function useNavPath() {
  const path = usePathname();
  // Пам'ятаємо, звідки клікнули: щойно адреса зміниться, підсвітка знову йде за нею.
  const [clicked, setClicked] = useState<{ from: string; to: string } | null>(null);
  if (clicked && clicked.from !== path) setClicked(null);
  return { path: clicked?.from === path ? clicked.to : path, click: (to: string) => setClicked({ from: path, to }) };
}

/** Тонка смужка зверху, поки сторінка ще вантажиться. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="nav-progress" /> : null;
}

function NavLink({ href, className, onClick, children, dataHref }: { href: string; className: string; onClick: (href: string) => void; children: ReactNode; dataHref?: string }) {
  return (
    <Link
      href={href}
      prefetch={PRELOAD.has(href) ? true : null}
      className={className}
      data-href={dataHref}
      onClick={() => {
        onClick(href);
        haptic();
      }}
    >
      {children}
      <Pending />
    </Link>
  );
}

export function SideNav() {
  const { path, click } = useNavPath();
  return (
    <nav className="flex flex-col gap-0.5">
      {NAV.map((item) => (
        <NavLink
          key={item.href}
          href={item.href}
          onClick={click}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
            isActive(path, item.href) ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:bg-zinc-100"
          }`}
        >
          <Icon d={item.icon} />
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

/** Верхнє меню на комп'ютері: білі «таблетки», а чорна підкладка активного пункту плавно перекочується. */
export function TopNav() {
  const { path, click } = useNavPath();
  const box = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const first = useRef(true);
  const activeHref = NAV.find((n) => isActive(path, n.href))?.href;

  useLayoutEffect(() => {
    const place = () => {
      const el = box.current?.querySelector<HTMLElement>(`[data-href="${activeHref}"]`);
      const p = pill.current;
      if (!p) return;
      if (!el) {
        p.style.opacity = "0";
        return;
      }
      p.style.transition = first.current ? "none" : "";
      p.style.opacity = "1";
      p.style.width = `${el.offsetWidth}px`;
      p.style.transform = `translateX(${el.offsetLeft}px)`;
      first.current = false;
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    place();
    const ro = new ResizeObserver(place);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [activeHref]);

  return (
    <nav ref={box} className="no-scrollbar relative -mx-1 flex gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-black/[0.04]">
      <span
        ref={pill}
        aria-hidden
        className="absolute top-1 bottom-1 left-0 rounded-full bg-zinc-900 shadow-sm opacity-0 transition-[transform,width] duration-500 ease-[cubic-bezier(0.3,1.3,0.5,1)]"
      />
      {NAV.map((item) => (
        <NavLink
          key={item.href}
          href={item.href}
          onClick={click}
          dataHref={item.href}
          className={`relative z-[1] flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-300 ${
            activeHref === item.href ? "text-white" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
          }`}
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function BottomNav() {
  const { path, click } = useNavPath();
  const idx = MOBILE.findIndex((h) => isActive(path, h));
  return (
    <nav className="vt-bottom fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-black/[0.05] bg-white/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden">
      <span
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 h-[3px] w-[20%] transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.3,1.3,0.5,1)]"
        style={{ transform: `translateX(${Math.max(0, idx) * 100}%)`, opacity: idx < 0 || MOBILE[idx] === "/gps" ? 0 : 1 }}
      >
        <span className="mx-auto block h-full w-8 rounded-b-full bg-zinc-900" />
      </span>
      {MOBILE.map((href) => NAV.find((n) => n.href === href)!).map((item) =>
        item.href === "/gps" ? (
          <NavLink key={item.href} href={item.href} onClick={click} className="flex flex-col items-center gap-0.5 pb-2 text-[11px] font-semibold text-zinc-900">
            <span
              className={`-mt-5 flex size-13 items-center justify-center rounded-full text-white shadow-lg ring-4 ring-white transition active:scale-95 ${
                isActive(path, item.href) ? "bg-sky-600 shadow-sky-600/30" : "bg-zinc-900 shadow-zinc-900/30"
              }`}
            >
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={item.icon} /></svg>
            </span>
            {item.label}
          </NavLink>
        ) : (
          <NavLink
            key={item.href}
            href={item.href}
            onClick={click}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
              isActive(path, item.href) ? "text-zinc-900" : "text-zinc-400"
            }`}
          >
            <Icon d={item.icon} />
            {item.label}
          </NavLink>
        ),
      )}
    </nav>
  );
}

// Решта розділів на телефоні — сіткою з іконками, усі видно одразу, без прокрутки. Найважливіші першими.
const EXTRA = ["/calendar", "/stock", "/inbox", "/payroll", "/expenses", "/routes", "/telegram"];

export function MobileExtraNav() {
  const { path, click } = useNavPath();
  return (
    <div className="grid grid-cols-4 gap-1.5 lg:hidden">
      {EXTRA.map((href) => NAV.find((n) => n.href === href)!).map((item) => (
        <NavLink
          key={item.href}
          href={item.href}
          onClick={click}
          className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[12px] font-medium leading-none ${
            isActive(path, item.href) ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-black/[0.04]"
          }`}
        >
          <Icon d={item.icon} />
          {item.label}
        </NavLink>
      ))}
      <NavLink href="/quick" onClick={click} className="flex flex-col items-center gap-1 rounded-2xl bg-rose-600 px-1 py-2 text-[12px] font-medium leading-none text-white shadow-sm">
        <Icon d="M12 5v14M5 12h14" />
        Внести
      </NavLink>
    </div>
  );
}
