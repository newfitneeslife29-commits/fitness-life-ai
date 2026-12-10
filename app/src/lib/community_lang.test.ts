import { describe, expect, it } from 'vitest';
import { postForLang, type Post } from './community';
import { otherLanguage } from './textLang';

const post = (body: string, lang: string | null = null): Post => ({
    id: body, userId: 'u', kind: 'general', body, imageUrl: null, imagePath: null, videoUrl: null, videoPath: null,
    createdAt: '2027-01-01T00:00:00Z', author: { name: '', avatarUrl: null }, likes: 0, comments: 0, liked: false, lang,
});

describe('postForLang', () => {
    it('shows official posts only in the app language, English for the others', () => {
        expect(postForLang(post('Hola', 'es'), 'es', otherLanguage)).toBe(true);
        expect(postForLang(post('Hello', 'en'), 'es', otherLanguage)).toBe(false);
        expect(postForLang(post('Olá', 'pt'), 'pt', otherLanguage)).toBe(true);
        expect(postForLang(post('Hello', 'en'), 'fr', otherLanguage)).toBe(true);
        expect(postForLang(post('Hola', 'es'), 'fr', otherLanguage)).toBe(false);
    });
    it('guesses the language of people’s posts', () => {
        expect(postForLang(post('Hoy terminé mi entreno de piernas y fue muy duro'), 'es', otherLanguage)).toBe(true);
        expect(postForLang(post('Just finished my leg workout today and it was so hard'), 'es', otherLanguage)).toBe(false);
    });
});
