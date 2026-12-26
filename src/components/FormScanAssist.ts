import { readTransferImage, scanHasValues, type ScanFields } from '@/services/formScan';
import { splitPhone } from '@/services/phone';

const FIELD_LABELS: Array<{ key: keyof ScanFields; label: string }> = [
  { key: 'name', label: 'Nom' },
  { key: 'phone', label: 'Téléphone' },
  { key: 'amountEur', label: 'Montant en euros' },
  { key: 'amountCfa', label: 'Montant en CFA' },
  { key: 'network', label: 'Réseau' },
  { key: 'iban', label: 'IBAN' },
  { key: 'bic', label: 'BIC' },
  { key: 'email', label: 'Email' },
];

function setValue(el: HTMLInputElement | HTMLSelectElement | null, value: string): void {
  if (!el || !value) return;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function fillPhone(scope: ParentNode, selector: string, phone: string): void {
  const source = scope.querySelector<HTMLInputElement>(selector);
  if (!source || !phone) return;
  const parsed = splitPhone(phone);
  const combo = source.previousElementSibling;
  const national = combo?.querySelector<HTMLInputElement>('.phone-national');
  const select = combo?.querySelector<HTMLSelectElement>('.phone-dial');
  if (select && parsed.dial && [...select.options].some((option) => option.value === parsed.dial)) {
    select.value = parsed.dial;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (national) {
    national.value = parsed.national || phone.replace(/\D/g, '');
    national.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  setValue(source, phone);
}

function applyFields(scope: ParentNode, fields: ScanFields): void {
  const name =
    scope.querySelector<HTMLInputElement>('#benef-name') ||
    scope.querySelector<HTMLInputElement>('input[name="benName"]') ||
    scope.querySelector<HTMLInputElement>('input[name="senderName"]');
  setValue(name, fields.name);

  if (scope.querySelector('#benef-phone')) fillPhone(scope, '#benef-phone', fields.phone);
  else if (scope.querySelector('input[name="benPhone"]')) fillPhone(scope, 'input[name="benPhone"]', fields.phone);
  else fillPhone(scope, 'input[name="senderPhone"]', fields.phone);

  const eur = scope.querySelector<HTMLInputElement>('#eur-input, input[name="amount"]');
  if (fields.amountEur) setValue(eur, fields.amountEur);
  else if (fields.amountCfa && eur && !scope.querySelector('#cfa-input')) setValue(eur, fields.amountCfa);

  setValue(scope.querySelector<HTMLInputElement>('#cfa-input'), fields.amountCfa);
  setValue(scope.querySelector<HTMLInputElement>('input[name="virIban"], #payout-iban'), fields.iban);
  setValue(scope.querySelector<HTMLInputElement>('input[name="virBic"], #payout-bic'), fields.bic);
  setValue(scope.querySelector<HTMLInputElement>('input[name="ppValue"], input[name="senderEmail"]'), fields.email);

  if (fields.network) {
    const networkBtn = [...scope.querySelectorAll<HTMLElement>('[data-network]')].find((btn) =>
      (btn.dataset.network || '').toLowerCase().includes(fields.network.toLowerCase()),
    );
    networkBtn?.click();
    const operator = scope.querySelector<HTMLSelectElement>('select[name="mmOperator"]');
    if (operator) {
      const match = [...operator.options].find((option) =>
        option.value.toLowerCase().includes(fields.network.toLowerCase()),
      );
      if (match) setValue(operator, match.value);
    }
  }
}

function fillReview(grid: HTMLElement, fields: ScanFields): void {
  grid.innerHTML = FIELD_LABELS.map(
    ({ key, label }) => `
      <label class="scan-review-field">
        <span>${label}</span>
        <input data-scan-field="${key}" type="text" />
      </label>`,
  ).join('');
  for (const { key } of FIELD_LABELS) {
    const input = grid.querySelector<HTMLInputElement>(`[data-scan-field="${key}"]`);
    if (input) input.value = fields[key];
  }
}

function readReview(root: HTMLElement): ScanFields {
  const value = (key: keyof ScanFields) =>
    root.querySelector<HTMLInputElement>(`[data-scan-field="${key}"]`)?.value.trim() ?? '';
  return {
    name: value('name'),
    phone: value('phone'),
    amountEur: value('amountEur'),
    amountCfa: value('amountCfa'),
    iban: value('iban'),
    bic: value('bic'),
    email: value('email'),
    network: value('network'),
  };
}

/** Ajoute le dépôt d'image et l'étape de vérification avant de remplir le formulaire. */
export function mountFormScan(scope: ParentNode, anchor?: Element | null): void {
  const host = (anchor?.parentElement ?? (scope instanceof Element ? scope : null)) as HTMLElement | null;
  if (!host || host.querySelector(':scope > .scan-assist')) return;

  const box = document.createElement('div');
  box.className = 'scan-assist';
  box.innerHTML = `
    <p class="scan-assist-title">Remplir avec une photo ou une capture</p>
    <p class="scan-assist-copy">Déposez l’image ou choisissez un fichier. Les champs proposés restent modifiables. Rien n’est envoyé avant votre vérification.</p>
    <label class="scan-assist-pick">
      Choisir une photo ou une capture
      <input type="file" accept="image/png,image/jpeg,image/webp,image/*" />
    </label>
    <div class="scan-review hidden">
      <img class="scan-preview" alt="Aperçu de l’image à vérifier" />
      <p class="scan-status" role="status"></p>
      <div class="scan-review-grid"></div>
      <div class="scan-review-actions">
        <button type="button" class="scan-apply">Vérifier et remplir le formulaire</button>
        <button type="button" class="scan-cancel">Annuler</button>
      </div>
    </div>
  `;

  if (anchor) anchor.insertAdjacentElement('beforebegin', box);
  else host.prepend(box);

  const input = box.querySelector<HTMLInputElement>('input[type="file"]');
  const review = box.querySelector<HTMLElement>('.scan-review');
  const preview = box.querySelector<HTMLImageElement>('.scan-preview');
  const status = box.querySelector<HTMLElement>('.scan-status');
  const grid = box.querySelector<HTMLElement>('.scan-review-grid');
  let previewUrl = '';

  const closeReview = () => {
    review?.classList.add('hidden');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
    if (input) input.value = '';
  };

  const openFile = async (file: File | undefined) => {
    if (!file || !review || !preview || !status || !grid) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    review.classList.remove('hidden');
    status.textContent = 'Lecture de l’image…';
    fillReview(grid, {
      name: '', phone: '', amountEur: '', amountCfa: '', iban: '', bic: '', email: '', network: '',
    });
    const result = await readTransferImage(file);
    status.textContent = result.message;
    fillReview(grid, result.fields);
    if (!scanHasValues(result.fields)) {
      grid.querySelector<HTMLInputElement>('[data-scan-field="name"]')?.focus();
    }
  };

  input?.addEventListener('change', () => {
    void openFile(input.files?.[0]);
  });

  box.addEventListener('dragover', (event) => {
    event.preventDefault();
    box.classList.add('scan-assist-over');
  });
  box.addEventListener('dragleave', () => box.classList.remove('scan-assist-over'));
  box.addEventListener('drop', (event) => {
    event.preventDefault();
    box.classList.remove('scan-assist-over');
    void openFile(event.dataTransfer?.files?.[0]);
  });

  box.querySelector('.scan-apply')?.addEventListener('click', () => {
    applyFields(scope, readReview(box));
    if (status) status.textContent = 'Formulaire rempli. Relisez chaque champ, corrigez si besoin, puis envoyez.';
    const first = [...scope.querySelectorAll<HTMLElement>('input, select, textarea')].find((el) => {
      if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return false;
      if (el instanceof HTMLInputElement && (el.type === 'hidden' || el.type === 'file' || el.classList.contains('phone-source'))) return false;
      return el.offsetParent !== null;
    });
    first?.focus();
  });
  box.querySelector('.scan-cancel')?.addEventListener('click', closeReview);
}

export function mountFormScanOnForms(root: ParentNode): void {
  root.querySelectorAll<HTMLFormElement>('form[data-card-form]').forEach((form) => {
    if (form.closest('.hidden')) return;
    mountFormScan(form);
  });
}
