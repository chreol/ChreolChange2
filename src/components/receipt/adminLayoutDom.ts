import { normalizeBlockOrder, type AdminLayoutState } from '@/services/adminLayout';

const HANDLE_CLASS = 'admin-layout-handle';

function isHandle(node: Element): boolean {
  return node.classList.contains(HANDLE_CLASS) || node.id === 'admin-tab-slider';
}

export function layoutBlockKey(element: HTMLElement, index: number): string {
  if (element.dataset.layoutKey) return element.dataset.layoutKey;
  if (element.id) return `#${element.id}`;
  if (element.dataset.factAcc) return `acc:${element.dataset.factAcc}`;
  const title = element.querySelector('h2, h3, summary');
  const text = title?.textContent?.replace(/\s+/g, ' ').trim();
  if (text) return `t:${text.slice(0, 72)}`;
  return `i:${index}:${element.tagName.toLowerCase()}`;
}

function groupChildren(host: HTMLElement): HTMLElement[] {
  return [...host.children].filter((child): child is HTMLElement => child instanceof HTMLElement && !isHandle(child));
}

function isLayoutHost(host: HTMLElement): boolean {
  if (host.id === 'admin-side-nav' || host.id === 'admin-top-tabs') return false;
  const children = groupChildren(host);
  if (children.length < 2) return false;
  if (host.id === 'dashboard-export-node') return true;
  if (host.matches('main.grid, .space-y-5, .space-y-4, .space-y-3, .space-y-2')) return true;
  if (host.classList.contains('grid') && children.every((child) => child.matches('section, details, .rounded-2xl'))) return true;
  if (host.matches('.rounded-2xl') && children.length >= 2) return true;
  if (host.id === 'settings-tab-slot') return false;
  return false;
}

export function collectLayoutHosts(scope: HTMLElement): HTMLElement[] {
  const hosts: HTMLElement[] = [];
  const candidates = [scope, ...scope.querySelectorAll<HTMLElement>('*')];
  for (const host of candidates) {
    if (isLayoutHost(host)) hosts.push(host);
  }
  return hosts;
}

function groupKey(host: HTMLElement, index: number, tab: string): string {
  if (host.dataset.layoutGroup) return host.dataset.layoutGroup;
  if (host.id) return `${tab}:#${host.id}`;
  return `${tab}:g${index}:${host.className.split(' ').slice(0, 3).join('.')}`;
}

function clearHandles(root: HTMLElement): void {
  root.querySelectorAll(`.${HANDLE_CLASS}`).forEach((handle) => handle.remove());
}

function placeHandle(block: HTMLElement): void {
  if (block.querySelector(`:scope > .${HANDLE_CLASS}`)) return;
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = HANDLE_CLASS;
  handle.title = 'Déplacer';
  handle.setAttribute('aria-label', 'Déplacer cet élément');
  handle.textContent = '⋮⋮';
  block.prepend(handle);
}

function applyOrder(host: HTMLElement, saved: string[] | undefined): void {
  const children = groupChildren(host);
  children.forEach((child, index) => {
    child.dataset.layoutKey = layoutBlockKey(child, index);
  });
  const current = children.map((child) => child.dataset.layoutKey ?? '');
  const order = normalizeBlockOrder(saved, current);
  if (order.length === current.length && order.every((key, index) => key === current[index])) return;
  const byKey = new Map(children.map((child) => [child.dataset.layoutKey ?? '', child]));
  for (const key of order) {
    const child = byKey.get(key);
    if (child) host.appendChild(child);
  }
}

function bindPointerReorder(
  item: HTMLElement,
  host: HTMLElement,
  onCommit: () => void
): void {
  const handle = item.matches('[data-admin-tab]') ? item : item.querySelector<HTMLElement>(`:scope > .${HANDLE_CLASS}`);
  if (!handle) return;
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    let dragging = false;
    const move = (moveEvent: PointerEvent) => {
      const distance = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
      if (!dragging && distance < 6) return;
      dragging = true;
      moveEvent.preventDefault();
      item.dataset.layoutDragging = '1';
      item.classList.add('admin-layout-dragging');
      const target = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)?.closest<HTMLElement>('[data-layout-key]');
      if (!target || target === item || target.parentElement !== host) return;
      const rect = target.getBoundingClientRect();
      const horizontal = host.id === 'admin-top-tabs' || (host.id === 'admin-side-nav' && window.innerWidth < 1024);
      const before = horizontal ? moveEvent.clientX < rect.left + rect.width / 2 : moveEvent.clientY < rect.top + rect.height / 2;
      host.insertBefore(item, before ? target : target.nextSibling);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      item.classList.remove('admin-layout-dragging');
      if (dragging) {
        item.dataset.layoutDragged = '1';
        onCommit();
      }
      window.setTimeout(() => {
        delete item.dataset.layoutDragging;
        delete item.dataset.layoutDragged;
      }, 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

export function applyAdminLayoutDom(
  root: HTMLElement,
  tab: string,
  state: AdminLayoutState,
  onBlocksChanged: (blocks: Record<string, string[]>) => void
): void {
  clearHandles(root);
  const panelTab = tab === 'sorties' ? 'facturier' : tab;
  const scope =
    root.querySelector<HTMLElement>(`[data-admin-panel="${panelTab}"]`) ??
    root.querySelector<HTMLElement>(`#${panelTab}-tab-slot`) ??
    root;

  const hosts = collectLayoutHosts(scope instanceof HTMLElement ? scope : root);
  hosts.forEach((host, index) => {
    const key = groupKey(host, index, tab);
    host.dataset.layoutGroup = key;
    applyOrder(host, state.blocks[key]);
    if (state.locked) return;
    for (const child of groupChildren(host)) {
      child.classList.add('admin-layout-block');
      placeHandle(child);
      bindPointerReorder(child, host, () => {
        const next = { ...state.blocks, [key]: groupChildren(host).map((item) => item.dataset.layoutKey ?? '') };
        onBlocksChanged(next);
      });
    }
  });
}

export function bindTabReorder(
  root: HTMLElement,
  locked: boolean,
  onOrder: (order: string[]) => void
): void {
  if (locked) return;
  const nav = root.querySelector<HTMLElement>('#admin-side-nav');
  const top = root.querySelector<HTMLElement>('#admin-top-tabs');
  const bindHost = (host: HTMLElement | null) => {
    if (!host) return;
    host.querySelectorAll<HTMLElement>('[data-admin-tab]').forEach((button) => {
      if (button.dataset.layoutBound === '1') return;
      button.dataset.layoutBound = '1';
      button.dataset.layoutKey = button.dataset.adminTab ?? '';
      button.classList.add('admin-layout-tab');
      bindPointerReorder(button, host, () => {
        const order = [...host.querySelectorAll<HTMLElement>('[data-admin-tab]')].map((item) => item.dataset.adminTab ?? '');
        onOrder(order);
      });
    });
  };
  bindHost(nav);
  bindHost(top);
}

export function tabClickWasDrag(button: HTMLElement): boolean {
  return button.dataset.layoutDragged === '1';
}
