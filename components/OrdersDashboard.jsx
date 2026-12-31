"use client";

import { useState, useEffect } from "react";
import {
  subscribeToOrders,
  updateOrderStatus,
  deleteRejectedOrders,
} from "@/api/orders";
import { getCurrentUserIdToken } from "@/api/auth";
import {
  ShoppingBag,
  User,
  MapPin,
  Mail,
  Phone,
  MessageCircle,
  Package,
  Clock,
  Check,
  X,
  CreditCard,
  Trash2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

export default function OrdersDashboard() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [isDeletingRejected, setIsDeletingRejected] = useState(false);
  const [emailNotice, setEmailNotice] = useState(null);

  useEffect(() => {
    const unsubscribe = subscribeToOrders((orderList) => {
      setOrders(orderList);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const formatDate = (timestamp) => {
    if (!timestamp) return "N/A";
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const sendOrderAcceptedEmailNonBlocking = (order) => {
    const recipientEmail = order.customerDetails?.email?.trim();
    if (!recipientEmail) {
      setEmailNotice({
        type: "warning",
        message: `Order ${order.orderId || order.id.slice(0, 12).toUpperCase()} accepted, but no customer email address is on file.`,
      });
      return;
    }

    // Fire-and-forget async email dispatch so email errors never block or revert Firestore acceptance
    (async () => {
      try {
        const token = await getCurrentUserIdToken();
        if (!token) {
          setEmailNotice({
            type: "warning",
            message:
              "Order accepted in database, but confirmation email skipped (session token unavailable).",
          });
          return;
        }

        const res = await fetch("/api/emails/order-accepted", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            firestoreDocId: order.id,
            orderId: order.orderId || order.id.slice(0, 12).toUpperCase(),
            customerDetails: order.customerDetails,
            items: order.items,
            paymentMethod: order.paymentMethod,
            currencyUsed: order.currencyUsed,
            totalAmountConverted: order.totalAmountConverted,
            totalAmountPKR: order.totalAmountPKR,
            shippingFeeConverted: order.shippingFeeConverted,
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.ok) {
          setEmailNotice({
            type: "success",
            message: `Order accepted and confirmation email sent to ${recipientEmail}.`,
          });
        } else {
          console.error("[OrdersDashboard] Order accepted email failed:", data.error);
          setEmailNotice({
            type: "warning",
            message: `Order accepted in database, but confirmation email could not be sent (${data.error || "email error"}).`,
          });
        }
      } catch (emailErr) {
        console.error("[OrdersDashboard] Order accepted email network error:", emailErr);
        setEmailNotice({
          type: "warning",
          message:
            "Order accepted in database, but the confirmation email request failed.",
        });
      }
    })();
  };

  const handleAccept = async (order) => {
    setEmailNotice(null);
    try {
      await updateOrderStatus(order.id, "accepted");
    } catch (error) {
      console.error("Error accepting order:", error);
      alert("Failed to accept order.");
      return;
    }

    // Trigger customer confirmation email non-blockingly after Firestore status update succeeds
    sendOrderAcceptedEmailNonBlocking(order);
  };

  const handleReject = async (orderId) => {
    try {
      await updateOrderStatus(orderId, "rejected");
    } catch (error) {
      console.error("Error rejecting order:", error);
      alert("Failed to reject order.");
    }
  };

  const rejectedOrdersCount = orders.filter(
    (order) => order.status?.toLowerCase() === "rejected",
  ).length;

  const acceptedOrdersCount = orders.filter(
    (order) => order.status?.toLowerCase() === "accepted",
  ).length;

  const pendingOrdersCount = orders.filter((order) => {
    const status = order.status?.toLowerCase();
    return !status || status === "pending";
  }).length;

  const filteredOrders = orders.filter((order) => {
    const status = order.status?.toLowerCase() || "pending";
    if (statusFilter === "all") return true;
    return status === statusFilter;
  });

  const handleDeleteAllRejected = async () => {
    if (rejectedOrdersCount === 0 || isDeletingRejected) return;

    const confirmed = window.confirm(
      `Are you sure you want to permanently remove all ${rejectedOrdersCount} rejected order${rejectedOrdersCount === 1 ? "" : "s"} from the database? This action cannot be undone.`,
    );

    if (!confirmed) return;

    setIsDeletingRejected(true);
    try {
      await deleteRejectedOrders();
      if (statusFilter === "rejected") {
        setStatusFilter("all");
      }
    } catch (error) {
      console.error("Error deleting rejected orders:", error);
      alert("Failed to remove rejected orders. Please try again.");
    } finally {
      setIsDeletingRejected(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-4 text-slate-400">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-[#fa1a00]" />
        <span className="font-bold">Loading Realtime Orders...</span>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="flex h-96 flex-col items-center justify-center gap-4 rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center text-slate-400 shadow-sm">
        <ShoppingBag size={64} className="text-slate-200" />
        <div>
          <h3 className="text-xl font-bold text-slate-800">
            No Orders Received Yet
          </h3>
          <p className="mt-2 text-slate-500">
            When customers place orders, they will appear here in realtime.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h2 className="text-3xl font-black text-slate-800 uppercase tracking-tight">
            Order Management
          </h2>
          <p className="mt-1 font-medium text-slate-500">
            Monitor and process incoming orders in realtime.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleDeleteAllRejected}
            disabled={rejectedOrdersCount === 0 || isDeletingRejected}
            className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-xs font-black uppercase tracking-widest text-red-600 transition-all hover:bg-red-600 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-red-50 disabled:hover:text-red-600"
          >
            <Trash2 size={16} />
            <span>
              {isDeletingRejected
                ? "Removing..."
                : `Remove Rejected (${rejectedOrdersCount})`}
            </span>
          </button>
          <div className="flex items-center gap-3 rounded-2xl bg-[#0b3a4c] px-6 py-3 text-white shadow-xl">
            <ShoppingBag className="text-[#fa1a00]" size={24} />
            <div className="flex flex-col">
              <span className="text-[10px] font-bold uppercase tracking-widest text-white/60">
                Total Orders
              </span>
              <span className="text-2xl font-black">{orders.length}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Status Filter Tabs */}
      {emailNotice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-5 py-3.5 text-sm font-semibold ${
            emailNotice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {emailNotice.type === "success" ? (
              <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle size={18} className="shrink-0 text-amber-600" />
            )}
            <span>{emailNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setEmailNotice(null)}
            className="rounded-lg p-1 opacity-60 transition-opacity hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", label: "All", count: orders.length },
          { id: "pending", label: "Pending", count: pendingOrdersCount },
          { id: "accepted", label: "Accepted", count: acceptedOrdersCount },
          { id: "rejected", label: "Rejected", count: rejectedOrdersCount },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setStatusFilter(tab.id)}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black uppercase tracking-widest transition-all ${
              statusFilter === tab.id
                ? "bg-[#0b3a4c] text-white shadow-md"
                : "border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] ${
                statusFilter === tab.id
                  ? "bg-white/15 text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Orders Grid */}
      {filteredOrders.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center text-slate-400 shadow-sm">
          <ShoppingBag size={44} className="text-slate-200" />
          <p className="text-base font-bold text-slate-700">
            No {statusFilter} orders found
          </p>
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-6">
        {filteredOrders.map((order) => {
          const normalizedStatus = order.status?.toLowerCase() || "pending";
          const isAccepted = normalizedStatus === "accepted";
          const isRejected = normalizedStatus === "rejected";

          return (
          <div
            key={order.id}
            className="group relative overflow-hidden rounded-4xl border border-white/10 bg-[#0b3a4c] shadow-2xl transition-all hover:border-[#fa1a00]/30"
          >
            {/* Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 bg-black/20 px-8 py-4">
              <div className="flex flex-wrap items-center gap-4">
                <span className="font-mono text-xs font-bold text-white/40 uppercase tracking-widest">
                  Order ID: {order.id.slice(0, 12).toUpperCase()}
                </span>
                <div className="flex items-center gap-2 rounded-full bg-[#fa1a00]/10 px-3 py-1 text-[10px] font-black text-[#fa1a00] uppercase tracking-widest border border-[#fa1a00]/20">
                  <Clock size={12} />
                  {formatDate(order.createdAt)}
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest border ${
                    isAccepted
                      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                      : isRejected
                        ? "bg-red-500/15 text-red-400 border-red-500/30"
                        : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {isAccepted ? "Accepted" : isRejected ? "Rejected" : "Pending"}
                </span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleAccept(order)}
                  disabled={isAccepted}
                  className="flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-[10px] font-black text-white uppercase tracking-widest transition-all hover:bg-emerald-600 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Check size={14} />
                  {isAccepted ? "Accepted" : "Accept"}
                </button>
                <button
                  onClick={() => handleReject(order.id)}
                  disabled={isRejected}
                  className="flex items-center gap-2 rounded-xl bg-red-500 px-4 py-2 text-[10px] font-black text-white uppercase tracking-widest transition-all hover:bg-red-600 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X size={14} />
                  {isRejected ? "Rejected" : "Reject"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2">
              {/* Left Side: Customer Info */}
              <div className="border-r border-white/5 p-8">
                <div className="mb-6 flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fa1a00] text-white shadow-lg shadow-red-500/20">
                    <User size={20} />
                  </div>
                  <h4 className="text-sm font-black uppercase tracking-widest text-white">
                    Customer Details
                  </h4>
                </div>

                <div className="space-y-6">
                  <div className="flex items-start gap-4">
                    <div className="mt-1 text-[#CBD5E1]">
                      <User size={18} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-[#CBD5E1]">
                        Full Name
                      </p>
                      <p className="text-lg font-bold text-white leading-none mt-1">
                        {order.customerDetails?.fullName || "N/A"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="mt-1 text-[#CBD5E1]">
                      <MapPin size={18} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-[#CBD5E1]">
                        Shipping Address
                      </p>
                      <p className="text-sm font-medium text-white leading-relaxed mt-1">
                        {order.customerDetails?.address || "N/A"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-4">
                    <div className="mt-1 text-[#CBD5E1]">
                      <Mail size={18} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-[#CBD5E1]">
                        Email Address
                      </p>
                      <p className="text-sm font-medium text-white mt-1">
                        {order.customerDetails?.email || "N/A"}
                      </p>
                    </div>
                  </div>

                  {/* Quick Action Contact Buttons */}
                  <div className="flex gap-4 pt-4">
                    <a
                      href={`tel:${order.customerDetails?.phone}`}
                      className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white/5 border border-white/10 px-6 py-4 transition-all hover:bg-white/10 group/btn"
                    >
                      <Phone
                        size={20}
                        className="text-[#fa1a00] transition-transform group-hover/btn:scale-110"
                      />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white">
                        Call Customer
                      </span>
                    </a>
                    <a
                      href={`https://wa.me/${order.customerDetails?.phone?.replace(/\+/g, "")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#25D366]/10 border border-[#25D366]/20 px-6 py-4 transition-all hover:bg-[#25D366]/20 group/btn"
                    >
                      <MessageCircle
                        size={20}
                        className="text-[#25D366] transition-transform group-hover/btn:scale-110"
                      />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white">
                        WhatsApp
                      </span>
                    </a>
                    <a
                      href={`mailto:${order.customerDetails?.email}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#25D366]/10 border border-[#25D366]/20 px-6 py-4 transition-all hover:bg-[#25D366]/20 group/btn"
                    >
                      <Mail
                        size={20}
                        className="text-white transition-transform group-hover/btn:scale-110"
                      />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white">
                        Email Customer
                      </span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Right Side: Cart Items */}
              <div className="flex flex-col bg-black/10 p-8">
                <div className="mb-6 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#fa1a00]/10 text-[#fa1a00] border border-[#fa1a00]/20">
                      <Package size={20} />
                    </div>
                    <h4 className="text-sm font-black uppercase tracking-widest text-white">
                      Ordered Items
                    </h4>
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#CBD5E1]">
                    {order.items?.length || 0} Products
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#CBD5E1]">
                    1 PKR = {order.exchangeRateAtTimeOfPurchase || 0} {order.currencyUsed}
                  </span>
                </div>

                <div className="flex-1 space-y-4 max-h-[300px] overflow-y-auto pr-2 custom-scrollbar">
                  {order.items?.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-4 rounded-2xl border border-white/5 bg-white/5 p-4 transition-all hover:bg-white/8"
                    >
                      <div className="h-16 w-16 overflow-hidden rounded-xl bg-white/10">
                        {item.mainImage ? (
                          <img
                            src={item.mainImage}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-white/10">
                            <Package size={24} />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-sm font-black text-white uppercase tracking-tight">
                          {item.size}CM - {item.name}
                        </p>
                        <div className="flex items-center gap-3 mt-1 text-[10px] font-bold uppercase tracking-widest text-[#CBD5E1]">
                          <span className="flex items-center gap-1">
                            <Clock size={10} />
                          </span>
                          <span className="h-1 w-1 rounded-full bg-[#fa1a00]" />
                          <span>Qty: {item.quantity}</span>
                        </div>
                      </div>
                      <p className="text-sm font-black text-white">
                        {order.currencyUsed}{" "}
                        {item.totalPriceConverted?.toLocaleString() || "0"}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Summary Footer */}
                <div className="mt-8 pt-6 border-t border-white/10">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-[#CBD5E1]">
                        <CreditCard size={16} />
                      </div>
                      <div>
                        <p className="text-[9px] font-black uppercase tracking-[0.2em] text-[#CBD5E1]">
                          Payment Method
                        </p>
                        <p className="text-xs font-black text-white uppercase tracking-widest">
                          {order.paymentMethod || "COD"}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#fa1a00]">
                        Grand Total
                      </p>
                      <p className="text-3xl font-black text-white tracking-tighter">
                        {order.currencyUsed}{" "}
                        {order.totalAmountConverted?.toLocaleString() || "0"} /
                        PKR {order.totalAmountPKR?.toLocaleString() || "0"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          );
        })}
      </div>
      )}
    </div>
  );
}
