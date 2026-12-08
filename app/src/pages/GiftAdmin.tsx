import { Copy, Download, Gift, Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from '../components/feedback';
import { BackHeader, Empty, Section } from '../components/ui';
import { t } from '../i18n';
import { fmtShortDate } from '../lib/format';
import { createGiftCodes, fetchGiftCodes, type GiftCode } from '../lib/referral';
import { SITE_URL } from '../lib/supabase';
import { isTrainerAdmin } from '../lib/trainers';

// The team (admins): make the gift codes printed on the store's cards, one
// per order, and see which were used.
export const giftLink = (code: string) => `${SITE_URL}#/codigo?c=${code}`;

const download = (codes: GiftCode[]) => {
    const rows = [['code', 'link', 'note', 'used'], ...codes.map(c => [c.code, giftLink(c.code), c.note, c.uses >= c.maxUses ? 'yes' : 'no'])];
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'fitness-life-codigos.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function GiftAdmin() {
    const [admin, setAdmin] = useState<boolean | null>(null);
    const [codes, setCodes] = useState<GiftCode[] | null>(null);
    const [count, setCount] = useState('50');
    const [note, setNote] = useState('');
    const [fresh, setFresh] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);

    const load = () => void fetchGiftCodes().then(setCodes, () => setCodes([]));
    useEffect(() => {
        void isTrainerAdmin().then(ok => { setAdmin(ok); if (ok) load(); }, () => setAdmin(false));
    }, []);

    const create = async (e: FormEvent) => {
        e.preventDefault();
        const n = Math.round(Number(count));
        if (!(n >= 1 && n <= 500) || busy) return;
        setBusy(true);
        try {
            const made = await createGiftCodes(n, note.trim());
            setFresh(made);
            toast(t('giftAdmin.made', { n: made.length }), 3000);
            load();
        } catch {
            toast(t('giftAdmin.failed'), 4000);
        } finally {
            setBusy(false);
        }
    };

    const copy = async (list: string[]) => {
        try {
            await navigator.clipboard.writeText(list.join('\n'));
            toast(t('giftAdmin.copied'), 2500);
        } catch {
            toast(t('giftAdmin.failed'), 3000);
        }
    };

    if (admin === false) return <div className="pt-6"><Empty icon={<Gift />} title={t('giftAdmin.title')}>{t('giftAdmin.onlyAdmins')}</Empty></div>;
    const used = codes?.filter(c => c.uses >= c.maxUses).length ?? 0;

    return (
        <div className="space-y-4 pb-4">
            <BackHeader title={t('giftAdmin.title')} subtitle={t('giftAdmin.subtitle')} icon={<Gift size={20} />} />
            <Section>
                <form onSubmit={create} className="card space-y-3 p-4">
                    <label className="block">
                        <span className="label">{t('giftAdmin.count')}</span>
                        <input type="number" inputMode="numeric" min={1} max={500} value={count} onChange={e => setCount(e.target.value)} className="mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                    </label>
                    <label className="block">
                        <span className="label">{t('giftAdmin.note')}</span>
                        <input value={note} maxLength={80} onChange={e => setNote(e.target.value)} placeholder={t('giftAdmin.notePlaceholder')} className="mt-1 w-full rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                    </label>
                    <button type="submit" disabled={busy || admin !== true} className="btn-primary w-full"><Plus size={18} /> {t('giftAdmin.create')}</button>
                </form>
            </Section>
            {fresh.length > 0 && (
                <Section title={t('giftAdmin.new')}>
                    <div className="card p-4">
                        <p className="max-h-48 overflow-y-auto whitespace-pre-wrap font-mono text-sm tracking-wider">{fresh.join('\n')}</p>
                        <button onClick={() => void copy(fresh)} className="btn-ghost mt-3 w-full"><Copy size={16} /> {t('giftAdmin.copy')}</button>
                    </div>
                </Section>
            )}
            <Section title={t('giftAdmin.all')}>
                <div className="card p-4">
                    <p className="text-sm text-white/60">{t('giftAdmin.summary', { n: codes?.length ?? 0, used })}</p>
                    <p className="mt-1 text-xs text-white/45">{t('giftAdmin.howTo', { link: giftLink('XXXXXXXX') })}</p>
                    {codes && codes.length > 0 && (
                        <>
                            <button onClick={() => download(codes)} className="btn-ghost mt-3 w-full"><Download size={16} /> {t('giftAdmin.download')}</button>
                            <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto text-sm">
                                {codes.slice(0, 200).map(c => (
                                    <li key={c.code} className="flex items-center justify-between gap-2 rounded-lg bg-ink-3 px-3 py-1.5">
                                        <span className="font-mono tracking-wider">{c.code}</span>
                                        <span className="truncate text-xs text-white/45">{c.note} · {fmtShortDate(c.createdAt)}</span>
                                        <span className={`text-xs font-semibold ${c.uses >= c.maxUses ? 'text-good' : 'text-white/40'}`}>{c.uses >= c.maxUses ? t('giftAdmin.used') : t('giftAdmin.free')}</span>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </div>
            </Section>
        </div>
    );
}
