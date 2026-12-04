import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ExternalLink, FileText, LogOut, MessageCircle, Package, Truck } from 'lucide-react';
import logoPath from '@assets/Gayathri_Coffee_Logo_1789394897707.png';

// "My orders": customers sign in with the mobile number they ordered with and a code sent on WhatsApp,
// then see every order, where it is, its tracking link and its invoice. No password to remember.

type Me = { phone: string; name: string | null };
type AccountOrder = {
  id: string;
  orderNumber: string;
  hasInvoice: boolean;
  createdAt: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number;
  shippingFee: number;
  deliveryVia: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  address: string | null;
  items: { name: string; quantity: number; price: number }[];
};

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/account${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error ?? 'Something went wrong. Please try again.'), { status: res.status });
  return data as T;
}

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;
const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

// Where the order is, as the customer would say it.
function progress(order: AccountOrder): { label: string; tone: string; step: number } {
  if (order.status === 'cancelled') return { label: 'Cancelled', tone: 'bg-[#b83a36]/15 text-[#b83a36]', step: -1 };
  if (order.status === 'delivered') return { label: order.deliveryVia === 'Store pickup' ? 'Collected' : 'Delivered', tone: 'bg-[#3f8f5f]/20 text-[#2f6b46]', step: 3 };
  if (order.status === 'shipped') return { label: 'On the way', tone: 'bg-[#67232d]/10 text-[#67232d]', step: 2 };
  if (order.status === 'confirmed') return { label: 'Being packed', tone: 'bg-[#c9a15a]/20 text-[#8a5a2b]', step: 1 };
  return { label: order.paymentStatus === 'paid' ? 'Order received' : 'Awaiting payment', tone: 'bg-[#c9a15a]/20 text-[#8a5a2b]', step: 0 };
}

const STEPS = ['Ordered', 'Packed', 'Shipped', 'Delivered'];

