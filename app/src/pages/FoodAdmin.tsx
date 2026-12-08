import { Check, Salad, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from '../components/feedback';
import { BackHeader, Empty, Section } from '../components/ui';
import { t } from '../i18n';
import { fetchPendingFoods, reviewFood, valuesAddUp, type CatalogRow } from '../lib/foodSearch';
import { fmtNumber, fmtShortDate } from '../lib/format';
import { isTrainerAdmin } from '../lib/trainers';

// The team (admins): the foods and home dishes people added, before
// everyone sees them. A quick look: does the name make sense, do the values?
export default function FoodAdmin() {
    const [admin, setAdmin] = useState<boolean | null>(null);
    const [foods, setFoods] = useState<CatalogRow[] | null>(null);
    const [busy, setBusy] = useState<string | null>(null);

    useEffect(() => {
        void isTrainerAdmin().then(ok => {
            setAdmin(ok);
            if (ok) void fetchPendingFoods().then(setFoods, () => setFoods([]));
        }, () => setAdmin(false));
    }, []);

    const decide = async (food: CatalogRow, approve: boolean) => {
        if (busy) return;
        setBusy(food.id);
        try {
            await reviewFood(food.id, approve);
            setFoods(list => (list ?? []).filter(f => f.id !== food.id));
            toast(t(approve ? 'foodAdmin.approved' : 'foodAdmin.rejected', { name: food.name }), 2500);
        } catch {
            toast(t('foodAdmin.failed'), 4000);
        } finally {
            setBusy(null);
        }
    };

    if (admin === false) return <div className="pt-6"><Empty icon={<Salad />} title={t('foodAdmin.title')}>{t('giftAdmin.onlyAdmins')}</Empty></div>;

    return (
        <div className="space-y-4 pb-4">
            <BackHeader title={t('foodAdmin.title')} subtitle={t('foodAdmin.subtitle')} icon={<Salad size={20} />} />
            <Section>
                {foods && foods.length === 0 && <p className="card px-4 py-8 text-center text-sm text-white/50">{t('foodAdmin.none')}</p>}
                <ul className="space-y-2">
                    {(foods ?? []).map(f => {
                        const k = Number(f.portion_grams) / 100;
                        const portion = { kcal: Number(f.kcal) * k, protein: Number(f.protein) * k, carbs: Number(f.carbs) * k, fat: Number(f.fat) * k };
                        return (
                            <li key={f.id} className="card p-4">
                                <p className="font-semibold">{f.name}{f.brand && <span className="font-normal text-white/55"> · {f.brand}</span>}</p>
                                <p className="text-xs text-white/45">
                                    {t(f.dish ? 'foods.create.dish' : 'foods.create.product')} · {t(`foods.cat.${f.category as 'other'}`)} · {f.lang.toUpperCase()}{f.created_at && ` · ${fmtShortDate(f.created_at)}`}
                                </p>
                                <p className="mt-2 text-sm tabular-nums">
                                    {f.portion_label} ({fmtNumber(Number(f.portion_grams))} g): <b>{fmtNumber(Math.round(portion.kcal))} kcal</b> · {t('foods.p')} {fmtNumber(Math.round(portion.protein))} g · {t('foods.c')} {fmtNumber(Math.round(portion.carbs))} g · {t('foods.f')} {fmtNumber(Math.round(portion.fat))} g
                                </p>
                                <p className="text-xs text-white/45">{t('foods.per100', { kcal: fmtNumber(Number(f.kcal)), p: fmtNumber(Number(f.protein)), c: fmtNumber(Number(f.carbs)), f: fmtNumber(Number(f.fat)) })}</p>
                                {!valuesAddUp({ kcal: Number(f.kcal), protein: Number(f.protein), carbs: Number(f.carbs), fat: Number(f.fat) }) && (
                                    <p className="mt-1 text-xs text-orange-400">{t('foods.create.badValues')}</p>
                                )}
                                <div className="mt-3 grid grid-cols-2 gap-2">
                                    <button onClick={() => void decide(f, false)} disabled={busy !== null} aria-label={t('foodAdmin.reject', { name: f.name })} className="btn-ghost"><X size={16} /> {t('foodAdmin.rejectShort')}</button>
                                    <button onClick={() => void decide(f, true)} disabled={busy !== null} aria-label={t('foodAdmin.approve', { name: f.name })} className="btn-primary"><Check size={16} /> {t('foodAdmin.approveShort')}</button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            </Section>
        </div>
    );
}
