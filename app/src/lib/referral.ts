import { getSupabase } from './supabase';

// Invite a friend: my code (and how many friends joined with it), and
// entering a friend's code. Both get a week of Premium (the referral function).

export type InviteError = 'invalid_code' | 'own_code' | 'already_redeemed' | 'used_code' | 'too_late' | 'needs_account' | 'not_configured' | 'failed';
const KNOWN: InviteError[] = ['invalid_code', 'own_code', 'already_redeemed', 'used_code', 'too_late', 'needs_account', 'not_configured'];

export class InviteFailure extends Error {
    constructor(public code: InviteError) {
        super(code);
    }
}

export const fetchMyCode = async (): Promise<{ code: string; friends: number } | null> => {
    const supabase = await getSupabase();
    const { data, error } = await supabase.rpc('referral_my_code');
    if (error) {
        if (error.code === 'PGRST202') return null; // not deployed yet
        throw error;
    }
    const row = (data as { code: string; friends: number }[] | null)?.[0];
    return row ? { code: row.code, friends: row.friends } : null;
};

export const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

// Gift codes (the store's cards) have 8 characters; a friend's code, 6.
export const cleanAnyCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
export const isGiftCode = (code: string) => code.length === 8;

export const redeemCode = (code: string) => callReferral(isGiftCode(code) ? 'gift' : 'redeem', code);

const callReferral = async (action: 'redeem' | 'gift', code: string) => {
    const supabase = await getSupabase().catch(() => { throw new InviteFailure('failed'); });
    const { error } = await supabase.functions.invoke('referral', { body: { action, code } });
    if (!error) return;
    const context = (error as { context?: unknown }).context;
    const response = typeof Response !== 'undefined' && context instanceof Response ? context : undefined;
    const reason = response ? await response.clone().json().then(b => b?.error as string).catch(() => '') : '';
    throw new InviteFailure(KNOWN.includes(reason as InviteError) ? reason as InviteError : response?.status === 404 ? 'not_configured' : 'failed');
};

// ---------- Gift codes (admins) ----------

export interface GiftCode { code: string; duration: string; uses: number; maxUses: number; note: string; createdAt: string }

export const createGiftCodes = async (count: number, note: string): Promise<string[]> => {
    const supabase = await getSupabase();
    const { data, error } = await supabase.rpc('gift_create', { p_count: count, p_note: note });
    if (error) throw error;
    return ((data ?? []) as { code: string }[]).map(r => r.code);
};

export const fetchGiftCodes = async (): Promise<GiftCode[]> => {
    const supabase = await getSupabase();
    const { data, error } = await supabase.rpc('gift_list');
    if (error) throw error;
    return ((data ?? []) as { code: string; duration: string; uses: number; max_uses: number; note: string; created_at: string }[])
        .map(r => ({ code: r.code, duration: r.duration, uses: r.uses, maxUses: r.max_uses, note: r.note, createdAt: r.created_at }));
};
