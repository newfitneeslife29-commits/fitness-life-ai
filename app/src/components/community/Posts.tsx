import { BadgeCheck, Flag, Heart, MessageCircle, MoreHorizontal, Pin, Send, Trash2, UserX } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from '../Avatar';
import { confirm, toast } from '../feedback';
import { Sheet } from '../ui';
import { locale, t } from '../../i18n';
import { KindBadge } from './kinds';
import { addComment, deleteComment, deletePost, fetchComments, report, setLike, type Comment, type Post } from '../../lib/community';
import { actions, getState, useStore } from '../../store/store';

// Pieces of the community shared by the feed and the profiles: the post card,
// its comments, and the actions on a post (like, delete, report, block).

export const timeAgo = (iso: string) => {
    const s = Math.round((Date.parse(iso) - Date.now()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto', style: 'short' });
    const abs = Math.abs(s);
    if (abs < 60) return rtf.format(0, 'second');
    if (abs < 3600) return rtf.format(Math.round(s / 60), 'minute');
    if (abs < 86400) return rtf.format(Math.round(s / 3600), 'hour');
    if (abs < 86400 * 7) return rtf.format(Math.round(s / 86400), 'day');
    return new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
};

// The official account shows its name in the app's language.
export const displayName = (name: string, official = false) => (official ? t('community.officialName') : name) || t('community.athlete');

// Zero tolerance for abuse, accepted once before the first post or comment (app store rule).
export const acceptRules = async () => {
    if (getState().communityRulesAccepted) return true;
    const ok = await confirm({ title: t('community.rulesTitle'), message: t('community.rules'), confirmLabel: t('community.rulesAccept') });
    if (ok) actions.acceptCommunityRules();
    return ok;
};

export const CommentsSheet = ({ post, member, onClose, onCount }: { post: Post | null; member: boolean; onClose: () => void; onCount: (n: number) => void }) => {
    const me = useStore(s => s.account?.id);
    const [comments, setComments] = useState<Comment[] | null>(null);
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);
    const listRef = useRef<HTMLUListElement>(null);

    const load = useCallback(async () => {
        if (!post) return;
        try {
            const list = await fetchComments(post.id);
            setComments(list);
            onCount(list.length);
        } catch {
            setComments([]);
        }
    }, [post?.id]);

    useEffect(() => {
        setComments(null);
        setBody('');
        void load();
    }, [load]);

    const send = async () => {
        if (!post || !body.trim()) return;
        if (!(await acceptRules())) return;
        setBusy(true);
        try {
            await addComment(post.id, body);
            setBody('');
            await load();
            listRef.current?.lastElementChild?.scrollIntoView({ behavior: 'smooth' });
        } catch {
            toast(t('community.failed'));
        } finally {
            setBusy(false);
        }
    };

    const menu = async (c: Comment) => {
        if (c.userId === me) {
            if (await confirm({ title: t('community.deleteCommentTitle'), confirmLabel: t('common.delete'), danger: true })) {
                await deleteComment(c.id).catch(() => toast(t('community.failed')));
                await load();
            }
        } else if (await confirm({ title: t('community.reportTitle'), message: t('community.reportMessage'), confirmLabel: t('community.report'), danger: true })) {
            await report({ commentId: c.id }).then(() => toast(t('community.reported'))).catch(() => toast(t('community.failed')));
        }
    };

    return (
        <Sheet open={post !== null} onClose={onClose} title={t('community.comments')}>
            {comments === null ? (
                <p className="py-6 text-center text-sm text-white/50" role="status">{t('community.loading')}</p>
            ) : comments.length === 0 ? (
                <p className="py-6 text-center text-sm text-white/50">{t('community.noComments')}</p>
            ) : (
                <ul ref={listRef} className="space-y-3">
                    {comments.map(c => (
                        <li key={c.id} className="flex gap-2.5">
                            <Avatar src={c.author.avatarUrl} name={displayName(c.author.name)} size={34} />
                            <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md bg-ink-3 px-3 py-2">
                                <p className="flex items-baseline justify-between gap-2 text-sm">
                                    <span className="truncate font-semibold">{displayName(c.author.name)}</span>
                                    <span className="shrink-0 text-[11px] text-white/40">{timeAgo(c.createdAt)}</span>
                                </p>
                                <p className="whitespace-pre-wrap break-words text-sm text-white/85">{c.body}</p>
                            </div>
                            <button onClick={() => menu(c)} aria-label={c.userId === me ? t('common.delete') : t('community.report')}
                                className="self-start rounded-full p-1.5 text-white/35 hover:text-white">
                                {c.userId === me ? <Trash2 size={14} /> : <Flag size={14} />}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {member ? (
                <form className="mt-4 flex gap-2" onSubmit={e => { e.preventDefault(); void send(); }}>
                    <input value={body} onChange={e => setBody(e.target.value)} maxLength={500} placeholder={t('community.commentPlaceholder')} aria-label={t('community.commentPlaceholder')}
                        className="min-w-0 flex-1 rounded-xl border border-line bg-ink px-3 py-2.5 outline-none focus:border-brand" />
                    <button className="btn-primary px-3.5" disabled={busy || !body.trim()} aria-label={t('community.send')}><Send size={18} /></button>
                </form>
            ) : (
                <Link to="/cuenta" className="btn-ghost mt-4 w-full">{t('community.joinToComment')}</Link>
            )}
        </Sheet>
    );
};

export const PostCard = ({ post, me, member, onLike, onComments, onMenu }: {
    post: Post; me: string | null; member: boolean;
    onLike: () => void; onComments: () => void; onMenu: () => void;
}) => {
    const [burst, setBurst] = useState(false);
    const doubleTap = () => {
        if (!member) return;
        setBurst(true);
        window.setTimeout(() => setBurst(false), 700);
        if (!post.liked) onLike();
    };
    const name = displayName(post.author.name, post.author.isOfficial);
    return (
        <article className="card overflow-hidden" aria-label={name}>
            <header className="flex items-center gap-3 px-4 pt-4">
                <Link to={`/comunidad/u/${post.userId}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="rounded-full bg-gradient-to-tr from-amber-400 via-brand to-orange-600 p-[2px]">
                        <span className="block rounded-full bg-ink-2 p-[2px]"><Avatar src={post.author.avatarUrl} name={name} size={40} /></span>
                    </span>
                    <span className="min-w-0">
                        <span className="flex items-center gap-1 font-semibold"><span className="truncate">{name}</span>
                            {post.author.isOfficial && <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand-strong"><BadgeCheck size={12} aria-hidden /> {t('community.official')}</span>}
                            {post.userId === me && <span className="ml-0.5 shrink-0 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand-strong">{t('community.you')}</span>}</span>
                        <span className="flex items-center gap-2 text-xs text-white/45">{post.pinned ? <span className="flex items-center gap-1 text-brand"><Pin size={12} aria-hidden /> {t('community.pinned')}</span> : timeAgo(post.createdAt)} <KindBadge kind={post.kind} /></span>
                    </span>
                </Link>
                <button onClick={onMenu} aria-label={t('community.options')} className="rounded-full p-2 text-white/50 hover:bg-ink-3 hover:text-white"><MoreHorizontal size={18} /></button>
            </header>
            {post.body && <p className={`whitespace-pre-wrap break-words px-4 pt-3 leading-relaxed text-white/90 ${!post.imageUrl && !post.videoUrl && post.body.length < 90 ? 'text-xl font-semibold' : 'text-[15px]'}`}>{post.body}</p>}
            {post.videoUrl && (
                <div className="mt-3 bg-black">
                    <video src={post.videoUrl} controls playsInline preload="metadata" aria-label={t('community.videoAlt', { name })} className="max-h-[32rem] w-full" />
                </div>
            )}
            {post.imageUrl && (
                <div className="relative mt-3 bg-ink" onDoubleClick={doubleTap}>
                    <img src={post.imageUrl} alt={t('community.photoAlt', { name })} loading="lazy" className="max-h-[32rem] w-full object-cover" />
                    {burst && <Heart aria-hidden size={96} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 animate-pop fill-snow text-snow drop-shadow-2xl" />}
                </div>
            )}
            <footer className="flex items-center gap-1 px-2 py-2">
                <button onClick={onLike} aria-pressed={post.liked} aria-label={t('community.like')}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold transition active:scale-90 ${post.liked ? 'bg-red-500/10 text-red-500' : 'text-white/60 hover:text-white'}`}>
                    <Heart size={20} className={post.liked ? 'animate-pop fill-red-500' : ''} /> <span className="tabular-nums">{post.likes}</span>
                </button>
                <button onClick={onComments} aria-label={t('community.comments')}
                    className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-white/60 hover:text-white">
                    <MessageCircle size={20} /> <span className="tabular-nums">{post.comments}</span>
                </button>
            </footer>
        </article>
    );
};

// A list of posts with everything one can do on them. `setPosts` updates the
// list the page holds (likes, comments, removed posts).
export const PostList = ({ posts, setPosts }: { posts: Post[]; setPosts: (fn: (p: Post[] | null) => Post[] | null) => void }) => {
    const account = useStore(s => s.account);
    const member = Boolean(account);
    const me = account?.id ?? null;
    const [commentsFor, setCommentsFor] = useState<Post | null>(null);
    const [menuFor, setMenuFor] = useState<Post | null>(null);

    const patch = (id: string, change: Partial<Post>) => setPosts(p => p?.map(x => (x.id === id ? { ...x, ...change } : x)) ?? p);

    const like = async (post: Post) => {
        if (!member) {
            toast(t('community.joinToLike'));
            return;
        }
        const liked = !post.liked;
        patch(post.id, { liked, likes: post.likes + (liked ? 1 : -1) });
        try {
            await setLike(post.id, liked);
        } catch {
            patch(post.id, { liked: post.liked, likes: post.likes });
            toast(t('community.failed'));
        }
    };

    const removePost = async (post: Post) => {
        setMenuFor(null);
        if (!(await confirm({ title: t('community.deletePostTitle'), message: t('community.deletePostMessage'), confirmLabel: t('common.delete'), danger: true }))) return;
        try {
            await deletePost(post);
            setPosts(p => p?.filter(x => x.id !== post.id) ?? p);
            toast(t('community.deleted'));
        } catch {
            toast(t('community.failed'));
        }
    };

    const reportPost = async (post: Post) => {
        setMenuFor(null);
        if (!(await confirm({ title: t('community.reportTitle'), message: t('community.reportMessage'), confirmLabel: t('community.report'), danger: true }))) return;
        try {
            await report({ postId: post.id });
            setPosts(p => p?.filter(x => x.id !== post.id) ?? p);
            toast(t('community.reported'));
        } catch {
            toast(t('community.failed'));
        }
    };

    const block = async (post: Post) => {
        setMenuFor(null);
        const name = displayName(post.author.name, post.author.isOfficial);
        if (!(await confirm({ title: t('community.blockTitle', { name }), message: t('community.blockMessage'), confirmLabel: t('community.block'), danger: true }))) return;
        actions.blockUser(post.userId);
        setPosts(p => p?.filter(x => x.userId !== post.userId) ?? p);
        toast(t('community.blocked', { name }));
    };

    return (
        <>
            <div className="space-y-3">
                {posts.map(post => (
                    <PostCard key={post.id} post={post} me={me} member={member}
                        onLike={() => void like(post)} onComments={() => setCommentsFor(post)} onMenu={() => setMenuFor(post)} />
                ))}
            </div>
            <CommentsSheet post={commentsFor} member={member} onClose={() => setCommentsFor(null)}
                onCount={n => commentsFor && patch(commentsFor.id, { comments: n })} />
            <Sheet open={menuFor !== null} onClose={() => setMenuFor(null)} title={t('community.options')}>
                {menuFor && (menuFor.userId === me ? (
                    <button className="btn-ghost w-full text-red-500" onClick={() => void removePost(menuFor)}><Trash2 size={18} /> {t('community.deletePost')}</button>
                ) : (
                    <div className="space-y-2">
                        <button className="btn-ghost w-full" onClick={() => void reportPost(menuFor)}><Flag size={18} /> {t('community.reportPost')}</button>
                        <button className="btn-ghost w-full text-red-500" onClick={() => void block(menuFor)}><UserX size={18} /> {t('community.block')} {displayName(menuFor.author.name, menuFor.author.isOfficial)}</button>
                    </div>
                ))}
            </Sheet>
        </>
    );
};
