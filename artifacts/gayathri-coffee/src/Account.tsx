import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'wouter';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight, Calendar, CheckCircle2, ChevronDown, ChevronRight, Coffee, Download, ExternalLink, Headset, Home, LayoutGrid,
  LogOut, MapPin, MessageCircle, Package, PackageCheck, Pencil, Plus, RefreshCw, RotateCcw, Search, ShieldCheck, ShoppingBag,
  Star, Store, Trash2, Truck, UserRound, XCircle,
} from 'lucide-react';
import logoPath from '@assets/Gayathri_Coffee_Logo_1789394897707.png';
import { CITIES_BY_STATE, INDIAN_STATES } from './indian-cities';

// "My account": customers sign in with the mobile number they ordered with and a code sent on WhatsApp,
// then see a dashboard, every order with filters, and a tracking page per order. No password to remember.

const CARE_WHATSAPP = '8050033791';

type Me = { phone: string; name: string | null; email: string | null; memberSince: string; lastLoginAt: string | null };
export type SavedAddress = { id: string; label: string; name: string; phone: string; address: string; city: string; state: string; pincode: string; isDefault: boolean };
type AccountOrder = {
  id: string;
  orderNumber: string;
  hasInvoice: boolean;
  createdAt: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  subtotal: number;
  total: number;
  shippingFee: number;
  packagingFee: number;
  deliveryVia: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shipTo: { name: string; phone: string };
  address: string | null;
  city: string | null;
  milestones: { confirmedAt?: string; shippedAt?: string; deliveredAt?: string; cancelledAt?: string };
  items: { name: string; quantity: number; price: number; weightGrams: number | null; image: string | null }[];
};

type View = { page: 'dashboard' } | { page: 'orders' } | { page: 'addresses' } | { page: 'profile' } | { page: 'order'; orderNumber: string };

async function api<T>(path: string, body?: unknown, method?: 'PUT' | 'DELETE'): Promise<T> {
  const res = await fetch(`/api/account${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error ?? 'Something went wrong. Please try again.'), { status: res.status });
  return data as T;
}

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const IST = { timeZone: 'Asia/Kolkata' } as const;
const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', ...IST });
const dateTime = (iso: string) => `${longDate(iso)}, ${new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, ...IST }).toUpperCase()}`;
const weightLabel = (grams: number) => (grams >= 1000 ? `${+(grams / 1000).toFixed(2)}kg` : `${grams}g`);
const unitCount = (order: AccountOrder) => order.items.reduce((sum, item) => sum + item.quantity, 0);
const isPickup = (order: AccountOrder) => order.deliveryVia === 'Store pickup';
const paymentLabel = (method: string) => (/razorpay|online/i.test(method) ? 'online (Razorpay)' : method);

// ---------- Where an order is ----------

type Group = 'processing' | 'shipped' | 'delivered' | 'cancelled';
const groupOf = (order: AccountOrder): Group =>
  order.status === 'cancelled' ? 'cancelled' : order.status === 'delivered' ? 'delivered' : order.status === 'shipped' ? 'shipped' : 'processing';
const isActive = (order: AccountOrder) => groupOf(order) === 'processing' || groupOf(order) === 'shipped';
const awaitingPayment = (order: AccountOrder) => order.status === 'pending' && order.paymentStatus !== 'paid' && /razorpay|online/i.test(order.paymentMethod);

// Index of the step the order has reached (0 placed, 1 packing, 2 shipped / ready, 3 delivered / collected).
const stepIndex = (order: AccountOrder) => ({ pending: 0, confirmed: 1, shipped: 2, delivered: 3 })[order.status as 'pending'] ?? 0;

function badge(order: AccountOrder): { label: string; className: string; Icon: typeof Package } {
  const g = groupOf(order);
  if (g === 'cancelled') return { label: 'Cancelled', className: 'bg-[#b83a36]/10 text-[#b83a36]', Icon: XCircle };
  if (g === 'delivered') return { label: isPickup(order) ? 'Collected' : 'Delivered', className: 'bg-[#3f8f5f]/15 text-[#2f6b46]', Icon: CheckCircle2 };
  if (g === 'shipped') return { label: isPickup(order) ? 'Ready for pickup' : 'Shipped', className: 'bg-[#67232d]/10 text-[#67232d]', Icon: Truck };
  if (awaitingPayment(order)) return { label: 'Awaiting payment', className: 'bg-[#c9a15a]/25 text-[#7a4f22]', Icon: Package };
  return { label: 'Processing', className: 'bg-[#c9a15a]/25 text-[#7a4f22]', Icon: Package };
}

// One line under the items that says, in plain words, what's happening now.
function statusLine(order: AccountOrder): { text: string; className: string; Icon: typeof Package } {
  const g = groupOf(order);
  if (g === 'cancelled') return { text: order.paymentStatus === 'refunded' ? `Cancelled · ${rupees(order.total)} refunded` : 'This order was cancelled', className: 'text-[#9a7564]', Icon: XCircle };
  if (g === 'delivered') return { text: isPickup(order) ? 'Collected from our store' : `Delivered${order.milestones.deliveredAt ? ` on ${longDate(order.milestones.deliveredAt)}` : ''}`, className: 'text-[#2f6b46]', Icon: CheckCircle2 };
  if (g === 'shipped') {
    if (isPickup(order)) return { text: 'Packed and ready to collect at our store', className: 'text-[#67232d]', Icon: Store };
    return { text: `On the way via ${order.deliveryVia}${order.trackingNumber ? ` (AWB ${order.trackingNumber})` : ''}`, className: 'text-[#67232d]', Icon: Truck };
  }
  if (awaitingPayment(order)) return { text: 'Waiting for payment to go through', className: 'text-[#8a5a2b]', Icon: Package };
  if (order.status === 'confirmed') return { text: 'Being freshly roasted and packed', className: 'text-[#8a5a2b]', Icon: Coffee };
  return { text: 'Order received, packing starts soon', className: 'text-[#8a5a2b]', Icon: Coffee };
}

const itemsTitle = (order: AccountOrder) => {
  const names = order.items.map((item) => item.name);
  return names.length <= 2 ? names.join(' & ') : `${names[0]} & ${names.length - 1} more`;
};

// ---------- Small pieces ----------

const card = 'rounded-[1.25rem] border border-[#ecdfcd] bg-white shadow-[0_1px_2px_rgba(103,35,45,.04)]';
const btnPrimary = 'inline-flex items-center justify-center gap-1.5 rounded-full bg-[#67232d] px-5 py-2.5 text-sm font-semibold text-[#f9e7c5] transition-colors hover:bg-[#7d2c38] disabled:opacity-60';
const btnSoft = 'inline-flex items-center justify-center gap-1.5 rounded-full bg-[#f4ebdf] px-5 py-2.5 text-sm font-semibold text-[#67232d] transition-colors hover:bg-[#ecdfcd]';

function Thumb({ order, size = 'md' }: { order: AccountOrder; size?: 'md' | 'sm' }) {
  const first = order.items.find((item) => item.image) ?? order.items[0];
  const units = unitCount(order);
  const box = size === 'md' ? 'size-[88px] sm:size-[104px]' : 'size-16';
  return (
    <div className={`relative shrink-0 overflow-hidden rounded-2xl bg-[#f6ede1] ${box}`}>
      {first?.image ? <img src={first.image} alt="" loading="lazy" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-[#c9a15a]"><Coffee size={size === 'md' ? 30 : 22} /></div>}
      <span className="absolute right-1.5 bottom-1.5 rounded-md bg-[#2b1a17]/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">{units}x</span>
    </div>
  );
}

function Badge({ order, small }: { order: AccountOrder; small?: boolean }) {
  const b = badge(order);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-bold uppercase tracking-[.08em] ${small ? 'px-3 py-1 text-[10px]' : 'px-3.5 py-1.5 text-[11px]'} ${b.className}`}>
      <b.Icon size={small ? 11 : 12} /> {b.label}
    </span>
  );
}

function EmptyOrders({ text }: { text: string }) {
  return (
    <div className={`${card} p-10 text-center text-sm text-[#9a7564]`}>
      <Package size={26} className="mx-auto mb-3 text-[#c9a15a]" />
      {text}
    </div>
  );
}

// ---------- Sign in ----------

function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'phone' | 'code'>('phone');
  const requestCode = useMutation({ mutationFn: () => api<{ sent: boolean }>('/request-code', { phone }), onSuccess: () => setStage('code') });
  const verify = useMutation({ mutationFn: () => api<Me>('/verify-code', { phone, code }), onSuccess: onSignedIn });
  const field = 'mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-[#67232d] outline-none placeholder:text-[#c3ab93]';
  const button = 'w-full rounded-full bg-[#67232d] px-5 py-3 text-sm font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60';

  return (
    <div className="mx-auto w-full max-w-[400px] rounded-[1.5rem] border border-[#decdb9] bg-white p-7 sm:p-8">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-[#25d366]/15 text-[#128c4a]"><MessageCircle size={22} /></div>
      <h1 className="serif mt-4 text-center text-2xl text-[#67232d]">My account</h1>
      <p className="mt-2 text-center text-sm text-[#775e53]">
        {stage === 'phone' ? 'Enter the mobile number you ordered with. We\'ll send a sign-in code on WhatsApp.' : `We've sent a 6-digit code on WhatsApp to ${phone}.`}
      </p>

      {stage === 'phone' ? (
        <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); requestCode.mutate(); }}>
          <label className="block">
            <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Mobile number</span>
            <input type="tel" inputMode="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile number" className={`${field} text-base`} data-testid="input-account-phone" />
          </label>
          {requestCode.isError ? <p className="text-xs text-[#b83a36]" data-testid="text-account-error">{requestCode.error.message}</p> : null}
          <button type="submit" disabled={requestCode.isPending} className={button} data-testid="button-account-send-code">{requestCode.isPending ? 'Sending…' : 'Send code on WhatsApp'}</button>
        </form>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); verify.mutate(); }}>
          <label className="block">
            <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">6-digit code</span>
            <input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className={`${field} text-center text-lg tracking-[.4em]`} data-testid="input-account-code" />
          </label>
          {verify.isError ? <p className="text-xs text-[#b83a36]" data-testid="text-account-error">{verify.error.message}</p> : null}
          <button type="submit" disabled={verify.isPending || code.length !== 6} className={button} data-testid="button-account-verify">{verify.isPending ? 'Checking…' : 'Sign in'}</button>
          <button type="button" onClick={() => { setStage('phone'); setCode(''); verify.reset(); }} className="w-full text-center text-xs font-semibold uppercase tracking-[.1em] text-[#9a7564]">Change number / resend code</button>
        </form>
      )}
    </div>
  );
}

