"use client";

import { useState, useEffect, useCallback } from "react";
import { getCurrentUserIdToken } from "@/api/auth";
import {
  BarChart3,
  Calendar,
  RefreshCw,
  Mail,
  ShoppingBag,
  TrendingUp,
  Users,
  Globe,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  FileText,
  Layers,
  Send,
} from "lucide-react";

const PRESETS = [
  { id: "7d", label: "Last 7 Days" },
  { id: "30d", label: "Last 30 Days" },
  { id: "this_month", label: "This Month" },
  { id: "last_month", label: "Last Month" },
];

function formatNumber(n) {
  const num = Number(n);
  return Number.isFinite(num) ? num.toLocaleString("en-US") : "0";
}

function formatPkr(amount) {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? Math.round(num) : 0;
  return `PKR ${safe.toLocaleString("en-US")}`;
}

function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds || 0)));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
}

function computeDelta(current, previous, invertDirection = false) {
  const cur = Number(current || 0);
  const prev = Number(previous || 0);

  if (prev === 0 && cur === 0) {
    return { label: "0%", positive: true, neutral: true };
  }
  if (prev === 0) {
    return { label: "+100%", positive: !invertDirection, neutral: false };
  }

  const pct = ((cur - prev) / Math.abs(prev)) * 100;
  const sign = pct > 0 ? "+" : "";
  const positive = invertDirection ? pct <= 0 : pct >= 0;
  return {
    label: `${sign}${pct.toFixed(1)}%`,
    positive,
    neutral: Math.abs(pct) < 0.05,
  };
}

function DeltaPill({ current, previous, invertDirection = false }) {
  const delta = computeDelta(current, previous, invertDirection);

  if (delta.neutral) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
        {delta.label} vs prior
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
        delta.positive
          ? "bg-emerald-50 text-emerald-700"
          : "bg-red-50 text-[#fa1a00]"
      }`}
    >
      {delta.positive ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
      {delta.label} vs prior
    </span>
  );
}

function SourceStatusBadge({ label, ok }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-widest ${
        ok
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          : "border-amber-400/30 bg-amber-400/10 text-amber-200"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-400" : "bg-amber-400"}`}
      />
      {label}
    </span>
  );
}

function KpiCard({ label, value, subContent, icon }) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition-all hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
            {label}
          </p>
          <p className="mt-2 truncate text-2xl font-black text-slate-800">{value}</p>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-50 text-[#0b3a4c]">
          {icon}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">{subContent}</div>
    </div>
  );
}

function SourceWarning({ title, message }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
      <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-600" />
      <div className="text-sm">
        <p className="font-bold">{title} Unavailable</p>
        <p className="mt-1 text-xs text-amber-800">{message}</p>
      </div>
    </div>
  );
}

