import {
  DEFAULT_DIAL,
  DIAL_COUNTRIES,
  countryByDial,
  countryByName,
  detectNetwork,
  formatInternational,
  nationalLength,
  splitPhone,
} from '@/services/phone';

/** Ajoute l'indicatif Cameroun par défaut, un choix d'indicatif, et la longueur nationale. */
export function enhancePhoneInputs(root: ParentNode): void {
  root.querySelectorAll<HTMLInputElement>('input[type="tel"], input[data-phone]').forEach((input) => {
    enhancePhoneInput(input);
  });
}

export function enhancePhoneInput(input: HTMLInputElement): void {
  if (input.dataset.phoneReady === '1') return;
  if (input.classList.contains('phone-national') || input.classList.contains('phone-dial-custom')) return;
  if (input.id === 'payout-phone' || input.dataset.phoneSkip === '1') return;
  input.dataset.phoneReady = '1';

  const fallback = input.dataset.phoneDial || DEFAULT_DIAL;
  const parsed = splitPhone(input.value || '', fallback);
  const wrap = document.createElement('div');
  wrap.className = 'phone-combo';
  wrap.dataset.phoneCombo = '1';

  const select = document.createElement('select');
  select.className = `${input.className} phone-dial`;
  select.setAttribute('aria-label', 'Indicatif du pays');
  select.innerHTML =
    DIAL_COUNTRIES.map(
      (c) => `<option value="${c.dial}" ${c.dial === parsed.dial ? 'selected' : ''}>${c.flag} +${c.dial}</option>`,
    ).join('') + `<option value="custom">Autre indicatif</option>`;

  const custom = document.createElement('input');
  custom.type = 'text';
  custom.inputMode = 'numeric';
  custom.className = `${input.className} phone-dial-custom hidden`;
  custom.placeholder = '+237';
  custom.setAttribute('aria-label', 'Indicatif saisi');

  const national = document.createElement('input');
  national.type = 'tel';
  national.inputMode = 'numeric';
  national.className = `${input.className} phone-national`;
  national.autocomplete = 'tel-national';
  national.value = parsed.national;
  if (input.required) national.required = true;
  input.required = false;

  const hint = document.createElement('p');
  hint.className = 'phone-length';

  const known = countryByDial(parsed.dial);
  if (!known && input.value.trim()) {
    select.value = 'custom';
    custom.value = `+${parsed.dial}`;
    custom.classList.remove('hidden');
  }

  input.classList.add('phone-source');
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  input.parentElement?.insertBefore(wrap, input);
  wrap.append(select, custom, national);
  input.insertAdjacentElement('afterend', hint);

  let lastDial = parsed.dial || fallback;
  const currentDial = () => {
    if (select.value === 'custom') return custom.value.replace(/\D/g, '') || lastDial;
    lastDial = select.value;
    return select.value;
  };

  let syncing = false;
  const sync = () => {
    if (syncing) return;
    syncing = true;
    const dial = currentDial();
    const max = nationalLength(dial);
    national.maxLength = max;
    national.value = national.value.replace(/\D/g, '').slice(0, max);
    const country = countryByDial(dial);
    hint.textContent = national.value
      ? `${national.value.length}/${max} chiffres · ${country ? country.name : 'indicatif +' + dial}`
      : `${max} chiffres après +${dial}`;
    input.value = formatInternational(dial, national.value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    syncing = false;
  };

  select.addEventListener('change', () => {
    const manual = select.value === 'custom';
    custom.classList.toggle('hidden', !manual);
    if (manual) {
      if (!custom.value.replace(/\D/g, '')) custom.value = `+${lastDial}`;
      custom.focus();
    }
    sync();
  });
  custom.addEventListener('input', sync);
  national.addEventListener('input', sync);
  national.addEventListener('paste', () => {
    window.setTimeout(() => {
      const pasted = splitPhone(national.value, currentDial());
      if (countryByDial(pasted.dial) && national.value.replace(/\D/g, '').length > nationalLength(pasted.dial)) {
        select.value = pasted.dial;
        custom.classList.add('hidden');
        national.value = pasted.national;
      }
      sync();
    }, 0);
  });

  sync();
}

export function setPhoneDial(input: HTMLInputElement | null, countryName: string): void {
  if (!input) return;
  const country = countryByName(countryName);
  if (!country) return;
  const combo = input.previousElementSibling;
  const select = combo?.querySelector<HTMLSelectElement>('.phone-dial');
  const custom = combo?.querySelector<HTMLInputElement>('.phone-dial-custom');
  if (!select) return;
  const option = [...select.options].find((o) => o.value === country.dial && o.textContent?.includes(country.flag));
  select.value = option ? country.dial : country.dial;
  if (![...select.options].some((o) => o.value === country.dial)) {
    select.value = 'custom';
    if (custom) {
      custom.value = `+${country.dial}`;
      custom.classList.remove('hidden');
    }
  } else {
    custom?.classList.add('hidden');
  }
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Pays et opérateur Mobile Money suivent le numéro saisi. */
export function bindMobileMoneyAgreement(
  scope: ParentNode,
  phoneSelector: string,
  countrySelector: string,
  operatorSelector: string,
): void {
  const phone = scope.querySelector<HTMLInputElement>(phoneSelector);
  const country = scope.querySelector<HTMLSelectElement>(countrySelector);
  const operator = scope.querySelector<HTMLSelectElement>(operatorSelector);
  if (!phone || !country) return;

  const syncFromPhone = () => {
    applyNetworkToSelects(phone.value, country, operator, null, 'mm');
  };
  phone.addEventListener('input', syncFromPhone);
  country.addEventListener('change', () => {
    setPhoneDial(phone, country.value);
  });
  if (phone.value) syncFromPhone();
}

export function applyNetworkToSelects(
  phone: string,
  countrySelect: HTMLSelectElement | null,
  operatorSelect: HTMLSelectElement | null,
  hint: HTMLElement | null,
  mode: 'mm' | 'short',
): string | null {
  const hit = detectNetwork(phone);
  if (!hit || hit.national.length < 2) {
    hint?.classList.add('hidden');
    return null;
  }
  if (countrySelect && hit.country) {
    const option = [...countrySelect.options].find((o) => o.value === hit.country);
    if (option) countrySelect.value = hit.country;
  }
  const wanted = mode === 'mm' ? hit.mmName || (hit.operator ? 'Autre' : '') : hit.operator;
  if (operatorSelect && wanted) {
    const option = [...operatorSelect.options].find((o) => o.value === wanted);
    if (option) operatorSelect.value = wanted;
  }
  if (hint) {
    hint.classList.remove('hidden');
    if (hit.operator) {
      hint.textContent = `✅ ${hit.country} · ${hit.label || hit.operator} (préfixe ${hit.prefix})`;
      hint.className = `${hint.className.replace(/text-\S+/g, '').trim()} text-xs mt-1 font-semibold text-emerald-500`;
    } else {
      hint.textContent = `Pays ${hit.country || '+' + hit.dial}. Opérateur à confirmer.`;
      hint.className = `${hint.className.replace(/text-\S+/g, '').trim()} text-xs mt-1 font-semibold text-amber-500`;
    }
  }
  return wanted || null;
}
