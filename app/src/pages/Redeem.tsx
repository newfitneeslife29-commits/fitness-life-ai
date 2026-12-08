import { Gift, Ticket } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from '../components/feedback';
import { BackHeader, Section } from '../components/ui';
import { t, type Key } from '../i18n';
import { refreshPremium } from '../lib/premium';
import { cleanAnyCode, InviteFailure, isGiftCode, redeemCode } from '../lib/referral';
import { useStore } from '../store/store';

// "Redeem a code": the gift card that comes with a store order (a month of
// Premium, 8 characters) or a friend's invitation (6). Opened from Settings,
// or from the link on the card (…#/codigo?c=CODE).
export default function Redeem() {
    const account = useStore(s => s.account);
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [code, setCode] = useState(() => cleanAnyCode(params.get('c') ?? params.get('codigo') ?? ''));
    const [busy, setBusy] = useState(false);
    const ready = code.length === 6 || code.length === 8;

    const redeem = async (e: FormEvent) => {
        e.preventDefault();
        if (!ready || busy) return;
        setBusy(true);
        const gift = isGiftCode(code);
        try {
            await redeemCode(code);
            toast(t(gift ? 'gift.redeemed' : 'invite.redeemed'), 5000);
            void refreshPremium().catch(() => {});
            navigate('/premium', { replace: true });
        } catch (err) {
            const reason = err instanceof InviteFailure ? err.code : 'failed';
            toast(t((gift && reason === 'already_redeemed' ? 'gift.err.already_redeemed' : `invite.err.${reason}`) as Key), 4500);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-4 pb-4">
            <BackHeader title={t('gift.title')} subtitle={t('gift.subtitle')} icon={<Gift size={20} />} />
            <Section>
                {!account ? (
                    <div className="card p-4">
                        <p className="mb-3 text-sm text-white/60">{t('gift.needAccount')}</p>
                        <Link to="/cuenta" className="btn-primary w-full">{t('account.cta')}</Link>
                    </div>
                ) : (
                    <form onSubmit={redeem} className="card p-4">
                        <p className="mb-3 text-sm text-white/60">{t('gift.hint')}</p>
                        <label htmlFor="gift-code" className="sr-only">{t('gift.title')}</label>
                        <input id="gift-code" value={code} onChange={e => setCode(cleanAnyCode(e.target.value))} placeholder="ABCD2345" autoCapitalize="characters" autoComplete="off"
                            className="w-full rounded-xl border border-line bg-ink px-3 py-3 text-center text-2xl font-black uppercase tracking-[0.25em] outline-none focus:border-brand" />
                        <button type="submit" disabled={!ready || busy} className="btn-primary mt-3 w-full"><Ticket size={18} /> {t('invite.redeem')}</button>
                    </form>
                )}
            </Section>
        </div>
    );
}
