import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocation } from 'wouter';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { TypeAhead } from './components/type-ahead';
import { ALL_CITIES, CITIES_BY_STATE, INDIAN_STATES, stateForCity } from './indian-cities';
import { usePlaceSearch } from './place-search';
import { Plus, Trash2, X, Check, LogOut, ImagePlus, Package, Truck, Settings as SettingsIcon, BarChart3, MapPin, Phone, StickyNote, ExternalLink, Send, MessageCircle, ArrowRight, Users, UserRound, Menu, Printer } from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  PieChart,
  Pie,
  Cell,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  useAdminLogin,
  useAdminRequestOtp,
  useAdminVerifyOtp,
  useAdminLogout,
  useAdminMe,
  useAdminListProducts,
  useAdminCreateProduct,
  useAdminUpdateProduct,
  useAdminDeleteProduct,
  useAdminAddProductImage,
  useAdminDeleteProductImage,
  useAdminListOrders,
  useAdminUpdateOrder,
  useAdminShipOrder,
  useAdminGetSettings,
  useAdminUpdateSettings,
  useAdminGetStats,
  useAdminListPackingRecipients,
  useAdminCreatePackingRecipient,
  useAdminUpdatePackingRecipient,
  useAdminDeletePackingRecipient,
  getAdminMeQueryKey,
  getAdminListProductsQueryKey,
  getAdminListOrdersQueryKey,
  getAdminGetSettingsQueryKey,
  getAdminGetStatsQueryKey,
  getAdminListPackingRecipientsQueryKey,
  type ProductWithDetails,
  type OrderWithItems,
} from '@workspace/api-client-react';

const logoPath = '/mysore-heritage-logo.jpeg';

const PRODUCT_CATEGORIES = ['Coffee Powder', 'Premium Coffee', 'Pure Coffee', 'Decoction', 'Tea'];

function formatPrice(value: number) {
  return `₹${value.toLocaleString('en-IN')}`;
}

function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-root min-h-[100dvh] bg-[#fdf8f1] text-[#67232d]">
      <div className="pattern-bg" style={{ '--pattern-opacity': '.04' } as CSSProperties}>
        {children}
      </div>
    </div>
  );
}

// What the logged-in person may do, as sent by the server (the server enforces it too - hiding things
// here only keeps the screen tidy).
const PermsContext = createContext<string[]>([]);
function useCan() {
  const perms = useContext(PermsContext);
  return (...anyOf: string[]) => anyOf.some((permission) => perms.includes(permission));
}

type AdminTab = 'products' | 'orders' | 'users' | 'whatsapp' | 'analytics' | 'settings' | 'team';

const ALL_TABS: { id: AdminTab; label: string; icon: typeof Package; needs: string[] }[] = [
  { id: 'orders', label: 'Orders', icon: Truck, needs: ['orders.view'] },
  { id: 'users', label: 'Users', icon: UserRound, needs: ['orders.view'] },
  { id: 'products', label: 'Products', icon: Package, needs: ['products'] },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle, needs: ['whatsapp'] },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, needs: ['analytics'] },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, needs: ['settings', 'packing'] },
  { id: 'team', label: 'Team', icon: Users, needs: ['users'] },
];

function AdminTabs({ tab, onChange }: { tab: AdminTab; onChange: (tab: AdminTab) => void }) {
  const can = useCan();
  const tabs = ALL_TABS.filter((t) => can(...t.needs));
  return (
    <div className="border-b border-[#decdb9] bg-[#fdf8f1]">
      <div className="mx-auto flex max-w-[1100px] gap-0.5 overflow-x-auto px-2 sm:gap-1 sm:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Admin sections">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            ref={(node) => { if (node && tab === id) node.scrollIntoView({ inline: 'center', block: 'nearest' }); }}
            onClick={() => onChange(id)}
            className={`flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-[11px] sm:px-4 sm:text-xs font-semibold uppercase tracking-[.12em] transition-colors ${tab === id ? 'border-[#b83a36] text-[#67232d]' : 'border-transparent text-[#9a7564] hover:text-[#67232d]'}`}
            data-testid={`tab-admin-${id}`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>
    </div>
  );
}

type WalletInfo = { connected: boolean; balance: number | null; lowBalanceAt: number; low: boolean; checkedAt: string | null };

// Shiprocket wallet balance, always visible at the top of the admin. Turns red when it is too low to book
// more parcels. Re-checked every 5 minutes, and on demand.
function WalletChip() {
  const can = useCan();
  const queryClient = useQueryClient();
  const allowed = can('wallet', 'orders.ship');
  const { data, isError, isFetching } = useQuery({
    queryKey: ['shiprocket-wallet'],
    queryFn: async () => {
      const res = await fetch('/api/admin/shiprocket/wallet', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('wallet');
      return (await res.json()) as WalletInfo;
    },
    enabled: allowed,
    refetchInterval: 5 * 60_000,
    retry: false,
  });
  if (!allowed || (data && !data.connected)) return null;
  const refresh = async () => {
    const res = await fetch('/api/admin/shiprocket/wallet?refresh=1', { credentials: 'same-origin' });
    if (res.ok) queryClient.setQueryData(['shiprocket-wallet'], await res.json());
  };
  const low = Boolean(data?.low);
  return (
    <button
      type="button"
      onClick={() => void refresh()}
      title={data?.checkedAt ? `Checked ${new Date(data.checkedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} - click to refresh` : 'Click to refresh'}
      className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold ${low ? 'border-[#b83a36] bg-[#b83a36]/10 text-[#b83a36]' : 'border-[#decdb9] text-[#67232d]'}`}
      data-testid="chip-shiprocket-wallet"
    >
      <Truck size={13} />
      {isError ? 'Wallet unavailable' : data?.balance == null ? 'Wallet…' : `Shiprocket wallet ₹${data.balance.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`}
      {low ? <span className="rounded-full bg-[#b83a36] px-2 py-0.5 text-[10px] uppercase tracking-[.08em] text-[#fdf8f1]">Low - top up</span> : null}
      {isFetching ? <span className="text-[10px] font-normal text-[#9a7564]">…</span> : null}
    </button>
  );
}

function AdminHeader({ email, name, role }: { email: string; name?: string | null; role: string }) {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const logout = useAdminLogout({
    mutation: {
      onSuccess: () => {
        queryClient.setQueryData(getAdminMeQueryKey(), undefined);
        navigate('/admin/login');
      },
    },
  });

  return (
    <header className="border-b border-[#decdb9] bg-[#fdf8f1]/95 px-4 py-3 sm:px-8 sm:py-4">
      <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <p className="mono text-[10px] uppercase tracking-[.22em] text-[#c9a15a]">Gayathri Coffee</p>
          <h1 className="serif text-2xl text-[#67232d]">Admin</h1>
        </div>
        <div className="order-2 flex w-full flex-wrap items-center gap-2 sm:order-none sm:ml-auto sm:w-auto sm:justify-end sm:gap-3">
          <WalletChip />
          <span className="min-w-0 break-all text-[11px] text-[#9a7564] sm:text-xs">{name ? `${name} · ` : ''}{email} · <span className="font-semibold capitalize text-[#67232d]" data-testid="text-admin-role">{role}</span></span>
          <button
            type="button"
            onClick={() => logout.mutate()}
            className="order-1 flex items-center gap-1.5 rounded-full border border-[#decdb9] px-3 py-2 text-[11px] font-semibold uppercase tracking-[.1em] text-[#775e53] hover:border-[#c9a15a] sm:order-none sm:px-4 sm:text-xs sm:tracking-[.12em]"
            data-testid="button-admin-logout"
          >
            <LogOut size={14} /> Log out
          </button>
        </div>
      </div>
    </header>
  );
}

type LoginMethod = 'password' | 'otp';
type OtpStage = 'request' | 'verify';

export function AdminLoginPage() {
  const [, navigate] = useLocation();
  const [method, setMethod] = useState<LoginMethod>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otpPhone, setOtpPhone] = useState('');
  const [otpStage, setOtpStage] = useState<OtpStage>('request');
  const [code, setCode] = useState('');
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const onAuthenticated = (data: { email: string }) => {
    queryClient.setQueryData(getAdminMeQueryKey(), data);
    navigate('/admin');
  };

  const login = useAdminLogin({ mutation: { onSuccess: onAuthenticated } });

  const requestOtp = useAdminRequestOtp({
    mutation: {
      onSuccess: (data) => {
        setOtpStage('verify');
        setOtpNotice(data.sent ? 'Code sent — check WhatsApp.' : "Couldn't send a code. Check the number is saved on your admin account, or use password sign-in.");
      },
    },
  });

  const verifyOtp = useAdminVerifyOtp({ mutation: { onSuccess: onAuthenticated } });

  const switchMethod = (next: LoginMethod) => {
    setMethod(next);
    setOtpStage('request');
    setCode('');
    setOtpNotice(null);
  };

  return (
    <AdminShell>
      <div className="grid min-h-[100dvh] place-items-center px-5">
        <div className="w-full max-w-[380px] rounded-[1.5rem] border border-[#decdb9] bg-white p-8">
          <img src={logoPath} alt="" className="mx-auto h-14 w-14 rounded-full object-cover" />
          <h1 className="serif mt-4 text-center text-2xl text-[#67232d]">Admin sign in</h1>

          <div className="mt-6 flex rounded-full border border-[#decdb9] p-1 text-xs font-semibold uppercase tracking-[.1em]">
            <button
              type="button"
              onClick={() => switchMethod('password')}
              className={`flex-1 rounded-full py-2 ${method === 'password' ? 'bg-[#67232d] text-[#f9e7c5]' : 'text-[#9a7564]'}`}
              data-testid="button-login-method-password"
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => switchMethod('otp')}
              className={`flex-1 rounded-full py-2 ${method === 'otp' ? 'bg-[#67232d] text-[#f9e7c5]' : 'text-[#9a7564]'}`}
              data-testid="button-login-method-otp"
            >
              WhatsApp code
            </button>
          </div>

          {method === 'password' ? (
            <form
              className="mt-6 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                login.mutate({ data: { email, password } });
              }}
            >
              <label className="block">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Email</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm text-[#67232d] outline-none"
                  data-testid="input-admin-email"
                />
              </label>
              <label className="block">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Password</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm text-[#67232d] outline-none"
                  data-testid="input-admin-password"
                />
              </label>
              {login.isError ? <p className="text-xs text-[#b83a36]">Invalid email or password.</p> : null}
              <button
                type="submit"
                disabled={login.isPending}
                className="w-full rounded-full bg-[#67232d] px-5 py-3 text-sm font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60"
                data-testid="button-admin-login-submit"
              >
                {login.isPending ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          ) : otpStage === 'request' ? (
            <form
              className="mt-6 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                requestOtp.mutate({ data: { phone: otpPhone } });
              }}
            >
              <label className="block">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Mobile number</span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required
                  value={otpPhone}
                  onChange={(event) => setOtpPhone(event.target.value)}
                  placeholder="10-digit WhatsApp number"
                  className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm text-[#67232d] outline-none placeholder:text-[#c3ab93]"
                  data-testid="input-admin-otp-phone"
                />
              </label>
              {requestOtp.isError ? <p className="text-xs text-[#b83a36]">{requestOtp.error instanceof Error ? requestOtp.error.message : "Couldn't send the code."}</p> : null}
              <p className="text-xs text-[#9a7564]">We'll send a 6-digit code on WhatsApp to this number, if it belongs to an admin or team member.</p>
              <button
                type="submit"
                disabled={requestOtp.isPending}
                className="w-full rounded-full bg-[#67232d] px-5 py-3 text-sm font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60"
                data-testid="button-request-otp"
              >
                {requestOtp.isPending ? 'Sending…' : 'Send code'}
              </button>
            </form>
          ) : (
            <form
              className="mt-6 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                verifyOtp.mutate({ data: { phone: otpPhone, code } });
              }}
            >
              {otpNotice ? <p className="text-xs text-[#9a7564]">{otpNotice}</p> : null}
              <label className="block">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">6-digit code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
                  className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-center text-lg tracking-[.4em] text-[#67232d] outline-none"
                  data-testid="input-otp-code"
                />
              </label>
              {verifyOtp.isError ? <p className="text-xs text-[#b83a36]">{verifyOtp.error instanceof Error ? verifyOtp.error.message : 'Invalid or expired code.'}</p> : null}
              <button
                type="submit"
                disabled={verifyOtp.isPending || code.length !== 6}
                className="w-full rounded-full bg-[#67232d] px-5 py-3 text-sm font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60"
                data-testid="button-verify-otp"
              >
                {verifyOtp.isPending ? 'Verifying…' : 'Verify & sign in'}
              </button>
              <button
                type="button"
                onClick={() => { setOtpStage('request'); setCode(''); }}
                className="w-full text-center text-xs font-semibold uppercase tracking-[.1em] text-[#9a7564]"
                data-testid="button-otp-back"
              >
                Use a different number / resend
              </button>
            </form>
          )}
        </div>
      </div>
    </AdminShell>
  );
}

type VariantDraft = { id?: string; weightGrams: number; price: number; sku: string; stockQty: number; isDefault: boolean };

type ProductDraft = {
  slug: string;
  name: string;
  shortName: string;
  description: string;
  category: string;
  roast: string;
  notes: string;
  badge: string;
  active: boolean;
  variants: VariantDraft[];
};

function blankDraft(): ProductDraft {
  return {
    slug: '',
    name: '',
    shortName: '',
    description: '',
    category: PRODUCT_CATEGORIES[0],
    roast: '',
    notes: '',
    badge: '',
    active: true,
    variants: [{ weightGrams: 500, price: 0, sku: '', stockQty: 0, isDefault: true }],
  };
}

function draftFromProduct(product: ProductWithDetails): ProductDraft {
  return {
    slug: product.slug,
    name: product.name,
    shortName: product.shortName,
    description: product.description,
    category: product.category,
    roast: product.roast,
    notes: product.notes,
    badge: product.badge ?? '',
    active: product.active,
    variants: product.variants.map((variant) => ({
      id: variant.id,
      weightGrams: variant.weightGrams,
      price: variant.price,
      sku: variant.sku ?? '',
      stockQty: variant.stockQty,
      isDefault: variant.isDefault,
    })),
  };
}

// Price of a pack from the price of 1 kg (or 1 litre), rounded to the nearest 1, 5 or 10 rupees.
function priceFromPerKg(perKg: number, grams: number, roundTo: number): number {
  if (!(perKg > 0) || !(grams > 0)) return 0;
  const raw = (perKg * grams) / 1000;
  return Math.max(0, Math.round(raw / roundTo) * roundTo);
}

// For an existing product: the 1 kg price if it has one, otherwise worked back from its default pack.
function perKgFromVariants(variants: VariantDraft[]): number {
  const oneKg = variants.find((v) => v.weightGrams === 1000 && v.price > 0);
  if (oneKg) return oneKg.price;
  const base = variants.find((v) => v.isDefault && v.price > 0 && v.weightGrams > 0) ?? variants.find((v) => v.price > 0 && v.weightGrams > 0);
  return base ? Math.round((base.price * 1000) / base.weightGrams) : 0;
}

function ProductEditor({
  product,
  onClose,
}: {
  product: ProductWithDetails | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ProductDraft>(product ? draftFromProduct(product) : blankDraft());
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Set the price of 1 kg once; every other weight is worked out from it. New products start in this mode;
  // existing products keep their hand-set prices until it is switched on.
  const [perKg, setPerKg] = useState<number>(() => (product ? perKgFromVariants(draftFromProduct(product).variants) : 0));
  const [autoPrice, setAutoPrice] = useState<boolean>(!product);
  const [roundTo, setRoundTo] = useState<number>(1);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: getAdminListProductsQueryKey() });
  const describeError = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');

  const createProduct = useAdminCreateProduct({
    mutation: {
      onSuccess: () => { setSaveError(null); invalidate(); onClose(); },
      onError: (err) => setSaveError(describeError(err)),
    },
  });
  const updateProduct = useAdminUpdateProduct({
    mutation: {
      onSuccess: () => { setSaveError(null); invalidate(); },
      onError: (err) => setSaveError(describeError(err)),
    },
  });
  const addImage = useAdminAddProductImage({ mutation: { onSuccess: () => invalidate() } });
  const deleteImage = useAdminDeleteProductImage({ mutation: { onSuccess: () => invalidate() } });

  const saving = createProduct.isPending || updateProduct.isPending;

  const setField = <K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  // Re-price every weight whenever the per-kg price, the rounding, or a weight changes.
  const weightsKey = draft.variants.map((v) => v.weightGrams).join(',');
  useEffect(() => {
    if (!autoPrice || !(perKg > 0)) return;
    setDraft((current) => {
      const next = current.variants.map((v) => ({ ...v, price: priceFromPerKg(perKg, v.weightGrams, roundTo) }));
      return next.every((v, i) => v.price === current.variants[i]!.price) ? current : { ...current, variants: next };
    });
  }, [autoPrice, perKg, roundTo, weightsKey]);

  const setVariant = (index: number, patch: Partial<VariantDraft>) =>
    setDraft((current) => ({
      ...current,
      variants: current.variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)),
    }));

  const addVariant = () =>
    setDraft((current) => ({
      ...current,
      variants: [...current.variants, { weightGrams: 500, price: 0, sku: '', stockQty: 0, isDefault: false }],
    }));

  const removeVariant = (index: number) =>
    setDraft((current) => ({ ...current, variants: current.variants.filter((_, i) => i !== index) }));

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const payload = {
      slug: draft.slug.trim(),
      name: draft.name.trim(),
      shortName: draft.shortName.trim(),
      description: draft.description.trim(),
      category: draft.category,
      roast: draft.roast.trim(),
      notes: draft.notes.trim(),
      badge: draft.badge.trim() || null,
      active: draft.active,
      variants: draft.variants.map((variant) => ({
        id: variant.id,
        weightGrams: variant.weightGrams,
        price: variant.price,
        sku: variant.sku.trim() || null,
        stockQty: variant.stockQty,
        isDefault: variant.isDefault,
      })),
    };

    if (product) {
      updateProduct.mutate({ id: product.id, data: payload });
    } else {
      createProduct.mutate({ data: payload });
    }
  };

  const handleUpload = async (file: File) => {
    if (!product) return;
    setUploading(true);
    setUploadError(null);
    try {
      const presignRes = await fetch('/api/admin/uploads/presign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ filename: file.name, contentType: file.type || 'application/octet-stream' }),
      });
      if (!presignRes.ok) throw new Error('Could not get an upload URL');
      const { uploadUrl, objectKey } = await presignRes.json();

      const putRes = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!putRes.ok) throw new Error('Upload failed');

      addImage.mutate({ id: product.id, data: { objectKey, isPrimary: product.images.length === 0 } });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#3a161e]/45 backdrop-blur-[2px] sm:items-center" role="dialog" aria-modal="true">
      <div className="sheet-in flex max-h-[92vh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-[1.5rem] bg-[#fdf8f1] sm:rounded-[1.5rem]">
        <div className="flex items-center justify-between border-b border-[#decdb9] px-6 py-4">
          <h2 className="serif text-xl text-[#67232d]">{product ? 'Edit product' : 'New product'}</h2>
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full text-[#67232d] hover:bg-[#efe1d2]" data-testid="button-close-editor">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-auto px-6 py-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Name</span>
              <input required value={draft.name} onChange={(e) => setField('name', e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-product-name" />
            </label>
            <label className="block">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Slug</span>
              <input required value={draft.slug} onChange={(e) => setField('slug', e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-product-slug" />
            </label>
            <label className="block">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Short name</span>
              <input required value={draft.shortName} onChange={(e) => setField('shortName', e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-product-short-name" />
            </label>
            <label className="block">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Category</span>
              <select value={draft.category} onChange={(e) => setField('category', e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="select-product-category">
                {PRODUCT_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Roast</span>
              <input required value={draft.roast} onChange={(e) => setField('roast', e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-product-roast" />
            </label>
            <label className="block">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Badge (optional)</span>
              <input value={draft.badge} onChange={(e) => setField('badge', e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-product-badge" />
            </label>
            <label className="block sm:col-span-2">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Description</span>
              <textarea required value={draft.description} onChange={(e) => setField('description', e.target.value)} className="mt-2 min-h-[70px] w-full border border-[#decdb9] bg-transparent p-3 text-sm outline-none" data-testid="input-product-description" />
            </label>
            <label className="block sm:col-span-2">
              <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Cup notes</span>
              <input required value={draft.notes} onChange={(e) => setField('notes', e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-product-notes" />
            </label>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" checked={draft.active} onChange={(e) => setField('active', e.target.checked)} data-testid="checkbox-product-active" />
              <span className="text-sm text-[#67232d]">Visible on the storefront</span>
            </label>
          </div>

          <div className="mt-6 border-t border-[#decdb9] pt-5">
            <div className="flex items-center justify-between">
              <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">{draft.category === 'Decoction' ? 'Volume & price' : 'Weight & price'}</p>
              <button type="button" onClick={addVariant} className="flex items-center gap-1 text-xs font-semibold text-[#b83a36]" data-testid="button-add-variant">
                <Plus size={14} /> {draft.category === 'Decoction' ? 'Add volume' : 'Add weight'}
              </button>
            </div>
            <div className="mt-3 rounded-xl border border-[#c9a15a]/50 bg-[#c9a15a]/10 p-3" data-testid="box-per-kg-pricing">
              <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                <label className="block">
                  <span className="mono text-[9px] uppercase text-[#9a7564]">{draft.category === 'Decoction' ? 'Price per 1 litre (₹)' : 'Price per 1 kg (₹)'}</span>
                  <input type="number" min={0} value={perKg || ''} onChange={(e) => setPerKg(Number(e.target.value))} placeholder="e.g. 800" className="w-full bg-transparent text-sm outline-none" data-testid="input-price-per-kg" />
                </label>
                <label className="block">
                  <span className="mono text-[9px] uppercase text-[#9a7564]">Round to</span>
                  <select value={roundTo} onChange={(e) => setRoundTo(Number(e.target.value))} className="bg-transparent text-sm outline-none" data-testid="select-price-rounding">
                    <option value={1}>nearest ₹1</option>
                    <option value={5}>nearest ₹5</option>
                    <option value={10}>nearest ₹10</option>
                  </select>
                </label>
              </div>
              <label className="mt-2 flex items-start gap-2 text-xs text-[#775e53]">
                <input type="checkbox" checked={autoPrice} onChange={(e) => setAutoPrice(e.target.checked)} className="mt-0.5" data-testid="checkbox-auto-price" />
                <span>Calculate the price of every {draft.category === 'Decoction' ? 'volume' : 'weight'} from this {draft.category === 'Decoction' ? 'per-litre' : 'per-kg'} price{autoPrice && !(perKg > 0) ? ' - enter the price above' : ''}. Untick to type each price by hand.</span>
              </label>
            </div>
            <div className="mt-3 space-y-3">
              {draft.variants.map((variant, index) => (
                <div key={variant.id ?? index} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-2 rounded-xl border border-[#decdb9] bg-white p-3">
                  <label className="block">
                    <span className="mono text-[9px] uppercase text-[#9a7564]">{draft.category === 'Decoction' ? 'Millilitres' : 'Grams'}</span>
                    <input type="number" min={1} required value={variant.weightGrams} onChange={(e) => setVariant(index, { weightGrams: Number(e.target.value) })} className="w-full bg-transparent text-sm outline-none" data-testid={`input-variant-grams-${index}`} />
                  </label>
                  <label className="block">
                    <span className="mono text-[9px] uppercase text-[#9a7564]">Price (₹)</span>
                    <input type="number" min={0} required value={variant.price} readOnly={autoPrice && perKg > 0} onChange={(e) => setVariant(index, { price: Number(e.target.value) })} className={`w-full bg-transparent text-sm outline-none ${autoPrice && perKg > 0 ? 'text-[#8a5a2b]' : ''}`} title={autoPrice && perKg > 0 ? 'Worked out from the per-kg price' : undefined} data-testid={`input-variant-price-${index}`} />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-[#775e53]">
                    <input type="checkbox" checked={variant.isDefault} onChange={(e) => setVariant(index, { isDefault: e.target.checked })} />
                    Default
                  </label>
                  <button type="button" onClick={() => removeVariant(index)} disabled={draft.variants.length === 1} className="grid size-10 place-items-center sm:size-8 rounded-full text-[#b83a36] disabled:opacity-30" data-testid={`button-remove-variant-${index}`}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {product ? (
            <div className="mt-6 border-t border-[#decdb9] pt-5">
              <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">Photos</p>
              <div className="mt-3 flex flex-wrap gap-3">
                {product.images.map((image) => (
                  <div key={image.id} className="group relative size-20 overflow-hidden rounded-xl border border-[#decdb9] bg-white">
                    <img src={image.url} alt="" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => deleteImage.mutate({ id: product.id, imageId: image.id })}
                      className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-white/90 text-[#b83a36] opacity-100 shadow-sm transition-opacity sm:size-6 sm:opacity-0 sm:shadow-none sm:group-hover:opacity-100"
                      data-testid={`button-remove-image-${image.id}`}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                <label className="grid size-20 cursor-pointer place-items-center rounded-xl border border-dashed border-[#c9a15a] text-[#9a7564] hover:bg-[#f1e5d8]">
                  {uploading ? <span className="text-[10px]">Uploading…</span> : <ImagePlus size={20} />}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUpload(file);
                      e.target.value = '';
                    }}
                    data-testid="input-upload-image"
                  />
                </label>
              </div>
              {uploadError ? <p className="mt-2 text-xs text-[#b83a36]">{uploadError}</p> : null}
            </div>
          ) : (
            <p className="mt-6 border-t border-[#decdb9] pt-5 text-xs text-[#9a7564]">Save the product first, then you can add photos.</p>
          )}

          {saveError ? <p className="mt-5 text-xs text-[#b83a36]" data-testid="text-save-error">{saveError}</p> : null}
          <button
            type="submit"
            disabled={saving}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#b83a36] px-5 py-3.5 text-sm font-semibold uppercase tracking-[.12em] text-[#fdf8f1] disabled:opacity-60"
            data-testid="button-save-product"
          >
            {saving ? 'Saving…' : product ? 'Save changes' : 'Create product'} <Check size={16} />
          </button>
        </form>
      </div>
    </div>
  );
}

function ProductsTab() {
  const { data: products, isLoading } = useAdminListProducts();
  const [editingId, setEditingId] = useState<'new' | string | null>(null);
  const editingProduct = editingId && editingId !== 'new' ? (products?.find((p) => p.id === editingId) ?? null) : null;
  const queryClient = useQueryClient();
  const deleteProduct = useAdminDeleteProduct({
    mutation: { onSuccess: () => queryClient.invalidateQueries({ queryKey: getAdminListProductsQueryKey() }) },
  });

  return (
    <>
      <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-8 sm:py-10">
        <div className="flex items-center justify-between">
          <h2 className="serif text-2xl text-[#67232d]">Products</h2>
          <button
            type="button"
            onClick={() => setEditingId('new')}
            className="flex items-center gap-2 rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5]"
            data-testid="button-new-product"
          >
            <Plus size={15} /> New product
          </button>
        </div>

        <div className="mt-6 space-y-3">
          {isLoading ? <p className="text-sm text-[#9a7564]">Loading…</p> : null}
          {products?.map((product) => {
            const defaultVariant = product.variants.find((v) => v.isDefault) ?? product.variants[0];
            const thumb = product.images.find((i) => i.isPrimary) ?? product.images[0];
            return (
              <div key={product.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 rounded-[1.25rem] border border-[#decdb9] bg-white p-3.5 sm:flex sm:gap-4 sm:p-4" data-testid={`row-product-${product.slug}`}>
                <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#decdb9] bg-[#fdf8f1]">
                  {thumb ? <img src={thumb.url} alt="" className="h-full w-full object-cover" /> : <span className="text-[9px] text-[#9a7564]">No photo</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="product-name text-base text-[#67232d]">{product.name}</p>
                  <p className="text-xs text-[#9a7564]">{product.category} · {product.variants.length} weight{product.variants.length === 1 ? '' : 's'} {product.active ? '' : '· hidden'}</p>
                </div>
                <span className="mono text-sm text-[#67232d]">{defaultVariant ? formatPrice(defaultVariant.price) : '—'}</span>
                <div className="col-span-3 flex items-center justify-end gap-2 sm:contents">
                  <button type="button" onClick={() => setEditingId(product.id)} className="rounded-full border border-[#decdb9] px-5 py-2 text-xs font-semibold text-[#67232d] hover:border-[#c9a15a] sm:px-4" data-testid={`button-edit-${product.slug}`}>
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => { if (confirm(`Delete ${product.name}?`)) deleteProduct.mutate({ id: product.id }); }}
                    className="grid size-10 place-items-center rounded-full text-[#b83a36] hover:bg-[#f1e5d8] sm:size-9"
                    aria-label={`Delete ${product.name}`}
                    data-testid={`button-delete-${product.slug}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editingId ? <ProductEditor product={editingProduct} onClose={() => setEditingId(null)} /> : null}
    </>
  );
}

const ORDER_STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];

const STATUS_STYLES: Record<string, string> = {
  draft: 'border border-dashed border-[#9a7564] bg-[#f8f1e8] text-[#775e53]',
  pending: 'bg-[#c9a15a]/20 text-[#8a5a2b]',
  confirmed: 'bg-[#3f8f5f]/15 text-[#2f6b46]',
  shipped: 'bg-[#67232d]/10 text-[#67232d]',
  delivered: 'bg-[#3f8f5f]/25 text-[#2f6b46]',
  cancelled: 'bg-[#b83a36]/15 text-[#b83a36]',
};

function OrderSummaryRow({ order, onOpen }: { order: OrderWithItems; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-[1.25rem] border border-[#decdb9] bg-white p-3.5 text-left transition-colors hover:border-[#c9a15a] sm:flex sm:gap-4 sm:p-4"
      data-testid={`row-order-${order.orderNumber}`}
    >
      <div className="min-w-0 sm:flex-1">
        <p className="product-name text-base text-[#67232d]">{order.orderNumber}{order.invoiceNumber ? <span className="mono ml-2 text-[10px] font-normal uppercase tracking-[.12em] text-[#9a7564]">Bill {order.invoiceNumber}</span> : null}</p>
        <p className="truncate text-xs text-[#9a7564]">{order.customerName} · {new Date(order.createdAt).toLocaleDateString('en-IN')} · {order.items.length} item{order.items.length === 1 ? '' : 's'}</p>
      </div>
      <span className="mono shrink-0 text-right text-sm text-[#67232d] sm:order-last sm:w-20">{formatPrice(order.total)}</span>
      <div className="col-span-2 flex flex-wrap items-center gap-1.5 sm:contents">
        {order.source === 'offline' ? (
          <span className="rounded-full bg-[#2f6b3f]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.08em] text-[#2f6b3f] sm:px-3 sm:tracking-[.1em]" data-testid={`badge-offline-${order.orderNumber}`}>Offline</span>
        ) : null}
        <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.08em] sm:px-3 sm:tracking-[.1em] ${order.shippingMethod === 'shiprocket' ? 'bg-[#c9a15a]/20 text-[#8a5a2b]' : 'bg-[#67232d]/10 text-[#67232d]'}`}>
          {carrierLabel(order.shippingMethod)}
        </span>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.08em] capitalize sm:px-3 sm:tracking-[.1em] ${STATUS_STYLES[order.status] ?? 'bg-[#decdb9] text-[#67232d]'}`}>
          {order.status}
        </span>
      </div>
    </button>
  );
}

