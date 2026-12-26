function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderRowSelectCheckbox(list: string, id: string, selected: boolean): string {
  return `
    <label class="inline-flex items-center gap-1.5 shrink-0 cursor-pointer" title="Sélectionner">
      <input
        type="checkbox"
        data-bulk-select="${esc(list)}"
        data-bulk-id="${esc(id)}"
        ${selected ? 'checked' : ''}
        class="h-4 w-4 rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A] cursor-pointer"
      />
      <span class="sr-only">Sélectionner</span>
    </label>
  `;
}

export function renderSelectAllCheckbox(
  list: string,
  visibleIds: string[],
  selectedIds: Iterable<string>
): string {
  const selected = new Set(selectedIds);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  return `
    <label class="inline-flex items-center gap-2 text-xs font-bold text-[#F3EEE4] cursor-pointer">
      <input
        type="checkbox"
        data-bulk-select-all="${esc(list)}"
        ${allSelected ? 'checked' : ''}
        ${visibleIds.length === 0 ? 'disabled' : ''}
        class="h-4 w-4 rounded border-[#C4A46A]/50 bg-[#100E0B] text-[#C4A46A] cursor-pointer"
      />
      <span>Tout sélectionner</span>
    </label>
  `;
}

export function renderBulkActionBar(input: {
  list: string;
  count: number;
  statusOptions?: Array<{ value: string; label: string }>;
  extraButtons?: string;
}): string {
  if (input.count <= 0) return '';
  const statusSelect = input.statusOptions?.length
    ? `
      <select data-bulk-status="${esc(input.list)}" class="rounded-lg border border-[#C4A46A]/40 bg-[#100E0B] px-2.5 py-1.5 text-xs font-bold text-[#F3EEE4]">
        <option value="">Changer l’état…</option>
        ${input.statusOptions
          .map((option) => `<option value="${esc(option.value)}">${esc(option.label)}</option>`)
          .join('')}
      </select>
      <button type="button" data-bulk-apply-status="${esc(input.list)}" class="px-3 py-1.5 rounded-lg bg-[#C4A46A] text-[#100E0B] text-xs font-extrabold cursor-pointer">
        Appliquer l’état
      </button>
    `
    : '';
  return `
    <div data-bulk-bar="${esc(input.list)}" class="rounded-xl border border-[#C4A46A]/45 bg-[#1A1713] px-3 py-2.5 flex flex-wrap items-center gap-2">
      <span class="text-xs font-extrabold text-[#C4A46A]">${input.count} sélectionné${input.count > 1 ? 's' : ''}</span>
      ${statusSelect}
      ${input.extraButtons ?? ''}
      <button type="button" data-bulk-delete="${esc(input.list)}" class="px-3 py-1.5 rounded-lg border border-red-400/50 text-xs font-bold text-red-300 cursor-pointer">
        Supprimer
      </button>
      <button type="button" data-bulk-clear="${esc(input.list)}" class="px-3 py-1.5 rounded-lg border border-[#4A4338] text-xs font-bold text-[#F3EEE4] cursor-pointer">
        Annuler la sélection
      </button>
    </div>
  `;
}

export function bindAdminBulkSelection(
  root: HTMLElement,
  lists: Record<string, Set<string>>,
  rerender: () => void
): void {
  root.querySelectorAll<HTMLInputElement>('input[data-bulk-select]').forEach((input) => {
    input.addEventListener('click', (event) => event.stopPropagation());
    input.addEventListener('change', () => {
      const list = input.dataset.bulkSelect ?? '';
      const id = input.dataset.bulkId ?? '';
      const set = lists[list];
      if (!set || !id) return;
      if (input.checked) set.add(id);
      else set.delete(id);
      rerender();
    });
  });

  root.querySelectorAll<HTMLInputElement>('input[data-bulk-select-all]').forEach((input) => {
    input.addEventListener('change', () => {
      const list = input.dataset.bulkSelectAll ?? '';
      const set = lists[list];
      if (!set) return;
      root.querySelectorAll<HTMLInputElement>(`input[data-bulk-select="${list}"]`).forEach((box) => {
        const id = box.dataset.bulkId ?? '';
        if (!id) return;
        if (input.checked) set.add(id);
        else set.delete(id);
      });
      rerender();
    });
  });

  root.querySelectorAll<HTMLButtonElement>('[data-bulk-clear]').forEach((button) => {
    button.addEventListener('click', () => {
      const list = button.dataset.bulkClear ?? '';
      lists[list]?.clear();
      rerender();
    });
  });
}
