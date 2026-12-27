/** Drapeaux image : visibles sur Windows, contrairement aux emoji régionaux. */
export function flagSrc(code: string): string {
  const base = import.meta.env.BASE_URL || './';
  return `${base}flags/${code.toLowerCase()}.svg`;
}

export function flagImg(
  code: string,
  name: string,
  size: 'sm' | 'md' | 'banner' = 'sm',
  loading: 'lazy' | 'eager' = 'lazy',
): string {
  const cls =
    size === 'md' ? 'flag-img flag-img-md' : size === 'banner' ? 'flag-img flag-img-banner' : 'flag-img';
  return `<img src="${flagSrc(code)}" alt="" title="${name}" class="${cls}" width="24" height="16" loading="${loading}" decoding="async" />`;
}