function OrderDetailModal({ order, onClose, onEdit }: { order: OrderWithItems; onClose: () => void; onEdit?: () => void }) {
  const queryClient = useQueryClient();
  const can = useCan();
  const canShip = can('orders.ship');
  const [status, setStatus] = useState(order.status);
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber ?? '');
  const [trackingUrl, setTrackingUrl] = useState(order.trackingUrl ?? '');
  const [shipError, setShipError] = useState<string | null>(null);
  const [shipment, setShipment] = useState({ shipmentId: order.shiprocketShipmentId ?? null, courier: order.courierName ?? null, pickup: order.pickupScheduledFor ?? null });
  const [pickupBusy, setPickupBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sendingTracking, setSendingTracking] = useState(false);
  const [copies, setCopies] = useState('1');
  const copiesParam = Math.min(Math.max(Math.round(Number(copies)) || 1, 1), 20);
  const [trackingResult, setTrackingResult] = useState<{ ok: boolean; message: string } | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: getAdminListOrdersQueryKey() });

  const updateOrder = useAdminUpdateOrder({
    mutation: {
      onSuccess: () => {
        invalidate();
        setSaved(true);
        window.setTimeout(() => setSaved(false), 2000);
      },
    },
  });

  const shipOrder = useAdminShipOrder({
    mutation: {
      onSuccess: (updated) => {
        setStatus(updated.status);
        setTrackingNumber(updated.trackingNumber ?? '');
        setTrackingUrl(updated.trackingUrl ?? '');
        setShipment({ shipmentId: updated.shiprocketShipmentId ?? null, courier: updated.courierName ?? null, pickup: updated.pickupScheduledFor ?? null });
        setShipError(null);
        invalidate();
      },
      onError: (err) => { setShipError(err instanceof Error ? err.message : 'Could not create the shipment.'); invalidate(); },
    },
  });

  const schedulePickup = async () => {
    setShipError(null);
    setPickupBusy(true);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/schedule-pickup`, { method: 'POST', credentials: 'same-origin' });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? 'Could not schedule the pickup.');
      setShipment((current) => ({ ...current, pickup: data.pickupScheduledFor ?? 'Requested' }));
      invalidate();
    } catch (err) {
      setShipError(err instanceof Error ? err.message : 'Could not schedule the pickup.');
    } finally {
      setPickupBusy(false);
    }
  };

  const sendTrackingToCustomer = async () => {
    setTrackingResult(null);
    if (trackingNumber.trim().length < 5) {
      setTrackingResult({ ok: false, message: 'Enter the India Post tracking number first.' });
      return;
    }
    setSendingTracking(true);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/send-tracking`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ trackingNumber }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? 'Could not send the tracking details.');
      setStatus(data.order.status);
      setTrackingNumber(data.order.trackingNumber ?? '');
      setTrackingUrl(data.order.trackingUrl ?? '');
      invalidate();
      const channels = [data.notified.whatsapp ? 'WhatsApp' : null, data.notified.email ? 'email' : null].filter(Boolean).join(' and ');
      setTrackingResult({
        ok: true,
        message: channels
          ? `${data.resent ? 'Tracking re-sent' : 'Order marked shipped and tracking sent'} to ${order.customerName} by ${channels}.`
          : "Order marked shipped, but WhatsApp and email aren't set up, so nothing was sent.",
      });
    } catch (err) {
      setTrackingResult({ ok: false, message: err instanceof Error ? err.message : 'Could not send the tracking details.' });
    } finally {
      setSendingTracking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#3a161e]/45 backdrop-blur-[2px] sm:items-center" role="dialog" aria-modal="true">
      <div className="sheet-in flex max-h-[92vh] w-full max-w-[680px] flex-col overflow-hidden rounded-t-[1.5rem] bg-[#fdf8f1] sm:rounded-[1.5rem]">
        <div className="flex items-center justify-between border-b border-[#decdb9] px-6 py-4">
          <div>
            <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">Order</p>
            <h2 className="serif text-xl text-[#67232d]">{order.orderNumber}</h2>
            {order.invoiceNumber ? <p className="mono mt-0.5 text-[10px] uppercase tracking-[.14em] text-[#9a7564]" data-testid="text-invoice-number">Bill no. {order.invoiceNumber}</p> : null}
          </div>
          <div className="flex items-center gap-2">
            {onEdit ? (
              <button type="button" onClick={onEdit} className="rounded-full border border-[#decdb9] px-4 py-2 text-xs font-semibold uppercase tracking-[.1em] text-[#67232d] hover:border-[#c9a15a]" data-testid="button-edit-order">
                Edit order
              </button>
            ) : null}
            <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full text-[#67232d] hover:bg-[#efe1d2]" data-testid="button-close-order-detail">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto px-6 py-5">
          <div className="grid gap-4">
            <div className="rounded-xl border border-[#decdb9] bg-white p-4" data-testid="card-customer-delivery">
              <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Customer & delivery address</p>
              <p className="mt-2 text-sm font-semibold text-[#67232d]">{order.customerName}</p>
              {order.address.trim() ? (
                <p className="mt-1.5 flex items-start gap-1.5 whitespace-pre-line text-xs text-[#775e53]"><MapPin size={12} className="mt-0.5 shrink-0" /> <span>{[order.address, order.city, order.state].filter(Boolean).join(', ')} {order.pincode}</span></p>
              ) : (
                <p className="mt-1.5 text-xs text-[#9a7564]">No delivery address (collected in store)</p>
              )}
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#775e53]"><Phone size={12} /> {order.phone || 'No mobile number'}</p>
            </div>
            {order.billingAddress ? (
              <div className="rounded-xl border border-[#decdb9] bg-white p-4 sm:col-span-2">
                <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Billing address</p>
                <p className="mt-2 flex items-start gap-1.5 text-xs text-[#775e53]"><MapPin size={12} className="mt-0.5 shrink-0" /> {order.billingAddress}, {order.billingCity}{order.billingState ? `, ${order.billingState}` : ''} {order.billingPincode}</p>
              </div>
            ) : null}
          </div>

          {order.notes ? (
            <div className="mt-4 rounded-xl border border-[#decdb9] bg-white p-4">
              <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Delivery notes</p>
              <p className="mt-2 flex items-start gap-1.5 text-xs text-[#775e53]"><StickyNote size={12} className="mt-0.5 shrink-0" /> {order.notes}</p>
            </div>
          ) : null}

          <div className="mt-4 rounded-xl border border-[#decdb9] bg-white p-4" data-testid="card-order-info">
            <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Order details</p>
            <dl className="mt-3 grid gap-x-6 gap-y-2.5 text-xs sm:grid-cols-2">
              <div><dt className="text-[#9a7564]">Placed on</dt><dd className="font-semibold text-[#67232d]" data-testid="text-order-placed-at">{new Date(order.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })}</dd></div>
              <div><dt className="text-[#9a7564]">Bill no.</dt><dd className="font-semibold text-[#67232d]">{order.invoiceNumber ?? '—'}</dd></div>
              <div><dt className="text-[#9a7564]">Payment</dt><dd className="font-semibold text-[#67232d]">{order.paymentMethod} · <span className="capitalize">{order.paymentStatus}</span></dd></div>
              <div><dt className="text-[#9a7564]">Razorpay payment ID</dt><dd className="break-all font-semibold text-[#67232d]">{order.razorpayPaymentId ?? '—'}</dd></div>
              <div><dt className="text-[#9a7564]">Customer email</dt><dd className="break-all font-semibold text-[#67232d]">{order.email ?? '—'}</dd></div>
              <div><dt className="text-[#9a7564]">Delivery</dt><dd className="font-semibold text-[#67232d]">{order.shippingMethod === 'shiprocket' ? 'Fast delivery (Shiprocket)' : order.shippingMethod === 'india_post' ? 'Standard delivery (India Post)' : order.shippingMethod === 'transport' ? `${order.courierName || 'Other transport'}${order.trackingNumber ? ` · LR ${order.trackingNumber}` : ''}` : 'Collected in store'}</dd></div>
              <div><dt className="text-[#9a7564]">Order source</dt><dd className="font-semibold text-[#67232d]">{order.source === 'offline' ? 'Offline (added by hand)' : 'Website'}</dd></div>
            </dl>
          </div>

          <div className="mt-4 rounded-xl border border-[#decdb9] bg-white p-4">
            <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Items</p>
            <div className="mt-3 space-y-2">
              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between text-sm text-[#67232d]">
                  <span>{item.name} × {item.quantity}</span>
                  <span className="mono">{formatPrice(item.price * item.quantity)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-1.5 border-t border-[#decdb9] pt-3 text-xs text-[#775e53]">
              <div className="flex justify-between"><span>Subtotal</span><span className="mono">{formatPrice(order.subtotal)}</span></div>
              <div className="flex justify-between"><span>Shipping</span><span className="mono">{order.shippingFee === 0 ? 'Free' : formatPrice(order.shippingFee)}</span></div>
              {(order.packagingFee ?? 0) > 0 ? <div className="flex justify-between"><span>Packaging</span><span className="mono">{formatPrice(order.packagingFee ?? 0)}</span></div> : null}
              <div className="flex justify-between text-sm font-semibold text-[#67232d]"><span>Total</span><span className="mono">{formatPrice(order.total)}</span></div>
            </div>
            <p className="mt-2 text-xs text-[#9a7564]">Paid via {order.paymentMethod}</p>
          </div>

          {order.status === 'draft' ? (
          // A draft has no bill yet and must not be shipped - it is finished from "Edit order" once paid.
          <div className="mt-4 rounded-xl border border-dashed border-[#9a7564] bg-[#f8f1e8] p-4" data-testid="card-order-draft">
            <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Draft — waiting for payment</p>
            <p className="mt-2 text-xs text-[#775e53]">This order has no bill number yet and isn't counted in sales. When the payment comes in, open <span className="font-semibold">Edit order</span> and press <span className="font-semibold">Payment received — finish order</span>. It then gets its bill number and invoice and can be shipped like any other order.</p>
          </div>
          ) : canShip ? (
          <div className="mt-4 rounded-xl border border-[#decdb9] bg-white p-4">
            <div className="flex items-center justify-between">
              <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Fulfillment</p>
              <span className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[.1em] ${order.shippingMethod === 'shiprocket' ? 'bg-[#c9a15a]/20 text-[#8a5a2b]' : 'bg-[#67232d]/10 text-[#67232d]'}`}>
                {carrierLabel(order.shippingMethod)}
              </span>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Status</span>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="mt-2 w-full rounded-lg border border-[#decdb9] bg-transparent px-3 py-2 text-sm capitalize outline-none" data-testid="select-order-status">
                  {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              {order.shippingMethod !== 'shiprocket' ? null : (
                <>
              <label className="block">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Tracking number</span>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="e.g. EE123456789IN"
                  className="mt-2 w-full rounded-lg border border-[#decdb9] bg-transparent px-3 py-2 text-sm outline-none"
                  data-testid="input-order-tracking-number"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Tracking link (optional)</span>
                <input
                  type="text"
                  value={trackingUrl}
                  onChange={(e) => setTrackingUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-2 w-full rounded-lg border border-[#decdb9] bg-transparent px-3 py-2 text-sm outline-none"
                  data-testid="input-order-tracking-url"
                />
              </label>
                </>
              )}
            </div>

            {order.shippingMethod === 'shiprocket' && shipment.shipmentId && trackingNumber ? (
              <div className="mt-3 rounded-lg bg-[#f8f1e8] px-4 py-3 text-xs text-[#67232d]" data-testid="card-awb">
                <p><span className="text-[#9a7564]">AWB number:</span> <span className="mono font-semibold" data-testid="text-awb">{trackingNumber}</span></p>
                {shipment.courier ? <p className="mt-1"><span className="text-[#9a7564]">Courier:</span> <span className="font-semibold">{shipment.courier}</span></p> : null}
                <p className="mt-1"><span className="text-[#9a7564]">Pickup:</span> <span className="font-semibold">{shipment.pickup ?? 'Not scheduled yet'}</span></p>
              </div>
            ) : null}

            {order.shippingMethod === 'shiprocket' && order.courierName && !shipment.shipmentId ? (
              <p className="mt-3 rounded-lg bg-[#f8f1e8] px-4 py-3 text-xs text-[#67232d]" data-testid="text-chosen-courier">
                The customer chose <span className="font-semibold">{order.courierName}</span> and paid {order.shippingFee > 0 ? <span className="font-semibold">₹{order.shippingFee}</span> : 'the'} shipping. Press “Create shipment via Shiprocket” to book it with that courier.
              </p>
            ) : null}

            {order.trackingUrl ? (
              <a href={order.trackingUrl} target="_blank" rel="noreferrer" className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#b83a36]">
                <ExternalLink size={12} /> Open current tracking link
              </a>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-[#775e53]">
                <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Copies to print</span>
                <input type="number" min={1} max={20} value={copies} onChange={(e) => setCopies(e.target.value)} className="w-16 rounded-lg border border-[#decdb9] bg-white px-2 py-1.5 text-center text-sm outline-none" data-testid="input-print-copies" />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => updateOrder.mutate({ id: order.id, data: { status, trackingNumber: trackingNumber || null, trackingUrl: trackingUrl || null } })}
                disabled={updateOrder.isPending}
                className="flex items-center gap-2 rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60"
                data-testid="button-save-order"
              >
                {updateOrder.isPending ? 'Saving…' : saved ? 'Saved' : 'Save changes'} <Check size={14} />
              </button>

              {order.shippingMethod === 'shiprocket' ? (
                shipment.shipmentId && trackingNumber ? (
                  <>
                    <a
                      href={`/api/admin/orders/${order.id}/awb-label?copies=${copiesParam}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-full border border-[#c9a15a] bg-[#c9a15a]/10 px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#8a5a2b]"
                      data-testid="link-download-awb"
                    >
                      Download AWB label <ExternalLink size={14} />
                    </a>
                    <button
                      type="button"
                      onClick={schedulePickup}
                      disabled={pickupBusy || Boolean(shipment.pickup)}
                      className="flex items-center gap-2 rounded-full border border-[#c9a15a] bg-[#c9a15a]/10 px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#8a5a2b] disabled:opacity-60"
                      data-testid="button-schedule-pickup"
                    >
                      {pickupBusy ? 'Scheduling…' : shipment.pickup ? 'Pickup scheduled' : 'Schedule pickup'} <Send size={14} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setShipError(null); shipOrder.mutate({ id: order.id }); }}
                    disabled={shipOrder.isPending}
                    className="flex items-center gap-2 rounded-full border border-[#c9a15a] bg-[#c9a15a]/10 px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#8a5a2b] disabled:opacity-60"
                    data-testid="button-create-shipment"
                  >
                    {shipOrder.isPending ? 'Creating shipment…' : shipment.shipmentId ? 'Generate AWB' : 'Create shipment via Shiprocket'} <Send size={14} />
                  </button>
                )
              ) : null}

              <PrintBillButton orderId={order.id} copies={copiesParam} />
              <a
                href={`/api/admin/orders/${order.id}/invoice?copies=${copiesParam}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-full border border-[#decdb9] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#67232d]"
                data-testid="link-download-invoice"
              >
                Download <ExternalLink size={14} />
              </a>
            </div>
            {shipError ? <p className="mt-3 text-xs text-[#b83a36]" data-testid="text-ship-error">{shipError}</p> : null}
            {order.shippingMethod === 'india_post' ? (
              <div className="mt-4 rounded-xl border border-[#c9a15a]/50 bg-[#c9a15a]/10 p-4">
                <p className="text-xs leading-relaxed text-[#775e53]">India Post orders are booked manually. After dispatching the parcel, enter the tracking code and send it. The order is marked shipped and the customer gets the code with the India Post tracking page by WhatsApp{order.email ? ' and email' : ''}.</p>
                <label className="mt-3 block">
                  <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">India Post tracking code</span>
                  <input
                    type="text"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    placeholder="e.g. EE123456789IN"
                    className="mt-2 w-full rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-sm uppercase outline-none"
                    data-testid="input-india-post-tracking-code"
                  />
                </label>
                <button
                  type="button"
                  onClick={sendTrackingToCustomer}
                  disabled={sendingTracking || order.status === 'cancelled'}
                  className="mt-3 flex items-center gap-2 rounded-full bg-[#b83a36] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#fdf8f1] disabled:opacity-60"
                  data-testid="button-send-tracking"
                >
                  {sendingTracking ? 'Sending…' : order.status === 'shipped' || order.status === 'delivered' ? 'Resend tracking to customer' : 'Send tracking to customer'} <Send size={14} />
                </button>
                {trackingResult ? (
                  <p className={`mt-3 text-xs ${trackingResult.ok ? 'text-[#2f6b3f]' : 'text-[#b83a36]'}`} data-testid="text-send-tracking-result">{trackingResult.message}</p>
                ) : null}
              </div>
            ) : null}
          </div>
          ) : (
          <div className="mt-4 rounded-xl border border-[#decdb9] bg-white p-4" data-testid="card-order-readonly">
            <div className="flex items-center justify-between">
              <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Fulfillment</p>
              <span className="rounded-full bg-[#67232d]/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-[.1em] text-[#67232d]">{carrierLabel(order.shippingMethod)}</span>
            </div>
            <p className="mt-3 text-xs text-[#775e53]">Status: <span className={`rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-[.1em] ${STATUS_STYLES[order.status] ?? ''}`}>{order.status}</span></p>
            {order.trackingNumber ? <p className="mt-2 text-xs text-[#775e53]">Tracking: <span className="mono font-semibold text-[#67232d]">{order.trackingNumber}</span></p> : null}
            {can('orders.invoice') ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-[#775e53]">
                  <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Copies to print</span>
                  <input type="number" min={1} max={20} value={copies} onChange={(e) => setCopies(e.target.value)} className="w-16 rounded-lg border border-[#decdb9] bg-white px-2 py-1.5 text-center text-sm outline-none" />
                </label>
                <PrintBillButton orderId={order.id} copies={copiesParam} />
                <a href={`/api/admin/orders/${order.id}/invoice?copies=${copiesParam}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-full border border-[#decdb9] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#67232d]" data-testid="link-download-invoice">
                  Download <ExternalLink size={14} />
                </a>
              </div>
            ) : null}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Prints the bill straight from the admin panel: the PDF loads in a hidden frame and the browser's print
// dialog opens on it, so there's no download-then-open step. If the browser can't print a PDF from a
// frame (some phones), the PDF opens in a new tab instead.
let printFrame: HTMLIFrameElement | null = null;
async function printPdf(url: string) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not load the bill.');
  const blobUrl = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'application/pdf' }));
  if (printFrame) { URL.revokeObjectURL(printFrame.src); printFrame.remove(); }
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
  printFrame = frame;
  await new Promise<void>((resolve) => {
    frame.onload = () => {
      // The PDF viewer needs a moment after load before it can print.
      window.setTimeout(() => {
        try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
        catch { window.open(blobUrl, '_blank'); }
        resolve();
      }, 400);
    };
    frame.src = blobUrl;
    document.body.appendChild(frame);
  });
}

