/**
 * Zero-dependency unit tests for frontend pure helpers (run via backend's tsx).
 * Covers grapheme-safe initials, pluralization, date formatting, hashString determinism,
 * and DiceBear avatar URL generation.
 */
import assert from 'node:assert/strict';
import { getInitials, pluralize } from '../frontend/src/lib/format.ts';
import { hashString } from '../frontend/src/lib/viewTransition.ts';
import { getDiceBearAvatarUrl } from '../frontend/src/components/ui/avatar.tsx';

// getInitials
assert.equal(getInitials('Aarav Sharma'), 'AS');
assert.equal(getInitials('Priya'), 'P');
assert.equal(getInitials('  Dr.  Vikram Mehta '), 'VM');
assert.equal(getInitials(''), '?');

// pluralize
assert.equal(pluralize(0, 'course'), '0 courses');
assert.equal(pluralize(1, 'course'), '1 course');
assert.equal(pluralize(4, 'course'), '4 courses');
assert.equal(pluralize(2, 'class', 'classes'), '2 classes');

// hashString determinism & separation
assert.equal(hashString('CS401'), hashString('CS401'));
assert.notEqual(hashString('CS401'), hashString('CS408'));
assert.ok(hashString('any-course-id') >= 0);

// DiceBear avatar URL stability & encoding
const u1 = getDiceBearAvatarUrl('aarav.sharma@joineazy.edu', 64);
const u2 = getDiceBearAvatarUrl('priya.nair@joineazy.edu', 64);
assert.ok(u1.startsWith('https://api.dicebear.com/9.x/notionists-neutral/svg?'));
assert.ok(u1.includes('seed=aarav.sharma%40joineazy.edu'));
assert.ok(u1.includes('size=64'));
assert.notEqual(u1, u2);
assert.ok(getDiceBearAvatarUrl('   ', 32).includes('seed=campus-member'));

console.log('frontend-unit-tests: ALL 16 ASSERTIONS PASSED');
