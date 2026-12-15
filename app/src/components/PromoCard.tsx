import { ChevronRight, Crown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { usePremiumPaid } from '../lib/premium';
import { promoEndLabel, usePromoActive, usePromoEnd } from '../lib/promo';

// "Premium free until January 15, no card needed", for everyone who hasn't
// paid, while the promotion lasts. `link` takes them to the Premium page.
export const PromoCard = ({ link = false }: { link?: boolean }) => {
    const promo = usePromoActive();
    const paid = usePremiumPaid();
    const until = usePromoEnd();
    if (!promo || paid) return null;
    const body = (
        <>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-neutral-900"><Crown size={20} /></span>
            <span className="min-w-0 flex-1">
                <span className="block font-bold leading-snug">{t('promo.title', { date: promoEndLabel(until) })}</span>
                <span className="block text-sm leading-snug text-snow/70">{t('promo.text')}</span>
            </span>
            {link && <ChevronRight className="shrink-0 text-snow/50" />}
        </>
    );
    const style = 'flex items-center gap-3 rounded-3xl bg-gradient-to-br from-[#1a1206] via-[#100d0a] to-black p-4 text-snow ring-1 ring-amber-400/40';
    return link
        ? <Link to="/premium" data-testid="promo-card" className={`${style} active:scale-[0.99]`}>{body}</Link>
        : <div data-testid="promo-card" className={style}>{body}</div>;
};