function PrintBillButton({ orderId, copies }: { orderId: string; copies: string | number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const print = async () => {
    setBusy(true); setError(null);
    try { await printPdf(`/api/admin/orders/${orderId}/invoice?copies=${copies}`); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not print the bill.'); }
    finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" onClick={() => void print()} disabled={busy} className="flex items-center gap-2 rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60" data-testid="button-print-invoice">
        <Printer size={14} /> {busy ? 'Preparing…' : 'Print bill'}
      </button>
      {error ? <p className="w-full text-xs text-[#b83a36]">{error}</p> : null}
    </>
  );
}

// The finance team's sheet, in the exact column order they use (two columns are both headed "Items":
// the first is the item list, the second the number of items). Weight is in kg.
// The tax amounts come from the server using the same maths as the invoice, so the sheet agrees with the bills.
type ExportColumn = { header: string; width: number; money?: boolean; value: (order: OrderWithItems) => string | number };
const EXPORT_COLUMNS: ExportColumn[] = [
  { header: 'Order No.', width: 10, value: (o) => o.orderNumber },
  { header: 'Bill no.', width: 10, value: (o) => o.invoiceNumber ?? '' },
  { header: 'Date', width: 12, value: (o) => new Date(o.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) },
  { header: 'Weight', width: 9, value: (o) => kg(orderWeightGrams(o)) },
  { header: 'Taxable value', width: 13, money: true, value: (o) => o.taxableValue },
  { header: 'CGST', width: 10, money: true, value: (o) => o.cgstAmount },
  { header: 'SGST', width: 10, money: true, value: (o) => o.sgstAmount },
  { header: 'IGST', width: 10, money: true, value: (o) => o.igstAmount },
  { header: 'Shipping charge', width: 14, money: true, value: (o) => o.shippingFee },
  { header: 'Packaging charge', width: 15, money: true, value: (o) => o.packagingFee ?? 0 },
  { header: 'Invoice total', width: 13, money: true, value: (o) => o.total },
  { header: 'Items', width: 60, value: (o) => o.items.map((item) => `${item.quantity}x ${item.name}`).join(', ') },
  { header: 'Customer', width: 24, value: (o) => o.customerName },
  { header: 'Tracking ID', width: 18, value: (o) => o.trackingNumber ?? '' },
  { header: 'Payment method', width: 15, value: (o) => o.paymentMethod },
  { header: 'Payment status', width: 14, value: (o) => o.paymentStatus },
  { header: 'Razorpay payment ID', width: 22, value: (o) => o.razorpayPaymentId ?? '' },
  { header: 'Items', width: 7, value: (o) => o.items.reduce((count, item) => count + item.quantity, 0) },
  { header: 'Delivery via', width: 12, value: (o) => carrierLabel(o.shippingMethod) },
  { header: 'Courier', width: 18, value: (o) => o.courierName ?? '' },
  { header: 'Source', width: 10, value: (o) => (o.source === 'offline' ? 'Offline' : 'Website') },
  { header: 'Phone', width: 15, value: (o) => o.phone },
  { header: 'Email', width: 26, value: (o) => o.email ?? '' },
  { header: 'Ship to - address', width: 40, value: (o) => o.address },
  { header: 'Ship to - city', width: 16, value: (o) => o.city },
  { header: 'Ship to - state', width: 16, value: (o) => o.state ?? '' },
  { header: 'Ship to - pincode', width: 11, value: (o) => o.pincode },
  { header: 'Bill to - address', width: 40, value: (o) => o.billingAddress ?? '' },
  { header: 'Bill to - city', width: 16, value: (o) => o.billingCity ?? '' },
  { header: 'Bill to - state', width: 16, value: (o) => o.billingState ?? '' },
  { header: 'Bill to - pincode', width: 11, value: (o) => o.billingPincode ?? '' },
];

function exportOrdersToExcel(orders: OrderWithItems[], fileSuffix?: string) {
  // Built row by row (not from objects) because two columns share the header "Items".
  const worksheet = XLSX.utils.aoa_to_sheet([
    EXPORT_COLUMNS.map((column) => column.header),
    ...orders.map((order) => EXPORT_COLUMNS.map((column) => column.value(order))),
  ]);
  // Readable column widths (characters), and money columns formatted with two decimals.
  worksheet['!cols'] = EXPORT_COLUMNS.map((column) => ({ wch: column.width }));
  EXPORT_COLUMNS.forEach((column, c) => {
    if (!column.money) return;
    for (let r = 1; r <= orders.length; r++) {
      const cell = worksheet[XLSX.utils.encode_cell({ r, c })];
      if (cell) cell.z = '#,##0.00';
    }
  });

  // A second sheet with the totals, so the data sheet stays clean for pivots and imports.
  const sum = (pick: (o: OrderWithItems) => number) => Math.round(orders.reduce((total, o) => total + pick(o), 0) * 100) / 100;
  const summary = XLSX.utils.json_to_sheet([
    { Item: 'Orders', Amount: orders.length },
    { Item: 'Taxable value', Amount: sum((o) => o.taxableValue) },
    { Item: 'SGST', Amount: sum((o) => o.sgstAmount) },
    { Item: 'CGST', Amount: sum((o) => o.cgstAmount) },
    { Item: 'IGST', Amount: sum((o) => o.igstAmount) },
    { Item: 'Shipping charge', Amount: sum((o) => o.shippingFee) },
    { Item: 'Packaging charge', Amount: sum((o) => o.packagingFee ?? 0) },
    { Item: 'Invoice total', Amount: sum((o) => o.total) },
  ]);
  summary['!cols'] = [{ wch: 20 }, { wch: 16 }];
  for (let r = 2; r <= 8; r++) { const cell = summary[XLSX.utils.encode_cell({ r, c: 1 })]; if (cell) cell.z = '#,##0.00'; }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Orders');
  XLSX.utils.book_append_sheet(workbook, summary, 'Totals');
  const date = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `gayathri-coffee-orders-${fileSuffix ?? date}.xlsx`);
}

// One sheet grouped by ship-to state: the state as a heading row, then its orders, then a subtotal row.
// Same spelling in different cases/spacing counts as one state; orders with no state go last.
function exportOrdersByStateToExcel(orders: OrderWithItems[], fileSuffix?: string) {
  const groups = new Map<string, { name: string; orders: OrderWithItems[] }>();
  for (const order of orders) {
    const key = placeKey(order.state);
    const group = groups.get(key) ?? { name: key ? order.state!.trim() : 'State not recorded', orders: [] };
    group.orders.push(order);
    groups.set(key, group);
  }
  const sorted = [...groups.entries()].sort(([ak, a], [bk, b]) => (ak === '' ? 1 : bk === '' ? -1 : a.name.localeCompare(b.name)));

  // Same 31 columns, in the same order, as the main order export.
  const columns = EXPORT_COLUMNS.map((column) => column.header);
  const WEIGHT_COL = EXPORT_COLUMNS.findIndex((column) => column.header === 'Weight');
  const COUNT_COL = EXPORT_COLUMNS.findLastIndex((column) => column.header === 'Items'); // the number-of-items column
  const MONEY_COLS = EXPORT_COLUMNS.flatMap((column, c) => (column.money ? [c] : []));
  const round = (n: number) => Math.round(n * 100) / 100;
  const qtyOf = (o: OrderWithItems) => o.items.reduce((s, item) => s + item.quantity, 0);
  const sumOf = (list: OrderWithItems[], pick: (o: OrderWithItems) => number) => round(list.reduce((s, o) => s + pick(o), 0));
  // Subtotal row: label in the first column, sums under weight, money columns and item count.
  const totalsRow = (label: string, list: OrderWithItems[]) => EXPORT_COLUMNS.map((column, c): string | number => {
    if (c === 0) return label;
    if (c === WEIGHT_COL) return kg(list.reduce((s, o) => s + orderWeightGrams(o), 0));
    if (c === COUNT_COL) return sumOf(list, qtyOf);
    if (column.money) return sumOf(list, (o) => Number(column.value(o)) || 0);
    return '';
  });
  const aoa: (string | number)[][] = [];
  const headingRows: number[] = [];
  const numberRows: number[] = []; // rows holding weight / money values
  for (const [, group] of sorted) {
    const groupGrams = group.orders.reduce((s, o) => s + orderWeightGrams(o), 0);
    headingRows.push(aoa.length);
    aoa.push([`${group.name} (${group.orders.length} order${group.orders.length === 1 ? '' : 's'} · ${formatKg(groupGrams)})`]);
    aoa.push(columns);
    for (const order of group.orders) {
      numberRows.push(aoa.length);
      aoa.push(EXPORT_COLUMNS.map((column) => column.value(order)));
    }
    numberRows.push(aoa.length);
    aoa.push(totalsRow(`Total - ${group.name}`, group.orders));
    aoa.push([]);
  }
  numberRows.push(aoa.length);
  aoa.push(totalsRow('Grand total', orders));

  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = EXPORT_COLUMNS.map((column) => ({ wch: column.width }));
  worksheet['!merges'] = headingRows.map((r) => ({ s: { r, c: 0 }, e: { r, c: columns.length - 1 } }));
  for (const r of numberRows) {
    const w = worksheet[XLSX.utils.encode_cell({ r, c: WEIGHT_COL })]; if (w) w.z = '#,##0.000';
    for (const c of MONEY_COLS) { const cell = worksheet[XLSX.utils.encode_cell({ r, c })]; if (cell) cell.z = '#,##0.00'; }
  }

  // One line per state: how many orders, how much they weigh, and the money and tax totals.
  const summaryRows: (string | number)[][] = [['State', 'Orders', 'Total quantity', 'Total weight (kg)', 'Total price (with shipping)', 'Total price (without shipping)', 'CGST', 'SGST', 'IGST']];
  const summaryLine = (name: string, list: OrderWithItems[]) => [name, list.length, sumOf(list, qtyOf), kg(list.reduce((s, o) => s + orderWeightGrams(o), 0)), sumOf(list, (o) => o.total), sumOf(list, (o) => o.total - o.shippingFee), sumOf(list, (o) => o.cgstAmount), sumOf(list, (o) => o.sgstAmount), sumOf(list, (o) => o.igstAmount)];
  for (const [, group] of sorted) summaryRows.push(summaryLine(group.name, group.orders));
  summaryRows.push(summaryLine('All states', orders));
  const summary = XLSX.utils.aoa_to_sheet(summaryRows);
  summary['!cols'] = [24, 10, 14, 18, 16, 16, 12, 12, 12].map((wch) => ({ wch }));
  for (let r = 1; r < summaryRows.length; r++) {
    const w = summary[XLSX.utils.encode_cell({ r, c: 3 })]; if (w) w.z = '#,##0.000';
    for (let c = 4; c <= 8; c++) { const m = summary[XLSX.utils.encode_cell({ r, c })]; if (m) m.z = '#,##0.00'; }
  }

  // What to pack for each state: the same product and pack size added up across all its orders.
  const itemRows: (string | number)[][] = [['State', 'Product', 'Pack size', 'Quantity', 'Weight (kg)']];
  for (const [, group] of sorted) {
    const lines = new Map<string, { product: string; size: string; quantity: number; grams: number }>();
    for (const order of group.orders) {
      for (const item of order.items) {
        const pack = itemPack(item.name);
        const lineKey = `${pack.product}|${pack.size ?? ''}`;
        const line = lines.get(lineKey) ?? { product: pack.product, size: pack.size ?? '-', quantity: 0, grams: 0 };
        line.quantity += item.quantity;
        line.grams += pack.grams * item.quantity;
        lines.set(lineKey, line);
      }
    }
    for (const line of [...lines.values()].sort((a, b) => a.product.localeCompare(b.product))) itemRows.push([group.name, line.product, line.size, line.quantity, kg(line.grams)]);
  }
  const itemsSheet = XLSX.utils.aoa_to_sheet(itemRows);
  itemsSheet['!cols'] = [24, 50, 12, 10, 14].map((wch) => ({ wch }));
  for (let r = 1; r < itemRows.length; r++) { const w = itemsSheet[XLSX.utils.encode_cell({ r, c: 4 })]; if (w) w.z = '#,##0.000'; }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'State wise');
  XLSX.utils.book_append_sheet(workbook, summary, 'State summary');
  XLSX.utils.book_append_sheet(workbook, itemsSheet, 'Items by state');
  XLSX.writeFile(workbook, `gayathri-coffee-orders-by-state-${fileSuffix ?? new Date().toISOString().slice(0, 10)}.xlsx`);
}

// A short sheet for the dispatch desk: just who, which order and which tracking number.
function exportTrackingToExcel(orders: OrderWithItems[], fileSuffix?: string) {
  const rows = orders.map((order) => ({
    'Order number': order.orderNumber,
    'Bill number': order.invoiceNumber ?? '',
    Name: order.customerName,
    'Tracking number': order.trackingNumber ?? '',
  }));
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Tracking');
  XLSX.writeFile(workbook, `gayathri-coffee-tracking-${fileSuffix ?? new Date().toISOString().slice(0, 10)}.xlsx`);
}

type ChatSummary = {
  phone: string;
  name: string | null;
  lastMessage: string;
  lastAt: string;
  needsReply: boolean;
  needsHuman: boolean;
  windowOpen: boolean;
  windowEndsAt: string | null;
};

type ChatMessage = {
  id: string;
  direction: 'in' | 'out' | 'note';
  kind: 'customer' | 'bot' | 'team' | 'template' | 'handoff';
  body: string | null;
  templateName: string | null;
  status: string | null;
  at: string;
};

type ChatThread = {
  phone: string;
  name: string | null;
  windowOpen: boolean;
  windowEndsAt: string | null;
  orders: { orderNumber: string; status: string; total: number; createdAt: string }[];
  messages: ChatMessage[];
};

// ------------------------------------------------------------------ Users (customers)
type CustomerRow = { phone: string; name: string; email: string | null; city: string; state: string | null; orders: number; spent: number; firstOrderAt: string; lastOrderAt: string; website: number; offline: number; hasAccount: boolean; lastLoginAt: string | null };
type CustomerSort = 'recent' | 'spent' | 'orders' | 'name';

// Everyone who has ordered, one row per mobile number. "My orders" shows whether they have signed in to
// the website with a WhatsApp code to see their orders.
function CustomersTab() {
  const { data: customers, isLoading, error } = useQuery({
    queryKey: ['admin-customers'],
    queryFn: async () => {
      const res = await fetch('/api/admin/customers', { credentials: 'same-origin' });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? 'Could not load customers.');
      return data as CustomerRow[];
    },
  });
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<CustomerSort>('recent');
  const [onlyAccounts, setOnlyAccounts] = useState(false);

  const q = search.trim().toLowerCase();
  const rows = (customers ?? [])
    .filter((c) => !onlyAccounts || c.hasAccount)
    .filter((c) => !q || [c.name, c.phone, c.email, c.city, c.state].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) =>
      sort === 'spent' ? b.spent - a.spent
      : sort === 'orders' ? b.orders - a.orders
      : sort === 'name' ? a.name.localeCompare(b.name)
      : b.lastOrderAt.localeCompare(a.lastOrderAt));
  const withAccount = (customers ?? []).filter((c) => c.hasAccount).length;
  const repeat = (customers ?? []).filter((c) => c.orders > 1).length;
  const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

  const exportCustomers = () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Name', 'Phone', 'Email', 'City', 'State', 'Orders', 'Website orders', 'Offline orders', 'Total spent', 'First order', 'Last order', 'Signed in to My orders', 'Last sign-in'],
      ...rows.map((c) => [c.name, c.phone, c.email ?? '', c.city, c.state ?? '', c.orders, c.website, c.offline, c.spent, date(c.firstOrderAt), date(c.lastOrderAt), c.hasAccount ? 'Yes' : 'No', c.lastLoginAt ? date(c.lastLoginAt) : '']),
    ]);
    sheet['!cols'] = [24, 13, 26, 16, 16, 8, 14, 14, 12, 13, 13, 20, 13].map((wch) => ({ wch }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Customers');
    XLSX.writeFile(book, `gayathri-coffee-customers-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const stat = (label: string, value: string | number) => (
    <div className="rounded-xl border border-[#decdb9] bg-white px-4 py-3">
      <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">{label}</p>
      <p className="serif mt-1 text-2xl text-[#67232d]">{value}</p>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-8" data-testid="tab-users">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="serif text-2xl text-[#67232d]">Users</h2>
          <p className="mt-1 text-xs text-[#9a7564]">Every customer who has ordered, by mobile number. Customers sign in to <span className="font-semibold">My orders</span> on the website with a WhatsApp code to see their orders, tracking and invoices.</p>
        </div>
        <button type="button" onClick={exportCustomers} disabled={!rows.length} className="rounded-full border border-[#decdb9] px-4 py-2 text-xs font-semibold uppercase tracking-[.1em] text-[#67232d] hover:border-[#c9a15a] disabled:opacity-50" data-testid="button-export-customers">Export</button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stat('Customers', customers?.length ?? '–')}
        {stat('Repeat customers', customers ? repeat : '–')}
        {stat('Signed in to My orders', customers ? withAccount : '–')}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, email, city" className="min-w-[200px] flex-1 rounded-full border border-[#decdb9] bg-white px-4 py-2 text-sm outline-none focus:border-[#c9a15a]" data-testid="input-search-customers" />
        <select value={sort} onChange={(e) => setSort(e.target.value as CustomerSort)} className="rounded-full border border-[#decdb9] bg-white px-3 py-2 text-xs text-[#67232d] outline-none">
          <option value="recent">Latest order first</option>
          <option value="spent">Highest spend</option>
          <option value="orders">Most orders</option>
          <option value="name">Name A–Z</option>
        </select>
        <label className="flex items-center gap-2 text-xs text-[#775e53]"><input type="checkbox" checked={onlyAccounts} onChange={(e) => setOnlyAccounts(e.target.checked)} /> Signed in only</label>
      </div>

      {error ? <p className="mt-4 text-sm text-[#b83a36]">{error instanceof Error ? error.message : 'Could not load customers.'}</p> : null}
      {isLoading ? <p className="mt-6 text-sm text-[#9a7564]">Loading customers…</p> : null}

      <div className="mt-4 space-y-2">
        {rows.map((c) => (
          <div key={c.phone} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 rounded-[1.25rem] border border-[#decdb9] bg-white p-3.5 sm:p-4" data-testid={`row-customer-${c.phone}`}>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#67232d]">{c.name}</p>
              <p className="truncate text-xs text-[#9a7564]">
                <a href={`https://wa.me/91${c.phone}`} target="_blank" rel="noreferrer" className="mono hover:text-[#b83a36]">+91 {c.phone}</a>
                {c.email ? ` · ${c.email}` : ''}{c.city ? ` · ${c.city}` : ''}
              </p>
            </div>
            <div className="text-right">
              <p className="mono text-sm text-[#67232d]">{formatPrice(c.spent)}</p>
              <p className="text-[11px] text-[#9a7564]">{c.orders} order{c.orders === 1 ? '' : 's'}</p>
            </div>
            <div className="col-span-2 flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-[#775e53]">
              <span>Last order {date(c.lastOrderAt)}</span>
              {c.orders > 1 ? <span className="rounded-full bg-[#c9a15a]/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[#8a5a2b]">Repeat</span> : null}
              {c.offline > 0 ? <span className="rounded-full bg-[#2f6b3f]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[#2f6b3f]">{c.offline} offline</span> : null}
              {c.hasAccount
                ? <span className="rounded-full bg-[#67232d]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[#67232d]">My orders · signed in {c.lastLoginAt ? date(c.lastLoginAt) : ''}</span>
                : null}
            </div>
          </div>
        ))}
        {customers && rows.length === 0 ? <p className="py-8 text-center text-sm text-[#9a7564]">No customers match.</p> : null}
      </div>
    </div>
  );
}

async function chatFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/admin/whatsapp${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? 'Something went wrong. Please try again.');
  return data as T;
}

const prettyPhone = (phone: string) => (phone.length === 12 && phone.startsWith('91') ? `+91 ${phone.slice(2)}` : `+${phone}`);

