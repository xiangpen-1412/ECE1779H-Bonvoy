type CommonsCredit = {
    author: string;
    title: string;
    source: string;
    original: string;
    license: string;
    licenseUrl: string;
};

export type LocalHeroPhoto = { id: string; src: string; label: string; credit?: never };
export type OnlineHeroPhoto = { id: string; src: string; credit: CommonsCredit; label?: never };
export type HeroPhoto = LocalHeroPhoto | OnlineHeroPhoto;