// ---------- Sidebar ----------

function Sidebar({ me, view, go, onSignOut }: { me: Me; view: View; go: (v: View) => void; onSignOut: () => void }) {
  const initials = (me.name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'GC';
  const items: { label: string; Icon: typeof Package; active: boolean; onClick: () => void; testId: string }[] = [
    { label: 'Dashboard', Icon: LayoutGrid, active: view.page === 'dashboard', onClick: () => go({ page: 'dashboard' }), testId: 'nav-account-dashboard' },
    { label: 'My Orders', Icon: ShoppingBag, active: view.page === 'orders' || view.page === 'order', onClick: () => go({ page: 'orders' }), testId: 'nav-account-orders' },
    { label: 'Saved Addresses', Icon: MapPin, active: view.page === 'addresses', onClick: () => go({ page: 'addresses' }), testId: 'nav-account-addresses' },
    { label: 'My Profile', Icon: UserRound, active: view.page === 'profile', onClick: () => go({ page: 'profile' }), testId: 'nav-account-profile' },
  ];
  const navButton = (active: boolean) =>
    `flex items-center gap-3 rounded-full px-5 py-3 text-[15px] transition-colors ${active ? 'bg-[#67232d] font-semibold text-[#f9e7c5]' : 'text-[#4a3530] hover:bg-[#f4ebdf]'}`;

  return (
    <aside className={`${card} p-5 lg:sticky lg:top-24 lg:p-6`}>
      <div className="flex items-center gap-3.5">
        <div className="grid size-14 shrink-0 place-items-center rounded-full border-2 border-[#c9a15a]/50 bg-[#f6ede1] font-semibold text-[#67232d]">{initials}</div>
        <div className="min-w-0">
          <p className="truncate font-semibold text-[#2b1a17]">{me.name ?? 'Coffee lover'}</p>
          <p className="truncate text-sm text-[#9a7564]">+91 {me.phone}</p>
        </div>
      </div>
      <nav className="mt-6 flex gap-2 overflow-x-auto lg:flex-col lg:gap-1" aria-label="Account">
        {items.map(({ label, Icon, active, onClick, testId }) => (
          <button key={label} type="button" onClick={onClick} className={`${navButton(active)} shrink-0`} data-testid={testId}><Icon size={19} /> {label}</button>
        ))}
        <a href={`https://wa.me/91${CARE_WHATSAPP}`} target="_blank" rel="noreferrer" className={`${navButton(false)} shrink-0`}><Headset size={19} /> Help</a>
        <button type="button" onClick={onSignOut} className="flex shrink-0 items-center gap-3 rounded-full px-5 py-3 text-[15px] text-[#b83a36] hover:bg-[#b83a36]/5 lg:mt-8" data-testid="button-account-signout"><LogOut size={19} /> Logout</button>
      </nav>
    </aside>
  );
}

// ---------- Dashboard ----------

function StatCard({ value, label, Icon, tone }: { value: ReactNode; label: string; Icon: typeof Package; tone: 'green' | 'red' | 'gold' }) {
  const tones = {
    green: 'bg-[#eef5ec] text-[#2f6b46]',
    red: 'bg-[#fbeeee] text-[#b83a36]',
    gold: 'bg-[#fbf3e3] text-[#8a5a2b]',
  }[tone];
  return (
    <div className={`relative overflow-hidden rounded-[1.25rem] p-5 sm:p-6 ${tones}`}>
      <p className="serif text-4xl leading-none">{value}</p>
      <p className="mt-2 text-sm font-semibold text-[#4a3530]">{label}</p>
      <span className="absolute top-1/2 right-5 grid size-14 -translate-y-1/2 place-items-center rounded-full bg-white/80 shadow-sm"><Icon size={24} /></span>
    </div>
  );
}

function RecentOrder({ order, go }: { order: AccountOrder; go: (v: View) => void }) {
  const active = isActive(order);
  const steps = journey(order).length;
  return (
    <article className={`${card} overflow-hidden`} data-testid={`card-recent-order-${order.orderNumber}`}>
      <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
        <Thumb order={order} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[#2b1a17]">Order #{order.orderNumber}</p>
          <p className="mt-0.5 text-sm text-[#9a7564]">Placed on {longDate(order.createdAt)}</p>
          <p className="mt-1 truncate text-sm text-[#4a3530]">{itemsTitle(order)}</p>
        </div>
        <div className="flex w-full flex-wrap items-center justify-end gap-3 sm:w-auto">
          <p className="text-sm text-[#9a7564]">Total: <span className="serif text-xl text-[#2b1a17]">{rupees(order.total)}</span></p>
          <Badge order={order} small />
          {active ? (
            <button type="button" onClick={() => go({ page: 'order', orderNumber: order.orderNumber })} className={btnPrimary}>Track Order <ArrowRight size={15} /></button>
          ) : (
            <button type="button" onClick={() => go({ page: 'order', orderNumber: order.orderNumber })} className={btnSoft}>View Details</button>
          )}
        </div>
      </div>
      {active ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f1e7da] bg-[#fbf7f1] px-5 py-3 text-sm text-[#4a3530]">
          <span className="flex items-center gap-2"><Truck size={16} className="text-[#8a5a2b]" /> {statusLine(order).text}</span>
          {order.status !== 'cancelled' ? <span className="text-xs font-bold text-[#67232d]">{stepIndex(order) + 1}/{steps} Steps Completed</span> : null}
        </div>
      ) : null}
    </article>
  );
}

function Dashboard({ me, orders, addresses, go }: { me: Me; orders: AccountOrder[]; addresses: SavedAddress[] | undefined; go: (v: View) => void }) {
  const live = orders.filter((o) => o.status !== 'cancelled');
  const spent = live.filter((o) => o.paymentStatus === 'paid' || o.status === 'delivered').reduce((s, o) => s + o.total, 0);
  const active = orders.filter(isActive);
  const past = orders.filter((o) => !isActive(o));
  const activeCount = active.length;
  const firstName = me.name?.split(' ')[0];
  const defaultAddress = addresses?.find((a) => a.isDefault) ?? addresses?.[0];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="serif text-3xl text-[#2b1a17] sm:text-4xl">Welcome back{firstName ? `, ${firstName}` : ''}! <span aria-hidden>☕</span></h1>
          <p className="mt-2 text-[#775e53]">Track your orders and download invoices, all in one place.</p>
        </div>
        {activeCount > 0 ? <span className="inline-flex items-center gap-2 rounded-full bg-[#eef5ec] px-4 py-2 text-sm font-semibold text-[#2f6b46]"><span className="size-2 rounded-full bg-[#2f6b46]" /> {activeCount} Active {activeCount === 1 ? 'Order' : 'Orders'}</span> : null}
      </div>

      <div className="mt-7 grid gap-4 sm:grid-cols-3">
        <button type="button" onClick={() => go({ page: 'orders' })} className="text-left"><StatCard value={orders.length} label="Total Orders" Icon={Package} tone="green" /></button>
        <button type="button" onClick={() => go({ page: 'addresses' })} className="text-left"><StatCard value={addresses?.length ?? '–'} label="Saved Addresses" Icon={MapPin} tone="red" /></button>
        <StatCard value={<span className="text-3xl">{rupees(spent)}</span>} label="Total Spent" Icon={Coffee} tone="gold" />
      </div>

      {active.length > 0 ? (
        <>
          <div className="mt-10 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2.5 text-xl font-semibold text-[#2b1a17]">Active Orders <span className="size-2 rounded-full bg-[#2f6b46]" /></h2>
          </div>
          <div className="mt-4 space-y-4">{active.map((o) => <RecentOrder key={o.id} order={o} go={go} />)}</div>
        </>
      ) : null}

      <div className="mt-10 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-[#2b1a17]">Past Orders</h2>
        {orders.length > 0 ? <button type="button" onClick={() => go({ page: 'orders' })} className="flex items-center gap-1.5 font-semibold text-[#67232d] hover:text-[#b83a36]" data-testid="button-view-all-orders">View All <ArrowRight size={16} /></button> : null}
      </div>
      <div className="mt-4 space-y-4">
        {past.length === 0
          ? <EmptyOrders text={orders.length === 0 ? 'No orders with this number yet.' : 'Your completed orders will show here once they are delivered.'} />
          : past.slice(0, 5).map((o) => <RecentOrder key={o.id} order={o} go={go} />)}
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <section className={`${card} p-5 sm:p-6`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-[#2b1a17]"><MapPin size={18} className="text-[#67232d]" /> Default Address</h2>
            <button type="button" onClick={() => go({ page: 'addresses' })} className="text-sm font-semibold text-[#67232d] hover:text-[#b83a36]">Manage</button>
          </div>
          {defaultAddress ? (
            <div className="mt-3 text-sm leading-relaxed text-[#4a3530]">
              <p className="font-semibold text-[#2b1a17]">{defaultAddress.name} <span className="ml-1 rounded-full bg-[#f4ebdf] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#67232d]">{defaultAddress.label}</span></p>
              <p>{defaultAddress.address}</p>
              <p>{defaultAddress.city}, {defaultAddress.state} - {defaultAddress.pincode}</p>
            </div>
          ) : <p className="mt-3 text-sm text-[#9a7564]">{addresses ? 'No saved address yet.' : 'Loading…'}</p>}
        </section>
        <section className={`${card} p-5 sm:p-6`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-[#2b1a17]"><UserRound size={18} className="text-[#67232d]" /> My Profile</h2>
            <button type="button" onClick={() => go({ page: 'profile' })} className="text-sm font-semibold text-[#67232d] hover:text-[#b83a36]">Edit</button>
          </div>
          <div className="mt-3 space-y-1 text-sm text-[#4a3530]">
            <p className="font-semibold text-[#2b1a17]">{me.name ?? 'Add your name'}</p>
            <p>+91 {me.phone} <span className="ml-1 inline-flex items-center gap-1 text-xs font-semibold text-[#2f6b46]"><ShieldCheck size={13} /> Verified</span></p>
            <p className={me.email ? '' : 'text-[#9a7564]'}>{me.email ?? 'No email added'}</p>
          </div>
        </section>
      </div>

      <section className="mt-10 flex flex-wrap items-center justify-between gap-6 rounded-[1.5rem] bg-[#67232d] p-7 text-[#f9e7c5] sm:p-9">
        <div className="max-w-[560px]">
          <span className="rounded-full bg-[#c9a15a] px-3 py-1 text-[11px] font-bold uppercase tracking-[.12em] text-[#2b1a17]">Running low?</span>
          <h3 className="serif mt-4 text-2xl sm:text-3xl">Freshly roasted, ground the way you like it</h3>
          <p className="mt-2 text-[#f9e7c5]/80">Restock your filter coffee before the last spoon runs out, or build a blend of your own.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <a href="/#shop" className="rounded-full bg-[#f9e7c5] px-6 py-3 font-semibold text-[#67232d] hover:bg-white">Shop Coffee</a>
          <a href="/custom-roast" className="rounded-full border border-[#f9e7c5]/40 px-6 py-3 font-semibold text-[#f9e7c5] hover:bg-white/10">Custom Roast</a>
        </div>
      </section>
    </>
  );
}

// ---------- Orders list ----------

const RANGES = [
  { value: 'all', label: 'All time', days: Infinity },
  { value: '30', label: 'Last 30 days', days: 30 },
  { value: '180', label: 'Last 6 months', days: 180 },
  { value: '365', label: 'Last 12 months', days: 365 },
] as const;

function OrderRow({ order, go }: { order: AccountOrder; go: (v: View) => void }) {
  const line = statusLine(order);
  const g = groupOf(order);
  const open = () => go({ page: 'order', orderNumber: order.orderNumber });
  const units = unitCount(order);
  return (
    <article className={`${card} overflow-hidden`} data-testid={`card-account-order-${order.orderNumber}`}>
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-[#fbf7f1] px-5 py-3.5">
        <p className="font-semibold text-[#2b1a17]">Order #{order.orderNumber}</p>
        <p className="flex items-center gap-1.5 text-sm text-[#775e53]"><Calendar size={14} /> Placed on {longDate(order.createdAt)}</p>
        <p className="text-sm text-[#775e53]">Total: <span className={`font-bold ${g === 'cancelled' ? 'text-[#9a7564] line-through' : 'text-[#67232d]'}`}>{rupees(order.total)}</span></p>
        <div className="ml-auto flex items-center gap-3">
          {g === 'shipped' && !isPickup(order) && order.milestones.shippedAt ? <span className="hidden text-sm text-[#775e53] md:inline">Shipped on <b className="text-[#2b1a17]">{longDate(order.milestones.shippedAt)}</b></span> : null}
          {g === 'delivered' && order.milestones.deliveredAt ? <span className="hidden text-sm text-[#775e53] md:inline">Delivered on {longDate(order.milestones.deliveredAt)}</span> : null}
          <Badge order={order} small />
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-4 p-5">
        <Thumb order={order} />
        <div className="min-w-0 flex-1 basis-[220px]">
          <p className="text-[17px] font-semibold text-[#2b1a17]">{itemsTitle(order)}</p>
          <p className="mt-1 text-sm text-[#775e53]">{units} {units === 1 ? 'item' : 'items'} · {isPickup(order) ? 'Store pickup' : order.city ? `Delivering to ${order.city}` : order.deliveryVia}</p>
          <p className={`mt-2 flex items-center gap-2 text-sm font-medium ${line.className}`}><line.Icon size={15} className="shrink-0" /> {line.text}</p>
        </div>
        <div className="flex w-full flex-wrap justify-end gap-2.5 sm:w-auto">
          {g === 'processing' || g === 'shipped' ? (
            <button type="button" onClick={open} className={btnPrimary} data-testid={`button-track-${order.orderNumber}`}>Track Order <ArrowRight size={15} /></button>
          ) : (
            <a href="/#shop" className={btnPrimary}><RotateCcw size={15} /> {g === 'cancelled' ? 'Reorder' : 'Buy Again'}</a>
          )}
          <button type="button" onClick={open} className={btnSoft} data-testid={`button-details-${order.orderNumber}`}>View Details</button>
          {order.hasInvoice && g !== 'cancelled' ? (
            <a href={`/api/account/orders/${order.id}/invoice`} title="Download invoice" aria-label="Download invoice" className="grid size-11 place-items-center rounded-full bg-[#f4ebdf] text-[#67232d] hover:bg-[#ecdfcd]" data-testid={`link-invoice-${order.orderNumber}`}><Download size={17} /></a>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function OrdersList({ orders, go }: { orders: AccountOrder[]; go: (v: View) => void }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<'all' | Group>('all');
  const [range, setRange] = useState<(typeof RANGES)[number]['value']>('all');
  const activeCount = orders.filter(isActive).length;

  const inRange = useMemo(() => {
    const days = RANGES.find((r) => r.value === range)?.days ?? Infinity;
    const since = Date.now() - days * 86_400_000;
    return orders.filter((o) => days === Infinity || new Date(o.createdAt).getTime() >= since);
  }, [orders, range]);
  const counts = useMemo(() => {
    const c: Record<'all' | Group, number> = { all: inRange.length, processing: 0, shipped: 0, delivered: 0, cancelled: 0 };
    for (const o of inRange) c[groupOf(o)] += 1;
    return c;
  }, [inRange]);
  const shown = inRange.filter((o) => {
    if (group !== 'all' && groupOf(o) !== group) return false;
    const q = query.trim().toLowerCase().replace(/^#/, '');
    return !q || o.orderNumber.toLowerCase().includes(q) || o.items.some((i) => i.name.toLowerCase().includes(q));
  });

  const tabs: { key: 'all' | Group; label: string }[] = [
    { key: 'all', label: 'All Orders' }, { key: 'processing', label: 'Processing' }, { key: 'shipped', label: 'Shipped' }, { key: 'delivered', label: 'Delivered' }, { key: 'cancelled', label: 'Cancelled' },
  ];
  const control = 'h-12 rounded-xl bg-[#f6f0e8] px-4 text-sm text-[#4a3530] outline-none focus:ring-2 focus:ring-[#c9a15a]/50';

  return (
    <>
      <p className="flex items-center gap-2 font-semibold text-[#67232d]"><Package size={17} /> Order History</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="serif text-3xl text-[#2b1a17] sm:text-4xl">My Orders</h1>
          <p className="mt-2 text-[#775e53]">Track, reorder and download invoices for all your coffee orders.</p>
        </div>
        {activeCount > 0 ? <span className="inline-flex items-center gap-2 rounded-full bg-[#eef5ec] px-4 py-2 text-sm font-semibold text-[#2f6b46]"><span className="size-2 rounded-full bg-[#2f6b46]" /> {activeCount} Active {activeCount === 1 ? 'Order' : 'Orders'}</span> : null}
      </div>

      <div className={`${card} mt-6 p-4 sm:p-5`}>
        <div className="grid gap-3 md:grid-cols-[1fr_220px_220px]">
          <label className="relative">
            <Search size={17} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[#9a7564]" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by order number or coffee name…" className={`${control} w-full pl-11`} data-testid="input-orders-search" />
          </label>
          <label className="relative">
            <select value={group} onChange={(e) => setGroup(e.target.value as typeof group)} className={`${control} w-full appearance-none pr-10`} aria-label="Status">
              <option value="all">All Statuses</option>
              {tabs.slice(1).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <ChevronDown size={16} className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[#9a7564]" />
          </label>
          <label className="relative">
            <select value={range} onChange={(e) => setRange(e.target.value as typeof range)} className={`${control} w-full appearance-none pr-10`} aria-label="Date range">
              {RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
            <Calendar size={16} className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[#9a7564]" />
          </label>
        </div>
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {tabs.map((t) => (
            <button key={t.key} type="button" onClick={() => setGroup(t.key)} className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${group === t.key ? 'bg-[#67232d] text-[#f9e7c5]' : 'bg-[#f4ebdf] text-[#4a3530] hover:bg-[#ecdfcd]'}`} data-testid={`tab-orders-${t.key}`}>
              {t.label}
              <span className={`grid min-w-6 place-items-center rounded-full px-1.5 text-xs ${group === t.key ? 'bg-white/20' : 'bg-white'}`}>{counts[t.key]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 space-y-5">
        {shown.length === 0 ? <EmptyOrders text={orders.length === 0 ? 'No orders with this number yet.' : 'No orders match these filters.'} /> : shown.map((o) => <OrderRow key={o.id} order={o} go={go} />)}
      </div>

      <HelpBanner />
    </>
  );
}

function HelpBanner({ order }: { order?: AccountOrder }) {
  const text = order ? `Hi Gayathri Coffee, I need help with order #${order.orderNumber}.` : 'Hi Gayathri Coffee, I need help with my order.';
  return (
    <section className="mt-8 flex flex-wrap items-center gap-4 rounded-[1.25rem] bg-[#eef5ec] p-5 sm:p-6">
      <span className="grid size-14 shrink-0 place-items-center rounded-full bg-white text-[#2f6b46]"><Headset size={24} /></span>
      <div className="min-w-0 flex-1 basis-[240px]">
        <p className="text-lg font-semibold text-[#2b1a17]">Have an issue with your order?</p>
        <p className="text-sm text-[#4a3530]">Message us on WhatsApp and our team will help with deliveries, returns and anything else.</p>
      </div>
      <a href={`https://wa.me/91${CARE_WHATSAPP}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-white px-5 py-3 font-semibold text-[#2f6b46] shadow-sm hover:bg-[#f9fcf8]">Contact Support <ChevronRight size={16} /></a>
    </section>
  );
}

// ---------- Order tracking ----------

type Step = { title: string; text: string; at?: string; expected?: string; Icon: typeof Package };

function journey(order: AccountOrder): Step[] {
  const m = order.milestones;
  const paid = order.paymentStatus === 'paid';
  const placed: Step = { title: 'Order Placed', text: paid ? `Payment received ${paymentLabel(order.paymentMethod)}. Your order is in the queue.` : 'We\'ve received your order.', at: order.createdAt, Icon: ShoppingBag };
  const packing: Step = { title: 'Roasting & Packing', text: 'Your coffee is being freshly roasted, ground and sealed.', at: m.confirmedAt, Icon: Coffee };
  if (isPickup(order)) {
    return [
      placed,
      packing,
      { title: 'Ready for Pickup', text: 'Packed and waiting for you at our store.', at: m.shippedAt, Icon: Store },
      { title: 'Collected', text: 'Picked up from our store. Enjoy your coffee!', at: m.deliveredAt, Icon: Home },
    ];
  }
  return [
    placed,
    packing,
    { title: 'Shipped', text: `Handed over to ${order.deliveryVia}${order.trackingNumber ? ` · AWB ${order.trackingNumber}` : ''}.`, at: m.shippedAt, Icon: Truck },
    { title: 'Delivered', text: 'Handed over at your doorstep.', at: m.deliveredAt, Icon: Home },
  ];
}

function Journey({ order }: { order: AccountOrder }) {
  const cancelled = order.status === 'cancelled';
  const reached = cancelled ? 0 : stepIndex(order);
  const steps = journey(order);
  const shownSteps: Step[] = cancelled
    ? [steps[0], { title: 'Order Cancelled', text: order.paymentStatus === 'refunded' ? `Refund of ${rupees(order.total)} sent to your original payment method.` : 'This order was cancelled. Message us if you have any questions.', at: order.milestones.cancelledAt, Icon: XCircle }]
    : steps;

  return (
    <ol className="mt-2">
      {shownSteps.map((step, i) => {
        const done = cancelled ? true : i < reached || (i === reached && reached === steps.length - 1);
        const current = !cancelled && i === reached && reached < steps.length - 1;
        const isCancelStep = cancelled && i === 1;
        const last = i === shownSteps.length - 1;
        return (
          <li key={step.title} className="relative flex gap-4 pb-7 last:pb-0">
            {!last ? <span className={`absolute top-11 bottom-0 left-[21px] w-0.5 ${i < reached || cancelled ? 'bg-[#67232d]' : 'border-l-2 border-dashed border-[#e2d5c1]'}`} aria-hidden /> : null}
            <span className={`relative z-10 grid size-11 shrink-0 place-items-center rounded-full ${isCancelStep ? 'bg-[#b83a36] text-white' : done ? 'bg-[#67232d] text-[#f9e7c5]' : current ? 'bg-[#c9a15a] text-[#2b1a17] ring-[6px] ring-[#c9a15a]/20' : 'bg-[#f4ebdf] text-[#b9a08c]'}`}>
              {isCancelStep ? <XCircle size={20} /> : done ? <CheckCircle2 size={20} /> : <step.Icon size={19} />}
            </span>
            <div className={`min-w-0 flex-1 ${current ? 'rounded-2xl bg-[#fbf7f1] p-4 sm:p-5' : 'pt-2'}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className={`flex items-center gap-2 font-semibold ${current ? 'text-lg text-[#67232d]' : done ? 'text-[#2b1a17]' : 'text-[#9a8478]'}`}>
                  {step.title}
                  {current ? <span className="rounded-md bg-[#c9a15a]/30 px-2 py-0.5 text-[10px] font-bold tracking-[.1em] text-[#7a4f22]">CURRENT</span> : null}
                </p>
                {step.at && (done || current) ? <p className={`text-sm ${current ? 'font-semibold text-[#67232d]' : 'text-[#9a7564]'}`}>{dateTime(step.at)}</p> : !done && !current ? <p className="text-sm text-[#b9a08c]">Upcoming</p> : null}
              </div>
              <p className={`mt-1 text-sm leading-relaxed ${done || current ? 'text-[#4a3530]' : 'text-[#a8968b]'}`}>{step.text}</p>
              {current && order.status === 'shipped' && order.trackingUrl ? (
                <a href={order.trackingUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#67232d] hover:text-[#b83a36]">Live courier tracking <ExternalLink size={13} /></a>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function OrderDetail({ order, go, onRefresh, refreshing }: { order: AccountOrder; go: (v: View) => void; onRefresh: () => void; refreshing: boolean }) {
  const steps = journey(order);
  const cancelled = order.status === 'cancelled';
  const stage = cancelled ? 'Cancelled' : steps[stepIndex(order)]?.title ?? 'Processing';
  const units = unitCount(order);
  const pickup = isPickup(order);

  return (
    <>
      <nav className="flex flex-wrap items-center gap-1 text-sm text-[#9a7564]" aria-label="Breadcrumb">
        <button type="button" onClick={() => go({ page: 'dashboard' })} className="hover:text-[#67232d]">My Account</button>
        <ChevronRight size={14} />
        <button type="button" onClick={() => go({ page: 'orders' })} className="hover:text-[#67232d]">My Orders</button>
        <ChevronRight size={14} />
        <span className="font-semibold text-[#2b1a17]">Order #{order.orderNumber}</span>
      </nav>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="serif text-3xl text-[#2b1a17] sm:text-4xl">{cancelled ? 'Order Details' : 'Track Your Order'}</h1>
          <p className="mt-1.5 text-[#775e53]">Live updates for order #{order.orderNumber}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {order.hasInvoice ? <a href={`/api/account/orders/${order.id}/invoice`} className={btnSoft} data-testid="link-detail-invoice"><Download size={16} /> Invoice</a> : null}
          <button type="button" onClick={onRefresh} disabled={refreshing} className={btnPrimary} data-testid="button-refresh-status"><RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} /> Refresh Status</button>
        </div>
      </div>

      <div className={`${card} mt-6 grid gap-5 p-5 sm:grid-cols-2 sm:p-6 xl:grid-cols-[1fr_1fr_1fr_1.15fr]`}>
        <div>
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.12em] text-[#9a7564]">Order {isActive(order) ? <span className="flex items-center gap-1 rounded-full bg-[#c9a15a]/25 px-2 py-0.5 normal-case tracking-normal text-[#7a4f22]"><span className="size-1.5 rounded-full bg-[#7a4f22]" /> Live</span> : null}</p>
          <p className="mt-1.5 text-xl font-bold text-[#67232d]">#{order.orderNumber}</p>
          <p className="mt-1 text-sm text-[#775e53]">Placed {dateTime(order.createdAt)}</p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#9a7564]">{pickup ? 'Collect from' : 'Delivery'}</p>
          <p className="mt-1.5 text-lg font-semibold text-[#2b1a17]">{pickup ? 'Our store' : order.city ?? '—'}</p>
          <p className="mt-1 text-sm text-[#775e53]">{units} {units === 1 ? 'item' : 'items'} · {rupees(order.total)}</p>
        </div>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#9a7564]">{pickup ? 'Delivery mode' : 'Courier partner'}</p>
          <p className="mt-1.5 flex items-center gap-2 text-lg font-semibold text-[#2b1a17]">{pickup ? <Store size={18} className="text-[#67232d]" /> : <Truck size={18} className="text-[#67232d]" />} {order.deliveryVia}</p>
          {order.trackingNumber ? <p className="mono mt-1 text-sm text-[#775e53]">AWB: {order.trackingNumber}</p> : <p className="mt-1 text-sm text-[#9a7564]">{pickup ? 'No shipping needed' : 'Tracking ID once shipped'}</p>}
        </div>
        <div className={`flex items-center gap-3.5 rounded-2xl p-4 ${cancelled ? 'bg-[#b83a36]/8' : 'bg-[#fbf7f1]'}`}>
          <span className={`grid size-12 shrink-0 place-items-center rounded-full ${cancelled ? 'bg-[#b83a36]/15 text-[#b83a36]' : 'bg-[#c9a15a]/30 text-[#7a4f22]'}`}>{cancelled ? <XCircle size={22} /> : <PackageCheck size={22} />}</span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#8a5a2b]">Current stage</p>
            <p className="font-semibold text-[#2b1a17]">{awaitingPayment(order) ? 'Awaiting payment' : stage}</p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1.5fr_1fr]">
        <section className={`${card} p-5 sm:p-7`}>
          <div className="flex items-center justify-between gap-3 border-b border-[#f1e7da] pb-4">
            <h2 className="flex items-center gap-2.5 text-xl font-semibold text-[#2b1a17]"><Truck size={20} className="text-[#67232d]" /> Order Journey</h2>
            {!cancelled ? <span className="rounded-full bg-[#eef5ec] px-3 py-1 text-xs font-bold text-[#2f6b46]">Step {stepIndex(order) + 1} of {steps.length}</span> : null}
          </div>
          <div className="pt-6"><Journey order={order} /></div>
        </section>

        <div className="space-y-6">
          <section className={`${card} p-5 sm:p-6`}>
            <div className="flex items-center justify-between gap-3 border-b border-[#f1e7da] pb-4">
              <h2 className="flex items-center gap-2.5 text-lg font-semibold text-[#2b1a17]"><ShoppingBag size={19} className="text-[#67232d]" /> Items ({order.items.length})</h2>
              <span className="text-xs text-[#9a7564]">{units} {units === 1 ? 'Unit' : 'Units'}</span>
            </div>
            <ul className="divide-y divide-[#f1e7da]">
              {order.items.map((item, i) => (
                <li key={i} className="flex items-center gap-3.5 py-4">
                  <div className="size-16 shrink-0 overflow-hidden rounded-xl bg-[#f6ede1]">
                    {item.image ? <img src={item.image} alt="" loading="lazy" className="size-full object-cover" /> : <div className="grid size-full place-items-center text-[#c9a15a]"><Coffee size={22} /></div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug text-[#2b1a17]">{item.name}</p>
                    <p className="mt-0.5 text-sm text-[#9a7564]">{item.weightGrams ? `${weightLabel(item.weightGrams)} × ` : 'Qty '}{item.quantity}</p>
                  </div>
                  <p className="shrink-0 font-bold text-[#2b1a17]">{rupees(item.price * item.quantity)}</p>
                </li>
              ))}
            </ul>
            <dl className="space-y-2 border-t border-[#f1e7da] pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-[#775e53]">Item subtotal</dt><dd className="text-[#2b1a17]">{rupees(order.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-[#775e53]">{pickup ? 'Pickup' : 'Delivery fee'}</dt><dd className={order.shippingFee ? 'text-[#2b1a17]' : 'font-semibold text-[#2f6b46]'}>{order.shippingFee ? rupees(order.shippingFee) : 'FREE'}</dd></div>
              {order.packagingFee ? <div className="flex justify-between"><dt className="text-[#775e53]">Packaging</dt><dd className="text-[#2b1a17]">{rupees(order.packagingFee)}</dd></div> : null}
              <div className="flex justify-between border-t border-[#f1e7da] pt-3 text-lg font-bold"><dt className="text-[#2b1a17]">{order.paymentStatus === 'paid' ? 'Total Paid' : 'Total'}</dt><dd className="text-[#67232d]">{rupees(order.total)}</dd></div>
            </dl>
            <p className={`mt-3 flex items-center gap-1.5 text-xs font-semibold ${order.paymentStatus === 'paid' ? 'text-[#2f6b46]' : 'text-[#8a5a2b]'}`}>
              <CheckCircle2 size={14} /> {order.paymentStatus === 'paid' ? `Paid ${paymentLabel(order.paymentMethod)}` : order.paymentStatus === 'refunded' ? 'Refunded' : `Payment: ${order.paymentMethod} (${order.paymentStatus})`}
            </p>
          </section>

          <section className={`${card} p-5 sm:p-6`}>
            <h2 className="flex items-center gap-2.5 text-lg font-semibold text-[#2b1a17]"><MapPin size={19} className="text-[#67232d]" /> {pickup ? 'Pickup' : 'Shipping Destination'}</h2>
            <p className="mt-4 font-semibold text-[#2b1a17]">{order.shipTo.name}</p>
            <p className="mt-0.5 text-sm text-[#775e53]">+91 {order.shipTo.phone.replace(/\D/g, '').slice(-10)}</p>
            <p className="mt-3 leading-relaxed text-[#4a3530]">{pickup ? 'Collect from the Gayathri Coffee store. We\'ll message you on WhatsApp when it\'s ready.' : order.address}</p>
          </section>

          {order.trackingUrl && !cancelled ? (
            <a href={order.trackingUrl} target="_blank" rel="noreferrer" className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#67232d] px-5 py-4 text-lg font-semibold text-[#67232d] hover:bg-[#67232d] hover:text-[#f9e7c5]" data-testid="link-track-courier">
              Track on courier site <ExternalLink size={17} />
            </a>
          ) : null}
        </div>
      </div>

      <HelpBanner order={order} />
    </>
  );
}

// ---------- Saved addresses ----------

type AddressDraft = Omit<SavedAddress, 'id' | 'isDefault'> & { isDefault: boolean };
const LABELS = ['Home', 'Work', 'Other'];
const inputCls = 'mt-1.5 w-full rounded-xl border border-[#e2d5c1] bg-white px-3.5 py-2.5 text-sm text-[#2b1a17] outline-none focus:border-[#c9a15a] focus:ring-2 focus:ring-[#c9a15a]/30';
const fieldLabel = 'text-xs font-semibold text-[#775e53]';

function AddressForm({ initial, onCancel, onSave, saving, error }: { initial: AddressDraft; onCancel: () => void; onSave: (a: AddressDraft) => void; saving: boolean; error: string | null }) {
  const [a, setA] = useState<AddressDraft>(initial);
  const set = (patch: Partial<AddressDraft>) => setA((cur) => ({ ...cur, ...patch }));
  const cities = CITIES_BY_STATE[a.state] ?? [];
  return (
    <form className={`${card} p-5 sm:p-6`} onSubmit={(e) => { e.preventDefault(); onSave(a); }} data-testid="form-address">
      <div className="flex flex-wrap gap-2">
        {LABELS.map((l) => (
          <button key={l} type="button" onClick={() => set({ label: l })} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${a.label === l ? 'bg-[#67232d] text-[#f9e7c5]' : 'bg-[#f4ebdf] text-[#4a3530]'}`}>{l}</button>
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block"><span className={fieldLabel}>Full name</span><input required value={a.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} data-testid="input-address-name" /></label>
        <label className="block"><span className={fieldLabel}>Mobile number</span><input required type="tel" inputMode="tel" value={a.phone} onChange={(e) => set({ phone: e.target.value })} className={inputCls} data-testid="input-address-phone" /></label>
        <label className="block sm:col-span-2"><span className={fieldLabel}>House no., street, area, landmark</span><textarea required value={a.address} onChange={(e) => set({ address: e.target.value })} className={`${inputCls} min-h-[80px]`} data-testid="input-address-line" /></label>
        <label className="block"><span className={fieldLabel}>State</span>
          <select required value={a.state} onChange={(e) => set({ state: e.target.value })} className={inputCls} data-testid="select-address-state">
            <option value="">Choose state</option>
            {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            {a.state && !INDIAN_STATES.includes(a.state as (typeof INDIAN_STATES)[number]) ? <option value={a.state}>{a.state}</option> : null}
          </select>
        </label>
        <label className="block"><span className={fieldLabel}>City</span>
          <input required list="address-cities" value={a.city} onChange={(e) => set({ city: e.target.value })} className={inputCls} data-testid="input-address-city" />
          <datalist id="address-cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
        </label>
        <label className="block"><span className={fieldLabel}>Pincode</span><input required inputMode="numeric" maxLength={6} value={a.pincode} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, '') })} className={inputCls} data-testid="input-address-pincode" /></label>
        <label className="flex items-center gap-2.5 self-end pb-2.5 text-sm text-[#4a3530]"><input type="checkbox" checked={a.isDefault} onChange={(e) => set({ isDefault: e.target.checked })} className="size-4 accent-[#67232d]" /> Use as my default address</label>
      </div>
      {error ? <p className="mt-3 text-sm text-[#b83a36]">{error}</p> : null}
      <div className="mt-5 flex flex-wrap justify-end gap-2.5">
        <button type="button" onClick={onCancel} className={btnSoft}>Cancel</button>
        <button type="submit" disabled={saving} className={btnPrimary} data-testid="button-save-address">{saving ? 'Saving…' : 'Save address'}</button>
      </div>
    </form>
  );
}

function Addresses({ me, addresses, loading }: { me: Me; addresses: SavedAddress[] | undefined; loading: boolean }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<'new' | string | null>(null);
  const update = (list: SavedAddress[]) => queryClient.setQueryData(['account-addresses'], list);
  const save = useMutation({
    mutationFn: (a: AddressDraft) => (editing && editing !== 'new' ? api<SavedAddress[]>(`/addresses/${editing}`, a, 'PUT') : api<SavedAddress[]>('/addresses', a)),
    onSuccess: (list) => { update(list); setEditing(null); },
  });
  const makeDefault = useMutation({ mutationFn: (id: string) => api<SavedAddress[]>(`/addresses/${id}/default`, {}), onSuccess: update });
  const remove = useMutation({ mutationFn: (id: string) => api<SavedAddress[]>(`/addresses/${id}`, {}, 'DELETE'), onSuccess: update });

  const blank: AddressDraft = { label: 'Home', name: me.name ?? '', phone: me.phone, address: '', city: '', state: '', pincode: '', isDefault: !addresses?.length };
  const open = (id: 'new' | string) => { save.reset(); setEditing(id); };

  return (
    <>
      <p className="flex items-center gap-2 font-semibold text-[#67232d]"><MapPin size={17} /> Delivery</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="serif text-3xl text-[#2b1a17] sm:text-4xl">Saved Addresses</h1>
          <p className="mt-2 text-[#775e53]">Your default address fills in automatically at checkout when you're signed in.</p>
        </div>
        {editing === null ? <button type="button" onClick={() => open('new')} className={btnPrimary} data-testid="button-add-address"><Plus size={16} /> Add New Address</button> : null}
      </div>

      <div className="mt-6 space-y-4">
        {editing === 'new' ? <AddressForm initial={blank} onCancel={() => setEditing(null)} onSave={(a) => save.mutate(a)} saving={save.isPending} error={save.error?.message ?? null} /> : null}
        {loading ? <p className="py-10 text-center text-sm text-[#9a7564]">Loading your addresses…</p> : null}
        {!loading && addresses?.length === 0 && editing !== 'new' ? (
          <div className={`${card} p-10 text-center text-sm text-[#9a7564]`}>
            <MapPin size={26} className="mx-auto mb-3 text-[#c9a15a]" />
            No saved addresses yet. Add one to check out faster.
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2">
          {addresses?.map((a) => (editing === a.id ? (
            <div key={a.id} className="md:col-span-2">
              <AddressForm initial={a} onCancel={() => setEditing(null)} onSave={(d) => save.mutate(d)} saving={save.isPending} error={save.error?.message ?? null} />
            </div>
          ) : (
            <article key={a.id} className={`${card} flex flex-col p-5 sm:p-6 ${a.isDefault ? 'ring-2 ring-[#67232d]/70' : ''}`} data-testid={`card-address-${a.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className="rounded-full bg-[#f4ebdf] px-3 py-1 text-[11px] font-bold uppercase tracking-[.08em] text-[#67232d]">{a.label}</span>
                  {a.isDefault ? <span className="flex items-center gap-1 rounded-full bg-[#eef5ec] px-3 py-1 text-[11px] font-bold uppercase tracking-[.08em] text-[#2f6b46]"><Star size={11} /> Default</span> : null}
                </span>
              </div>
              <p className="mt-4 font-semibold text-[#2b1a17]">{a.name}</p>
              <p className="mt-0.5 text-sm text-[#775e53]">+91 {a.phone}</p>
              <p className="mt-3 flex-1 leading-relaxed text-[#4a3530]">{a.address}<br />{a.city}, {a.state} - {a.pincode}</p>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-[#f1e7da] pt-4">
                <button type="button" onClick={() => open(a.id)} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-[#67232d] hover:bg-[#f4ebdf]"><Pencil size={14} /> Edit</button>
                <button type="button" disabled={remove.isPending} onClick={() => { if (window.confirm('Delete this address?')) remove.mutate(a.id); }} className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-[#b83a36] hover:bg-[#b83a36]/5"><Trash2 size={14} /> Delete</button>
                {!a.isDefault ? <button type="button" disabled={makeDefault.isPending} onClick={() => makeDefault.mutate(a.id)} className="ml-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-[#2f6b46] hover:bg-[#eef5ec]"><Star size={14} /> Set as default</button> : null}
              </div>
            </article>
          )))}
        </div>
        {remove.error || makeDefault.error ? <p className="text-sm text-[#b83a36]">{(remove.error ?? makeDefault.error)?.message}</p> : null}
      </div>
    </>
  );
}

// ---------- Profile ----------

function Profile({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(me.name ?? '');
  const [email, setEmail] = useState(me.email ?? '');
  const save = useMutation({
    mutationFn: () => api<Me>('/profile', { name, email }, 'PUT'),
    onSuccess: (updated) => queryClient.setQueryData(['account-me'], updated),
  });
  const changed = name.trim() !== (me.name ?? '') || email.trim() !== (me.email ?? '');

  return (
    <>
      <p className="flex items-center gap-2 font-semibold text-[#67232d]"><UserRound size={17} /> Account</p>
      <h1 className="serif mt-2 text-3xl text-[#2b1a17] sm:text-4xl">My Profile</h1>
      <p className="mt-2 text-[#775e53]">The name and email we use for your orders and invoices.</p>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[1.4fr_1fr]">
        <form className={`${card} p-5 sm:p-7`} onSubmit={(e) => { e.preventDefault(); save.mutate(); }} data-testid="form-profile">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block sm:col-span-2"><span className={fieldLabel}>Full name</span><input required value={name} onChange={(e) => { setName(e.target.value); save.reset(); }} className={inputCls} data-testid="input-profile-name" /></label>
            <label className="block"><span className={fieldLabel}>Mobile number</span>
              <div className={`${inputCls} flex items-center justify-between bg-[#f9f5ef]`}><span>+91 {me.phone}</span><span className="flex items-center gap-1 text-xs font-semibold text-[#2f6b46]"><ShieldCheck size={14} /> Verified</span></div>
            </label>
            <label className="block"><span className={fieldLabel}>Email (for invoices)</span><input type="email" value={email} onChange={(e) => { setEmail(e.target.value); save.reset(); }} placeholder="you@example.com" className={inputCls} data-testid="input-profile-email" /></label>
          </div>
          <p className="mt-3 text-xs text-[#9a7564]">Your mobile number is your login, so it can't be changed here. To use a different number, place an order with it and sign in with that number.</p>
          {save.isError ? <p className="mt-3 text-sm text-[#b83a36]">{save.error.message}</p> : null}
          {save.isSuccess ? <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-[#2f6b46]"><CheckCircle2 size={15} /> Saved</p> : null}
          <div className="mt-5 flex justify-end"><button type="submit" disabled={!changed || save.isPending} className={btnPrimary} data-testid="button-save-profile">{save.isPending ? 'Saving…' : 'Save changes'}</button></div>
        </form>

        <section className={`${card} p-5 sm:p-7`}>
          <h2 className="flex items-center gap-2.5 text-lg font-semibold text-[#2b1a17]"><ShieldCheck size={19} className="text-[#2f6b46]" /> Sign-in & Security</h2>
          <p className="mt-3 text-sm leading-relaxed text-[#4a3530]">There's no password on your account. Each time you sign in, we send a one-time 6-digit code to your WhatsApp. Nobody can sign in without your phone.</p>
          <dl className="mt-4 space-y-2 border-t border-[#f1e7da] pt-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-[#775e53]">Sign-in method</dt><dd className="flex items-center gap-1.5 font-semibold text-[#2b1a17]"><MessageCircle size={14} className="text-[#128c4a]" /> WhatsApp code</dd></div>
            {me.lastLoginAt ? <div className="flex justify-between gap-3"><dt className="text-[#775e53]">Last sign-in</dt><dd className="text-[#2b1a17]">{dateTime(me.lastLoginAt)}</dd></div> : null}
            <div className="flex justify-between gap-3"><dt className="text-[#775e53]">Member since</dt><dd className="text-[#2b1a17]">{longDate(me.memberSince)}</dd></div>
          </dl>
          <button type="button" onClick={onSignOut} className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-[#b83a36]/30 px-5 py-2.5 text-sm font-semibold text-[#b83a36] hover:bg-[#b83a36]/5"><LogOut size={15} /> Sign out of this device</button>
        </section>
      </div>
    </>
  );
}

// ---------- Page ----------

// The view lives in the URL (?view=orders, ?order=19777) so back/forward and refresh behave.
function readView(): View {
  const params = new URLSearchParams(window.location.search);
  const order = params.get('order');
  if (order) return { page: 'order', orderNumber: order };
  const page = params.get('view');
  return page === 'orders' || page === 'addresses' || page === 'profile' ? { page } : { page: 'dashboard' };
}
const urlFor = (view: View) => (view.page === 'order' ? `/account?order=${encodeURIComponent(view.orderNumber)}` : view.page === 'dashboard' ? '/account' : `/account?view=${view.page}`);

export function AccountPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>(readView);

  useEffect(() => {
    const onPop = () => setView(readView());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  const go = (next: View) => {
    window.history.pushState(null, '', urlFor(next));
    setView(next);
  };

  const me = useQuery({ queryKey: ['account-me'], queryFn: () => api<Me>('/me'), retry: false });
  const orders = useQuery({ queryKey: ['account-orders'], queryFn: () => api<AccountOrder[]>('/orders'), enabled: me.isSuccess, refetchInterval: 60_000 });
  const addresses = useQuery({ queryKey: ['account-addresses'], queryFn: () => api<SavedAddress[]>('/addresses'), enabled: me.isSuccess });
  const signedIn = () => { void queryClient.invalidateQueries({ queryKey: ['account-me'] }); void queryClient.invalidateQueries({ queryKey: ['account-orders'] }); };
  const signOut = async () => {
    await api('/logout', {}).catch(() => undefined);
    queryClient.removeQueries({ queryKey: ['account-orders'] });
    queryClient.removeQueries({ queryKey: ['account-addresses'] });
    window.history.replaceState(null, '', '/account');
    setView({ page: 'dashboard' });
    await queryClient.resetQueries({ queryKey: ['account-me'] });
  };

  const selected = view.page === 'order' ? orders.data?.find((o) => o.orderNumber === view.orderNumber) : undefined;

  let content: ReactNode = null;
  // Addresses and profile don't need the orders, so they show even while orders load.
  if (me.data && view.page === 'addresses') content = <Addresses me={me.data} addresses={addresses.data} loading={addresses.isLoading} />;
  else if (me.data && view.page === 'profile') content = <Profile key={`${me.data.name}|${me.data.email}`} me={me.data} onSignOut={signOut} />;
  else if (orders.isLoading) content = <p className="py-16 text-center text-sm text-[#9a7564]">Loading your orders…</p>;
  else if (orders.isError) content = <p className="py-16 text-center text-sm text-[#b83a36]">{orders.error.message}</p>;
  else if (orders.data && me.data) {
    if (view.page === 'dashboard') content = <Dashboard me={me.data} orders={orders.data} addresses={addresses.data} go={go} />;
    else if (view.page === 'orders') content = <OrdersList orders={orders.data} go={go} />;
    else if (selected) content = <OrderDetail order={selected} go={go} onRefresh={() => void orders.refetch()} refreshing={orders.isFetching} />;
    else content = (
      <div className="py-10">
        <EmptyOrders text={`We couldn't find order #${view.page === 'order' ? view.orderNumber : ''} for this number.`} />
        <button type="button" onClick={() => go({ page: 'orders' })} className={`${btnSoft} mt-4`}>Back to My Orders</button>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#fdf8f1] text-[#67232d]">
      <header className="sticky top-0 z-30 border-b border-[#decdb9] bg-[#fdf8f1]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-5 py-4 sm:px-8">
          <button type="button" onClick={() => navigate('/')} className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-[#775e53] transition-colors hover:text-[#b83a36]" data-testid="button-account-back">
            <ArrowRight size={14} className="rotate-180" /> Shop
          </button>
          <img src={logoPath} alt="Gayathri Coffee" className="h-10 w-auto object-contain" />
          <a href="/#shop" className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[.12em] text-[#775e53] hover:text-[#b83a36]"><ShoppingBag size={15} /> <span className="hidden sm:inline">Shop coffee</span></a>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-4 py-8 sm:px-8 sm:py-10">
        {me.isLoading ? <p className="py-16 text-center text-sm text-[#9a7564]">Loading…</p> : null}
        {me.isError ? <div className="py-6"><SignIn onSignedIn={signedIn} /></div> : null}
        {me.isSuccess ? (
          <div className="grid items-start gap-6 lg:grid-cols-[290px_1fr] lg:gap-10">
            <Sidebar me={me.data} view={view} go={go} onSignOut={signOut} />
            <div className="min-w-0">{content}</div>
          </div>
        ) : null}
      </main>

      <footer className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-5 pt-6 pb-10 text-xs text-[#9a7564] sm:px-8">
        <p>© {new Date().getFullYear()} Gayathri Coffee. All rights reserved.</p>
        <div className="flex gap-6">
          <a href="/privacy-policy" className="hover:text-[#67232d]">Privacy Policy</a>
          <a href={`https://wa.me/91${CARE_WHATSAPP}`} target="_blank" rel="noreferrer" className="hover:text-[#67232d]">Need help?</a>
        </div>
      </footer>
    </div>
  );
}
