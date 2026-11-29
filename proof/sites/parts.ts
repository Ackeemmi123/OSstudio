/**
 * What every invented firm's file is written with: a sentence a person wrote,
 * and a stock photo by its address. The photos are for internal review only;
 * a real client's would be their own, in the site's folder.
 */
export const w = (text: string) => ({ text, origin: "person" as const });

export const STOCK = { source: "Unsplash", licence: "Unsplash licence. Internal review only; check before any client use." };

/** `width` and `height` are the photo's own, as the image service reports them. */
export const photo = (id: string, unsplash: string, width: number, height: number, alt: string, showsPerson: boolean) => ({ id, src: `https://images.unsplash.com/photo-${unsplash}`, width, height, alt, showsPerson, ...STOCK });
