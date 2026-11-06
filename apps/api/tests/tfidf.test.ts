import {it,expect} from 'vitest';
import {tfidfScores,tokens} from '../src/matching/tfidf.js';
it('TF-IDF ranks shared lexical content without calling it semantic',()=>{const scores=tfidfScores('React frontend',['frontend React components','accounting invoices']);expect(scores[0]).toBeGreaterThan(scores[1]!);expect(scores[1]).toBe(0);});
it('binary term frequency resists repetition',()=>expect(tfidfScores('React '.repeat(30),['React','Java'])).toEqual(tfidfScores('React',['React','Java'])));
it('empty text yields zero, never NaN',()=>expect(tfidfScores('',['','React'])).toEqual([0,0]));
it('case and Unicode normalization are deterministic',()=>expect(tokens('Ｒｅａｃｔ React')).toEqual(new Set(['react'])));
it('scores are bounded for unrelated and identical content',()=>{const s=tfidfScores('React node',['React node','Java','React']);expect(s[0]).toBeCloseTo(1);for(const n of s){expect(n).toBeGreaterThanOrEqual(0);expect(n).toBeLessThanOrEqual(1.00000001);}});
