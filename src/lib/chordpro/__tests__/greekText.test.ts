import { describe, expect, it } from 'vitest';
import { slugifyFilename } from '../format';
import { containsGreek, normalizeForSearch } from '../../greekText';

describe('Greek text normalization & filenames', () => {
  it('matches Greek queries regardless of tonos, capitalization, apostrophes, or final sigma', () => {
    expect(normalizeForSearch('Αθήνα')).toBe(normalizeForSearch('αθηνα'));
    expect(normalizeForSearch("Σ' αγαπώ!")).toBe(normalizeForSearch('σ αγαπω'));
    expect(normalizeForSearch('Συννεφιασμένη Κυριακή')).toBe(
      normalizeForSearch('συννεφιασμενη κυριακη'),
    );
    expect(normalizeForSearch('Τσιτσάνης Βασίλης')).toContain(
      normalizeForSearch('τσιτσανης'),
    );
  });

  it('detects Greek Unicode characters accurately', () => {
    expect(containsGreek('Συννεφιασμένη Κυριακή')).toBe(true);
    expect(containsGreek('Amazing Grace')).toBe(false);
  });

  it('preserves Greek Unicode letters in exported filenames', () => {
    expect(slugifyFilename('Συννεφιασμένη Κυριακή!')).toBe('συννεφιασμένη-κυριακή');
    expect(slugifyFilename('Whiskey in the Jar')).toBe('whiskey-in-the-jar');
    expect(slugifyFilename('   ')).toBe('setlist-export');
  });
});
