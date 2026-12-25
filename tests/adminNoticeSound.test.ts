import { describe, expect, it } from 'vitest';
import { playAdminNoticeSounds } from '../src/services/adminNoticeSound';

describe('admin notice sound', () => {
  it('stays silent when there is no new notification', async () => {
    await expect(playAdminNoticeSounds([])).resolves.toBeUndefined();
  });
});
