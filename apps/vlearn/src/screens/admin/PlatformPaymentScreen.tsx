import { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, FlaskConical, LockKeyhole, Save } from 'lucide-react';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { createPaymentTestOrder, fetchPaymentSettings, updatePaymentSettings, verifyPaymentTest, type PaymentSettingsSummary } from '../../../../../packages/infrastructure/src/client/platformAdminService';

declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, handler: () => void) => void }; } }

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => window.Razorpay ? resolve() : reject(new Error('Razorpay checkout did not load.'));
    script.onerror = () => reject(new Error('Unable to load Razorpay checkout.'));
    document.head.appendChild(script);
  });
}

const card = 'rounded-2xl border border-[#e5e8e3] bg-white p-6 shadow-sm';
const field = 'w-full rounded-xl border border-[#dce2dc] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#fc7303]';
const button = 'inline-flex items-center justify-center gap-2 rounded-xl bg-[#174f3c] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50';

export function PlatformPaymentSettingsScreen() {
  const { navigate } = useRouter();
  const [settings, setSettings] = useState<PaymentSettingsSummary | null>(null);
  const [mode, setMode] = useState<'test' | 'live'>('test');
  const [form, setForm] = useState({ keyId: '', keySecret: '', webhookSecret: '', creatorPlanId: '', academyPlanId: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { void fetchPaymentSettings().then(setSettings).catch((cause) => setError(cause.message)); }, []);
  useEffect(() => { setForm({ keyId: settings?.[mode].keyId || '', keySecret: '', webhookSecret: '', creatorPlanId: settings?.[mode].creatorPlanId || '', academyPlanId: settings?.[mode].academyPlanId || '' }); }, [mode, settings]);
  const save = async (liveEnabled?: boolean) => {
    setBusy(true); setError(''); setNotice('');
    try {
      const input = liveEnabled === undefined ? { ...form, keySecret: form.keySecret || undefined, webhookSecret: form.webhookSecret || undefined } : { liveEnabled };
      const result = await updatePaymentSettings(mode, input);
      setSettings(result); setNotice(liveEnabled === undefined ? 'Payment credentials saved.' : `Stored live credentials ${liveEnabled ? 'enabled' : 'disabled'} for checkout.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to save credentials.'); }
    finally { setBusy(false); }
  };
  return <main className="mx-auto max-w-4xl space-y-6 p-6" data-testid="platform-payment-settings-screen">
    <header><span className="text-xs font-semibold uppercase tracking-widest text-[#527b6c]">Platform administration</span><h1 className="mt-2 text-3xl font-bold text-[#173c31]">Payment credentials</h1><p className="mt-2 text-sm text-[#63716b]">Configure Razorpay test and live keys. Secret values are encrypted on the server and never shown again.</p></header>
    {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}{notice && <div role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-700">{notice}</div>}
    <div className={card}><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><LockKeyhole size={20} /><h2 className="font-semibold">Razorpay connection</h2></div><button className="text-sm font-semibold text-[#174f3c] underline" onClick={() => navigate('/admin/platform/payments/test')}>Open test payment →</button></div>
      {!settings?.encryptionReady && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Set PAYMENT_CREDENTIAL_ENCRYPTION_KEY to a 32-byte base64 or 64-character hex value on the server before saving secrets.</p>}
      <div className="mt-5 flex gap-2">{(['test', 'live'] as const).map((item) => <button key={item} type="button" onClick={() => setMode(item)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${mode === item ? 'bg-[#174f3c] text-white' : 'bg-[#eef2ed] text-[#315143]'}`}>{item === 'test' ? 'Test mode' : 'Live mode'}</button>)}</div>
      <p className="mt-4 text-sm text-[#63716b]">{mode === 'live' ? `Stored live keys are ${settings?.liveEnabled ? 'active' : 'inactive'}. When inactive, existing server environment keys continue to power checkout.` : 'Test keys are used only by the admin test-payment page.'}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{([['keyId', 'Key ID', 'text'], ['keySecret', 'Key secret', 'password'], ['webhookSecret', 'Webhook secret', 'password'], ['creatorPlanId', 'Creator plan ID', 'text'], ['academyPlanId', 'Academy plan ID', 'text']] as const).map(([name, label, type]) => <label key={name} className="space-y-1 text-sm font-medium text-[#2c463b]">{label}<input className={field} type={type} autoComplete="off" value={form[name]} placeholder={type === 'password' && settings?.[mode][name === 'keySecret' ? 'keySecretConfigured' : 'webhookConfigured'] ? 'Configured — leave blank to keep' : ''} onChange={(event) => setForm((current) => ({ ...current, [name]: event.target.value }))} /></label>)}</div>
      <div className="mt-5 flex flex-wrap gap-3"><button className={button} disabled={busy || !settings?.encryptionReady} onClick={() => void save()}><Save size={16} />Save {mode} credentials</button>{mode === 'live' && <button className="rounded-xl border border-[#dce2dc] px-4 py-2.5 text-sm font-semibold disabled:opacity-50" disabled={busy || !settings?.encryptionReady} onClick={() => void save(!settings?.liveEnabled)}>{settings?.liveEnabled ? 'Use server environment keys' : 'Activate stored live keys'}</button>}</div>
      <p className="mt-4 text-xs text-[#718078]">Changing live credentials can affect active subscriptions and webhook signatures. Keep the matching Razorpay webhook secret configured.</p>
    </div>
  </main>;
}

export function PlatformTestPaymentScreen() {
  const { navigate } = useRouter();
  const [settings, setSettings] = useState<PaymentSettingsSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useEffect(() => { void fetchPaymentSettings().then(setSettings).catch((cause) => setError(cause.message)); }, []);
  const start = async () => {
    setBusy(true); setError(''); setSuccess('');
    try {
      const [order] = await Promise.all([createPaymentTestOrder(), loadCheckout()]);
      if (!window.Razorpay) throw new Error('Razorpay checkout is unavailable.');
      const checkout = new window.Razorpay({ key: order.keyId, amount: order.amountPaise, currency: order.currency, order_id: order.orderId, name: 'VLearn Studio', description: 'Admin test payment — no real charge', theme: { color: '#174f3c' }, modal: { ondismiss: () => setBusy(false) }, handler: async (payment: unknown) => {
        try { const result = await verifyPaymentTest(payment as { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }); setSuccess(result.message); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Test payment verification failed.'); }
        finally { setBusy(false); }
      } });
      checkout.on('payment.failed', () => { setError('Test payment failed or was cancelled.'); setBusy(false); });
      checkout.open();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to start test payment.'); setBusy(false); }
  };
  return <main className="mx-auto max-w-3xl space-y-6 p-6" data-testid="platform-test-payment-screen"><header><span className="text-xs font-semibold uppercase tracking-widest text-[#527b6c]">Platform administration</span><h1 className="mt-2 text-3xl font-bold text-[#173c31]">Test payment</h1><p className="mt-2 text-sm text-[#63716b]">Run a ₹1 Razorpay test-mode checkout to confirm your test keys and signature verification. No real money is charged and no credits are added.</p></header>
    {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}{success && <div role="status" className="flex gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-700"><CheckCircle2 size={18} />{success}</div>}
    <section className={card}><div className="flex items-center gap-3"><FlaskConical size={24} className="text-[#174f3c]" /><div><h2 className="font-semibold">Razorpay sandbox checkout</h2><p className="text-sm text-[#63716b]">Key: {settings?.test.keyId || 'Not configured'}</p></div></div><div className="mt-5 flex flex-wrap gap-3"><button className={button} disabled={busy || !settings?.test.keyId || !settings.test.keySecretConfigured} onClick={() => void start()}><CreditCard size={16} />{busy ? 'Opening checkout…' : 'Start test payment'}</button><button className="rounded-xl border border-[#dce2dc] px-4 py-2.5 text-sm font-semibold" onClick={() => navigate('/admin/platform/payments/settings')}>Configure credentials</button></div></section>
  </main>;
}
