"use client";

import { useState, useEffect, useMemo } from "react";
import { subscribeToAcceptedOrders } from "@/api/orders";
import { getCurrentUserIdToken } from "@/api/auth";
import {
  Megaphone,
  Mail,
  Users,
  CheckSquare,
  Square,
  Search,
  Send,
  Info,
  X,
  Check,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

export default function Announcements() {
  const [acceptedOrders, setAcceptedOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedEmails, setSelectedEmails] = useState([]);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [statusNotice, setStatusNotice] = useState(null);

  useEffect(() => {
    const unsubscribe = subscribeToAcceptedOrders(
      (orders) => {
        setAcceptedOrders(orders);
        setLoading(false);
      },
      (error) => {
        console.error("Error loading accepted orders:", error);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // Deduplicate accepted customers by email (case-insensitive)
  const recipients = useMemo(() => {
    const map = new Map();

    acceptedOrders.forEach((order) => {
      const rawEmail = order.customerDetails?.email?.trim();
      if (!rawEmail) return;

      const key = rawEmail.toLowerCase();
      const existing = map.get(key);

      if (existing) {
        existing.orderCount += 1;
      } else {
        map.set(key, {
          email: rawEmail,
          key,
          fullName: order.customerDetails?.fullName || "Customer",
          orderCount: 1,
          lastOrderAt: order.createdAt || null,
        });
      }
    });

    return Array.from(map.values());
  }, [acceptedOrders]);

  // Keep selectedEmails synced if accepted recipients list changes
  const validSelectedEmails = useMemo(() => {
    const validKeys = new Set(recipients.map((r) => r.key));
    return selectedEmails.filter((emailKey) => validKeys.has(emailKey));
  }, [recipients, selectedEmails]);

  const filteredRecipients = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return recipients;

    return recipients.filter(
      (recipient) =>
        recipient.email.toLowerCase().includes(term) ||
        recipient.fullName.toLowerCase().includes(term),
    );
  }, [recipients, searchTerm]);

  const allSelected =
    recipients.length > 0 && validSelectedEmails.length === recipients.length;

  const allFilteredSelected =
    filteredRecipients.length > 0 &&
    filteredRecipients.every((r) => validSelectedEmails.includes(r.key));

  const toggleRecipient = (emailKey) => {
    setStatusNotice(null);
    setSelectedEmails((prev) =>
      prev.includes(emailKey)
        ? prev.filter((item) => item !== emailKey)
        : [...prev, emailKey],
    );
  };

  const handleSelectAll = () => {
    setStatusNotice(null);
    if (searchTerm.trim()) {
      const filteredKeys = filteredRecipients.map((r) => r.key);
      if (allFilteredSelected) {
        setSelectedEmails((prev) =>
          prev.filter((key) => !filteredKeys.includes(key)),
        );
      } else {
        setSelectedEmails((prev) =>
          Array.from(new Set([...prev, ...filteredKeys])),
        );
      }
      return;
    }

    if (allSelected) {
      setSelectedEmails([]);
    } else {
      setSelectedEmails(recipients.map((r) => r.key));
    }
  };

  const handleClearSelection = () => {
    setStatusNotice(null);
    setSelectedEmails([]);
  };

  const selectedRecipientObjects = useMemo(() => {
    const selectedSet = new Set(validSelectedEmails);
    return recipients.filter((r) => selectedSet.has(r.key));
  }, [recipients, validSelectedEmails]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (sending) return;

    if (selectedRecipientObjects.length === 0) {
      setStatusNotice({
        type: "warning",
        message: "Please select at least one recipient before sending an announcement.",
      });
      return;
    }

    if (subject.trim().length < 3 || body.trim().length < 5) {
      setStatusNotice({
        type: "warning",
        message: "Please enter a subject (at least 3 characters) and message body (at least 5 characters).",
      });
      return;
    }

    const count = selectedRecipientObjects.length;
    const confirmed = window.confirm(
      `Send "${subject.trim()}" to ${count} selected customer${count === 1 ? "" : "s"}? Each customer will receive an individual email.`,
    );
    if (!confirmed) return;

    setSending(true);
    setStatusNotice(null);

    try {
      const token = await getCurrentUserIdToken();
      if (!token) {
        throw new Error("Admin session not ready. Please sign in again.");
      }

      const announcementId = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const res = await fetch("/api/emails/announcement", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          announcementId,
          subject: subject.trim(),
          body: body.trim(),
          recipients: selectedRecipientObjects.map((r) => ({
            email: r.email,
            fullName: r.fullName,
          })),
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(
          data.error ||
            (Array.isArray(data.errors) && data.errors[0]) ||
            `Failed to send announcement (${res.status}).`,
        );
      }

      if (data.partial) {
        setStatusNotice({
          type: "warning",
          message: `Partially sent: ${data.sentCount} of ${data.totalRequested} announcement email(s) delivered. ${data.failedCount} failed.`,
        });
      } else {
        setStatusNotice({
          type: "success",
          message: `Announcement sent successfully to ${data.sentCount} customer${data.sentCount === 1 ? "" : "s"}!`,
        });
        setSubject("");
        setBody("");
      }
    } catch (err) {
      console.error("[Announcements] Error sending announcement:", err);
      setStatusNotice({
        type: "error",
        message: err?.message || "Unable to send announcement emails. Please try again.",
      });
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-4 text-slate-400">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-[#fa1a00]" />
        <span className="font-bold">Loading Accepted Customer Emails...</span>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h2 className="text-3xl font-black text-slate-800 uppercase tracking-tight">
            Announcements
          </h2>
          <p className="mt-1 font-medium text-slate-500">
            Select customers with accepted orders and compose an email announcement.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl bg-[#0b3a4c] px-6 py-3 text-white shadow-xl">
          <Megaphone className="text-[#fa1a00]" size={24} />
          <div className="flex flex-col">
            <span className="text-[10px] font-bold uppercase tracking-widest text-white/60">
              Accepted Recipients
            </span>
            <span className="text-2xl font-black">{recipients.length}</span>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Panel: Accepted Customer Emails */}
        <div className="lg:col-span-5 flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b3a4c] text-white">
                  <Users size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-slate-800">
                    Accepted Customers
                  </h3>
                  <p className="text-xs font-medium text-slate-400">
                    {validSelectedEmails.length} of {recipients.length} selected
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSelectAll}
                disabled={filteredRecipients.length === 0}
                className="flex items-center gap-2 rounded-xl bg-[#0b3a4c] px-3.5 py-2 text-[10px] font-black uppercase tracking-widest text-white transition-all hover:bg-[#0b3a4c]/90 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {(searchTerm.trim() ? allFilteredSelected : allSelected) ? (
                  <>
                    <CheckSquare size={14} className="text-[#fa1a00]" />
                    Deselect All
                  </>
                ) : (
                  <>
                    <Square size={14} />
                    Select All
                  </>
                )}
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by email or name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-sm text-slate-700 focus:border-[#fa1a00] focus:bg-white focus:ring-2 focus:ring-[#fa1a00]/20 focus:outline-none"
              />
            </div>
          </div>

          {/* Recipients List */}
          <div className="max-h-[520px] flex-1 divide-y divide-slate-100 overflow-y-auto">
            {recipients.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 p-12 text-center text-slate-400">
                <Mail size={40} className="text-slate-200" />
                <div>
                  <p className="text-sm font-bold text-slate-700">
                    No Accepted Customer Emails Yet
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Only emails from accepted orders appear here.
                  </p>
                </div>
              </div>
            ) : filteredRecipients.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 p-10 text-center text-slate-400">
                <Search size={32} className="text-slate-200" />
                <p className="text-sm font-semibold text-slate-500">
                  No customers match your search.
                </p>
              </div>
            ) : (
              filteredRecipients.map((recipient) => {
                const isSelected = validSelectedEmails.includes(recipient.key);

                return (
                  <div
                    key={recipient.key}
                    onClick={() => toggleRecipient(recipient.key)}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-6 py-4 transition-colors ${
                      isSelected
                        ? "bg-[#fa1a00]/5 hover:bg-[#fa1a00]/10"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-800">
                        {recipient.email}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                        <span className="truncate font-medium">
                          {recipient.fullName}
                        </span>
                        <span className="h-1 w-1 rounded-full bg-slate-300" />
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-700">
                          {recipient.orderCount} accepted{" "}
                          {recipient.orderCount === 1 ? "order" : "orders"}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleRecipient(recipient.key);
                      }}
                      className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition-all ${
                        isSelected
                          ? "bg-[#fa1a00] text-white shadow-sm"
                          : "border border-slate-200 bg-white text-slate-600 hover:border-[#0b3a4c] hover:text-[#0b3a4c]"
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <Check size={12} />
                          Selected
                        </>
                      ) : (
                        "Select"
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: Announcement Form */}
        <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#0b3a4c] p-8 text-white shadow-2xl">
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-white/10 pb-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#fa1a00] text-white shadow-lg shadow-red-500/20">
                <Mail size={20} />
              </div>
              <div>
                <h3 className="text-lg font-black uppercase tracking-tight">
                  Compose Announcement
                </h3>
                <p className="text-xs font-medium text-white/60">
                  Draft the subject and message body for selected customers.
                </p>
              </div>
            </div>
            {validSelectedEmails.length > 0 && (
              <button
                type="button"
                onClick={handleClearSelection}
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-white/70 transition-colors hover:bg-white/10 hover:text-white"
              >
                Clear ({validSelectedEmails.length})
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Selected Recipients Preview */}
            <div>
              <label className="mb-2 block text-[10px] font-black uppercase tracking-widest text-white/60">
                Selected Recipients ({validSelectedEmails.length})
              </label>
              <div className="min-h-[52px] rounded-2xl border border-white/10 bg-black/20 p-3">
                {selectedRecipientObjects.length === 0 ? (
                  <p className="px-1 py-1 text-xs font-medium text-white/40">
                    No recipients selected. Use the Select or Select All buttons on the left.
                  </p>
                ) : (
                  <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
                    {selectedRecipientObjects.map((recipient) => (
                      <span
                        key={recipient.key}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <span>{recipient.email}</span>
                        <button
                          type="button"
                          onClick={() => toggleRecipient(recipient.key)}
                          className="rounded p-0.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                          aria-label={`Remove ${recipient.email}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Subject Input */}
            <div>
              <label
                htmlFor="announcement-subject"
                className="mb-2 block text-[10px] font-black uppercase tracking-widest text-white/60"
              >
                Subject
              </label>
              <input
                id="announcement-subject"
                type="text"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setStatusNotice(null);
                }}
                placeholder="Enter announcement subject..."
                className="w-full rounded-2xl border border-white/15 bg-white/5 px-4 py-3.5 text-sm font-medium text-white placeholder-white/30 transition-all focus:border-[#fa1a00] focus:bg-white/10 focus:outline-none"
              />
            </div>

            {/* Body Input */}
            <div>
              <label
                htmlFor="announcement-body"
                className="mb-2 block text-[10px] font-black uppercase tracking-widest text-white/60"
              >
                Body
              </label>
              <textarea
                id="announcement-body"
                rows={8}
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  setStatusNotice(null);
                }}
                placeholder="Write your announcement message here..."
                className="w-full resize-y rounded-2xl border border-white/15 bg-white/5 px-4 py-3.5 text-sm font-medium leading-relaxed text-white placeholder-white/30 transition-all focus:border-[#fa1a00] focus:bg-white/10 focus:outline-none"
              />
            </div>

            {/* Status Notice */}
            {statusNotice && (
              <div
                className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
                  statusNotice.type === "success"
                    ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                    : statusNotice.type === "error"
                      ? "border-red-400/30 bg-red-500/15 text-red-200"
                      : statusNotice.type === "warning"
                        ? "border-amber-400/30 bg-amber-400/10 text-amber-200"
                        : "border-sky-400/30 bg-sky-400/10 text-sky-100"
                }`}
              >
                {statusNotice.type === "success" ? (
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                ) : statusNotice.type === "error" || statusNotice.type === "warning" ? (
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                ) : (
                  <Info size={16} className="mt-0.5 shrink-0" />
                )}
                <span>{statusNotice.message}</span>
              </div>
            )}

            {/* Submit Row */}
            <div className="flex flex-col justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
              <p className="flex items-center gap-2 text-xs font-medium text-white/60">
                <Info size={14} className="shrink-0 text-[#fa1a00]" />
                Sent individually via Resend (recipient emails stay private; Reply-To: mfpackages0@gmail.com).
              </p>
              <button
                type="submit"
                disabled={sending || selectedRecipientObjects.length === 0}
                className="flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#fa1a00] px-6 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-red-500/20 transition-all hover:bg-[#e01700] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send size={15} />
                {sending
                  ? `Sending to ${selectedRecipientObjects.length}...`
                  : "Send Announcement"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
