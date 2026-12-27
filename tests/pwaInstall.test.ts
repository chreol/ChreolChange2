import { describe, expect, it } from 'vitest';
import {
  INSTALL_BANNER_MS,
  isHomeInstallPage,
  shouldShowInstallBanner,
} from '../src/utils/pwa';

describe('pwa install banner', () => {
  it('shows only on the homepage for 60 seconds', () => {
    expect(INSTALL_BANNER_MS).toBe(60_000);
    expect(isHomeInstallPage('/')).toBe(true);
    expect(isHomeInstallPage('/index.html')).toBe(true);
    expect(isHomeInstallPage('/ChreolChange2/')).toBe(true);
    expect(isHomeInstallPage('/africa.html')).toBe(false);
    expect(isHomeInstallPage('/commande.html')).toBe(false);
    expect(isHomeInstallPage('/admin.html')).toBe(false);
    expect(shouldShowInstallBanner({ pathname: '/', installed: false })).toBe(true);
    expect(shouldShowInstallBanner({ pathname: '/africa.html', installed: false })).toBe(false);
    expect(shouldShowInstallBanner({ pathname: '/', installed: true })).toBe(false);
  });
});
