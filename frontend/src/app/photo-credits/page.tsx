const commons = (file: string) => "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(file);

const photos = [
    { id: "banff", name: "Moraine Lake, Banff", author: "Gregg M. Erickson (Farwestern)", source: commons("Moraine_Lake_Panorama.jpg"), terms: "Public domain", license: "https://creativecommons.org/publicdomain/mark/1.0/" },
    { name: "Yasaka Pagoda, Kyoto", author: "Josep M. Gracia", source: commons("GIO_-_Yasaka_Pagoda_seen_from_Higashiyama_near_Gion,_Kyoto,_Japan,_2015.jpg"), terms: "CC BY-SA 4.0", license: "https://creativecommons.org/licenses/by-sa/4.0/" },
    { name: "Lago di Braies, Dolomites", author: "David Stewart / HomeGets", authorUrl: "https://homegets.com/", source: commons("Lago_di_Braies_in_the_Dolomites.jpg"), terms: "CC BY 2.0", license: "https://creativecommons.org/licenses/by/2.0/" },
    { id: "lisbon", name: "Alfama, Lisbon", author: "Sonse", source: commons("Alfama_from_Miradouro_das_Portas_do_Sol,_Lisbon.jpg"), terms: "CC BY 2.0", license: "https://creativecommons.org/licenses/by/2.0/" },
    { id: "amalfi-coast", name: "Positano, Amalfi Coast", author: "GeoO", source: commons("Positano_view,_2023.jpg"), terms: "CC0 1.0", license: "https://creativecommons.org/publicdomain/zero/1.0/" },
    { name: "Manarola, Cinque Terre", author: "Anyul Rivas", source: commons("Cinque_Terre_-_Manarola.jpg"), terms: "CC BY 2.0", license: "https://creativecommons.org/licenses/by/2.0/" },
];

export const metadata = { title: "Photo credits" };

export default function PhotoCredits() {
    return <div className="detail-page page-section">
        <header className="page-heading">
            <h1 className="editorial-title">Photo credits</h1>
            <p className="lede">Local photographs from Wikimedia Commons, resized and converted to WebP. Each rotating photo on the homepage has its credits beside the image.</p>
        </header>
        <ul className="content-panel">
            {photos.map(photo => <li key={photo.source} id={photo.id}>
                <a className="text-link" href={photo.source}>{photo.name}</a>
                {" by "}{photo.authorUrl ? <a className="text-link" href={photo.authorUrl}>{photo.author}</a> : photo.author}{" · "}<a className="text-link" href={photo.license}>{photo.terms}</a>
            </li>)}
        </ul>
    </div>;
}
