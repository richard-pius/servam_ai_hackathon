"use client";

import { useEffect, useState } from "react";
import { formatINR } from "@/lib/types";

interface MoneyPlaybookModalProps {
  open: boolean;
  onClose: () => void;
  initialItemPrice?: string;
}

const SAVING_RULES = [
  {
    title: "The 48-Hour Rule",
    tag: "FOMO killer",
    body: "Move any non-essential item on Amazon, Myntra, or Nykaa to your wishlist for 48 hours. Nearly 7 out of 10 reel-driven urges fade once the scarcity timer wears off.",
  },
  {
    title: "UPI Micro-Spend Leak Check",
    tag: "Hidden drain",
    body: "Small Scan & Pay taps feel painless—just ₹120/day on snacks, iced coffee, or delivery surge fees quietly drains ₹3,600/month (₹43,200/year).",
  },
  {
    title: "50 / 30 / 20 Rule",
    tag: "Paycheck split",
    body: "Allocate 50% of take-home pay to needs (rent, groceries, bills), 30% to guilt-free wants, and auto-transfer 20% to savings/SIPs on salary day.",
  },
  {
    title: "No-Cost EMI & BNPL Trap",
    tag: "Cashflow alert",
    body: "Stacking ₹1,999/month EMIs or Pay Later tabs across 4 apps locks up ₹8,000 of next month's salary—plus hidden processing fees and GST on interest.",
  },
  {
    title: "SIP Compounding (12% p.a.)",
    tag: "Long-term win",
    body: "Skipping one ₹2,500 impulse buy grows to ~₹7,765 in 10 years. Redirecting ₹2,500/month into a Nifty 50 SIP grows to ~₹5,80,848 in 10 years.",
  },
] as const;

const WORK_HOURS_PER_MONTH = 176; // 22 working days × 8 hours
const SALARY_STORAGE_KEY = "impulse_bouncer_salary_v1";

export function MoneyPlaybookModal({
  open,
  onClose,
  initialItemPrice = "",
}: MoneyPlaybookModalProps) {
  const [tab, setTab] = useState<"rules" | "calculator">("rules");
  const [salary, setSalary] = useState("50000");
  const [salaryReady, setSalaryReady] = useState(false);
  const [itemPrice, setItemPrice] = useState("2499");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SALARY_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed > 0) {
          setSalary(String(Math.round(parsed)));
        }
      }
    } catch {
      // Ignore storage access errors.
    } finally {
      setSalaryReady(true);
    }
  }, []);

  useEffect(() => {
    if (!salaryReady) return;
    const parsed = Number(salary);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    try {
      window.localStorage.setItem(SALARY_STORAGE_KEY, String(Math.round(parsed)));
    } catch {
      // Ignore storage quota errors.
    }
  }, [salary, salaryReady]);

  useEffect(() => {
    if (!open) return;
    const parsedInitial = Number(initialItemPrice);
    if (Number.isFinite(parsedInitial) && parsedInitial > 0) {
      setItemPrice(String(Math.round(parsedInitial)));
    }
  }, [open, initialItemPrice]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const monthlySalary = Math.max(0, Number(salary) || 0);
  const priceNum = Math.max(0, Number(itemPrice) || 0);
  const hourlyWage = monthlySalary > 0 ? monthlySalary / WORK_HOURS_PER_MONTH : 0;
  const hoursNeeded = hourlyWage > 0 ? priceNum / hourlyWage : 0;
  const daysNeeded = hoursNeeded / 8;
  const salaryPct = monthlySalary > 0 ? (priceNum / monthlySalary) * 100 : 0;
  const sipValue = Math.round(priceNum * Math.pow(1.12, 10));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="money-playbook-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700/80 dark:bg-[#151820]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200/80 px-4 py-3.5 sm:px-5 dark:border-zinc-800">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
              Money Playbook
            </p>
            <h2
              id="money-playbook-title"
              className="text-base font-bold text-zinc-900 dark:text-zinc-100"
            >
              Pause Smarter, Keep More ₹
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Money Playbook"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Tabs */}
        <div className="border-b border-zinc-200/80 px-4 py-2.5 sm:px-5 dark:border-zinc-800">
          <div
            className="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800/80"
            role="tablist"
            aria-label="Money Playbook sections"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "rules"}
              onClick={() => setTab("rules")}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "rules"
                  ? "bg-[var(--accent)] text-white shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
              }`}
            >
              Smart Saving Rules
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "calculator"}
              onClick={() => setTab("calculator")}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === "calculator"
                  ? "bg-[var(--accent)] text-white shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-white"
              }`}
            >
              Hours-of-Work Calc
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 py-4 sm:px-5">
          {tab === "rules" ? (
            <ul className="space-y-2.5">
              {SAVING_RULES.map((rule, idx) => (
                <li
                  key={rule.title}
                  className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {idx + 1}. {rule.title}
                    </h3>
                    <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                      {rule.tag}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {rule.body}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="playbook-salary"
                    className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Monthly Take-Home (₹)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500">
                      ₹
                    </span>
                    <input
                      id="playbook-salary"
                      type="number"
                      min="1"
                      inputMode="numeric"
                      value={salary}
                      onChange={(e) => setSalary(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2 pl-7 pr-3 text-sm font-medium text-zinc-900 focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:bg-zinc-900"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="playbook-price"
                    className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Item Price (₹)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-zinc-500">
                      ₹
                    </span>
                    <input
                      id="playbook-price"
                      type="number"
                      min="0"
                      inputMode="numeric"
                      value={itemPrice}
                      onChange={(e) => setItemPrice(e.target.value)}
                      className="min-h-[42px] w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2 pl-7 pr-3 text-sm font-medium text-zinc-900 focus:border-[var(--accent)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:bg-zinc-900"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-4">
                {monthlySalary > 0 && priceNum > 0 ? (
                  <>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                      Real Life Cost
                    </p>
                    <p className="mt-1 text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
                      {hoursNeeded < 1
                        ? `${Math.round(hoursNeeded * 60)} mins`
                        : `${hoursNeeded.toFixed(1)} hrs`}{" "}
                      <span className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">
                        ({daysNeeded.toFixed(daysNeeded < 1 ? 2 : 1)}{" "}
                        {daysNeeded === 1 ? "workday" : "workdays"})
                      </span>
                    </p>

                    <div className="mt-3">
                      <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                        <span>Share of monthly take-home</span>
                        <span className="tabular-nums font-bold">
                          {salaryPct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/80 dark:bg-zinc-900/70">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                          style={{ width: `${Math.min(100, salaryPct)}%` }}
                        />
                      </div>
                    </div>

                    <p className="mt-3 text-xs text-zinc-700 dark:text-zinc-300">
                      Or invest {formatINR(priceNum)} in a Nifty 50 SIP (12% p.a.,
                      10 yrs) →{" "}
                      <span className="font-bold text-zinc-900 dark:text-white">
                        {formatINR(sipValue)}
                      </span>
                      .
                    </p>
                    <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Based on 176 working hours/month (22 days × 8 hrs ·{" "}
                      {formatINR(Math.round(hourlyWage))}/hr).
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-zinc-700 dark:text-zinc-300">
                    Enter both your monthly take-home salary and item price to see
                    how many hours of work it takes.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
