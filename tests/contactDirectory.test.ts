import { describe, expect, it } from 'vitest';
import { contactDigits, parseVCard } from '../src/services/contactDirectory';

describe('contact directory', () => {
  it('reads names, phones and emails from a vCard file', () => {
    const contacts = parseVCard(`BEGIN:VCARD
VERSION:3.0
FN:Jean Mballa
TEL;TYPE=CELL:+237690000111
EMAIL:jean@example.com
END:VCARD
BEGIN:VCARD
VERSION:3.0
N:K.;Amina;;;
item1.TEL:+33612345678
item1.EMAIL:amina@example.com
END:VCARD`);
    expect(contacts).toEqual([
      { fullName: 'Jean Mballa', phone: '+237690000111', email: 'jean@example.com' },
      { fullName: 'Amina K.', phone: '+33612345678', email: 'amina@example.com' },
    ]);
    expect(contactDigits('+237 690 000 111')).toBe('237690000111');
  });
});