export default function AnalyticsReports() {
  const [activePreset, setActivePreset] = useState("30d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [usingCustomRange, setUsingCustomRange] = useState(false);

  const [report, setReport] = useState(null);
  const [adminEmails, setAdminEmails] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState(null);

  const fetchReport = useCallback(async ({ preset, customStart, customEnd }) => {
    setLoading(true);
    setError(null);
    setEmailStatus(null);

    try {
      const token = await getCurrentUserIdToken();
      if (!token) {
        throw new Error("Admin session not ready. Please sign in again.");
      }

      const params = new URLSearchParams();
      if (customStart && customEnd) {
        params.set("startDate", customStart);
        params.set("endDate", customEnd);
      } else {
        params.set("preset", preset || "30d");
      }

      const res = await fetch(`/api/analytics/report?${params.toString()}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Failed to load analytics report (${res.status}).`);
      }

      setReport(data.report);
      setAdminEmails(Array.isArray(data.adminEmails) ? data.adminEmails : []);
      if (data.report?.period) {
        setStartDate(data.report.period.startDate);
        setEndDate(data.report.period.endDate);
      }
    } catch (err) {
      setError(err?.message || "Unable to fetch analytics report.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchReport({ preset: "30d" });
  }, [fetchReport]);

  const handlePresetClick = (presetId) => {
    setActivePreset(presetId);
    setUsingCustomRange(false);
    fetchReport({ preset: presetId });
  };

  const handleCustomApply = (e) => {
    e.preventDefault();
    if (!startDate || !endDate) {
      setError("Please select both a start date and an end date.");
      return;
    }
    if (startDate > endDate) {
      setError("Start date must be on or before end date.");
      return;
    }
    setUsingCustomRange(true);
    fetchReport({ customStart: startDate, customEnd: endDate });
  };

  const handleRefresh = () => {
    if (usingCustomRange && startDate && endDate) {
      fetchReport({ customStart: startDate, customEnd: endDate });
    } else {
      fetchReport({ preset: activePreset });
    }
  };

  const handleEmailReport = async () => {
    if (sendingEmail) return;
    setSendingEmail(true);
    setEmailStatus(null);

    try {
      const token = await getCurrentUserIdToken();
      if (!token) {
        throw new Error("Admin session not ready. Please sign in again.");
      }

      const payload =
        usingCustomRange && startDate && endDate
          ? { startDate, endDate, requestTimestamp: Date.now() }
          : { preset: activePreset, requestTimestamp: Date.now() };

      const res = await fetch("/api/analytics/report", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to send analytics report email.");
      }

      const recipientsText = Array.isArray(data.recipients)
        ? data.recipients.join(", ")
        : "admin emails";

      setEmailStatus({
        type: "success",
        message: `Analytics report emailed successfully to ${recipientsText}.`,
      });
    } catch (err) {
      setEmailStatus({
        type: "error",
        message: err?.message || "Failed to email analytics report.",
      });
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* Header & Email Report CTA */}
      <div className="flex flex-col justify-between gap-6 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0b3a4c] text-white shadow-lg">
              <BarChart3 size={22} className="text-[#fa1a00]" />
            </div>
            <div>
              <h2 className="text-3xl font-black text-slate-800 uppercase tracking-tight">
                Analytics Reports
              </h2>
              <p className="mt-0.5 text-sm font-medium text-slate-500">
                Live Firestore, Google Analytics 4, and Google Search Console metrics for any date range.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3.5 text-xs font-black uppercase tracking-widest text-slate-700 transition-all hover:bg-slate-100 active:scale-95 disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleEmailReport}
            disabled={loading || sendingEmail || !report}
            className="flex items-center gap-2 rounded-2xl bg-[#fa1a00] px-6 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-red-500/20 transition-all hover:bg-[#e01700] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send size={15} />
            {sendingEmail ? "Emailing Report..." : "Email Report to Admins"}
          </button>
        </div>
      </div>

      {/* Date Range Controls */}
      <div className="rounded-3xl border border-white/10 bg-[#0b3a4c] p-6 text-white shadow-xl">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          {/* Presets */}
          <div>
            <p className="mb-2.5 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-white/60">
              <Calendar size={12} className="text-[#fa1a00]" />
              Quick Date Presets
            </p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const isSelected = !usingCustomRange && activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetClick(preset.id)}
                    className={`rounded-xl px-4 py-2.5 text-xs font-black uppercase tracking-wider transition-all ${
                      isSelected
                        ? "bg-[#fa1a00] text-white shadow-lg shadow-red-500/20"
                        : "border border-white/10 bg-white/5 text-white/75 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Date Form */}
          <form
            onSubmit={handleCustomApply}
            className="flex flex-wrap items-end gap-3"
          >
            <div>
              <label
                htmlFor="analytics-start-date"
                className="mb-1.5 block text-[10px] font-black uppercase tracking-widest text-white/60"
              >
                Start Date
              </label>
              <input
                id="analytics-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-white focus:border-[#fa1a00] focus:outline-none [color-scheme:dark]"
              />
            </div>
            <div>
              <label
                htmlFor="analytics-end-date"
                className="mb-1.5 block text-[10px] font-black uppercase tracking-widest text-white/60"
              >
                End Date
              </label>
              <input
                id="analytics-end-date"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-white focus:border-[#fa1a00] focus:outline-none [color-scheme:dark]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-white px-5 py-2.5 text-xs font-black uppercase tracking-widest text-[#0b3a4c] transition-all hover:bg-slate-100 active:scale-95 disabled:opacity-50"
            >
              Apply Range
            </button>
          </form>
        </div>

        {/* Reporting Window & Source Status Bar */}
        {report?.period && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-white/75">
              <span className="font-bold text-white">
                {report.period.label}
              </span>
              <span className="text-white/40">|</span>
              <span>
                Comparing against {report.period.previousStartDate} to{" "}
                {report.period.previousEndDate}
              </span>
              {adminEmails.length > 0 && (
                <>
                  <span className="text-white/40">|</span>
                  <span className="inline-flex items-center gap-1.5 text-white/65">
                    <Mail size={12} className="text-[#fa1a00]" />
                    Recipients: {adminEmails.join(", ")}
                  </span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SourceStatusBadge label="Firestore" ok={Boolean(report.firestore?.ok)} />
              <SourceStatusBadge label="GA4" ok={Boolean(report.ga4?.ok)} />
              <SourceStatusBadge label="Search Console" ok={Boolean(report.gsc?.ok)} />
            </div>
          </div>
        )}
      </div>

      {/* Email Send Feedback */}
      {emailStatus && (
        <div
          className={`flex items-center gap-3 rounded-2xl border px-5 py-4 text-sm font-semibold ${
            emailStatus.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {emailStatus.type === "success" ? (
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle size={18} className="shrink-0 text-red-600" />
          )}
          <span>{emailStatus.message}</span>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-700">
          <AlertTriangle size={18} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="flex h-72 flex-col items-center justify-center gap-4 rounded-3xl border border-slate-200 bg-white text-slate-400 shadow-sm">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-[#fa1a00]" />
          <span className="text-sm font-bold text-slate-600">
            Fetching Firestore, GA4 &amp; Search Console metrics...
          </span>
        </div>
      )}

      {/* Report Content */}
      {!loading && report && (
        <div className="space-y-10">
          {/* SECTION 1: FIRESTORE BUSINESS PERFORMANCE */}
          <section className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#fa1a00]/10 text-[#fa1a00]">
                <ShoppingBag size={18} />
              </div>
              <div>
                <h3 className="text-lg font-black uppercase tracking-tight text-slate-800">
                  1. Storefront &amp; Business Performance (Firestore)
                </h3>
                <p className="text-xs font-medium text-slate-500">
                  Orders, revenue in PKR, top ordered products, and customer inquiries.
                </p>
              </div>
            </div>

            {!report.firestore?.ok ? (
              <SourceWarning
                title="Firestore Business Data"
                message={report.firestore?.error || "Unable to load Firestore metrics."}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Orders Placed"
                    value={formatNumber(report.firestore.current.orderCount)}
                    icon={<ShoppingBag size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.firestore.current.orderCount}
                        previous={report.firestore.previous.orderCount}
                      />
                    }
                  />
                  <KpiCard
                    label="Revenue (PKR)"
                    value={formatPkr(report.firestore.current.revenuePKR)}
                    icon={<TrendingUp size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.firestore.current.revenuePKR}
                        previous={report.firestore.previous.revenuePKR}
                      />
                    }
                  />
                  <KpiCard
                    label="Avg. Order Value"
                    value={formatPkr(report.firestore.current.avgOrderValuePKR)}
                    icon={<Layers size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.firestore.current.avgOrderValuePKR}
                        previous={report.firestore.previous.avgOrderValuePKR}
                      />
                    }
                  />
                  <KpiCard
                    label="Website Inquiries"
                    value={formatNumber(report.firestore.current.inquiryCount)}
                    icon={<Mail size={20} />}
                    subContent={
                      <>
                        <DeltaPill
                          current={report.firestore.current.inquiryCount}
                          previous={report.firestore.previous.inquiryCount}
                        />
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-700">
                          {report.firestore.current.unreadInquiries} unread
                        </span>
                      </>
                    }
                  />
                </div>

                {/* Top Products + Inquiry Topics */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                  <div className="lg:col-span-2 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                    <div className="border-b border-slate-100 px-6 py-4">
                      <h4 className="text-xs font-black uppercase tracking-widest text-slate-700">
                        Top Ordered Products
                      </h4>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                          <tr>
                            <th className="px-6 py-3">Product</th>
                            <th className="px-4 py-3 text-center">Units</th>
                            <th className="px-6 py-3 text-right">Est. Revenue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {report.firestore.current.topProducts.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-6 py-8 text-center text-xs font-medium text-slate-400"
                              >
                                No orders recorded in this date range.
                              </td>
                            </tr>
                          ) : (
                            report.firestore.current.topProducts.map((product, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="px-6 py-3.5 font-bold text-slate-800">
                                  {product.name}
                                </td>
                                <td className="px-4 py-3.5 text-center font-semibold text-slate-600">
                                  {formatNumber(product.units)}
                                </td>
                                <td className="px-6 py-3.5 text-right font-black text-[#0b3a4c]">
                                  {formatPkr(product.revenuePKR)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-700">
                      Recent Inquiry Topics
                    </h4>
                    <div className="mt-4 space-y-2.5">
                      {report.firestore.current.recentInquirySubjects.length === 0 ? (
                        <p className="text-xs font-medium text-slate-400">
                          No inquiries received during this range.
                        </p>
                      ) : (
                        report.firestore.current.recentInquirySubjects.map((subj, idx) => (
                          <div
                            key={idx}
                            className="flex items-start gap-2.5 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700"
                          >
                            <FileText size={14} className="mt-0.5 shrink-0 text-[#fa1a00]" />
                            <span className="line-clamp-2">{subj}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* SECTION 2: GOOGLE ANALYTICS 4 */}
          <section className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Users size={18} />
              </div>
              <div>
                <h3 className="text-lg font-black uppercase tracking-tight text-slate-800">
                  2. Website Traffic &amp; Engagement (Google Analytics 4)
                </h3>
                <p className="text-xs font-medium text-slate-500">
                  Active users, sessions, pageviews, engagement rate, top pages, channels &amp; countries.
                </p>
              </div>
            </div>

            {!report.ga4?.ok ? (
              <SourceWarning
                title="Google Analytics 4"
                message={report.ga4?.error || "Unable to load GA4 metrics."}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Active Users"
                    value={formatNumber(report.ga4.current.activeUsers)}
                    icon={<Users size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.ga4.current.activeUsers}
                        previous={report.ga4.previous.activeUsers}
                      />
                    }
                  />
                  <KpiCard
                    label="Sessions"
                    value={formatNumber(report.ga4.current.sessions)}
                    icon={<Globe size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.ga4.current.sessions}
                        previous={report.ga4.previous.sessions}
                      />
                    }
                  />
                  <KpiCard
                    label="Pageviews"
                    value={formatNumber(report.ga4.current.screenPageViews)}
                    icon={<FileText size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.ga4.current.screenPageViews}
                        previous={report.ga4.previous.screenPageViews}
                      />
                    }
                  />
                  <KpiCard
                    label="Engagement Rate"
                    value={`${(report.ga4.current.engagementRate * 100).toFixed(1)}%`}
                    icon={<Clock size={20} />}
                    subContent={
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-600">
                        Avg session:{" "}
                        {formatDuration(report.ga4.current.averageSessionDuration)}
                      </span>
                    }
                  />
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                  {/* Top Pages */}
                  <div className="lg:col-span-2 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                    <div className="border-b border-slate-100 px-6 py-4">
                      <h4 className="text-xs font-black uppercase tracking-widest text-slate-700">
                        Top Visited Pages
                      </h4>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                          <tr>
                            <th className="px-6 py-3">Page Path</th>
                            <th className="px-6 py-3 text-right">Pageviews</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {report.ga4.current.topPages.length === 0 ? (
                            <tr>
                              <td
                                colSpan={2}
                                className="px-6 py-8 text-center text-xs font-medium text-slate-400"
                              >
                                No pageview data recorded for this period.
                              </td>
                            </tr>
                          ) : (
                            report.ga4.current.topPages.map((page, idx) => (
                              <tr key={idx} className="hover:bg-slate-50">
                                <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-700">
                                  {page.path}
                                </td>
                                <td className="px-6 py-3 text-right font-black text-[#0b3a4c]">
                                  {formatNumber(page.views)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Channels & Countries */}
                  <div className="space-y-6">
                    <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                      <div className="border-b border-slate-100 px-6 py-4">
                        <h4 className="text-xs font-black uppercase tracking-widest text-slate-700">
                          Traffic Channels
                        </h4>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {report.ga4.current.topChannels.length === 0 ? (
                          <p className="px-6 py-6 text-xs text-slate-400">
                            No channel data available.
                          </p>
                        ) : (
                          report.ga4.current.topChannels.map((ch, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between px-6 py-3 text-xs"
                            >
                              <span className="font-semibold text-slate-700">
                                {ch.channel}
                              </span>
                              <span className="font-black text-[#0b3a4c]">
                                {formatNumber(ch.sessions)} sessions
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                      <h4 className="text-xs font-black uppercase tracking-widest text-slate-700">
                        Top Visitor Countries
                      </h4>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {report.ga4.current.topCountries.length === 0 ? (
                          <p className="text-xs text-slate-400">No country data.</p>
                        ) : (
                          report.ga4.current.topCountries.map((c, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700"
                            >
                              <Globe size={12} className="text-[#fa1a00]" />
                              {c.country}
                              <span className="text-slate-400">
                                ({formatNumber(c.users)})
                              </span>
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* SECTION 3: GOOGLE SEARCH CONSOLE */}
          <section className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Search size={18} />
              </div>
              <div>
                <h3 className="text-lg font-black uppercase tracking-tight text-slate-800">
                  3. Organic Search &amp; SEO (Google Search Console)
                </h3>
                <p className="text-xs font-medium text-slate-500">
                  Clicks, impressions, average CTR, ranking position, and top search queries.
                </p>
              </div>
            </div>

            {!report.gsc?.ok ? (
              <SourceWarning
                title="Google Search Console"
                message={report.gsc?.error || "Unable to load Search Console metrics."}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard
                    label="Organic Clicks"
                    value={formatNumber(report.gsc.current.clicks)}
                    icon={<Search size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.gsc.current.clicks}
                        previous={report.gsc.previous.clicks}
                      />
                    }
                  />
                  <KpiCard
                    label="Impressions"
                    value={formatNumber(report.gsc.current.impressions)}
                    icon={<BarChart3 size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.gsc.current.impressions}
                        previous={report.gsc.previous.impressions}
                      />
                    }
                  />
                  <KpiCard
                    label="Average CTR"
                    value={`${(report.gsc.current.ctr * 100).toFixed(2)}%`}
                    icon={<TrendingUp size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.gsc.current.ctr}
                        previous={report.gsc.previous.ctr}
                      />
                    }
                  />
                  <KpiCard
                    label="Avg. Rank Position"
                    value={`#${report.gsc.current.position.toFixed(1)}`}
                    icon={<Globe size={20} />}
                    subContent={
                      <DeltaPill
                        current={report.gsc.current.position}
                        previous={report.gsc.previous.position}
                        invertDirection
                      />
                    }
                  />
                </div>

                {/* Top Queries Table */}
                <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                  <div className="border-b border-slate-100 px-6 py-4">
                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-700">
                      Top Google Search Queries
                    </h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-widest text-slate-400">
                        <tr>
                          <th className="px-6 py-3">Query</th>
                          <th className="px-4 py-3 text-right">Clicks</th>
                          <th className="px-4 py-3 text-right">Impressions</th>
                          <th className="px-4 py-3 text-right">CTR</th>
                          <th className="px-6 py-3 text-right">Avg. Position</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {report.gsc.current.topQueries.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-6 py-8 text-center text-xs font-medium text-slate-400"
                            >
                              No Search Console queries recorded for this date range.
                            </td>
                          </tr>
                        ) : (
                          report.gsc.current.topQueries.map((q, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="px-6 py-3.5 font-bold text-slate-800">
                                {q.query}
                              </td>
                              <td className="px-4 py-3.5 text-right font-black text-[#0b3a4c]">
                                {formatNumber(q.clicks)}
                              </td>
                              <td className="px-4 py-3.5 text-right font-semibold text-slate-600">
                                {formatNumber(q.impressions)}
                              </td>
                              <td className="px-4 py-3.5 text-right font-semibold text-slate-600">
                                {(q.ctr * 100).toFixed(2)}%
                              </td>
                              <td className="px-6 py-3.5 text-right font-bold text-slate-700">
                                #{q.position.toFixed(1)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