function timeAgo(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatLeft(msLeft: number): string {
  const totalMinutes = Math.max(0, Math.floor(msLeft / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

// Re-renders every 30s so the 24-hour countdown stays accurate while the tab is open.
function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function WindowBadge({ chat, now }: { chat: { windowOpen: boolean; windowEndsAt: string | null }; now: number }) {
  const msLeft = chat.windowEndsAt ? new Date(chat.windowEndsAt).getTime() - now : 0;
  if (!chat.windowOpen || msLeft <= 0) {
    return <span className="rounded-full bg-[#decdb9]/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[#775e53]">Window closed</span>;
  }
  const urgent = msLeft < 2 * 60 * 60 * 1000;
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] ${urgent ? 'bg-[#f6d9a8] text-[#8a5a2b]' : 'bg-[#d7ecd9] text-[#2f6b3f]'}`}>
      {formatLeft(msLeft)} left
    </span>
  );
}

function ChatThreadView({ phone, onBack }: { phone: string; onBack: () => void }) {
  const queryClient = useQueryClient();
  const now = useNow();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: thread, isLoading } = useQuery({
    queryKey: ['wa-thread', phone],
    queryFn: () => chatFetch<ChatThread>(`/conversations/${phone}`),
    refetchInterval: 8_000,
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [thread?.messages.length, phone]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['wa-thread', phone] });
    queryClient.invalidateQueries({ queryKey: ['wa-chats'] });
  };

  const send = useMutation({
    mutationFn: (message: string) => chatFetch(`/conversations/${phone}/reply`, { method: 'POST', body: JSON.stringify({ text: message }) }),
    onSuccess: () => { setText(''); setError(null); refresh(); },
    onError: (err) => { setError(err instanceof Error ? err.message : 'Could not send.'); refresh(); },
  });

  const followUp = useMutation({
    mutationFn: () => chatFetch(`/conversations/${phone}/follow-up`, { method: 'POST' }),
    onSuccess: () => { setError(null); setNotice('Follow-up sent. You can reply freely once the customer answers.'); refresh(); },
    onError: (err) => { setNotice(null); setError(err instanceof Error ? err.message : 'Could not send the follow-up.'); },
  });

  const msLeft = thread?.windowEndsAt ? new Date(thread.windowEndsAt).getTime() - now : 0;
  const windowOpen = Boolean(thread?.windowOpen) && msLeft > 0;
  const urgent = windowOpen && msLeft < 2 * 60 * 60 * 1000;

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="chat-thread">
      <div className="flex items-center gap-3 border-b border-[#decdb9] px-4 py-3">
        <button type="button" onClick={onBack} className="grid size-10 place-items-center sm:size-8 rounded-full text-[#67232d] hover:bg-[#efe1d2] md:hidden" aria-label="Back to chats"><ArrowRight size={16} className="rotate-180" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[#67232d]">{thread?.name ?? prettyPhone(phone)}</p>
          <p className="truncate text-xs text-[#9a7564]">{thread?.name ? prettyPhone(phone) : 'Not an existing customer'}</p>
        </div>
        {thread?.orders.length ? (
          <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">
            {thread.orders.slice(0, 3).map((order) => (
              <span key={order.orderNumber} className="rounded-full border border-[#decdb9] px-2.5 py-1 text-[10px] font-semibold text-[#67232d]" title={`${order.status} · ${formatPrice(order.total)}`}>
                #{order.orderNumber} · <span className="capitalize">{order.status}</span>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {windowOpen ? (
        <div className={`border-b px-4 py-2.5 text-xs ${urgent ? 'border-[#f0c987] bg-[#fdf1d8] text-[#8a5a2b]' : 'border-[#cfe5d2] bg-[#eef7ef] text-[#2f6b3f]'}`} data-testid="notice-window-open">
          <strong>{formatLeft(msLeft)} left</strong> to reply freely (until {new Date(thread!.windowEndsAt!).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}).
          {urgent ? ' Reply soon — after this, WhatsApp only allows an approved template message.' : ' WhatsApp allows free replies for 24 hours after the customer’s last message.'}
        </div>
      ) : thread ? (
        <div className="border-b border-[#efc3bd] bg-[#fbeceb] px-4 py-2.5 text-xs text-[#9b2f2a]" data-testid="notice-window-closed">
          <strong>The 24-hour reply window has closed.</strong> WhatsApp only allows an approved template message now. Send the follow-up below — once the customer replies, you can chat freely again.
        </div>
      ) : null}

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-[#f8f1e8] px-4 py-4">
        {isLoading ? <p className="text-sm text-[#9a7564]">Loading…</p> : null}
        {thread?.messages.map((message) => {
          if (message.kind === 'handoff') {
            return (
              <div key={message.id} className="flex justify-center">
                <p className="max-w-[88%] rounded-xl border border-[#efc3bd] bg-[#fbeceb] px-3 py-2 text-center text-[11px] text-[#9b2f2a]" data-testid="note-handoff">
                  <strong>Bot handed this chat to your team:</strong> {message.body}
                </p>
              </div>
            );
          }
          const mine = message.direction === 'out';
          return (
            <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${mine ? (message.kind === 'team' ? 'bg-[#67232d] text-[#f9e7c5]' : 'bg-[#e8dcc8] text-[#4a2a20]') : 'bg-white text-[#67232d]'}`}>
                {mine ? (
                  <p className={`mb-0.5 text-[9px] font-semibold uppercase tracking-[.12em] ${message.kind === 'team' ? 'text-[#c9a15a]' : 'text-[#9a7564]'}`}>
                    {message.kind === 'team' ? 'Team' : message.kind === 'bot' ? 'Auto-reply bot' : 'Template message'}
                  </p>
                ) : null}
                <p className="whitespace-pre-wrap break-words">{message.body ?? (message.templateName ? `Template: ${message.templateName}` : '')}</p>
                <p className={`mt-1 text-right text-[10px] ${mine && message.kind === 'team' ? 'text-[#d8c2a0]' : 'text-[#9a7564]'}`}>
                  {new Date(message.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}
                  {mine && message.status ? ` · ${message.status}` : ''}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-[#decdb9] bg-[#fdf8f1] p-3">
        {error ? <p className="mb-2 text-xs text-[#b83a36]" data-testid="text-chat-error">{error}</p> : null}
        {notice ? <p className="mb-2 text-xs text-[#2f6b3f]">{notice}</p> : null}
        {windowOpen ? (
          <form
            onSubmit={(event) => { event.preventDefault(); if (text.trim() && !send.isPending) send.mutate(text.trim()); }}
            className="flex items-end gap-2"
          >
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); if (text.trim() && !send.isPending) send.mutate(text.trim()); } }}
              rows={2}
              maxLength={4000}
              placeholder="Type your reply… (Enter to send, Shift+Enter for a new line)"
              className="min-h-[44px] flex-1 resize-none rounded-xl border border-[#decdb9] bg-white px-3 py-2 text-sm outline-none focus:border-[#c9a15a]"
              data-testid="input-chat-reply"
            />
            <button type="submit" disabled={!text.trim() || send.isPending} className="flex h-11 items-center gap-2 rounded-full bg-[#67232d] px-5 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-50" data-testid="button-chat-send">
              {send.isPending ? 'Sending…' : 'Send'} <Send size={14} />
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => { setError(null); setNotice(null); followUp.mutate(); }} disabled={followUp.isPending} className="flex w-full items-center justify-center gap-2 rounded-full border border-[#67232d] px-5 py-3 text-xs font-semibold uppercase tracking-[.12em] text-[#67232d] disabled:opacity-60" data-testid="button-chat-follow-up">
            {followUp.isPending ? 'Sending…' : 'Send follow-up template'} <Send size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

type BotKnowledgeEntry = { question: string; keywords: string; answer: string };

function BotKnowledgePanel() {
  const queryClient = useQueryClient();
  const [entries, setEntries] = useState<BotKnowledgeEntry[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["wa-bot-knowledge"],
    queryFn: () => chatFetch<BotKnowledgeEntry[]>("/knowledge"),
  });
  useEffect(() => {
    if (data) setEntries(data);
  }, [data]);
  const save = useMutation({
    mutationFn: () => chatFetch<BotKnowledgeEntry[]>("/knowledge", {
      method: "PUT",
      body: JSON.stringify(entries),
    }),
    onSuccess: (saved) => {
      setEntries(saved);
      setMessage("Bot answers saved.");
      queryClient.invalidateQueries({ queryKey: ["wa-bot-knowledge"] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Could not save bot answers."),
  });
  const patch = (index: number, change: Partial<BotKnowledgeEntry>) =>
    setEntries((current) => current.map((entry, i) => i === index ? { ...entry, ...change } : entry));

  return (
    <section className="mt-5 rounded-2xl border border-[#decdb9] bg-white p-5 sm:p-6" data-testid="panel-bot-training">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="serif text-xl text-[#67232d]">Bot knowledge & answers</h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#9a7564]">
            Add approved business FAQs. The bot matches the keywords you enter and sends the saved answer.
            This is editable FAQ training, not AI model fine-tuning. Complaints and order lookups still follow their existing flows.
          </p>
        </div>
        <button type="button" onClick={() => setEntries((current) => [...current, { question: "", keywords: "", answer: "" }])}
          className="rounded-full border border-[#decdb9] px-4 py-2 text-xs font-semibold text-[#67232d]">
          <Plus size={13} className="mr-1 inline" /> Add answer
        </button>
      </div>
      {isLoading ? <p className="mt-4 text-xs text-[#9a7564]">Loading saved answers…</p> : null}
      <div className="mt-4 space-y-3">
        {entries.map((entry, index) => (
          <div key={index} className="grid gap-2 rounded-xl border border-[#efe6d8] p-3">
            <div className="flex items-center justify-between">
              <span className="mono text-[10px] uppercase tracking-[.12em] text-[#9a7564]">FAQ {index + 1}</span>
              <button type="button" onClick={() => setEntries((current) => current.filter((_, i) => i !== index))}
                className="text-xs font-semibold text-[#b83a36]">Remove</button>
            </div>
            <input value={entry.question} onChange={(e) => patch(index, { question: e.target.value })}
              placeholder="Question, e.g. Do you offer wholesale?" className="w-full rounded-lg border border-[#decdb9] px-3 py-2 text-sm" />
            <input value={entry.keywords} onChange={(e) => patch(index, { keywords: e.target.value })}
              placeholder="Matching keywords, comma-separated: wholesale, bulk order" className="w-full rounded-lg border border-[#decdb9] px-3 py-2 text-sm" />
            <textarea value={entry.answer} onChange={(e) => patch(index, { answer: e.target.value })}
              placeholder="Exact answer the bot should send" rows={3} className="w-full rounded-lg border border-[#decdb9] px-3 py-2 text-sm" />
          </div>
        ))}
        {!isLoading && entries.length === 0 ? <p className="py-3 text-xs text-[#9a7564]">No custom answers yet. Add FAQs that the bot should know.</p> : null}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => { setMessage(null); save.mutate(); }} disabled={save.isPending || isLoading}
          className="rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#f9e7c5] disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save bot knowledge"}
        </button>
        {message ? <span className="text-xs text-[#775e53]" role="status">{message}</span> : null}
      </div>
    </section>
  );
}

function WhatsAppTab() {
  const [view, setView] = useState<'chats' | 'bulk' | 'templates'>('chats');
  return (
    <>
      <div className="mx-auto flex max-w-[1100px] gap-2 px-5 pt-6 sm:px-8">
        {([['chats', 'Chats'], ['bulk', 'Bulk messages'], ['templates', 'Templates']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setView(id)} className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors ${view === id ? 'border-[#67232d] bg-[#67232d] text-[#f9e7c5]' : 'border-[#decdb9] text-[#775e53] hover:border-[#c9a15a]'}`} data-testid={`wa-view-${id}`}>{label}</button>
        ))}
      </div>
      {view === 'chats' ? <WhatsAppChatsView /> : view === 'bulk' ? <BulkMessagePanel /> : <TemplatesPanel />}
    </>
  );
}

type BulkTemplate = { name: string; language: string; category: string; body: string; variableCount: number; supported: boolean };
type BulkCustomer = { phone: string; name: string; city: string; state: string | null; orders: number; spent: number; lastOrderAt: string; firstOrderAt: string };
type BulkParam = { type: 'name' | 'city' | 'text'; text: string };
type BulkResult = { phone: string; ok: boolean; error?: string };

// Pick approved template -> pick who gets it -> fill the variables -> send. Sends in batches of 20 so a long list never times out.
function BulkMessagePanel() {
  const { data: templates, error: templatesError, isLoading: templatesLoading } = useQuery({ queryKey: ['wa-bulk-templates'], queryFn: () => chatFetch<BulkTemplate[]>('/bulk/templates'), retry: false });
  const { data: customers } = useQuery({ queryKey: ['wa-bulk-customers'], queryFn: () => chatFetch<BulkCustomer[]>('/bulk/customers') });

  const [onlyMarketing, setOnlyMarketing] = useState(true);
  const [templateKey, setTemplateKey] = useState('');
  const [params, setParams] = useState<BulkParam[]>([]);
  const [f, setF] = useState({ state: '', city: '', minOrders: '1', from: '', to: '', search: '' });
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [testPhone, setTestPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<BulkResult[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const visibleTemplates = (templates ?? []).filter((t) => !onlyMarketing || t.category === 'MARKETING');
  const template = (templates ?? []).find((t) => `${t.name}|${t.language}` === templateKey) ?? null;
  const pickTemplate = (key: string) => {
    setTemplateKey(key);
    const chosen = (templates ?? []).find((t) => `${t.name}|${t.language}` === key);
    setParams(Array.from({ length: chosen?.variableCount ?? 0 }, (_, i) => ({ type: i === 0 ? 'name' : 'text', text: '' })));
    setNotice(null);
  };

  const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const key = (v: string | null) => (v ?? '').trim().toLowerCase();
  const matching = useMemo(
    () =>
      (customers ?? []).filter(
        (c) =>
          (!f.state || key(c.state) === f.state) &&
          (!f.city || key(c.city) === f.city) &&
          c.orders >= (Number(f.minOrders) || 1) &&
          (!f.from || day(c.lastOrderAt) >= f.from) &&
          (!f.to || day(c.lastOrderAt) <= f.to) &&
          (!f.search || `${c.name} ${c.phone}`.toLowerCase().includes(f.search.toLowerCase())),
      ),
    [customers, f],
  );
  const recipients = matching.filter((c) => !excluded.has(c.phone));

  const states = new Map<string, string>();
  const cities = new Map<string, string>();
  for (const c of customers ?? []) {
    if (key(c.state) && !states.has(key(c.state))) states.set(key(c.state), c.state!.trim());
    if (key(c.city) && (!f.state || key(c.state) === f.state) && !cities.has(key(c.city))) cities.set(key(c.city), c.city.trim());
  }
  const byName = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1]);

  const sample = recipients[0];
  const preview = template
    ? template.body.replace(/\{\{(\d+)\}\}/g, (_m, n) => {
        const p = params[Number(n) - 1];
        if (!p) return '…';
        return p.type === 'name' ? (sample?.name.trim().split(/\s+/)[0] ?? 'Name') : p.type === 'city' ? (sample?.city ?? 'City') : p.text || '…';
      })
    : '';
  const paramsReady = params.every((p) => p.type !== 'text' || p.text.trim().length > 0);
  const canSend = Boolean(template?.supported) && paramsReady && !busy;

  const post = (phones: string[]) =>
    chatFetch<{ results: BulkResult[] }>('/bulk/send', {
      method: 'POST',
      body: JSON.stringify({ template: template!.name, language: template!.language, params: params.map((p) => (p.type === 'text' ? { type: 'text', text: p.text.trim() } : { type: p.type })), phones }),
    });

  const sendTest = async () => {
    if (!canSend || testPhone.replace(/\D/g, '').length < 10) return;
    setBusy(true); setNotice(null);
    try {
      const { results: r } = await post([testPhone]);
      setNotice(r[0]?.ok ? { ok: true, message: 'Test accepted by WhatsApp. Check the phone - if it does not arrive, see the failed reason in the order/chat log.' } : { ok: false, message: r[0]?.error ?? 'Test failed.' });
    } catch (err) {
      setNotice({ ok: false, message: err instanceof Error ? err.message : 'Test failed.' });
    } finally { setBusy(false); }
  };

  const sendAll = async () => {
    if (!canSend || recipients.length === 0 || !template) return;
    if (!window.confirm(`Send "${template.name}" to ${recipients.length} customer${recipients.length === 1 ? '' : 's'}? Each message is charged by WhatsApp. This cannot be undone.`)) return;
    setBusy(true); setNotice(null); setResults([]); setProgress({ done: 0, total: recipients.length });
    const all: BulkResult[] = [];
    try {
      for (let i = 0; i < recipients.length; i += 20) {
        const chunk = recipients.slice(i, i + 20).map((c) => c.phone);
        const { results: r } = await post(chunk);
        all.push(...r);
        setResults([...all]);
        setProgress({ done: Math.min(i + 20, recipients.length), total: recipients.length });
      }
      const failed = all.filter((r) => !r.ok).length;
      setNotice({ ok: failed === 0, message: `${all.length - failed} accepted by WhatsApp${failed ? `, ${failed} failed` : ''}. "Accepted" means Meta took it - delivery is confirmed later.` });
    } catch (err) {
      setNotice({ ok: false, message: `Stopped after ${all.length} of ${recipients.length}: ${err instanceof Error ? err.message : 'something went wrong'}` });
    } finally { setBusy(false); setProgress(null); }
  };

  const field = 'mt-1.5 w-full rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-sm outline-none focus:border-[#c9a15a]';
  const label = 'mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]';
  const card = 'mt-5 rounded-[1.5rem] border border-[#decdb9] bg-white p-5 sm:p-6';

  return (
    <div className="mx-auto max-w-[1100px] px-5 pb-10 pt-4 sm:px-8" data-testid="bulk-whatsapp">
      <h2 className="serif text-2xl text-[#67232d]">Bulk WhatsApp messages</h2>
      <p className="mt-2 rounded-xl border border-[#c9a15a]/50 bg-[#c9a15a]/10 px-4 py-3 text-xs leading-relaxed text-[#67232d]">
        Only message customers who agreed to receive offers from you - WhatsApp can restrict the number if people report or block it. Each message is charged by Meta, and only approved templates can be sent. Send a test to your own number first.
      </p>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={label}>1 · Template</p>
          <label className="flex items-center gap-2 text-xs text-[#775e53]"><input type="checkbox" checked={onlyMarketing} onChange={(e) => setOnlyMarketing(e.target.checked)} /> Marketing templates only</label>
        </div>
        {templatesLoading ? <p className="mt-3 text-sm text-[#9a7564]">Loading templates…</p> : null}
        {templatesError ? <p className="mt-3 text-sm text-[#b83a36]">{templatesError instanceof Error ? templatesError.message : 'Could not load templates.'}</p> : null}
        {templates && visibleTemplates.length === 0 ? <p className="mt-3 text-sm text-[#775e53]">No approved {onlyMarketing ? 'marketing ' : ''}templates yet. Create one in WhatsApp Manager (category: Marketing) and wait for Meta's approval{onlyMarketing ? ', or untick the box to see utility templates' : ''}.</p> : null}
        <select value={templateKey} onChange={(e) => pickTemplate(e.target.value)} className={field} data-testid="select-bulk-template">
          <option value="">Choose a template…</option>
          {visibleTemplates.map((t) => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`} disabled={!t.supported}>{t.name} · {t.category.toLowerCase()}{t.supported ? '' : ' (not supported)'}</option>)}
        </select>

        {template ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              {params.length === 0 ? <p className="text-xs text-[#9a7564]">This template has no variables.</p> : null}
              {params.map((p, i) => (
                <div key={i}>
                  <span className="text-xs text-[#775e53]">{`{{${i + 1}}}`} will be</span>
                  <div className="mt-1 flex gap-2">
                    <select value={p.type} onChange={(e) => setParams((cur) => cur.map((x, j) => (j === i ? { ...x, type: e.target.value as BulkParam['type'] } : x)))} className="rounded-lg border border-[#decdb9] bg-white px-2 py-2 text-sm">
                      <option value="name">Customer first name</option><option value="city">Customer city</option><option value="text">Same text for everyone</option>
                    </select>
                    {p.type === 'text' ? <input value={p.text} onChange={(e) => setParams((cur) => cur.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} placeholder="e.g. DIWALI10" className="min-w-0 flex-1 rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-sm outline-none focus:border-[#c9a15a]" /> : null}
                  </div>
                </div>
              ))}
            </div>
            <div>
              <p className={label}>Preview{sample ? ` · as ${sample.name.split(/\s+/)[0]}` : ''}</p>
              <p className="mt-2 whitespace-pre-wrap rounded-xl bg-[#e7f5dc] px-4 py-3 text-sm text-[#2b3a2b]" data-testid="bulk-preview">{preview}</p>
            </div>
          </div>
        ) : null}
      </section>

      <section className={card}>
        <p className={label}>2 · Who gets it</p>
        <p className="mt-1 text-xs text-[#9a7564]">Customers from your orders (cancelled orders ignored), one row per phone number.</p>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
          <label className="block"><span className="text-xs text-[#775e53]">State</span>
            <select value={f.state} onChange={(e) => setF({ ...f, state: e.target.value, city: '' })} className={field}><option value="">All states</option>{[...states].sort(byName).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          </label>
          <label className="block"><span className="text-xs text-[#775e53]">City</span>
            <select value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} className={field}><option value="">All cities</option>{[...cities].sort(byName).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          </label>
          <label className="block"><span className="text-xs text-[#775e53]">Orders placed (at least)</span>
            <input type="number" min={1} value={f.minOrders} onChange={(e) => setF({ ...f, minOrders: e.target.value })} className={field} />
          </label>
          <label className="block"><span className="text-xs text-[#775e53]">Last order from</span><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} className={field} /></label>
          <label className="block"><span className="text-xs text-[#775e53]">Last order to</span><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className={field} /></label>
          <label className="block"><span className="text-xs text-[#775e53]">Search name / number</span><input value={f.search} onChange={(e) => setF({ ...f, search: e.target.value })} className={field} /></label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-[#67232d]">
          <span><span className="font-semibold">{recipients.length}</span> of {matching.length} selected</span>
          <span className="flex gap-3 text-xs font-semibold underline">
            <button type="button" onClick={() => setExcluded(new Set())}>Select all</button>
            <button type="button" onClick={() => setExcluded(new Set(matching.map((c) => c.phone)))}>Select none</button>
          </span>
        </div>
        <div className="mt-2 max-h-[320px] overflow-y-auto rounded-xl border border-[#decdb9]">
          {matching.length === 0 ? <p className="p-4 text-sm text-[#9a7564]">No customers match these filters.</p> : null}
          {matching.slice(0, 500).map((c) => (
            <label key={c.phone} className="flex cursor-pointer items-center gap-3 border-b border-[#efe6d8] px-3 py-2 text-sm last:border-0 hover:bg-[#fdf8f1]">
              <input type="checkbox" checked={!excluded.has(c.phone)} onChange={() => setExcluded((cur) => { const next = new Set(cur); if (next.has(c.phone)) next.delete(c.phone); else next.add(c.phone); return next; })} />
              <span className="min-w-0 flex-1 truncate font-semibold text-[#67232d]">{c.name}</span>
              <span className="hidden text-xs text-[#9a7564] sm:inline">{c.city}{c.state ? `, ${c.state}` : ''}</span>
              <span className="text-xs text-[#775e53]">{c.orders} order{c.orders === 1 ? '' : 's'}</span>
              <span className="mono text-xs text-[#775e53]">{c.phone}</span>
            </label>
          ))}
          {matching.length > 500 ? <p className="p-3 text-xs text-[#9a7564]">Showing the first 500 of {matching.length}. All {matching.length} are included when you send.</p> : null}
        </div>
      </section>

      <section className={card}>
        <p className={label}>3 · Send</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block"><span className="text-xs text-[#775e53]">Test number</span>
            <input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="10-digit mobile" inputMode="numeric" className={`${field} w-[200px]`} data-testid="input-bulk-test-phone" />
          </label>
          <button type="button" disabled={!canSend || testPhone.replace(/\D/g, '').length < 10} onClick={() => void sendTest()} className="rounded-full border border-[#decdb9] bg-white px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#67232d] disabled:opacity-50" data-testid="button-bulk-test">Send test</button>
          <button type="button" disabled={!canSend || recipients.length === 0} onClick={() => void sendAll()} className="rounded-full bg-[#b83a36] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#fdf8f1] disabled:opacity-50" data-testid="button-bulk-send">
            {busy && progress ? `Sending ${progress.done}/${progress.total}…` : `Send to ${recipients.length}`}
          </button>
        </div>
        {notice ? <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${notice.ok ? 'bg-[#d7ecd9] text-[#2f6b3f]' : 'bg-[#f7dcd9] text-[#8a2b27]'}`} data-testid="bulk-notice">{notice.message}</p> : null}
        {results.some((r) => !r.ok) ? (
          <div className="mt-3 max-h-[200px] overflow-y-auto rounded-lg border border-[#decdb9] p-3 text-xs text-[#8a2b27]">
            {results.filter((r) => !r.ok).map((r) => <p key={r.phone}><span className="mono">{r.phone}</span> - {r.error}</p>)}
          </div>
        ) : null}
      </section>
    </div>
  );
}

type WaTemplate = { name: string; status: string; category: string; language: string; header: string | null; body: string; footer: string | null; buttons: { type: string; text: string; url: string | null }[]; rejectedReason: string | null };

const TEMPLATE_STATUS: Record<string, { label: string; cls: string }> = {
  APPROVED: { label: 'Approved', cls: 'bg-[#d7ecd9] text-[#2f6b3f]' },
  PENDING: { label: 'Waiting for approval', cls: 'bg-[#f6d9a8] text-[#8a5a2b]' },
  IN_APPEAL: { label: 'In appeal', cls: 'bg-[#f6d9a8] text-[#8a5a2b]' },
  REJECTED: { label: 'Rejected', cls: 'bg-[#f7dcd9] text-[#8a2b27]' },
  PAUSED: { label: 'Paused', cls: 'bg-[#decdb9]/70 text-[#775e53]' },
  DISABLED: { label: 'Disabled', cls: 'bg-[#decdb9]/70 text-[#775e53]' },
};

// A WhatsApp-style bubble. {{1}}, {{2}} show the sample values (or stay as markers while there are none).
function TemplatePreview({ body, footer, header, examples, button }: { body: string; footer?: string | null; header?: string | null; examples?: string[]; button?: { text: string; url?: string | null }[] }) {
  const fill = (text: string) => text.replace(/\{\{(\d+)\}\}/g, (m, n) => examples?.[Number(n) - 1]?.trim() || m);
  return (
    <div className="rounded-2xl bg-[#e7ddd0] p-4" data-testid="template-preview">
      <div className="max-w-[320px] rounded-xl rounded-tl-sm bg-white px-3.5 py-2.5 text-sm text-[#2b2b2b] shadow-sm">
        {header ? <p className="mb-1 font-semibold">{fill(header)}</p> : null}
        <p className="whitespace-pre-wrap break-words">{fill(body) || <span className="text-[#9a7564]">Your message appears here…</span>}</p>
        {footer ? <p className="mt-1.5 text-xs text-[#8a8a8a]">{footer}</p> : null}
        <p className="mt-1 text-right text-[10px] text-[#8a8a8a]">{new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}</p>
      </div>
      {button?.filter((b) => b.text).map((b) => (
        <div key={b.text} className="mt-1 max-w-[320px] rounded-xl bg-white px-3.5 py-2 text-center text-sm font-semibold text-[#128c7e] shadow-sm" title={b.url ?? undefined}>↗ {b.text}</div>
      ))}
    </div>
  );
}

// Every template with its approval status and a preview, plus a form to submit a new one to Meta.
function TemplatesPanel() {
  const queryClient = useQueryClient();
  const { data: templates, error, isLoading, isFetching, refetch } = useQuery({ queryKey: ['wa-templates'], queryFn: () => chatFetch<WaTemplate[]>('/templates'), retry: false, refetchInterval: 60_000 });
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', category: 'MARKETING', body: '', footer: '', buttonText: '', buttonUrl: '' });
  const [examples, setExamples] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const variableCount = new Set([...form.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1])).size;
  const sampleValues = Array.from({ length: variableCount }, (_, i) => examples[i] ?? '');
  const buttonOk = !form.buttonText.trim() && !form.buttonUrl.trim() ? true : form.buttonText.trim().length > 0 && /^https:\/\/\S+\.\S+/.test(form.buttonUrl.trim());
  const ready = buttonOk && /^[a-z][a-z0-9_]*$/.test(form.name) && form.body.trim().length > 0 && sampleValues.every((v) => v.trim().length > 0);
  const addVariable = () => setForm((f) => ({ ...f, body: `${f.body}{{${new Set([...f.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1])).size + 1}}}` }));

  const submit = async () => {
    setSubmitting(true); setNotice(null);
    try {
      await chatFetch('/templates', { method: 'POST', body: JSON.stringify({ name: form.name, category: form.category, language: 'en', body: form.body.trim(), footer: form.footer.trim() || undefined, button: form.buttonText.trim() ? { text: form.buttonText.trim(), url: form.buttonUrl.trim() } : undefined, examples: sampleValues.map((v) => v.trim()) }) });
      setNotice({ ok: true, message: 'Submitted to WhatsApp. It shows as "Waiting for approval" below; Meta usually replies within minutes to a day.' });
      setForm({ name: '', category: 'MARKETING', body: '', footer: '', buttonText: '', buttonUrl: '' }); setExamples([]);
      await queryClient.invalidateQueries({ queryKey: ['wa-templates'] });
    } catch (err) {
      setNotice({ ok: false, message: err instanceof Error ? err.message : 'Could not submit the template.' });
    } finally { setSubmitting(false); }
  };

  const field = 'mt-1.5 w-full rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-sm outline-none focus:border-[#c9a15a]';
  const label = 'mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]';
  const rank = (status: string) => { const i = ['PENDING', 'IN_APPEAL', 'REJECTED', 'APPROVED'].indexOf(status); return i === -1 ? 9 : i; };
  const sorted = [...(templates ?? [])].sort((a, b) => rank(a.status) - rank(b.status) || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-[1100px] px-5 pb-10 pt-4 sm:px-8" data-testid="wa-templates">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="serif text-2xl text-[#67232d]">Message templates</h2>
        <button type="button" onClick={() => void refetch()} className="text-xs font-semibold text-[#775e53] underline">{isFetching ? 'Refreshing…' : 'Refresh status'}</button>
      </div>
      <p className="mt-1 text-xs text-[#9a7564]">WhatsApp only lets you send approved templates. Write one below, preview it, and submit it to Meta - approved ones then show up in Bulk messages.</p>

      <section className="mt-5 rounded-[1.5rem] border border-[#decdb9] bg-white p-5 sm:p-6">
        <p className={label}>New template</p>
        <div className="mt-3 grid gap-5 md:grid-cols-2">
          <div className="space-y-3">
            <label className="block"><span className="text-xs text-[#775e53]">Template name</span>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} placeholder="gc_diwali_offer_v1" className={field} data-testid="input-template-name" />
            </label>
            <label className="block"><span className="text-xs text-[#775e53]">Category</span>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={field}>
                <option value="MARKETING">Marketing - offers, launches, promotions</option>
                <option value="UTILITY">Utility - order and account updates</option>
              </select>
            </label>
            <label className="block">
              <span className="flex items-center justify-between text-xs text-[#775e53]">Message <button type="button" onClick={addVariable} className="font-semibold text-[#b83a36]">+ Add variable</button></span>
              <textarea value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} rows={5} maxLength={1024} placeholder={'Hi {{1}}, our new festive blend is here. Use code {{2}} for 10% off.'} className={field} data-testid="input-template-body" />
            </label>
            <label className="block"><span className="text-xs text-[#775e53]">Footer (optional)</span>
              <input value={form.footer} onChange={(e) => setForm({ ...form, footer: e.target.value })} maxLength={60} placeholder="Gayathri Coffee Works" className={field} />
            </label>
            <div>
              <p className="text-xs text-[#775e53]">Link button (optional) - opens a web page when tapped</p>
              <div className="grid grid-cols-[1fr_2fr] gap-2">
                <input value={form.buttonText} onChange={(e) => setForm({ ...form, buttonText: e.target.value })} maxLength={25} placeholder="Shop now" className={field} data-testid="input-template-button-text" />
                <input value={form.buttonUrl} onChange={(e) => setForm({ ...form, buttonUrl: e.target.value })} placeholder="https://www.gayathricoffee.com" className={field} data-testid="input-template-button-url" />
              </div>
              {form.buttonUrl.trim() && !buttonOk ? <p className="mt-1 text-xs text-[#b83a36]">Add the button text and a full link starting with https://</p> : null}
            </div>
            {variableCount > 0 ? (
              <div>
                <p className="text-xs text-[#775e53]">Sample value for each variable (Meta uses these to review it)</p>
                {sampleValues.map((value, i) => (
                  <input key={i} value={value} onChange={(e) => setExamples((cur) => { const next = [...cur]; next[i] = e.target.value; return next; })} placeholder={`{{${i + 1}}} e.g. ${i === 0 ? 'Ravi' : 'DIWALI10'}`} className={field} />
                ))}
              </div>
            ) : null}
          </div>
          <div>
            <p className={label}>Preview</p>
            <div className="mt-2"><TemplatePreview body={form.body} footer={form.footer} examples={sampleValues} button={[{ text: form.buttonText, url: form.buttonUrl }]} /></div>
            <p className="mt-3 text-xs leading-relaxed text-[#9a7564]">Tips for approval: no variable at the very start or end, no all-caps shouting or misleading claims, and marketing templates should be clear about who is sending them.</p>
            <button type="button" disabled={!ready || submitting} onClick={() => void submit()} className="mt-4 rounded-full bg-[#b83a36] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#fdf8f1] disabled:opacity-50" data-testid="button-submit-template">{submitting ? 'Submitting…' : 'Submit for approval'}</button>
            {notice ? <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${notice.ok ? 'bg-[#d7ecd9] text-[#2f6b3f]' : 'bg-[#f7dcd9] text-[#8a2b27]'}`}>{notice.message}</p> : null}
          </div>
        </div>
      </section>

      <section className="mt-5">
        <p className={label}>Your templates</p>
        {isLoading ? <p className="mt-3 text-sm text-[#9a7564]">Loading…</p> : null}
        {error ? <p className="mt-3 text-sm text-[#b83a36]">{error instanceof Error ? error.message : 'Could not load templates.'}</p> : null}
        <div className="mt-3 space-y-2">
          {sorted.map((t) => {
            const status = TEMPLATE_STATUS[t.status] ?? { label: t.status, cls: 'bg-[#decdb9]/70 text-[#775e53]' };
            const rowKey = `${t.name}|${t.language}`;
            const isOpen = open === rowKey;
            return (
              <div key={rowKey} className="rounded-2xl border border-[#decdb9] bg-white">
                <button type="button" onClick={() => setOpen(isOpen ? null : rowKey)} className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left" data-testid={`template-row-${t.name}`}>
                  <span className="min-w-0"><span className="mono text-sm font-semibold text-[#67232d]">{t.name}</span> <span className="text-xs text-[#9a7564]">· {t.category.toLowerCase()} · {t.language}</span></span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] ${status.cls}`}>{status.label}</span>
                </button>
                {isOpen ? (
                  <div className="border-t border-[#efe6d8] px-4 py-3">
                    {t.rejectedReason ? <p className="mb-2 text-xs text-[#8a2b27]">Rejected: {t.rejectedReason.replace(/_/g, ' ').toLowerCase()}. Fix it and submit again under a new name.</p> : null}
                    <TemplatePreview body={t.body} footer={t.footer} header={t.header} button={t.buttons} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function WhatsAppChatsView() {
  const now = useNow();
  const [selected, setSelected] = useState<string | null>(null);
  const { data: chats, isLoading } = useQuery({
    queryKey: ['wa-chats'],
    queryFn: () => chatFetch<ChatSummary[]>('/conversations'),
    refetchInterval: 10_000,
  });
  const waiting = chats?.filter((chat) => chat.needsReply || chat.needsHuman).length ?? 0;
  const sortedChats = chats ? [...chats].sort((a, b) => Number(b.needsHuman) - Number(a.needsHuman)) : chats;

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-8 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="serif text-2xl text-[#67232d]">WhatsApp chats</h2>
        {waiting > 0 ? <span className="rounded-full bg-[#b83a36] px-3 py-1 text-xs font-semibold text-[#fdf8f1]" data-testid="badge-needs-reply">{waiting} waiting for a reply</span> : null}
      </div>
      <p className="mt-1 text-xs text-[#9a7564]">Customers who message your WhatsApp number appear here. Our auto-reply bot answers first; once you reply, it steps back for 30 minutes.</p>
      <BotKnowledgePanel />

      <div className="mt-5 grid h-[calc(100dvh-290px)] min-h-[460px] overflow-hidden rounded-2xl border border-[#decdb9] bg-white md:grid-cols-[320px_1fr]">
        <div className={`min-h-0 overflow-y-auto border-r border-[#decdb9] ${selected ? 'hidden md:block' : ''}`} data-testid="chat-list">
          {isLoading ? <p className="p-4 text-sm text-[#9a7564]">Loading…</p> : null}
          {chats?.length === 0 ? <p className="p-4 text-sm text-[#9a7564]">No customer messages yet.</p> : null}
          {sortedChats?.map((chat) => (
            <button
              key={chat.phone}
              type="button"
              onClick={() => setSelected(chat.phone)}
              className={`block w-full border-b border-[#efe6d8] px-4 py-3 text-left transition-colors hover:bg-[#fdf8f1] ${selected === chat.phone ? 'bg-[#f8f1e8]' : ''}`}
              data-testid={`chat-row-${chat.phone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-[#67232d]">{chat.name ?? prettyPhone(chat.phone)}</p>
                <span className="shrink-0 text-[10px] text-[#9a7564]">{timeAgo(chat.lastAt)}</span>
              </div>
              <p className="mt-0.5 truncate text-xs text-[#775e53]">{chat.lastMessage || '—'}</p>
              <div className="mt-1.5 flex items-center gap-2">
                {chat.needsHuman ? <span className="rounded-full bg-[#b83a36] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[#fdf8f1]" data-testid={`tag-needs-human-${chat.phone}`}>Bot needs you</span> : chat.needsReply ? <span className="rounded-full bg-[#b83a36] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[.08em] text-[#fdf8f1]">Needs reply</span> : null}
                <WindowBadge chat={chat} now={now} />
              </div>
            </button>
          ))}
        </div>

        <div className={`min-h-0 ${selected ? '' : 'hidden md:flex md:items-center md:justify-center'}`}>
          {selected ? <ChatThreadView key={selected} phone={selected} onBack={() => setSelected(null)} /> : <p className="text-sm text-[#9a7564]">Select a chat to read and reply.</p>}
        </div>
      </div>
    </div>
  );
}

const OFFLINE_CHANNELS = ['Walk-in · Mysuru shop', 'Walk-in · Bengaluru branch', 'Phone call', 'WhatsApp', 'Other'];
const OFFLINE_PAYMENT_METHODS = ['Cash', 'UPI', 'Card', 'Bank transfer', 'Pay later'];

type DeliveryChoice = 'pickup' | 'india_post' | 'shiprocket' | 'transport';

const DELIVERY_CHOICES: { id: DeliveryChoice; label: string; hint: string }[] = [
  { id: 'pickup', label: 'Collected in store', hint: 'Handed over now — nothing to ship' },
  { id: 'india_post', label: 'Courier — India Post', hint: 'Add the tracking code later from the order' },
  { id: 'transport', label: 'Other courier / transport', hint: 'Private courier, lorry or bus parcel' },
];

const carrierLabel = (method: string) => (method === 'shiprocket' ? 'Shiprocket' : method === 'india_post' ? 'India Post' : method === 'transport' ? 'Transport' : 'In-store');

function variantSizeLabel(category: string, grams: number): string {
  if (category === 'Decoction') return `${grams} ml`;
  return grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`;
}

type ManualItemDraft = { key: number; choice: string; name: string; price: string; quantity: string; variantId: string | null; grind: string };

const MANUAL_GRIND_OPTIONS = ['Coarse (Filter)', 'Medium', 'Fine (Nice)', 'Roasted Beans'];

const emptyItem = (key: number): ManualItemDraft => ({ key, choice: '', name: '', price: '', quantity: '1', variantId: null, grind: '' });

// Splits "Offline order — <channel> — <notes>" (as saved by the server) back into its parts for editing.
function parseOfflineNotes(raw: string | null | undefined): { channel: string; notes: string } {
  let rest = (raw ?? '').replace(/^Offline order/, '').replace(/^ — /, '');
  const channel = OFFLINE_CHANNELS.find((c) => rest === c || rest.startsWith(`${c} — `));
  if (channel) rest = rest.slice(channel.length).replace(/^ — /, '');
  return { channel: channel ?? OFFLINE_CHANNELS[0]!, notes: channel ? rest : rest };
}

function ManualOrderModal({ onClose, onCreated, editing }: { onClose: () => void; onCreated: (order: OrderWithItems) => void; editing?: OrderWithItems }) {
  const queryClient = useQueryClient();
  const { data: products } = useAdminListProducts();
  const parsedNotes = parseOfflineNotes(editing?.notes);
  const originalDate = editing ? new Date(editing.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : null;

  const [customerName, setCustomerName] = useState(editing?.customerName ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [email, setEmail] = useState(editing?.email ?? '');
  const [channel, setChannel] = useState(parsedNotes.channel);
  const [delivery, setDelivery] = useState<DeliveryChoice>((editing?.shippingMethod as DeliveryChoice | undefined) ?? 'pickup');
  // Only for "Other courier / transport": who is carrying it and their LR / docket number.
  const [transporter, setTransporter] = useState(editing?.shippingMethod === 'transport' ? editing.courierName ?? '' : '');
  const [docketNumber, setDocketNumber] = useState(editing?.shippingMethod === 'transport' ? editing.trackingNumber ?? '' : '');
  const [address, setAddress] = useState(editing?.address ?? '');
  const [city, setCity] = useState(editing?.city ?? '');
  const [state, setState] = useState(editing ? (editing.state ?? '') : 'Karnataka');
  const [pincode, setPincode] = useState(editing?.pincode ?? '');
  // "Bill to" - only used when the invoice should go to a different address than the delivery one.
  const [billDifferent, setBillDifferent] = useState(Boolean(editing?.billingAddress));
  const [billingAddress, setBillingAddress] = useState(editing?.billingAddress ?? '');
  const [billingCity, setBillingCity] = useState(editing?.billingCity ?? '');
  const [billingState, setBillingState] = useState(editing?.billingState ?? 'Karnataka');
  const [billingPincode, setBillingPincode] = useState(editing?.billingPincode ?? '');
  // Same city/state suggestions as the checkout: the built-in list plus places looked up while typing.
  const shippingPlaces = usePlaceSearch(city, state);
  const billingPlaces = usePlaceSearch(billingCity, billingState);
  // Website orders keep their verified payment; only offline orders can change payment, status and date.
  const isOnline = Boolean(editing && editing.source !== 'offline');
  const [items, setItems] = useState<ManualItemDraft[]>(
    editing
      ? editing.items.map((item, index) => ({ key: index + 1, choice: 'custom', name: item.name, price: String(item.price), quantity: String(item.quantity), variantId: item.productVariantId ?? null, grind: '' }))
      : [emptyItem(1)],
  );
  const [shippingFee, setShippingFee] = useState(String(editing?.shippingFee ?? 0));
  const [packagingFee, setPackagingFee] = useState(String(editing?.packagingFee ?? 0));
  const [paymentMethod, setPaymentMethod] = useState(editing?.paymentMethod ?? 'Cash');
  // A draft is waiting for payment. When it is opened again, the payment and status fields show what the
  // order becomes once it is finished (paid, and delivered for pickup / confirmed for courier).
  const editingDraft = editing?.status === 'draft';
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>(editing && !editingDraft ? (editing.paymentStatus === 'paid' ? 'paid' : 'pending') : 'paid');
  const [status, setStatus] = useState(editingDraft ? (editing?.shippingMethod === 'pickup' ? 'delivered' : 'confirmed') : editing?.status ?? 'delivered');
  const [orderDate, setOrderDate] = useState(() => originalDate ?? istToday());
  const [notes, setNotes] = useState(parsedNotes.notes);
  const [notifyCustomer, setNotifyCustomer] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const deliveryChoices = editing?.shippingMethod === 'shiprocket'
    ? [...DELIVERY_CHOICES, { id: 'shiprocket' as const, label: 'Courier — Shiprocket', hint: 'Existing Shiprocket order' }]
    : DELIVERY_CHOICES;

  const catalog = (products ?? []).flatMap((product) =>
    [...product.variants]
      .sort((a, b) => a.weightGrams - b.weightGrams)
      .map((variant) => ({
        value: `${product.id}|${variant.id}`,
        label: `${product.name} — ${variantSizeLabel(product.category, variant.weightGrams)} (${formatPrice(variant.price)})`,
        name: `${product.name} · ${variantSizeLabel(product.category, variant.weightGrams)}`,
        price: variant.price,
        variantId: variant.id,
      })),
  );

  const num = (value: string) => Math.max(0, Math.round(Number(value) || 0));
  const subtotal = items.reduce((sum, item) => sum + num(item.price) * Math.max(1, num(item.quantity)), 0);
  const total = subtotal + num(shippingFee) + num(packagingFee);

  const setItem = (key: number, patch: Partial<ManualItemDraft>) => setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));

  const pickCatalogItem = (key: number, value: string) => {
    if (value === 'custom' || value === '') {
      setItem(key, { choice: value, variantId: null, ...(value === '' ? { name: '', price: '' } : {}) });
      return;
    }
    const entry = catalog.find((option) => option.value === value);
    if (entry) setItem(key, { choice: value, name: entry.name, price: String(entry.price), variantId: entry.variantId });
  };

  const changeDelivery = (next: DeliveryChoice) => {
    setDelivery(next);
    setStatus(next === 'pickup' ? 'delivered' : 'confirmed');
  };

  // asDraft: save what's filled in so far without a bill number, to finish once payment comes in.
  // A draft only needs a name and an item; the address can be completed later.
  const save = async (asDraft: boolean) => {
    setError(null);
    if (!customerName.trim()) { setError("Enter the customer's name."); return; }
    const filled = items.filter((item) => item.name.trim());
    if (filled.length === 0) { setError('Add at least one item.'); return; }
    if (!asDraft && delivery !== 'pickup' && (!address.trim() || !pincode.trim())) { setError('Add the delivery address and pincode for a courier order.'); return; }
    if (!asDraft && delivery === 'transport' && !transporter.trim()) { setError('Enter the courier or transport name.'); return; }
    if (!asDraft && billDifferent && (!billingAddress.trim() || !billingPincode.trim())) { setError('Add the billing address and pincode, or untick "Bill to a different address".'); return; }
    if (!asDraft && notifyCustomer && !phone.trim() && !email.trim()) { setError('Add a mobile number or email to send the customer a confirmation.'); return; }

    setSaving(true);
    try {
      const res = await fetch(editing ? `/api/admin/orders/${editing.id}/manual` : '/api/admin/orders/manual', {
        method: editing ? 'PUT' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          address: delivery === 'pickup' ? address.trim() : address.trim(),
          city: city.trim(),
          state: state.trim() || null,
          pincode: pincode.trim(),
          billingAddress: billDifferent ? billingAddress.trim() : null,
          billingCity: billDifferent ? billingCity.trim() : null,
          billingState: billDifferent ? billingState.trim() || null : null,
          billingPincode: billDifferent ? billingPincode.trim() : null,
          items: filled.map((item) => ({ productVariantId: item.variantId, name: item.grind ? `${item.name.trim()} · ${item.grind}` : item.name.trim(), price: num(item.price), quantity: Math.max(1, num(item.quantity)) })),
          shippingMethod: delivery,
          courierName: delivery === 'transport' ? transporter.trim() || null : null,
          trackingNumber: delivery === 'transport' ? docketNumber.trim() || null : null,
          shippingFee: num(shippingFee),
          packagingFee: num(packagingFee),
          paymentMethod,
          paymentStatus: asDraft ? 'pending' : paymentStatus,
          status: asDraft ? 'draft' : status,
          notes: notes.trim() || null,
          channel,
          // When editing, leave the original timestamp alone unless the date was actually changed.
          orderDate: editing && orderDate === originalDate ? null : orderDate || null,
          notifyCustomer: editing || asDraft ? false : notifyCustomer,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? 'Could not save the order.');
      queryClient.invalidateQueries({ queryKey: getAdminListOrdersQueryKey() });
      onCreated(data as OrderWithItems);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the order.');
    } finally {
      setSaving(false);
    }
  };

  const field = 'mt-1.5 w-full rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-sm outline-none focus:border-[#c9a15a]';
  const label = 'mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]';

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#3a161e]/45 backdrop-blur-[2px] sm:items-center" role="dialog" aria-modal="true" data-testid="modal-manual-order">
      <form onSubmit={(event) => { event.preventDefault(); void save(false); }} className="sheet-in flex max-h-[94vh] w-full max-w-[760px] flex-col overflow-hidden rounded-t-[1.5rem] bg-[#fdf8f1] sm:rounded-[1.5rem]">
        <div className="flex items-center justify-between border-b border-[#decdb9] px-6 py-4">
          <div>
            <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">{editing ? `${isOnline ? 'Website' : 'Offline'} order ${editing.orderNumber}` : 'Offline order'}</p>
            <h2 className="serif text-xl text-[#67232d]">{editing ? 'Edit order' : 'Add an order by hand'}</h2>
          </div>
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full text-[#67232d] hover:bg-[#efe1d2]" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <section className="rounded-xl border border-[#decdb9] bg-white p-4">
            <p className={label}>Customer</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="text-xs text-[#775e53]">Name *</span><input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className={field} data-testid="input-manual-name" /></label>
              <label className="block"><span className="text-xs text-[#775e53]">Mobile number</span><input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="10-digit number" className={field} data-testid="input-manual-phone" /></label>
              <label className="block"><span className="text-xs text-[#775e53]">Email (optional)</span><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" className={field} /></label>
              {isOnline ? null : <label className="block"><span className="text-xs text-[#775e53]">Where did this order come from?</span>
                <select value={channel} onChange={(e) => setChannel(e.target.value)} className={field}>{OFFLINE_CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
              </label>}
            </div>
          </section>

          <section className="rounded-xl border border-[#decdb9] bg-white p-4">
            <p className={label}>{isOnline ? 'Delivery address' : 'Delivery'}</p>
            <div className={`mt-2 grid gap-2 sm:grid-cols-3 ${isOnline ? 'hidden' : ''}`}>
              {deliveryChoices.map((choice) => (
                <button key={choice.id} type="button" onClick={() => changeDelivery(choice.id)} className={`rounded-xl border px-3 py-3 text-left transition-colors ${delivery === choice.id ? 'border-[#67232d] bg-[#67232d] text-[#f9e7c5]' : 'border-[#decdb9] text-[#775e53] hover:border-[#c9a15a]'}`} data-testid={`button-manual-delivery-${choice.id}`}>
                  <span className="block text-xs font-semibold">{choice.label}</span>
                  <span className={`mt-0.5 block text-[10px] ${delivery === choice.id ? 'text-[#d9bfa9]' : 'text-[#9a7564]'}`}>{choice.hint}</span>
                </button>
              ))}
            </div>
            {delivery !== 'pickup' ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {delivery === 'transport' ? (
                  <>
                    <label className="block"><span className="text-xs text-[#775e53]">Courier / transport name *</span><input value={transporter} onChange={(e) => setTransporter(e.target.value)} placeholder="e.g. VRL Logistics, KPN Travels" className={field} data-testid="input-manual-transporter" /></label>
                    <label className="block"><span className="text-xs text-[#775e53]">LR / docket number</span><input value={docketNumber} onChange={(e) => setDocketNumber(e.target.value)} placeholder="Can be added later" className={field} data-testid="input-manual-docket" /></label>
                  </>
                ) : null}
                <label className="block sm:col-span-2"><span className="text-xs text-[#775e53]">Delivery address *</span><textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} className={field} data-testid="input-manual-address" /></label>
                <div className="block"><span className="text-xs text-[#775e53]">City</span>
                  <TypeAhead
                    value={city}
                    onChange={(next) => { setCity(next); const matched = !state ? stateForCity(next) : null; if (matched) setState(matched); }}
                    options={state ? CITIES_BY_STATE[state] ?? ALL_CITIES : ALL_CITIES}
                    extraOptions={shippingPlaces.names}
                    loading={shippingPlaces.loading}
                    allowFreeText
                    placeholder="Start typing the city"
                    inputClassName={field}
                    testId="input-manual-city"
                  />
                </div>
                <div className="block"><span className="text-xs text-[#775e53]">State</span>
                  <TypeAhead value={state} onChange={setState} options={INDIAN_STATES} allowFreeText={false} placeholder="Start typing the state" inputClassName={field} testId="select-manual-state" />
                </div>
                <label className="block"><span className="text-xs text-[#775e53]">Pincode *</span><input value={pincode} onChange={(e) => setPincode(e.target.value)} inputMode="numeric" maxLength={6} className={field} /></label>
              </div>
            ) : null}
            <label className="mt-4 flex items-start gap-2 text-xs text-[#775e53]">
              <input type="checkbox" checked={billDifferent} onChange={(e) => setBillDifferent(e.target.checked)} className="mt-0.5" data-testid="checkbox-manual-bill-different" />
              <span>Bill to a different address <span className="text-[#9a7564]">(the invoice shows this as “Bill to”, and the delivery address above as “Ship to”)</span></span>
            </label>
            {billDifferent ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="section-manual-billing">
                <label className="block sm:col-span-2"><span className="text-xs text-[#775e53]">Billing address *</span><textarea value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} rows={2} className={field} data-testid="input-manual-billing-address" /></label>
                <div className="block"><span className="text-xs text-[#775e53]">City</span>
                  <TypeAhead
                    value={billingCity}
                    onChange={(next) => { setBillingCity(next); const matched = !billingState ? stateForCity(next) : null; if (matched) setBillingState(matched); }}
                    options={billingState ? CITIES_BY_STATE[billingState] ?? ALL_CITIES : ALL_CITIES}
                    extraOptions={billingPlaces.names}
                    loading={billingPlaces.loading}
                    allowFreeText
                    placeholder="Start typing the city"
                    inputClassName={field}
                    testId="input-manual-billing-city"
                  />
                </div>
                <div className="block"><span className="text-xs text-[#775e53]">State</span>
                  <TypeAhead value={billingState} onChange={setBillingState} options={INDIAN_STATES} allowFreeText={false} placeholder="Start typing the state" inputClassName={field} testId="select-manual-billing-state" />
                </div>
                <label className="block"><span className="text-xs text-[#775e53]">Pincode *</span><input value={billingPincode} onChange={(e) => setBillingPincode(e.target.value)} inputMode="numeric" maxLength={6} className={field} /></label>
              </div>
            ) : null}
          </section>

          <section className="rounded-xl border border-[#decdb9] bg-white p-4">
            <div className="flex items-center justify-between">
              <p className={label}>Items</p>
              <button type="button" onClick={() => setItems((current) => [...current, emptyItem(Math.max(...current.map((i) => i.key)) + 1)])} className="flex items-center gap-1 text-xs font-semibold text-[#b83a36]" data-testid="button-manual-add-item"><Plus size={14} /> Add item</button>
            </div>
            <div className="mt-3 space-y-3">
              {items.map((item) => (
                <div key={item.key} className="grid grid-cols-[1fr_84px_70px_auto] items-end gap-2 rounded-lg border border-[#efe6d8] p-2.5">
                  <div className="col-span-4 sm:col-span-1">
                    <select value={item.choice} onChange={(e) => pickCatalogItem(item.key, e.target.value)} className="w-full rounded-lg border border-[#decdb9] bg-white px-2 py-2 text-xs outline-none" data-testid="select-manual-item">
                      <option value="">Choose a product…</option>
                      {catalog.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      <option value="custom">Custom item (type a name)</option>
                    </select>
                    {item.choice === 'custom' || item.choice === '' ? (
                      <input value={item.name} onChange={(e) => setItem(item.key, { name: e.target.value })} placeholder="Item name and size, e.g. Arabica 500 g" className="mt-1.5 w-full rounded-lg border border-[#decdb9] bg-white px-2 py-2 text-xs outline-none" />
                    ) : null}
                    <select value={item.grind} onChange={(e) => setItem(item.key, { grind: e.target.value })} className="mt-1.5 w-full rounded-lg border border-[#decdb9] bg-white px-2 py-2 text-xs outline-none" data-testid="select-manual-grind">
                      <option value="">Grind: not specified</option>
                      {MANUAL_GRIND_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>
                  <label className="block"><span className="text-[9px] uppercase text-[#9a7564]">Price ₹</span><input value={item.price} onChange={(e) => setItem(item.key, { price: e.target.value })} inputMode="numeric" className="w-full rounded-lg border border-[#decdb9] bg-white px-2 py-2 text-xs outline-none" data-testid="input-manual-price" /></label>
                  <label className="block"><span className="text-[9px] uppercase text-[#9a7564]">Qty</span><input value={item.quantity} onChange={(e) => setItem(item.key, { quantity: e.target.value })} inputMode="numeric" className="w-full rounded-lg border border-[#decdb9] bg-white px-2 py-2 text-xs outline-none" /></label>
                  <button type="button" onClick={() => setItems((current) => (current.length > 1 ? current.filter((i) => i.key !== item.key) : current))} disabled={items.length === 1} className="grid size-10 place-items-center sm:size-8 rounded-full text-[#b83a36] disabled:opacity-30" aria-label="Remove item"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="text-xs text-[#775e53]">Delivery charge ₹</span><input value={shippingFee} onChange={(e) => setShippingFee(e.target.value)} inputMode="numeric" className={field} /></label>
              <label className="block"><span className="text-xs text-[#775e53]">Packaging charge ₹</span><input value={packagingFee} onChange={(e) => setPackagingFee(e.target.value)} inputMode="numeric" className={field} /></label>
            </div>
            <div className="mt-4 space-y-1 border-t border-[#efe6d8] pt-3 text-xs text-[#775e53]">
              <div className="flex justify-between"><span>Items subtotal</span><span className="mono">{formatPrice(subtotal)}</span></div>
              <div className="flex justify-between text-sm font-semibold text-[#67232d]"><span>Order total</span><span className="mono" data-testid="text-manual-total">{formatPrice(total)}</span></div>
            </div>
          </section>

          <section className="rounded-xl border border-[#decdb9] bg-white p-4">
            <p className={label}>{isOnline ? 'Notes' : 'Payment & status'}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {isOnline ? null : <><label className="block"><span className="text-xs text-[#775e53]">Paid by</span><select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className={field}>{OFFLINE_PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
              <label className="block"><span className="text-xs text-[#775e53]">Payment</span><select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as 'paid' | 'pending')} className={field}><option value="paid">Paid</option><option value="pending">Pending</option></select></label>
              <label className="block"><span className="text-xs text-[#775e53]">Order status</span><select value={status} onChange={(e) => setStatus(e.target.value)} className={`${field} capitalize`}>{['pending', 'confirmed', 'shipped', 'delivered'].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
              <label className="block"><span className="text-xs text-[#775e53]">Order date</span><input type="date" value={orderDate} max={istToday()} onChange={(e) => setOrderDate(e.target.value)} className={field} /></label></>}
              <label className="block sm:col-span-2"><span className="text-xs text-[#775e53]">{isOnline ? 'Delivery notes (optional)' : 'Notes (optional)'}</span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={field} /></label>
            </div>
            {editing ? null : <label className="mt-3 flex items-start gap-2 text-xs text-[#775e53]">
              <input type="checkbox" checked={notifyCustomer} onChange={(e) => setNotifyCustomer(e.target.checked)} className="mt-0.5" data-testid="checkbox-manual-notify" />
              <span>Send the customer an order confirmation on WhatsApp{email.trim() ? ' and email' : ''} <span className="text-[#9a7564]">(off by default — they are usually with you already)</span></span>
            </label>}
          </section>
        </div>

        <div className="border-t border-[#decdb9] bg-[#f1e5d8] px-6 py-4">
          {error ? <p className="mb-2 text-xs text-[#b83a36]" data-testid="text-manual-error">{error}</p> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-[200px] flex-1 text-xs text-[#775e53]">
              {editingDraft
                ? 'Draft — waiting for payment. "Save draft" keeps it here; once paid, finish it to get its bill number and process it like any order.'
                : editing ? 'Keeps the same order and bill number; the invoice reflects your changes.' : 'Gets the next order and bill number, and an invoice like any other order. Not paid yet? Save it as a draft.'}
            </p>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {!isOnline && (!editing || editingDraft) ? (
                <button type="button" onClick={() => void save(true)} disabled={saving} className="flex items-center gap-2 rounded-full border border-[#67232d] px-5 py-3 text-xs font-semibold uppercase tracking-[.12em] text-[#67232d] disabled:opacity-60" data-testid="button-manual-save-draft">
                  {saving ? 'Saving…' : editingDraft ? 'Save draft' : 'Save as draft'}
                </button>
              ) : null}
              <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-full bg-[#67232d] px-6 py-3 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60" data-testid="button-manual-save">
                {saving ? 'Saving…' : editingDraft ? 'Payment received — finish order' : editing ? 'Save changes' : 'Save order'} <Check size={14} />
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

type OrderFilter = 'all' | 'shiprocket' | 'india_post' | 'offline' | 'draft';

// Drafts (filled in by hand, waiting for payment) only show under "Drafts", never with the real orders.
const ORDER_FILTER_TABS: { id: OrderFilter; label: string }[] = [
  { id: 'all', label: 'All orders' },
  { id: 'shiprocket', label: 'Shiprocket' },
  { id: 'india_post', label: 'India Post' },
  { id: 'offline', label: 'Offline orders' },
  { id: 'draft', label: 'Drafts' },
];

type ReconcileUnmatched = { paymentId: string; razorpayOrderId: string | null; amount: number; contact: string | null; email: string | null; paidAt: string };

// Orders added by hand can always be edited; website orders until they ship (or are cancelled).
const canEditOrder = (order: OrderWithItems) =>
  order.source === 'offline' || (['pending', 'confirmed'].includes(order.status) && !order.trackingNumber && !order.shiprocketShipmentId);

// An order still needs dispatching if it isn't finished or cancelled and has no tracking number yet.
const needsDispatch = (order: OrderWithItems) => !['draft', 'shipped', 'delivered', 'cancelled'].includes(order.status) && !order.trackingNumber;

const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const shiftDay = (day: string, days: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

type ExportFilters = { from: string; to: string; status: string; payment: string; delivery: string; source: string; state?: string; city?: string };

// Same place typed in different cases/spacing ("bengaluru ", "Bengaluru") counts as one.
const placeKey = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();

// Weight of what was ordered, read from the pack size inside each item's name ("Pure Coffee · 500 g · Coarse").
// Same rules as the server (item-format.ts): kg/l = 1000 g, ml counts as g, an unknown size counts as 0.
const SIZE_PART = /^(\d+(?:\.\d+)?)\s*(g|gm|gms|gram|grams|kg|kgs|ml|l|ltr)$/i;
const GLUED_SIZE_PART = /^(.*?\S)\s*?(\d+(?:\.\d+)?)\s*(g|gm|gms|gram|grams|kg|kgs|ml|l|ltr)$/i;
const packSizeGrams = (value: number, unit: string) => {
  const u = unit.toLowerCase();
  return u.startsWith('k') || u === 'l' || u === 'ltr' ? value * 1000 : value;
};
function itemPack(name: string): { size: string | null; grams: number; product: string } {
  const parts = name.split(/\s+·\s+/).map((part) => part.trim()).filter(Boolean);
  const rest: string[] = [];
  let size: string | null = null;
  let grams = 0;
  for (const part of parts) {
    const match = !size ? part.match(SIZE_PART) : null;
    if (match) {
      size = part;
      const unit = match[2]!.toLowerCase();
      grams = unit.startsWith('k') || unit === 'l' || unit === 'ltr' ? Number(match[1]) * 1000 : Number(match[1]);
    } else if (!/(grind|coarse|medium|fine|roasted beans|whole bean)/i.test(part) || rest.length === 0) rest.push(part);
  }
  if (!size) {
    // A size typed onto the end of a name: "Arabica 1kg", "Filter coffee 500 g".
    for (let i = 0; i < rest.length && !size; i++) {
      const glued = rest[i]!.match(GLUED_SIZE_PART);
      if (glued) {
        size = `${glued[2]} ${glued[3]!.toLowerCase()}`;
        grams = packSizeGrams(Number(glued[2]), glued[3]!);
        rest[i] = glued[1]!.trim();
      }
    }
  }
  // Custom roasts are only sold in 1 kg; early orders saved the blend without the size.
  if (!size && /^custom blend\b/i.test(name.trim())) { size = '1 kg'; grams = 1000; }
  return { size, grams, product: rest.filter(Boolean).join(' · ') || name };
}
const orderWeightGrams = (order: OrderWithItems) => order.items.reduce((sum, item) => sum + itemPack(item.name).grams * item.quantity, 0);
const kg = (grams: number) => Math.round(grams) / 1000;
const formatKg = (grams: number) => `${kg(grams).toLocaleString('en-IN', { maximumFractionDigits: 3 })} kg`;

// Pick exactly which orders go into the Excel file: a date range (from - to), plus status, payment,
// delivery method and source. Shows how many orders match before anything is downloaded.
function ExportDialog({ orders, initial, onClose, stateWise = false }: { orders: OrderWithItems[]; initial: ExportFilters; onClose: () => void; stateWise?: boolean }) {
  const can = useCan();
  const [f, setF] = useState<ExportFilters>(initial);
  const set = (patch: Partial<ExportFilters>) => setF((current) => ({ ...current, ...patch }));

  const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const matching = orders.filter(
    (order) =>
      (!f.from || day(order.createdAt) >= f.from) &&
      (!f.to || day(order.createdAt) <= f.to) &&
      // Drafts are never exported: they have no bill number and aren't sales yet.
      order.status !== 'draft' &&
      (f.status === 'all' ? order.status !== 'cancelled' : order.status === f.status) &&
      (f.payment === 'all' || order.paymentStatus === f.payment) &&
      (f.delivery === 'all' || order.shippingMethod === f.delivery) &&
      (f.source === 'all' || order.source === f.source) &&
      (!f.state || placeKey(order.state) === f.state) &&
      (!f.city || placeKey(order.city) === f.city),
  );

  // Choices come from the orders themselves; cities narrow down to the chosen state.
  const states = new Map<string, string>();
  const cities = new Map<string, string>();
  for (const order of orders) {
    const stateKey = placeKey(order.state);
    if (stateKey && !states.has(stateKey)) states.set(stateKey, order.state!.trim());
    const cityKey = placeKey(order.city);
    if (cityKey && (!f.state || stateKey === f.state) && !cities.has(cityKey)) cities.set(cityKey, order.city.trim());
  }
  const byName = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1]);
  const revenue = matching.reduce((sum, o) => sum + o.total, 0);
  const totalGrams = matching.reduce((sum, o) => sum + orderWeightGrams(o), 0);
  // Weight per state, shown before downloading (state-wise dialog).
  const stateWeights = new Map<string, { name: string; orders: number; grams: number }>();
  for (const o of matching) {
    const k = placeKey(o.state);
    const row = stateWeights.get(k) ?? { name: k ? o.state!.trim() : 'State not recorded', orders: 0, grams: 0 };
    row.orders += 1; row.grams += orderWeightGrams(o);
    stateWeights.set(k, row);
  }
  const cancelledLeftOut = f.status === 'all' ? orders.filter((o) => o.status === 'cancelled' && (!f.from || day(o.createdAt) >= f.from) && (!f.to || day(o.createdAt) <= f.to)).length : 0;

  const today = istToday();
  const monthStart = `${today.slice(0, 8)}01`;
  const lastMonthEnd = shiftDay(monthStart, -1);
  const presets: { label: string; from: string; to: string }[] = [
    { label: 'Today', from: today, to: today },
    { label: 'Yesterday', from: shiftDay(today, -1), to: shiftDay(today, -1) },
    { label: 'Last 7 days', from: shiftDay(today, -6), to: today },
    { label: 'Last 30 days', from: shiftDay(today, -29), to: today },
    { label: 'This month', from: monthStart, to: today },
    { label: 'Last month', from: `${lastMonthEnd.slice(0, 8)}01`, to: lastMonthEnd },
    { label: 'All time', from: '', to: '' },
  ];

  const range = f.from || f.to ? `${f.from || 'start'}_to_${f.to || 'today'}` : 'all';
  const field = 'mt-1.5 w-full rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-sm outline-none focus:border-[#c9a15a]';
  const label = 'mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]';

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#3a161e]/45 backdrop-blur-[2px] sm:items-center" role="dialog" aria-modal="true" data-testid="modal-export-orders">
      <div className="sheet-in flex max-h-[92vh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[1.5rem] bg-[#fdf8f1] sm:rounded-[1.5rem]">
        <div className="flex items-center justify-between border-b border-[#decdb9] px-6 py-4">
          <div>
            <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">Excel</p>
            <h2 className="serif text-xl text-[#67232d]">{stateWise ? 'State wise excel' : 'Export orders'}</h2>
          </div>
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full text-[#67232d] hover:bg-[#efe1d2]" aria-label="Close"><X size={18} /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <section>
            <p className={label}>Date range</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {presets.map((preset) => (
                <button key={preset.label} type="button" onClick={() => set({ from: preset.from, to: preset.to })} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${f.from === preset.from && f.to === preset.to ? 'border-[#67232d] bg-[#67232d] text-[#f9e7c5]' : 'border-[#decdb9] text-[#775e53] hover:border-[#c9a15a]'}`}>
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block"><span className="text-xs text-[#775e53]">From</span><input type="date" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} className={field} data-testid="input-export-from" /></label>
              <label className="block"><span className="text-xs text-[#775e53]">To</span><input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} className={field} data-testid="input-export-to" /></label>
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3">
            <label className="block"><span className="text-xs text-[#775e53]">Order status</span>
              <select value={f.status} onChange={(e) => set({ status: e.target.value })} className={`${field} capitalize`}><option value="all">All statuses</option>{ORDER_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}</select>
            </label>
            <label className="block"><span className="text-xs text-[#775e53]">Payment</span>
              <select value={f.payment} onChange={(e) => set({ payment: e.target.value })} className={field}>
                <option value="all">Any payment</option><option value="paid">Paid</option><option value="pending">Payment pending</option><option value="failed">Payment failed</option><option value="refunded">Refunded</option><option value="partially_refunded">Partly refunded</option>
              </select>
            </label>
            <label className="block"><span className="text-xs text-[#775e53]">Delivery</span>
              <select value={f.delivery} onChange={(e) => set({ delivery: e.target.value })} className={field}><option value="all">All delivery types</option><option value="india_post">India Post</option><option value="shiprocket">Shiprocket</option><option value="pickup">Collected in store</option><option value="transport">Other courier / transport</option></select>
            </label>
            <label className="block"><span className="text-xs text-[#775e53]">Source</span>
              <select value={f.source} onChange={(e) => set({ source: e.target.value })} className={field}><option value="all">Website + offline</option><option value="online">Website only</option><option value="offline">Offline only</option></select>
            </label>
            <label className="block"><span className="text-xs text-[#775e53]">State</span>
              <select value={f.state ?? ''} onChange={(e) => set({ state: e.target.value, city: '' })} className={field} data-testid="select-export-state">
                <option value="">All states</option>{[...states].sort(byName).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </label>
            <label className="block"><span className="text-xs text-[#775e53]">City</span>
              <select value={f.city ?? ''} onChange={(e) => set({ city: e.target.value })} className={field} data-testid="select-export-city">
                <option value="">All cities</option>{[...cities].sort(byName).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </label>
          </section>

          <div className="rounded-xl border border-[#c9a15a]/50 bg-[#c9a15a]/10 px-4 py-3 text-sm text-[#67232d]" data-testid="text-export-summary">
            <span className="font-semibold">{matching.length}</span> order{matching.length === 1 ? '' : 's'} match
            {matching.length > 0 && can('export') ? <span className="text-[#775e53]"> · {formatPrice(revenue)}</span> : null}
            {matching.length > 0 ? <span className="text-[#775e53]" data-testid="text-export-weight"> · {formatKg(totalGrams)}</span> : null}
            {stateWise && matching.length > 0 ? (
              <span className="mt-2 block max-h-[180px] overflow-y-auto border-t border-[#c9a15a]/40 pt-2 text-xs text-[#775e53]" data-testid="table-state-weights">
                {[...stateWeights.entries()].sort(([ak, a], [bk, b]) => (ak === '' ? 1 : bk === '' ? -1 : a.name.localeCompare(b.name))).map(([k, row]) => (
                  <span key={k} className="flex justify-between gap-3 py-0.5"><span>{row.name} <span className="text-[#9a7564]">· {row.orders} order{row.orders === 1 ? '' : 's'}</span></span><span className="font-semibold text-[#67232d]">{formatKg(row.grams)}</span></span>
                ))}
              </span>
            ) : null}
            {cancelledLeftOut > 0 ? <span className="mt-1 block text-xs text-[#775e53]">{cancelledLeftOut} cancelled order{cancelledLeftOut === 1 ? '' : 's'} left out. Choose the Cancelled status above to export them.</span> : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#decdb9] bg-[#f1e5d8] px-6 py-4">
          <button type="button" onClick={() => setF({ from: '', to: '', status: 'all', payment: 'all', delivery: 'all', source: 'all', state: '', city: '' })} className="text-xs font-semibold text-[#775e53] underline">Reset</button>
          <div className="flex flex-wrap gap-2">
            {stateWise ? (
              <button type="button" disabled={matching.length === 0} onClick={() => exportOrdersByStateToExcel(matching, range)} className="flex items-center gap-2 rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#f9e7c5] disabled:opacity-50" data-testid="button-export-orders-by-state-excel">
                Download state wise excel <ExternalLink size={13} />
              </button>
            ) : <>
            <button type="button" disabled={matching.length === 0} onClick={() => exportTrackingToExcel(matching, range)} className="flex items-center gap-2 rounded-full border border-[#decdb9] bg-white px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#67232d] disabled:opacity-50" data-testid="button-export-tracking-excel">
              Tracking sheet <ExternalLink size={13} />
            </button>
            {can('export') ? (
              <button type="button" disabled={matching.length === 0} onClick={() => exportOrdersByStateToExcel(matching, range)} className="flex items-center gap-2 rounded-full border border-[#decdb9] bg-white px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#67232d] disabled:opacity-50" data-testid="button-export-state-wise-from-export">
                State wise <ExternalLink size={13} />
              </button>
            ) : null}
            {can('export') ? (
              <button type="button" disabled={matching.length === 0} onClick={() => exportOrdersToExcel(matching, range)} className="flex items-center gap-2 rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#f9e7c5] disabled:opacity-50" data-testid="button-export-orders-excel">
                Download {matching.length} orders <ExternalLink size={13} />
              </button>
            ) : null}
            </>}
          </div>
        </div>
      </div>
    </div>
  );
}

type AbandonedCheckout = {
  id: string; orderNumber: string; customerName: string; phone: string; email: string | null; city: string; total: number;
  items: { name: string; quantity: number; price: number }[]; createdAt: string;
};

// A checkout that was started (so it holds an order number) but never paid. Shown in the list so the numbers
// have no unexplained gaps - it is not an order and is not counted anywhere.
function AbandonedRow({ checkout, onOpen }: { checkout: AbandonedCheckout; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-[1.25rem] border border-dashed border-[#c9b8a4] bg-[#fbf6ee] p-3.5 text-left opacity-90 transition-colors hover:border-[#c9a15a] sm:flex sm:gap-4 sm:p-4"
      data-testid={`row-abandoned-${checkout.orderNumber}`}
    >
      <div className="min-w-0 sm:flex-1">
        <p className="product-name text-base text-[#9a7564]">{checkout.orderNumber}</p>
        <p className="truncate text-xs text-[#9a7564]">{checkout.customerName || 'Unknown'} · {new Date(checkout.createdAt).toLocaleDateString('en-IN')} · {checkout.items.length} item{checkout.items.length === 1 ? '' : 's'} · payment not completed</p>
      </div>
      <span className="mono shrink-0 text-right text-sm text-[#9a7564] sm:order-last sm:w-20">{formatPrice(checkout.total)}</span>
      <span className="w-fit rounded-full bg-[#decdb9] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.08em] text-[#775e53] sm:px-3 sm:tracking-[.1em]">Abandoned</span>
    </button>
  );
}

function AbandonedModal({ checkout, onClose }: { checkout: AbandonedCheckout; onClose: () => void }) {
  const phoneDigits = checkout.phone.replace(/\D/g, '').slice(-10);
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[#3a161e]/45 backdrop-blur-[2px] sm:items-center" role="dialog" aria-modal="true" data-testid="modal-abandoned">
      <div className="sheet-in flex max-h-[90vh] w-full max-w-[520px] flex-col overflow-hidden rounded-t-[1.5rem] bg-[#fdf8f1] sm:rounded-[1.5rem]">
        <div className="flex items-center justify-between border-b border-[#decdb9] px-6 py-4">
          <div>
            <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">Abandoned checkout</p>
            <h2 className="serif text-xl text-[#67232d]">{checkout.orderNumber}</h2>
          </div>
          <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full text-[#67232d] hover:bg-[#efe1d2]" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <p className="rounded-xl border border-[#c9a15a]/50 bg-[#c9a15a]/10 px-4 py-3 text-xs leading-relaxed text-[#775e53]">
            This customer opened the payment window on {new Date(checkout.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })} but the payment was not completed, so no order was created. The number is kept here so your order numbers have no unexplained gaps. If they pay later, it becomes a normal order automatically.
          </p>
          <div className="rounded-xl border border-[#decdb9] bg-white p-4">
            <p className="text-sm font-semibold text-[#67232d]">{checkout.customerName || 'Unknown'}</p>
            <p className="mt-1 text-xs text-[#775e53]">{checkout.phone || 'No phone'}{checkout.city ? ` · ${checkout.city}` : ''}</p>
            {checkout.email ? <p className="mt-0.5 break-all text-xs text-[#775e53]">{checkout.email}</p> : null}
            {phoneDigits.length === 10 ? (
              <a href={`https://wa.me/91${phoneDigits}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#b83a36]"><MessageCircle size={13} /> Message on WhatsApp</a>
            ) : null}
          </div>
          <div className="rounded-xl border border-[#decdb9] bg-white p-4">
            <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">They were buying</p>
            <div className="mt-2 space-y-1.5">
              {checkout.items.map((item, i) => (
                <div key={i} className="flex justify-between gap-3 text-sm text-[#67232d]"><span>{item.name} × {item.quantity}</span><span className="mono">{formatPrice(item.price * item.quantity)}</span></div>
              ))}
            </div>
            <div className="mt-3 flex justify-between border-t border-[#decdb9] pt-3 text-sm font-semibold text-[#67232d]"><span>Total at checkout</span><span className="mono">{formatPrice(checkout.total)}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function OrdersTab() {
  // Shiprocket/Razorpay webhooks update orders server-side outside of any
  // click here, so poll instead of relying solely on manual invalidation.
  const { data: orders, isLoading } = useAdminListOrders({
    query: { queryKey: getAdminListOrdersQueryKey(), refetchInterval: 15_000 },
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [adding, setAdding] = useState(false);
  const [editingOrder, setEditingOrder] = useState<OrderWithItems | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [exporting, setExporting] = useState<false | 'orders' | 'state'>(false);
  const [openAbandoned, setOpenAbandoned] = useState<AbandonedCheckout | null>(null);
  const [reconcile, setReconcile] = useState<{ busy: boolean; message: string | null; unmatched: ReconcileUnmatched[] }>({ busy: false, message: null, unmatched: [] });
  const queryClient = useQueryClient();
  const can = useCan();

  // Checks Razorpay for any payment that never became an order, and creates it. Runs when the tab
  // opens (quietly) and whenever the button is pressed.
  const checkPayments = async (quiet: boolean) => {
    setReconcile((current) => ({ ...current, busy: true, message: quiet ? current.message : null }));
    try {
      const res = await fetch('/api/admin/orders/reconcile-payments', { method: 'POST', credentials: 'same-origin' });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? 'Could not check Razorpay payments.');
      if (data.created.length > 0) queryClient.invalidateQueries({ queryKey: getAdminListOrdersQueryKey() });
      setReconcile({
        busy: false,
        unmatched: data.unmatched ?? [],
        message: data.created.length > 0
          ? `Recovered ${data.created.length} paid order${data.created.length === 1 ? '' : 's'}: ${data.created.join(', ')}.`
          : quiet ? null : `All ${data.checked} recent Razorpay payments already have an order.`,
      });
    } catch (err) {
      setReconcile({ busy: false, unmatched: [], message: quiet ? null : err instanceof Error ? err.message : 'Could not check Razorpay payments.' });
    }
  };
  useEffect(() => { if (can('payments')) void checkPayments(true); }, []);
  const { data: abandoned } = useQuery({
    queryKey: ['admin-abandoned-checkouts'],
    queryFn: async () => {
      const res = await fetch('/api/admin/abandoned-checkouts', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('abandoned');
      return (await res.json()) as AbandonedCheckout[];
    },
    enabled: can('orders.view'),
    refetchInterval: 30_000,
  });
  const selectedOrder = selectedId ? (orders?.find((o) => o.id === selectedId) ?? null) : null;

  const inTab = (order: OrderWithItems, tab: OrderFilter) => {
    if (tab === 'draft') return order.status === 'draft';
    if (order.status === 'draft') return false;
    return tab === 'all' || (tab === 'offline' ? order.source === 'offline' : order.shippingMethod === tab);
  };
  const istDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const query = search.trim().toLowerCase();
  const matchesSearch = (order: OrderWithItems) =>
    !query ||
    [order.orderNumber, order.invoiceNumber, order.customerName, order.phone, order.email, order.trackingNumber, order.city, order.pincode, ...order.items.map((item) => item.name)]
      .some((value) => value?.toLowerCase().includes(query));
  const visibleOrders = orders?.filter(
    (order) =>
      inTab(order, filter) &&
      matchesSearch(order) &&
      (statusFilter === 'all' || order.status === statusFilter) &&
      (paymentFilter === 'all' || order.paymentStatus === paymentFilter) &&
      (!fromDate || istDay(order.createdAt) >= fromDate) &&
      (!toDate || istDay(order.createdAt) <= toDate),
  );
  const cancelledCount = orders?.filter((order) => order.status === 'cancelled').length ?? 0;
  const abandonedCount = abandoned?.length ?? 0;
  const matchesAbandoned = (a: AbandonedCheckout) =>
    !query || [a.orderNumber, a.customerName, a.phone, a.email, a.city, ...a.items.map((item) => item.name)].some((value) => value?.toLowerCase().includes(query));
  // Abandoned checkouts sit in the list in their number order, so 19920 -> 19921 (abandoned) -> 19922 reads naturally.
  const visibleAbandoned = (abandoned ?? []).filter(
    (a) =>
      filter === 'all' &&
      (statusFilter === 'all' || statusFilter === 'abandoned') &&
      (paymentFilter === 'all' || paymentFilter === 'pending') &&
      matchesAbandoned(a) &&
      (!fromDate || istDay(a.createdAt) >= fromDate) &&
      (!toDate || istDay(a.createdAt) <= toDate),
  );
  const listRows = [
    ...(visibleOrders ?? []).map((order) => ({ kind: 'order' as const, order, number: Number(order.orderNumber) || 0, at: new Date(order.createdAt).getTime() })),
    ...visibleAbandoned.map((checkout) => ({ kind: 'abandoned' as const, checkout, number: Number(checkout.orderNumber) || 0, at: new Date(checkout.createdAt).getTime() })),
  ].sort((a, b) => b.number - a.number || b.at - a.at);
  const anyFilter = Boolean(query || statusFilter !== 'all' || paymentFilter !== 'all' || fromDate || toDate);
  const clearFilters = () => { setSearch(''); setStatusFilter('all'); setPaymentFilter('all'); setFromDate(''); setToDate(''); };
  const filterLabel = ORDER_FILTER_TABS.find((tab) => tab.id === filter)?.label ?? 'Orders';

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-8 sm:py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="serif text-2xl text-[#67232d]">Orders</h2>
        <div className="flex flex-wrap items-center gap-2">
        {can('orders.edit') ? <button
          type="button"
          onClick={() => setAdding(true)}
          className="flex items-center gap-2 rounded-full bg-[#67232d] px-3 py-2 text-[11px] font-semibold uppercase tracking-[.08em] sm:px-4 sm:text-xs sm:tracking-[.1em] text-[#f9e7c5]"
          data-testid="button-add-offline-order"
        >
          <Plus size={14} /> Add offline order
        </button> : null}
        {can('export', 'orders.ship') ? <button
          type="button"
          onClick={() => setExporting('orders')}
          className="flex items-center gap-2 rounded-full border border-[#decdb9] px-3 py-2 text-[11px] font-semibold uppercase tracking-[.08em] sm:px-4 sm:text-xs sm:tracking-[.1em] text-[#67232d]"
          data-testid="button-open-export"
        >
          Export to Excel <ExternalLink size={14} />
        </button> : null}
        {can('export') ? <button
          type="button"
          onClick={() => setExporting('state')}
          className="flex items-center gap-2 rounded-full border border-[#decdb9] px-3 py-2 text-[11px] font-semibold uppercase tracking-[.08em] sm:px-4 sm:text-xs sm:tracking-[.1em] text-[#67232d]"
          data-testid="button-open-state-export"
        >
          State wise excel <ExternalLink size={14} />
        </button> : null}
        {can('payments') ? <button
          type="button"
          onClick={() => void checkPayments(false)}
          disabled={reconcile.busy}
          className="flex items-center gap-2 rounded-full border border-[#decdb9] px-3 py-2 text-[11px] font-semibold uppercase tracking-[.08em] sm:px-4 sm:text-xs sm:tracking-[.1em] text-[#67232d] disabled:opacity-60"
          data-testid="button-check-payments"
        >
          {reconcile.busy ? 'Checking…' : 'Check payments'} <Check size={14} />
        </button> : null}
        </div>
      </div>
      {reconcile.message ? <p className="mt-3 rounded-lg bg-[#3f8f5f]/10 px-4 py-2 text-xs text-[#2f6b46]" data-testid="text-reconcile-message">{reconcile.message}</p> : null}
      {reconcile.unmatched.length > 0 ? (
        <div className="mt-3 rounded-lg border border-[#b83a36]/40 bg-[#b83a36]/10 px-4 py-3 text-xs text-[#67232d]" data-testid="card-unmatched-payments">
          <p className="font-semibold text-[#b83a36]">{reconcile.unmatched.length} payment{reconcile.unmatched.length === 1 ? '' : 's'} received in Razorpay with no order details saved — add {reconcile.unmatched.length === 1 ? 'it' : 'them'} with “Add offline order”:</p>
          <ul className="mt-2 space-y-1">
            {reconcile.unmatched.map((payment) => (
              <li key={payment.paymentId} className="mono">{payment.paymentId} · ₹{payment.amount} · {payment.contact ?? '—'} · {payment.email ?? '—'} · {new Date(payment.paidAt).toLocaleString('en-IN')}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-5 flex gap-2 overflow-x-auto" role="tablist" aria-label="Order carrier">
        {ORDER_FILTER_TABS.map((tab) => {
          const count = orders?.filter((order) => inTab(order, tab.id)).length ?? 0;
          const pending = orders?.filter((order) => inTab(order, tab.id) && needsDispatch(order)).length ?? 0;
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-[.1em] transition-colors ${active ? 'border-[#67232d] bg-[#67232d] text-[#f9e7c5]' : 'border-[#decdb9] text-[#775e53] hover:border-[#c9a15a]'}`}
              data-testid={`tab-orders-${tab.id}`}
            >
              {tab.label}
              <span className={`rounded-full px-2 py-0.5 text-[10px] ${active ? 'bg-[#f9e7c5]/20' : 'bg-[#67232d]/10'}`}>{count}</span>
              {pending > 0 ? (
                <span className="rounded-full bg-[#b83a36] px-2 py-0.5 text-[10px] text-[#fdf8f1]" title="Orders waiting to be dispatched">{pending} to dispatch</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto]" data-testid="bar-order-filters">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search order no., bill no., name, phone, tracking, item…"
          className="col-span-2 min-w-0 rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-base outline-none focus:border-[#c9a15a] sm:text-xs lg:col-span-1"
          data-testid="input-order-search"
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-0 rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-base capitalize outline-none sm:text-xs" aria-label="Order status" data-testid="select-filter-status">
          <option value="all">All statuses</option>
          {ORDER_STATUSES.map((status) => <option key={status} value={status}>{status}{status === 'cancelled' ? ` (${cancelledCount})` : ''}</option>)}
          <option value="abandoned">abandoned ({abandonedCount})</option>
        </select>
        <select value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)} className="min-w-0 rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-base outline-none sm:text-xs" aria-label="Payment status" data-testid="select-filter-payment">
          <option value="all">Any payment</option>
          <option value="paid">Paid</option>
          <option value="pending">Payment pending</option>
          <option value="failed">Payment failed</option>
          <option value="refunded">Refunded</option>
          <option value="partially_refunded">Partly refunded</option>
        </select>
        <input type="date" value={fromDate} max={toDate || undefined} onChange={(e) => setFromDate(e.target.value)} className="min-w-0 rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-base outline-none sm:text-xs" aria-label="From date" data-testid="input-filter-from" />
        <input type="date" value={toDate} min={fromDate || undefined} onChange={(e) => setToDate(e.target.value)} className="min-w-0 rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-base outline-none sm:text-xs" aria-label="To date" data-testid="input-filter-to" />
        <button type="button" onClick={clearFilters} disabled={!anyFilter} className="col-span-2 rounded-lg border border-[#decdb9] px-3 py-2 text-xs font-semibold text-[#67232d] disabled:opacity-40 lg:col-span-1" data-testid="button-clear-filters">Clear</button>
      </div>

      <div className="mt-6 space-y-3">
        {isLoading ? <p className="text-sm text-[#9a7564]">Loading…</p> : null}
        {listRows.length === 0 && visibleOrders ? <p className="text-sm text-[#9a7564]">{anyFilter ? 'No orders match these filters.' : filter === 'all' ? 'No orders yet.' : `No ${filterLabel} orders yet.`}</p> : null}
        {listRows.map((row) =>
          row.kind === 'order'
            ? <OrderSummaryRow key={row.order.id} order={row.order} onOpen={() => setSelectedId(row.order.id)} />
            : <AbandonedRow key={row.checkout.id} checkout={row.checkout} onOpen={() => setOpenAbandoned(row.checkout)} />,
        )}
      </div>
      {openAbandoned ? <AbandonedModal checkout={openAbandoned} onClose={() => setOpenAbandoned(null)} /> : null}
      {selectedOrder && !editingOrder ? (
        <OrderDetailModal order={selectedOrder} onClose={() => setSelectedId(null)} onEdit={can('orders.edit') && canEditOrder(selectedOrder) ? () => setEditingOrder(selectedOrder) : undefined} />
      ) : null}
      {adding ? (
        <ManualOrderModal
          onClose={() => setAdding(false)}
          onCreated={(order) => { setAdding(false); setFilter(order.status === 'draft' ? 'draft' : 'offline'); setSelectedId(order.id); }}
        />
      ) : null}
      {exporting && orders ? (
        <ExportDialog
          orders={orders}
          initial={{ from: fromDate, to: toDate, status: statusFilter, payment: paymentFilter, delivery: filter === 'shiprocket' || filter === 'india_post' ? filter : 'all', source: filter === 'offline' ? 'offline' : 'all' }}
          onClose={() => setExporting(false)}
          stateWise={exporting === 'state'}
        />
      ) : null}
      {editingOrder ? (
        <ManualOrderModal
          editing={editingOrder}
          onClose={() => setEditingOrder(null)}
          onCreated={(order) => { setEditingOrder(null); if (filter === 'draft' && order.status !== 'draft') setFilter('offline'); setSelectedId(order.id); }}
        />
      ) : null}
    </div>
  );
}

type RateTierDraft = { weightGrams: number; price: number };

// The WhatsApp messages a number can be set up to receive. `key` is what the server stores.
const ALERT_OPTIONS = [
  { key: 'new_order', label: 'New order details', template: 'gc_order_details_v2', hint: 'When an order is placed: order no., courier, customer, address and every item (product, grind, size, quantity).' },
  { key: 'packing_list', label: 'Packing list (products only)', template: 'gc_packing_list_v1', hint: 'When an order is placed: order no., courier and every item (product, grind, size, quantity). No customer name, address or prices.' },
  { key: 'order_shipped', label: 'Order shipped', template: 'gc_admin_order_shipped_v1', hint: 'When an order is marked shipped, with its tracking number.' },
  { key: 'order_cancelled', label: 'Order cancelled', template: 'gc_admin_order_cancelled_v1', hint: 'When an order is cancelled.' },
] as const;

function AlertChips({ alerts }: { alerts: string[] }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5" data-testid="alert-chips">
      {alerts.length === 0 ? <span className="text-[10px] text-[#b83a36]">No alerts selected</span> : null}
      {ALERT_OPTIONS.filter((option) => alerts.includes(option.key)).map((option) => (
        <span key={option.key} className="rounded-full bg-[#67232d]/10 px-2.5 py-1 text-[10px] font-semibold text-[#67232d]" title={option.hint}>
          {option.label} <span className="mono font-normal text-[#9a7564]">· {option.template}</span>
        </span>
      ))}
    </div>
  );
}

function AlertPicker({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const toggle = (key: string) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  return (
    <div className="space-y-2">
      {ALERT_OPTIONS.map((option) => (
        <label key={option.key} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${value.includes(option.key) ? 'border-[#67232d] bg-[#67232d]/5' : 'border-[#decdb9] hover:border-[#c9a15a]'}`}>
          <input type="checkbox" checked={value.includes(option.key)} onChange={() => toggle(option.key)} className="mt-1" data-testid={`checkbox-alert-${option.key}`} />
          <span>
            <span className="block text-sm font-semibold text-[#67232d]">{option.label} <span className="mono text-[10px] font-normal text-[#9a7564]">{option.template}</span></span>
            <span className="mt-0.5 block text-xs text-[#775e53]">{option.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

// WhatsApp numbers that get order alerts - and exactly which messages each one gets.
function AlertRecipientsCard() {
  const queryClient = useQueryClient();
  const { data: recipients, isLoading } = useAdminListPackingRecipients();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [alerts, setAlerts] = useState<string[]>(['new_order']);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAlerts, setEditAlerts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: getAdminListPackingRecipientsQueryKey() });
  const describe = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.');

  const addRecipient = useAdminCreatePackingRecipient({
    mutation: {
      onSuccess: () => { refresh(); setName(''); setPhone(''); setAlerts(['new_order']); setError(null); },
      onError: (err) => setError(describe(err)),
    },
  });
  const updateRecipient = useAdminUpdatePackingRecipient({
    mutation: {
      onSuccess: () => { refresh(); setEditingId(null); setError(null); },
      onError: (err) => setError(describe(err)),
    },
  });
  const removeRecipient = useAdminDeletePackingRecipient({ mutation: { onSuccess: () => refresh() } });

  const handleAdd = () => {
    if (!name.trim() || !phone.trim()) { setError('Enter a name and a WhatsApp number.'); return; }
    if (alerts.length === 0) { setError('Pick at least one message this number should receive.'); return; }
    addRecipient.mutate({ data: { name: name.trim(), phone: phone.trim(), alerts } });
  };

  return (
    <div className="mt-6 rounded-[1.5rem] border border-[#decdb9] bg-white p-6 sm:p-8" data-testid="card-alert-recipients">
      <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">WhatsApp alerts</p>
      <p className="mt-2 text-xs text-[#9a7564]">Add the numbers that should get WhatsApp messages about orders, and choose exactly which messages each number receives. You can change a number's messages at any time.</p>

      <div className="mt-4 space-y-2">
        {isLoading ? <p className="text-xs text-[#9a7564]">Loading…</p> : null}
        {recipients?.map((recipient) => (
          <div key={recipient.id} className="rounded-lg border border-[#decdb9] bg-[#fdf8f1] px-3 py-3" data-testid={`row-alert-recipient-${recipient.phone}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm text-[#67232d]">{recipient.name}{recipient.fromServerSettings ? <span className="ml-2 rounded-full bg-[#decdb9] px-2 py-0.5 text-[9px] font-semibold uppercase text-[#775e53]" title="This number is also in your server settings. The messages you choose here are the ones it gets.">Server number</span> : null}</p>
                <p className="mono text-xs text-[#9a7564]">{recipient.phone}</p>
              </div>
              {true ? (
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" onClick={() => { setEditingId(editingId === recipient.id ? null : recipient.id); setEditAlerts([...recipient.alerts]); setError(null); }} className="rounded-full px-3 py-1 text-xs font-semibold text-[#67232d] hover:bg-[#f1e5d8]" data-testid={`button-edit-alerts-${recipient.id}`}>
                    {editingId === recipient.id ? 'Cancel' : 'Change messages'}
                  </button>
                  {!recipient.id.startsWith('server-') ? (
                    <button type="button" onClick={() => removeRecipient.mutate({ id: recipient.id })} className="grid size-9 place-items-center rounded-full text-[#b83a36] hover:bg-[#f1e5d8] sm:size-7" aria-label={recipient.fromServerSettings ? 'Reset to the server setting' : 'Remove number'} title={recipient.fromServerSettings ? 'Reset to the messages from the server setting' : 'Remove number'} data-testid={`button-remove-packing-recipient-${recipient.id}`}>
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
            {editingId === recipient.id ? (
              <div className="mt-3">
                <AlertPicker value={editAlerts} onChange={setEditAlerts} />
                <button type="button" disabled={updateRecipient.isPending} onClick={() => updateRecipient.mutate({ id: recipient.id, data: { alerts: editAlerts } })} className="mt-3 rounded-full bg-[#67232d] px-5 py-2 text-xs font-semibold uppercase tracking-[.1em] text-[#f9e7c5] disabled:opacity-60" data-testid={`button-save-alerts-${recipient.id}`}>
                  {updateRecipient.isPending ? 'Saving…' : editAlerts.length === 0 ? 'Save (pause this number)' : 'Save'}
                </button>
                {editAlerts.length === 0 ? <p className="mt-2 text-[11px] text-[#b83a36]">No messages selected - this number will not receive any alerts.</p> : null}
              </div>
            ) : (
              <AlertChips alerts={recipient.alerts} />
            )}
          </div>
        ))}
        {!isLoading && recipients?.length === 0 ? <p className="py-4 text-center text-xs text-[#9a7564]">No one added yet.</p> : null}
      </div>

      <div className="mt-6 border-t border-[#decdb9] pt-5">
        <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Add a number</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Name</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-packer-name" />
          </label>
          <label className="block">
            <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">WhatsApp number</span>
            <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9XXXXXXXXX" className="mt-2 w-full border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-packer-phone" />
          </label>
        </div>
        <p className="mono mt-4 text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Messages this number should receive</p>
        <div className="mt-2"><AlertPicker value={alerts} onChange={setAlerts} /></div>
        {error ? <p className="mt-3 text-xs text-[#b83a36]" data-testid="text-alert-error">{error}</p> : null}
        <button type="button" onClick={handleAdd} disabled={addRecipient.isPending} className="mt-4 flex items-center gap-1 rounded-full bg-[#b83a36] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.1em] text-[#fdf8f1] disabled:opacity-60" data-testid="button-add-packing-recipient">
          <Plus size={14} /> Add number
        </button>
      </div>
    </div>
  );
}

function SettingsTab() {
  const can = useCan();
  const { data: settings, isLoading } = useAdminGetSettings();
  const queryClient = useQueryClient();
  const [rateTable, setRateTable] = useState<RateTierDraft[]>([]);
  const [freeDeliveryThreshold, setFreeDeliveryThreshold] = useState(0);
  const [chicoryPricePerKg, setChicoryPricePerKg] = useState(90);
  const [shiprocketEnabled, setShiprocketEnabled] = useState(false);
  const [chicoryJustSaved, setChicoryJustSaved] = useState(false);
  const [saved, setSaved] = useState(false);
  const [rateCardOpen, setRateCardOpen] = useState(false);
  useEffect(() => {
    if (settings) {
      setRateTable(settings.indiaPostRateTable.slice().sort((a, b) => a.weightGrams - b.weightGrams));
      setFreeDeliveryThreshold(settings.freeDeliveryThreshold);
      setChicoryPricePerKg(settings.chicoryPricePerKg);
      setShiprocketEnabled(settings.shiprocketEnabled);
    }
  }, [settings]);

  const updateSettings = useAdminUpdateSettings({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getAdminGetSettingsQueryKey() });
        setSaved(true);
        window.setTimeout(() => setSaved(false), 2000);
      },
    },
  });

  const setTier = (index: number, patch: Partial<RateTierDraft>) =>
    setRateTable((current) => current.map((tier, i) => (i === index ? { ...tier, ...patch } : tier)));

  const addTier = () =>
    setRateTable((current) => {
      const last = current[current.length - 1];
      return [...current, { weightGrams: (last?.weightGrams ?? 0) + 500, price: (last?.price ?? 0) + 20 }];
    });

  const removeTier = (index: number) => setRateTable((current) => current.filter((_, i) => i !== index));

  // The chicory price has its own Save, so it can't be left unsaved by missing the main button further up.
  // It saves only the chicory price - everything else is sent exactly as it is stored.
  const chicoryStored = settings?.chicoryPricePerKg;
  const chicoryDirty = chicoryStored !== undefined && chicoryPricePerKg !== chicoryStored;
  const chicoryValid = Number.isFinite(chicoryPricePerKg) && chicoryPricePerKg >= 1;
  const saveChicory = () => {
    if (!settings || !chicoryValid) return;
    updateSettings.mutate(
      { data: { indiaPostRateTable: settings.indiaPostRateTable, freeDeliveryThreshold: settings.freeDeliveryThreshold, chicoryPricePerKg: Math.round(chicoryPricePerKg), shiprocketEnabled: settings.shiprocketEnabled } },
      { onSuccess: () => { setChicoryJustSaved(true); window.setTimeout(() => setChicoryJustSaved(false), 4000); } },
    );
  };

  const handleSave = () => {
    updateSettings.mutate({
      data: {
        indiaPostRateTable: rateTable.slice().sort((a, b) => a.weightGrams - b.weightGrams),
        freeDeliveryThreshold,
        chicoryPricePerKg,
        shiprocketEnabled,
      },
    });
  };

  if (isLoading) {
    return <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-8 sm:py-10"><p className="text-sm text-[#9a7564]">Loading…</p></div>;
  }

  return (
    <div className="mx-auto max-w-[700px] px-5 py-10 sm:px-8">
      {can('settings') ? <>
      <h2 className="serif text-2xl text-[#67232d]">Shipping settings</h2>

      <div className="mt-6 rounded-[1.5rem] border border-[#decdb9] bg-white p-6 sm:p-8">
        <label className="block">
          <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Free delivery threshold (₹)</span>
          <input type="number" min={0} value={freeDeliveryThreshold} onChange={(e) => setFreeDeliveryThreshold(Number(e.target.value))} className="mt-2 w-full max-w-[220px] border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-free-delivery-threshold" />
        </label>
        <p className="mt-2 text-xs text-[#9a7564]">Orders at or above this subtotal ship free. Below it, India Post's live rate (or the rate card below) is charged.</p>
      </div>

      <div className="mt-6 rounded-[1.5rem] border border-[#decdb9] bg-white p-6 sm:p-8">
        <button
          type="button"
          onClick={() => setRateCardOpen((o) => !o)}
          aria-expanded={rateCardOpen}
          className="flex w-full items-center justify-between gap-3 text-left"
          data-testid="button-toggle-rate-card"
        >
          <span className="flex items-center gap-3">
            <Menu size={18} className="text-[#67232d]" />
            <span className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">India Post rate card</span>
          </span>
          <span className="text-xs text-[#9a7564]">{rateTable.length} rows · {rateCardOpen ? 'Hide' : 'Show'}</span>
        </button>

        {rateCardOpen ? <>
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={addTier} className="flex items-center gap-1 text-xs font-semibold text-[#b83a36]" data-testid="button-add-rate-tier">
            <Plus size={14} /> Add row
          </button>
        </div>

        <div className="mt-4 grid grid-cols-[1fr_1fr_auto] gap-x-3 gap-y-2 text-[10px] uppercase tracking-[.1em] text-[#9a7564]">
          <span className="mono">Gram</span>
          <span className="mono">Parcel (₹)</span>
          <span />
        </div>
        <div className="mt-1 max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
          {rateTable.map((tier, index) => (
            <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-3 rounded-lg border border-[#decdb9] bg-[#fdf8f1] px-3 py-2">
              <input
                type="number"
                min={1}
                value={tier.weightGrams}
                onChange={(e) => setTier(index, { weightGrams: Number(e.target.value) })}
                className="w-full bg-transparent text-sm outline-none"
                data-testid={`input-rate-tier-grams-${index}`}
              />
              <input
                type="number"
                min={0}
                value={tier.price}
                onChange={(e) => setTier(index, { price: Number(e.target.value) })}
                className="w-full bg-transparent text-sm outline-none"
                data-testid={`input-rate-tier-price-${index}`}
              />
              <button type="button" onClick={() => removeTier(index)} className="grid size-9 place-items-center sm:size-7 rounded-full text-[#b83a36] hover:bg-[#f1e5d8]" data-testid={`button-remove-rate-tier-${index}`}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {rateTable.length === 0 ? <p className="py-4 text-center text-xs text-[#9a7564]">No rows yet — add one above.</p> : null}
        </div>

        <p className="mt-4 text-xs text-[#9a7564]">A parcel is charged for the lightest row that can still hold its total weight — e.g. a 1.2&nbsp;kg order is charged the 1500&nbsp;g rate. Orders heavier than the last row use that row's price.</p>

        <button
          type="button"
          onClick={handleSave}
          disabled={updateSettings.isPending}
          className="mt-6 flex items-center gap-2 rounded-full bg-[#b83a36] px-5 py-3 text-sm font-semibold uppercase tracking-[.12em] text-[#fdf8f1] disabled:opacity-60"
          data-testid="button-save-settings"
        >
          {updateSettings.isPending ? 'Saving…' : saved ? 'Saved' : 'Save settings'} <Check size={16} />
        </button>
        </> : null}
      </div>

      <div className="mt-6 rounded-[1.5rem] border border-[#decdb9] bg-white p-6 sm:p-8" data-testid="card-shiprocket-switch">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">Courier delivery (Shiprocket)</p>
            <p className="mt-2 text-sm font-semibold text-[#67232d]">{shiprocketEnabled ? 'ON - customers can choose a courier at checkout' : 'OFF - checkout offers India Post only'}</p>
            <p className="mt-1 text-xs leading-relaxed text-[#9a7564]">When on, checkout shows a courier option. The customer picks a courier from a list priced for their parcel's weight and size, and pays the full shipping. Orders are then booked from the order screen with the courier they picked.</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={shiprocketEnabled}
            disabled={updateSettings.isPending}
            onClick={() => {
              const next = !shiprocketEnabled;
              setShiprocketEnabled(next);
              updateSettings.mutate({ data: { indiaPostRateTable: rateTable.slice().sort((a, b) => a.weightGrams - b.weightGrams), freeDeliveryThreshold, chicoryPricePerKg, shiprocketEnabled: next } });
            }}
            className={`relative h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-60 ${shiprocketEnabled ? 'bg-[#3f8f5f]' : 'bg-[#decdb9]'}`}
            data-testid="switch-shiprocket"
          >
            <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${shiprocketEnabled ? 'left-7' : 'left-1'}`} />
          </button>
        </div>
      </div>

      <div className="mt-6 rounded-[1.5rem] border border-[#decdb9] bg-white p-6 sm:p-8" data-testid="card-custom-roast-pricing">
        <label className="block">
          <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Chicory price per kg (₹) - custom roast</span>
          <input type="number" min={1} value={chicoryPricePerKg} onChange={(e) => { setChicoryPricePerKg(Number(e.target.value)); setChicoryJustSaved(false); }} className="mt-2 w-full max-w-[220px] border-b border-[#decdb9] bg-transparent py-2 text-sm outline-none" data-testid="input-chicory-price" />
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={saveChicory}
            disabled={!chicoryDirty || !chicoryValid || updateSettings.isPending}
            className="flex items-center gap-2 rounded-full bg-[#b83a36] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#fdf8f1] disabled:opacity-50"
            data-testid="button-save-chicory"
          >
            {updateSettings.isPending ? 'Saving…' : 'Save chicory price'} <Check size={14} />
          </button>
          {chicoryDirty ? <span className="text-xs font-semibold text-[#b83a36]" data-testid="text-chicory-unsaved">Not saved yet - customers still see ₹{chicoryStored}/kg</span> : null}
          {chicoryJustSaved && !chicoryDirty ? <span className="text-xs font-semibold text-[#2f6b46]" data-testid="text-chicory-saved">Saved. The custom roast now uses ₹{chicoryStored}/kg - customers see it within about 10 seconds.</span> : null}
        </div>
        <p className="mt-2 text-xs text-[#9a7564]">The coffees in the custom roast builder follow the prices of their products (Arabica AA, Robusta AA, Pure-PB, Pure-A, Mysore Nuggets) automatically - change a product's price and the custom roast follows. Chicory isn't a product, so its price is set here.</p>
      </div>

      </> : null}

      {can('packing') ? <AlertRecipientsCard /> : null}
    </div>
  );
}

const CHART_COLORS = ['#67232d', '#b83a36', '#c9a15a', '#8a5a2b', '#3f8f5f', '#775e53', '#d9b370'];

type DatePreset = 'today' | '7d' | 'this-month' | 'last-month' | '3m' | '12m' | 'all' | 'custom';
type Granularity = 'day' | 'week' | 'month';

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: 'this-month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: '3m', label: 'Last 3 months' },
  { id: '12m', label: 'Last 12 months' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom' },
];

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function computeRange(preset: DatePreset, customFrom: string, customTo: string): { from?: string; to?: string; granularity: Granularity } {
  const now = new Date();
  if (preset === 'today') return { from: toISODate(now), to: toISODate(now), granularity: 'day' };
  if (preset === '7d') {
    const from = new Date(now);
    from.setDate(from.getDate() - 6);
    return { from: toISODate(from), to: toISODate(now), granularity: 'day' };
  }
  if (preset === 'this-month') {
    return { from: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)), to: toISODate(now), granularity: 'day' };
  }
  if (preset === 'last-month') {
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastDay = new Date(lastMonth.getFullYear(), lastMonth.getMonth() + 1, 0);
    return { from: toISODate(lastMonth), to: toISODate(lastDay), granularity: 'day' };
  }
  if (preset === '3m') {
    const from = new Date(now);
    from.setMonth(from.getMonth() - 3);
    return { from: toISODate(from), to: toISODate(now), granularity: 'week' };
  }
  if (preset === '12m') {
    const from = new Date(now);
    from.setMonth(from.getMonth() - 12);
    return { from: toISODate(from), to: toISODate(now), granularity: 'month' };
  }
  if (preset === 'custom') return { from: customFrom || undefined, to: customTo || undefined, granularity: 'day' };
  return { granularity: 'month' };
}

function KpiCard({ label, value, deltaPct, format }: { label: string; value: number; deltaPct: number | null; format: (v: number) => string }) {
  return (
    <div className="rounded-[1.25rem] border border-[#decdb9] bg-white p-5">
      <p className="mono text-[10px] uppercase tracking-[.16em] text-[#9a7564]">{label}</p>
      <p className="serif mt-2 text-2xl text-[#67232d]">{format(value)}</p>
      {deltaPct === null ? (
        <p className="mt-1 text-xs text-[#9a7564]">No prior period to compare</p>
      ) : (
        <p className={`mt-1 text-xs font-semibold ${deltaPct >= 0 ? 'text-[#3f8f5f]' : 'text-[#b83a36]'}`}>
          {deltaPct >= 0 ? '+' : ''}
          {deltaPct.toFixed(1)}% vs previous period
        </p>
      )}
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[1.5rem] border border-[#decdb9] bg-white p-6">
      <p className="mono text-[10px] uppercase tracking-[.18em] text-[#9a7564]">{title}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function AnalyticsTab() {
  const [preset, setPreset] = useState<DatePreset>('this-month');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [granularity, setGranularity] = useState<Granularity>('day');
  const [productMetric, setProductMetric] = useState<'revenue' | 'unitsSold'>('revenue');

  const range = computeRange(preset, customFrom, customTo);

  useEffect(() => {
    setGranularity(range.granularity);
    // Only re-derive the default granularity when the preset changes — the user can still override it manually afterward.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  const statsParams = { from: range.from, to: range.to, granularity };
  const queryEnabled = preset !== 'custom' || Boolean(customFrom && customTo);
  const { data: stats, isLoading } = useAdminGetStats(statsParams, {
    query: { enabled: queryEnabled, queryKey: getAdminGetStatsQueryKey(statsParams) },
  });

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-6 sm:px-8 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="serif text-2xl text-[#67232d]">Analytics</h2>
        <div className="flex flex-wrap items-center gap-2">
          {DATE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${preset === p.id ? 'border-[#67232d] bg-[#67232d] text-[#f9e7c5]' : 'border-[#decdb9] text-[#775e53] hover:border-[#c9a15a]'}`}
              data-testid={`button-analytics-preset-${p.id}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' ? (
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="block">
            <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">From</span>
            <input
              type="date"
              value={customFrom}
              onChange={(event) => setCustomFrom(event.target.value)}
              className="mt-1 block border-b border-[#decdb9] bg-transparent py-1 text-sm text-[#67232d] outline-none"
              data-testid="input-analytics-from"
            />
          </label>
          <label className="block">
            <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">To</span>
            <input
              type="date"
              value={customTo}
              onChange={(event) => setCustomTo(event.target.value)}
              className="mt-1 block border-b border-[#decdb9] bg-transparent py-1 text-sm text-[#67232d] outline-none"
              data-testid="input-analytics-to"
            />
          </label>
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-2">
        <span className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">Group by</span>
        {(['day', 'week', 'month'] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGranularity(g)}
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold capitalize transition-colors ${granularity === g ? 'border-[#b83a36] bg-[#b83a36] text-[#fdf8f1]' : 'border-[#decdb9] text-[#775e53]'}`}
            data-testid={`button-analytics-granularity-${g}`}
          >
            {g}
          </button>
        ))}
      </div>

      {isLoading || !stats ? (
        <p className="mt-8 text-sm text-[#9a7564]">Loading…</p>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard label="Orders" value={stats.kpis.totalOrders.value} deltaPct={stats.kpis.totalOrders.deltaPct} format={(v) => v.toLocaleString('en-IN')} />
            <KpiCard label="Revenue" value={stats.kpis.totalRevenue.value} deltaPct={stats.kpis.totalRevenue.deltaPct} format={formatPrice} />
            <KpiCard label="Avg order value" value={stats.kpis.avgOrderValue.value} deltaPct={stats.kpis.avgOrderValue.deltaPct} format={(v) => formatPrice(Math.round(v))} />
            <KpiCard label="Units sold" value={stats.kpis.totalUnitsSold.value} deltaPct={stats.kpis.totalUnitsSold.deltaPct} format={(v) => v.toLocaleString('en-IN')} />
          </div>

          <SectionCard title="Orders & revenue over time">
            {stats.timeSeries.length === 0 ? (
              <p className="text-sm text-[#9a7564]">No orders in this range.</p>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <ComposedChart data={stats.timeSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#decdb9" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#775e53' }} />
                  <YAxis yAxisId="orders" tick={{ fontSize: 11, fill: '#775e53' }} allowDecimals={false} />
                  <YAxis yAxisId="revenue" orientation="right" tick={{ fontSize: 11, fill: '#775e53' }} tickFormatter={(v) => formatPrice(v)} />
                  <Tooltip formatter={(value: number, name: string) => (name === 'revenue' ? formatPrice(value) : value)} />
                  <Legend />
                  <Bar yAxisId="orders" dataKey="orders" name="Orders" fill="#c9a15a" radius={[4, 4, 0, 0]} />
                  <Line yAxisId="revenue" type="monotone" dataKey="revenue" name="Revenue" stroke="#67232d" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </SectionCard>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title="Top products">
              <div className="mb-3 flex gap-2">
                {(['revenue', 'unitsSold'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setProductMetric(m)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${productMetric === m ? 'border-[#b83a36] bg-[#b83a36] text-[#fdf8f1]' : 'border-[#decdb9] text-[#775e53]'}`}
                  >
                    {m === 'revenue' ? 'By revenue' : 'By units sold'}
                  </button>
                ))}
              </div>
              {stats.topProducts.length === 0 ? (
                <p className="text-sm text-[#9a7564]">No product sales in this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(220, stats.topProducts.length * 38)}>
                  <BarChart data={stats.topProducts} layout="vertical" margin={{ left: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#decdb9" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#775e53' }} tickFormatter={(v) => (productMetric === 'revenue' ? formatPrice(v) : String(v))} />
                    <YAxis type="category" dataKey="name" width={118} interval={0} tick={{ fontSize: 11, fill: '#775e53' }} tickFormatter={(v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v)} />
                    <Tooltip formatter={(value: number) => (productMetric === 'revenue' ? formatPrice(value) : value)} />
                    <Bar dataKey={productMetric} fill="#67232d" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </SectionCard>

            <SectionCard title="Orders by status">
              {stats.ordersByStatus.length === 0 ? (
                <p className="text-sm text-[#9a7564]">No orders in this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie data={stats.ordersByStatus} dataKey="count" nameKey="status" innerRadius={55} outerRadius={85} paddingAngle={2}>
                      {stats.ordersByStatus.map((entry, i) => (
                        <Cell key={entry.status} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Legend />
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </SectionCard>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title="Sales by category">
              {stats.categoryBreakdown.length === 0 ? (
                <p className="text-sm text-[#9a7564]">No category sales in this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={stats.categoryBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#decdb9" />
                    <XAxis dataKey="category" tick={{ fontSize: 11, fill: '#775e53' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#775e53' }} tickFormatter={(v) => formatPrice(v)} />
                    <Tooltip formatter={(value: number) => formatPrice(value)} />
                    <Bar dataKey="revenue" fill="#b83a36" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </SectionCard>

            <SectionCard title="Top cities">
              {stats.topCities.length === 0 ? (
                <p className="text-sm text-[#9a7564]">No orders in this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={stats.topCities} layout="vertical" margin={{ left: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#decdb9" />
                    <XAxis type="number" tick={{ fontSize: 11, fill: '#775e53' }} tickFormatter={(v) => formatPrice(v)} />
                    <YAxis type="category" dataKey="city" width={90} interval={0} tick={{ fontSize: 11, fill: '#775e53' }} tickFormatter={(v: string) => (v.length > 13 ? `${v.slice(0, 12)}…` : v)} />
                    <Tooltip formatter={(value: number) => formatPrice(value)} />
                    <Bar dataKey="revenue" fill="#c9a15a" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </SectionCard>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title="Orders by day of week">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={stats.ordersByWeekday}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#decdb9" />
                  <XAxis dataKey="weekday" tickFormatter={(v: string) => v.slice(0, 3)} tick={{ fontSize: 11, fill: '#775e53' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#775e53' }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="orders" fill="#8a5a2b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </SectionCard>

            <SectionCard title="Payment methods">
              {stats.paymentMethodBreakdown.length === 0 ? (
                <p className="text-sm text-[#9a7564]">No orders in this range.</p>
              ) : (
                <div className="space-y-2">
                  {stats.paymentMethodBreakdown.map((row) => (
                    <div key={row.method} className="flex items-center justify-between rounded-xl border border-[#decdb9] px-4 py-2.5 text-sm">
                      <span className="text-[#67232d]">{row.method}</span>
                      <span className="text-[#9a7564]">{row.count} orders</span>
                      <span className="font-semibold text-[#67232d]">{formatPrice(row.revenue)}</span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>

          <SectionCard title="Low stock (under 10 units)">
            {stats.lowStock.length === 0 ? (
              <p className="text-sm text-[#9a7564]">Everything's well stocked.</p>
            ) : (
              <div className="space-y-2">
                {stats.lowStock.map((row, i) => (
                  <div key={`${row.productName}-${row.variantLabel}-${i}`} className="flex items-center justify-between rounded-xl border border-[#decdb9] px-4 py-2.5 text-sm">
                    <span className="text-[#67232d]">{row.productName} · {row.variantLabel}</span>
                    <span className={`font-semibold ${row.stockQty === 0 ? 'text-[#b83a36]' : 'text-[#8a5a2b]'}`}>{row.stockQty} left</span>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}

type TeamUser = { id: string; email: string; name: string | null; phone: string | null; role: string; permissions: string[]; customPermissions: boolean; active: boolean; createdAt: string };
type PermissionCatalog = { permissions: { key: string; label: string; hint: string; group: string }[]; roleDefaults: Record<string, string[]> };

// One tick box per thing in the admin panel, grouped by section.
function AccessBoxes({ catalog, value, onChange, disabled }: { catalog: PermissionCatalog; value: string[]; onChange: (next: string[]) => void; disabled?: boolean }) {
  const groups = [...new Set(catalog.permissions.map((p) => p.group))];
  const toggle = (key: string) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  return (
    <div className="grid gap-3 sm:grid-cols-2" data-testid="access-boxes">
      {groups.map((group) => (
        <div key={group} className="rounded-xl border border-[#efe6d8] bg-[#fdf8f1] p-3">
          <p className="mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]">{group}</p>
          {catalog.permissions.filter((p) => p.group === group).map((p) => (
            <label key={p.key} className={`mt-2 flex items-start gap-2 text-xs ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
              <input type="checkbox" className="mt-0.5" checked={value.includes(p.key)} disabled={disabled} onChange={() => toggle(p.key)} data-testid={`perm-${p.key}`} />
              <span><span className="font-semibold text-[#67232d]">{p.label}</span><span className="block text-[10px] text-[#9a7564]">{p.hint}</span></span>
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

type AuditRow = { id: string; adminEmail: string; role: string; action: string; target: string | null; detail: string | null; createdAt: string };

const ROLE_OPTIONS = [
  { id: 'superadmin', label: 'Superadmin', hint: 'Everything, including managing the team' },
  { id: 'finance', label: 'Finance', hint: 'Orders (view/edit), invoices, payments, analytics, Excel export' },
  { id: 'logistics', label: 'Logistics', hint: 'Orders and WhatsApp pages, with full access there (edit, shipping, invoices, payments, exports, chats, bulk messages, templates). Nothing else.' },
];

async function teamFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/admin${path}`, { credentials: 'same-origin', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? 'Something went wrong.');
  return data as T;
}

function TeamTab({ myEmail }: { myEmail: string }) {
  const queryClient = useQueryClient();
  const { data: users, isLoading } = useQuery({ queryKey: ['admin-team'], queryFn: () => teamFetch<TeamUser[]>('/users') });
  const { data: audit } = useQuery({ queryKey: ['admin-audit'], queryFn: () => teamFetch<AuditRow[]>('/audit-log') });
  const { data: catalog } = useQuery({ queryKey: ['admin-team-permissions'], queryFn: () => teamFetch<PermissionCatalog>('/users/permissions') });
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'finance', password: '' });
  const [formPerms, setFormPerms] = useState<string[] | null>(null); // null = follow the role's defaults
  const [accessFor, setAccessFor] = useState<string | null>(null);
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = () => { queryClient.invalidateQueries({ queryKey: ['admin-team'] }); queryClient.invalidateQueries({ queryKey: ['admin-audit'] }); };

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ ok: true, text: success });
      refresh();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  };

  const addUser = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const defaults = catalog?.roleDefaults[form.role] ?? [];
      const custom = form.role !== 'superadmin' && formPerms !== null && (formPerms.length !== defaults.length || formPerms.some((p) => !defaults.includes(p)));
      await teamFetch('/users', { method: 'POST', body: JSON.stringify({ ...form, phone: form.phone.trim() || null, ...(custom ? { permissions: formPerms } : {}) }) });
      setForm({ name: '', email: '', phone: '', role: 'finance', password: '' });
      setFormPerms(null);
    }, 'Login created. Share the email and password with them privately.');
  };

  const patch = (id: string, body: Record<string, unknown>, success: string) =>
    run(() => teamFetch(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }), success);

  const field = 'mt-1.5 w-full rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-sm outline-none focus:border-[#c9a15a]';
  const label = 'mono text-[10px] uppercase tracking-[.14em] text-[#9a7564]';

  return (
    <div className="mx-auto max-w-[900px] px-5 py-10 sm:px-8" data-testid="tab-team-content">
      <h2 className="serif text-2xl text-[#67232d]">Team & access</h2>
      <p className="mt-1 text-xs text-[#9a7564]">Each person gets their own login. Pick a role as a starting point, then tick exactly which parts of the admin panel they can use.</p>

      {message ? <p className={`mt-4 rounded-lg px-4 py-2 text-xs ${message.ok ? 'bg-[#3f8f5f]/10 text-[#2f6b46]' : 'bg-[#b83a36]/10 text-[#b83a36]'}`} data-testid="text-team-message">{message.text}</p> : null}

      <div className="mt-6 space-y-3">
        {isLoading ? <p className="text-sm text-[#9a7564]">Loading…</p> : null}
        {users?.map((user) => {
          const isMe = user.email === myEmail;
          return (
            <div key={user.id} className={`rounded-[1.25rem] border bg-white p-4 ${user.active ? 'border-[#decdb9]' : 'border-[#decdb9] opacity-60'}`} data-testid={`row-user-${user.email}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#67232d]">{user.name ?? '—'} {isMe ? <span className="text-[10px] font-normal text-[#9a7564]">(you)</span> : null}{!user.active ? <span className="ml-2 rounded-full bg-[#b83a36]/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#b83a36]">Deactivated</span> : null}</p>
                  <p className="truncate text-xs text-[#9a7564]">{user.email}{user.phone ? ` · ${user.phone}` : ''}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={user.role}
                    disabled={busy || isMe}
                    onChange={(e) => void patch(user.id, { role: e.target.value }, `${user.email} is now ${e.target.value}.`)}
                    className="rounded-lg border border-[#decdb9] bg-white px-3 py-2 text-xs capitalize outline-none disabled:opacity-60"
                    aria-label={`Role for ${user.email}`}
                    title={isMe ? "You can't change your own role" : undefined}
                  >
                    {ROLE_OPTIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                  {user.role !== 'superadmin' && !isMe ? (
                    <button type="button" onClick={() => { setAccessFor(accessFor === user.id ? null : user.id); setDraftPerms(user.permissions); }} className="rounded-full border border-[#decdb9] px-4 py-2 text-xs font-semibold text-[#67232d] hover:border-[#c9a15a]" data-testid={`button-access-${user.email}`}>
                      Access{user.customPermissions ? ' · custom' : ''}
                    </button>
                  ) : null}
                  <button type="button" onClick={() => { setResetFor(resetFor === user.id ? null : user.id); setNewPassword(''); }} className="rounded-full border border-[#decdb9] px-4 py-2 text-xs font-semibold text-[#67232d] hover:border-[#c9a15a]">Reset password</button>
                  {!isMe ? (
                    <button type="button" disabled={busy} onClick={() => void patch(user.id, { active: !user.active }, user.active ? `${user.email} can no longer log in.` : `${user.email} can log in again.`)} className="rounded-full border border-[#decdb9] px-4 py-2 text-xs font-semibold text-[#b83a36] hover:border-[#b83a36] disabled:opacity-60">
                      {user.active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  ) : null}
                </div>
              </div>
              {accessFor === user.id && catalog ? (
                <div className="mt-3 border-t border-[#efe6d8] pt-3">
                  <p className="text-xs text-[#775e53]">Tick everything {user.name ?? user.email} should be able to open and do. {user.customPermissions ? 'Their access is set by hand.' : `Right now they get the ${user.role} defaults.`}</p>
                  <div className="mt-3"><AccessBoxes catalog={catalog} value={draftPerms} onChange={setDraftPerms} disabled={busy} /></div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busy || draftPerms.length === 0} onClick={() => void patch(user.id, { permissions: draftPerms }, `Access updated for ${user.email}.`).then(() => setAccessFor(null))} className="rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60" data-testid="button-save-access">Save access</button>
                    {user.customPermissions ? <button type="button" disabled={busy} onClick={() => void patch(user.id, { permissions: null }, `${user.email} is back on the ${user.role} defaults.`).then(() => setAccessFor(null))} className="rounded-full border border-[#decdb9] px-5 py-2.5 text-xs font-semibold text-[#67232d]">Use {user.role} defaults</button> : null}
                    <button type="button" onClick={() => setDraftPerms(catalog.roleDefaults[user.role] ?? [])} className="px-2 text-xs font-semibold text-[#775e53] underline">Fill with {user.role} defaults</button>
                  </div>
                  <p className="mt-2 text-[10px] text-[#9a7564]">They see the new access the next time the page loads.</p>
                </div>
              ) : null}
              {resetFor === user.id ? (
                <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void patch(user.id, { password: newPassword }, `Password changed for ${user.email}. Share it privately.`).then(() => setResetFor(null)); }}>
                  <label className="block flex-1"><span className={label}>New password (min 8 characters)</span><input type="text" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required className={field} /></label>
                  <button type="submit" disabled={busy} className="rounded-full bg-[#67232d] px-5 py-2.5 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60">Save password</button>
                </form>
              ) : null}
            </div>
          );
        })}
      </div>

      <form onSubmit={addUser} className="mt-8 rounded-[1.5rem] border border-[#decdb9] bg-white p-6" data-testid="form-add-user">
        <p className={label}>Add a person</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block"><span className="text-xs text-[#775e53]">Name *</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className={field} data-testid="input-user-name" /></label>
          <label className="block"><span className="text-xs text-[#775e53]">Email (their login) *</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required className={field} data-testid="input-user-email" /></label>
          <label className="block"><span className="text-xs text-[#775e53]">WhatsApp number (for WhatsApp login later)</span><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" className={field} /></label>
          <label className="block"><span className="text-xs text-[#775e53]">Password * (min 8 characters)</span><input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={8} required className={field} data-testid="input-user-password" /></label>
          <div className="sm:col-span-2">
            <span className="text-xs text-[#775e53]">Role *</span>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
              {ROLE_OPTIONS.map((r) => (
                <button key={r.id} type="button" onClick={() => { setForm({ ...form, role: r.id }); setFormPerms(null); }} className={`rounded-xl border px-3 py-3 text-left transition-colors ${form.role === r.id ? 'border-[#67232d] bg-[#67232d] text-[#f9e7c5]' : 'border-[#decdb9] text-[#775e53] hover:border-[#c9a15a]'}`} data-testid={`button-role-${r.id}`}>
                  <span className="block text-xs font-semibold">{r.label}</span>
                  <span className={`mt-0.5 block text-[10px] ${form.role === r.id ? 'text-[#d9bfa9]' : 'text-[#9a7564]'}`}>{r.hint}</span>
                </button>
              ))}
            </div>
          </div>
          {catalog && form.role !== 'superadmin' ? (
            <div className="sm:col-span-2">
              <span className="text-xs text-[#775e53]">What they can access - starts from the {form.role} role; tick or untick to change it</span>
              <div className="mt-1.5"><AccessBoxes catalog={catalog} value={formPerms ?? catalog.roleDefaults[form.role] ?? []} onChange={setFormPerms} /></div>
            </div>
          ) : form.role === 'superadmin' ? <p className="text-xs text-[#9a7564] sm:col-span-2">Superadmins always have access to everything.</p> : null}
        </div>
        <button type="submit" disabled={busy || (formPerms !== null && formPerms.length === 0)} className="mt-4 flex items-center gap-2 rounded-full bg-[#67232d] px-6 py-3 text-xs font-semibold uppercase tracking-[.12em] text-[#f9e7c5] disabled:opacity-60" data-testid="button-add-user">Create login <Plus size={14} /></button>
      </form>

      <div className="mt-8 rounded-[1.5rem] border border-[#decdb9] bg-white p-6" data-testid="card-audit-log">
        <p className={label}>Recent activity</p>
        <div className="mt-3 max-h-[360px] overflow-y-auto">
          {!audit?.length ? <p className="text-xs text-[#9a7564]">Nothing recorded yet.</p> : null}
          {audit?.map((row) => (
            <div key={row.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-[#efe6d8] py-2 text-xs">
              <span className="text-[#67232d]"><span className="font-semibold">{row.adminEmail}</span> <span className="text-[#9a7564]">({row.role})</span> · {row.action}{row.target ? ` · ${row.target}` : ''}{row.detail ? <span className="text-[#775e53]"> — {row.detail}</span> : null}</span>
              <span className="mono text-[10px] text-[#9a7564]">{new Date(row.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function AdminPage() {
  const [, navigate] = useLocation();
  const { data: me, isLoading, isError } = useAdminMe();
  const [tab, setTab] = useState<AdminTab>('orders');

  useEffect(() => {
    if (!isLoading && isError) navigate('/admin/login');
  }, [isLoading, isError, navigate]);

  // Land on the first tab this person is allowed to use (e.g. finance has no Products tab).
  const allowedTabs = me ? ALL_TABS.filter((t) => t.needs.some((permission) => me.permissions.includes(permission))) : [];
  useEffect(() => {
    if (me && allowedTabs.length > 0 && !allowedTabs.some((t) => t.id === tab)) setTab(allowedTabs[0]!.id);
  }, [me, tab]);

  if (isLoading) {
    return (
      <AdminShell>
        <div className="grid min-h-[100dvh] place-items-center text-sm text-[#9a7564]">Loading…</div>
      </AdminShell>
    );
  }

  if (!me) return null;

  return (
    <PermsContext.Provider value={me.permissions}>
      <AdminShell>
        <AdminHeader email={me.email} name={me.name} role={me.role} />
        <AdminTabs tab={tab} onChange={setTab} />
        {allowedTabs.length === 0 ? <p className="p-8 text-sm text-[#9a7564]">Your role doesn't have access to anything yet. Ask a superadmin.</p> : null}
        {tab === 'products' ? <ProductsTab /> : null}
        {tab === 'orders' ? <OrdersTab /> : null}
        {tab === 'users' ? <CustomersTab /> : null}
        {tab === 'whatsapp' ? <WhatsAppTab /> : null}
        {tab === 'analytics' ? <AnalyticsTab /> : null}
        {tab === 'settings' ? <SettingsTab /> : null}
        {tab === 'team' ? <TeamTab myEmail={me.email} /> : null}
      </AdminShell>
    </PermsContext.Provider>
  );
}
