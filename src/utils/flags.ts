/** Drapeaux image : visibles sur Windows, contrairement aux emoji régionaux. */
export function flagSrc(code: string): string {
  const base = import.meta.env.BASE_URL || './';
  return `${base}flags/${code.toLowerCase()}.svg`;
}

export function flagImg(code: string, name: string, size: 'sm' | 'md' = 'sm'): string {
  const cls = size === 'md' ? 'flag-img flag-img-md' : 'flag-img';
  return `<img src="${flagSrc(code)}" alt="" title="${name}" class="${cls}" width="24" height="16" loading="lazy" decoding="async" />`;
}
