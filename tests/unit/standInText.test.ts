// A stand-in for content is caught; a person's own sentence is not.
import { describe, expect, it } from 'vitest';
import { isStandIn } from '../../src/services/standInText';
import { cutNote } from '../../src/services/cutMark';

describe('isStandIn', () => {
  it.each(['…', '...', '// ... rest of the file', '# ... existing code ...', '/* rest of the function unchanged */', '<!-- ... rest of the page -->', '[existing content here]', 'The rest of the page stays the same.', '... (rest unchanged)', 'Rest of file as before', cutNote('300 more characters'), '[... truncated]'])('%s', (line) => expect(isStandIn(line)).toBe(true));
  it.each(['The rest of the team is here on Friday.', '... same time next week?', '…keep going!', 'The rest of the day is the same', '...and then he left.', 'Other people were here.', '# The rest of the story', '// the same rule as the editor', 'const { a, ...rest } = b;', 'Existing plans changed'])('not: %s', (line) => expect(isStandIn(line)).toBe(false));
});
