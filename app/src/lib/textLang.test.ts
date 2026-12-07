import { describe, expect, it } from 'vitest';
import { guessLang, otherLanguage } from './textLang';

describe('guessLang', () => {
    it('tells common languages apart', () => {
        expect(guessLang('Hoy terminé mi entreno de piernas y fue muy duro pero lo logré')).toBe('es');
        expect(guessLang('Just finished my leg workout today and it was so hard')).toBe('en');
        expect(guessLang('Hoje terminei o meu treino de pernas e foi muito difícil')).toBe('pt');
    });
    it('leaves short or unclear texts alone', () => {
        expect(guessLang('💪🔥')).toBeNull();
        expect(guessLang('PR 100 kg')).toBeNull();
        expect(otherLanguage('Sentadilla 100 kg', 'es')).toBe(false);
    });
    it('flags a post in another language', () => {
        expect(otherLanguage('Just finished my leg workout today and it was so hard', 'es')).toBe(true);
        expect(otherLanguage('Hoy terminé mi entreno de piernas y fue muy duro', 'es')).toBe(false);
    });
});