function OrderCard({ order }: { order: AccountOrder }) {
  const p = progress(order);
  return (
    <article className="rounded-[1.25rem] border border-[#decdb9] bg-white p-4 sm:p-5" data-testid={`card-account-order-${order.orderNumber}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="mono text-[10px] uppercase tracking-[.16em] text-[#9a7564]">Order {order.orderNumber} · {longDate(order.createdAt)}</p>
          <p className="serif mt-1 text-xl text-[#67232d]">{rupees(order.total)}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[.1em] ${p.tone}`}>{p.label}</span>
      </div>

      {p.step >= 0 && order.deliveryVia !== 'Store pickup' ? (
        <ol className="mt-4 grid grid-cols-4 gap-1" aria-label="Order progress">
          {STEPS.map((step, i) => (
            <li key={step} className="text-center">
              <span className={`block h-1.5 rounded-full ${i <= p.step ? 'bg-[#67232d]' : 'bg-[#efe1d2]'}`} />
              <span className={`mt-1.5 block text-[10px] uppercase tracking-[.08em] ${i <= p.step ? 'font-semibold text-[#67232d]' : 'text-[#b9a08c]'}`}>{step}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <ul className="mt-4 space-y-1.5 border-t border-[#efe6d8] pt-3 text-sm text-[#67232d]">
        {order.items.map((item, i) => (
          <li key={i} className="flex justify-between gap-3"><span className="min-w-0">{item.quantity} × {item.name}</span><span className="mono shrink-0 text-[#775e53]">{rupees(item.price * item.quantity)}</span></li>
        ))}
        {order.shippingFee > 0 ? <li className="flex justify-between gap-3 text-xs text-[#9a7564]"><span>Shipping</span><span className="mono">{rupees(order.shippingFee)}</span></li> : null}
      </ul>

      <div className="mt-3 space-y-1 text-xs text-[#775e53]">
        <p className="flex items-center gap-1.5"><Truck size={13} className="shrink-0" /> {order.deliveryVia}{order.trackingNumber ? <> · Tracking ID <span className="mono font-semibold text-[#67232d]">{order.trackingNumber}</span></> : null}</p>
        {order.address ? <p className="pl-[19px]">{order.address}</p> : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {order.trackingUrl && order.status !== 'cancelled' ? (
          <a href={order.trackingUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-full bg-[#67232d] px-4 py-2 text-[11px] font-semibold uppercase tracking-[.1em] text-[#f9e7c5]" data-testid={`link-track-${order.orderNumber}`}>
            Track parcel <ExternalLink size={12} />
          </a>
        ) : null}
        {order.hasInvoice ? (
          <a href={`/api/account/orders/${order.id}/invoice`} className="flex items-center gap-1.5 rounded-full border border-[#decdb9] px-4 py-2 text-[11px] font-semibold uppercase tracking-[.1em] text-[#67232d] hover:border-[#c9a15a]" data-testid={`link-invoice-${order.orderNumber}`}>
            Invoice <FileText size={12} />
          </a>
        ) : null}
      </div>
    </article>
  );
}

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
      <h1 className="serif mt-4 text-center text-2xl text-[#67232d]">My orders</h1>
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
          <button type="submit" disabled={verify.isPending || code.length !== 6} className={button} data-testid="button-account-verify">{verify.isPending ? 'Checking…' : 'See my orders'}</button>
          <button type="button" onClick={() => { setStage('phone'); setCode(''); verify.reset(); }} className="w-full text-center text-xs font-semibold uppercase tracking-[.1em] text-[#9a7564]">Change number / resend code</button>
        </form>
      )}
    </div>
  );
}

export function AccountPage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const me = useQuery({ queryKey: ['account-me'], queryFn: () => api<Me>('/me'), retry: false });
  const orders = useQuery({ queryKey: ['account-orders'], queryFn: () => api<AccountOrder[]>('/orders'), enabled: me.isSuccess, refetchInterval: 60_000 });
  const signedIn = () => { void queryClient.invalidateQueries({ queryKey: ['account-me'] }); void queryClient.invalidateQueries({ queryKey: ['account-orders'] }); };
  const signOut = async () => { await api('/logout', {}).catch(() => undefined); queryClient.removeQueries({ queryKey: ['account-orders'] }); await queryClient.resetQueries({ queryKey: ['account-me'] }); };

  return (
    <div className="min-h-[100dvh] bg-[#fdf8f1] text-[#67232d]">
      <header className="sticky top-0 z-30 border-b border-[#decdb9] bg-[#fdf8f1]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[900px] items-center justify-between px-5 py-4 sm:px-8">
          <button type="button" onClick={() => navigate('/')} className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.14em] text-[#775e53] transition-colors hover:text-[#b83a36]" data-testid="button-account-back">
            <ArrowRight size={14} className="rotate-180" /> Shop
          </button>
          <img src={logoPath} alt="Gayathri Coffee" className="h-10 w-auto object-contain" />
          {me.isSuccess ? (
            <button type="button" onClick={signOut} className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[.12em] text-[#775e53] hover:text-[#b83a36]" data-testid="button-account-signout"><LogOut size={14} /> Sign out</button>
          ) : <div className="w-[70px]" />}
        </div>
      </header>

      <main className="mx-auto max-w-[900px] px-4 py-8 sm:px-8">
        {me.isLoading ? <p className="py-16 text-center text-sm text-[#9a7564]">Loading…</p> : null}
        {me.isError ? <SignIn onSignedIn={signedIn} /> : null}
        {me.isSuccess ? (
          <>
            <p className="mono text-[10px] uppercase tracking-[.22em] text-[#c9a15a]">My orders</p>
            <h1 className="serif mt-1 text-3xl text-[#67232d]">{me.data.name ? `Hello, ${me.data.name.split(' ')[0]}` : 'Your orders'}</h1>
            <p className="mt-1 text-sm text-[#9a7564]">Orders placed with +91 {me.data.phone}. We also send updates on WhatsApp when your order is confirmed and shipped.</p>
            <div className="mt-6 space-y-3">
              {orders.isLoading ? <p className="text-sm text-[#9a7564]">Loading your orders…</p> : null}
              {orders.isError ? <p className="text-sm text-[#b83a36]">{orders.error.message}</p> : null}
              {orders.data?.length === 0 ? (
                <div className="rounded-[1.25rem] border border-dashed border-[#decdb9] p-8 text-center text-sm text-[#9a7564]"><Package size={22} className="mx-auto mb-2" />No orders with this number yet.</div>
              ) : null}
              {orders.data?.map((order) => <OrderCard key={order.id} order={order} />)}
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
