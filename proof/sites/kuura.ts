/**
 * An invented bakery café, for the café direction: what is on the counter today,
 * when the doors open and where, and a whole menu on its own page. Everything
 * here is made up, and the published page says so.
 */
import type { Site } from "../../design-systems/services/content";
import { photo, w } from "./parts";

export const kuura: Site = {
  design: { system: "services@0.1", direction: "cafe", palette: "terracotta", signature: "everyday" },
  content: {
    invented: true,
    language: "fi",
    business: {
      name: "Leipomokahvila Kuura",
      legalName: "Kuura Leipomo Oy",
      businessId: "0000000-3",
      address: "Kauppakatu 00, 40100 Jyväskylä",
      phone: "+358 40 000 0003",
      email: "hei@kuura.example",
      hours: "Ti–pe 7–17, la 8–15",
      openingHours: [{ days: "Tiistai–perjantai", time: "7–17" }, { days: "Lauantai", time: "8–15" }, { days: "Sunnuntai–maanantai" }],
    },
    assets: [
      photo("tiski", "1534432182912-63863115e106", 3456, 5184, "Tiskillä pullia, munkkeja ja kakku, taustalla ikkuna ja viherkasvi", false),
      photo("korvapuustit", "1580677881307-5852a81368ef", 6000, 4000, "Raesokerilla koristeltuja korvapuusteja pellillä", false),
      photo("leipuri", "1732565649629-eb4932a1ec09", 3410, 5115, "Leipuri jauhottaa patonkeja leivinliinalla uunin edessä", false),
      photo("aino", "1549057188-efd70413345e", 6016, 4000, "Aino Kuusela pyörittää sämpylätaikinaa puisella työpöydällä", true),
      photo("leipahylly", "1711672284661-bd70e38f31b2", 6000, 4000, "Leipiä ja croissantteja tiskillä ja hyllyillä", false),
      photo("eetu", "1585677252170-18d09c51269e", 3264, 2448, "Eetu Hovi kaataa suodatinkahvia tiskin takana", true),
      photo("sali", "1601205741696-013807a040d6", 4000, 6000, "Kahvilan sali: isot ikkunat, puutuolit ja kolme asiakasta pöydässä", true),
      photo("katu", "1711605959593-272161c15686", 3000, 2001, "Mustat metallituolit ja pöydät kadun varressa kahvilan edessä", false),
    ],
    promise: {
      whoFor: w("Leipomo ja kahvila Jyväskylän keskustassa"),
      headline: w("Leipä tulee uunista kello seitsemän."),
      why: w("Leivomme joka aamu juurileivän, korvapuustit ja päivän piirakan. Lounaaksi on keittoa, ja kahvi paahdetaan Jyväskylässä."),
      action: { label: "Tilaa leipä tai kakku", by: "form" },
      secondAction: "Aukioloajat ja osoite",
      reassurance: w("Tilaukset viimeistään kaksi päivää ennen. Pöytää ei tarvitse varata."),
      imageId: "tiski",
    },
    reasons: {
      items: [
        { title: w("Leivottu aamulla"), text: w("Taikina tehdään edellisenä iltana, ja leivät paistetaan ennen seitsemää.") },
        { title: w("Lähijauhot"), text: w("Ruis ja vehnä tulevat keskisuomalaiselta myllyltä.") },
        { title: w("Paikka istua"), text: w("Kolmekymmentä paikkaa, ja kesällä pöydät kadulla.") },
      ],
    },
    services: {
      label: "Tiskiltä tänään",
      heading: w("Lyhyt lista, joka vaihtuu vuodenajan mukaan."),
      items: [
        { name: w("Korvapuusti"), text: w("Voilla ja kardemummalla, raesokeria päällä."), price: w("3,80 €"), diets: "L" },
        { name: w("Juurileipä"), text: w("Vehnää ja ruista, kolmen päivän juuri. Kokonaisena tai puolikkaana."), price: w("7,50 €"), diets: "VEG" },
        { name: w("Päivän keitto ja leipä"), text: w("Tarjolla kello 11–14. Tänään palsternakkaa ja paahdettua sipulia."), price: w("11,90 €"), diets: "L" },
        { name: w("Karjalanpiirakka ja munavoi"), text: w("Ruiskuori ja ohrapuuro. Munavoi tehdään itse."), price: w("3,20 €") },
        { name: w("Suodatinkahvi"), text: w("Vaalea paahto jyväskyläläiseltä paahtimolta. Santsikuppi kuuluu hintaan."), price: w("3,50 €") },
      ],
    },
    firstSteps: {
      label: "Tule käymään",
      heading: w("Kauppakadulla, kävelykadun päässä."),
      items: [
        { title: w("Aamulla"), text: w("Ovet aukeavat seitsemältä. Lämpimät leivät ovat hyllyssä puoli kahdeksaan mennessä.") },
        { title: w("Lounaalla"), text: w("Keittoa on kello 11–14 tai niin kauan kuin sitä riittää.") },
        { title: w("Mukaan"), text: w("Leivät, pullat ja kahvin saa myös mukaan. Oma kuppi käy.") },
      ],
    },
    proof: { quotes: [], credentials: [w("Oiva-raportti nähtävillä ovella"), w("Suomen Leipuriliiton jäsen")] },
    questions: {
      label: "Hyvä tietää",
      heading: w("Ennen kuin tulet."),
      items: [
        { question: w("Voiko pöydän varata?"), answer: w("Ei tarvitse. Yli kahdeksan hengen seurueelle varaamme pöydän, kun kerrot siitä päivää ennen.") },
        { question: w("Onko gluteenittomia tuotteita?"), answer: w("Keitto on yleensä gluteeniton, ja tiskissä on joka päivä yksi gluteeniton leivonnainen. Leivomme samassa tilassa vehnää, joten jauhopölyä voi olla.") },
        { question: w("Miten tilaan kakun tai leipää juhliin?"), answer: w("Lomakkeella tai puhelimitse viimeistään kaksi päivää ennen. Vahvistamme tilauksen ja hinnan samana päivänä.") },
        { question: w("Pääseekö sisään pyörätuolilla tai vaunuilla?"), answer: w("Pääsee. Ovella ei ole kynnystä, ja wc on esteetön.") },
      ],
    },
    closing: { heading: w("Tilaa leipä tai kakku."), text: w("Kerro, mitä tarvitset ja mille päivälle. Vastaamme samana päivänä.") },
    signature: {
      everyday: {
        label: "Yksi tiistai",
        heading: w("Päivä alkaa ennen kuin katu herää."),
        items: [
          { imageId: "leipuri", when: "04.30", text: w("Uuni on kuuma, ja patongit nostetaan liinalle.") },
          { imageId: "aino", when: "06.00", text: w("Sämpylät pyöritetään käsin, sata kappaletta aamussa.") },
          { imageId: "leipahylly", when: "07.00", text: w("Ovet auki. Leivät ovat hyllyssä.") },
          { imageId: "eetu", when: "09.00", text: w("Kahvi suodatetaan kuppi kerrallaan.") },
          { imageId: "sali", when: "12.00", text: w("Lounaalla sali on täynnä. Keittoa riittää kahteen asti.") },
        ],
      },
      season: { label: "Joulukuussa", title: w("Joulutortut ja glögi"), text: w("Luumutorttuja paistetaan joka aamu ensimmäisestä adventista loppiaiseen."), price: w("2,90 €") },
    },
    gallery: {
      label: "Leipomosta",
      heading: w("Pelliltä tiskiin"),
      items: [
        { imageId: "korvapuustit", caption: w("Korvapuustit, paistettu tänä aamuna") },
        { imageId: "leipahylly", caption: w("Aamun leivät hyllyssä") },
      ],
    },
    about: {
      slug: "tarina",
      menuLabel: "Tarina",
      label: "Tarina",
      heading: w("Yksi uuni ja lyhyt lista."),
      lead: w("Kuura on leiponut Kauppakadulla vuodesta 2017."),
      story: [
        w("Aino Kuusela ja Eetu Hovi avasivat Kuuran entiseen kemikaliokauppaan, koska keskustasta ei saanut aamulla lämmintä leipää. Ensimmäisenä talvena leivottiin kaksikymmentä leipää päivässä, nyt noin sata."),
        w("Lista on lyhyt tarkoituksella. Teemme vain sen, minkä ehdimme tehdä itse, ja kun leipä loppuu, se loppuu."),
      ],
      imageId: "katu",
      peopleLabel: "Tiskin takana",
      people: [
        { name: "Aino Kuusela", role: w("Leipuri, perustaja"), imageId: "aino", consent: "invented_test_data" },
        { name: "Eetu Hovi", role: w("Barista, perustaja"), imageId: "eetu", consent: "invented_test_data" },
      ],
      seo: { title: "Tarina | Leipomokahvila Kuura", description: "Kuura on leiponut Jyväskylän Kauppakadulla vuodesta 2017: yksi uuni, lyhyt lista ja kaikki tehty itse." },
    },
    menuPage: {
      slug: "ruokalista",
      menuLabel: "Ruokalista",
      label: "Ruokalista",
      heading: w("Mitä tiskissä on tällä viikolla."),
      groups: [
        {
          heading: "Leivät",
          items: [
            { name: w("Juurileipä"), text: w("Vehnää ja ruista, kolmen päivän juuri."), price: w("7,50 €"), diets: "VEG" },
            { name: w("Ruislimppu"), text: w("Täysjyväruista, siirappia ja kuminaa."), price: w("6,90 €"), diets: "VEG" },
            { name: w("Kauraleipä"), text: w("Paistetaan vuoassa. Pehmeä ja hieman makea."), price: w("6,50 €"), diets: "VEG" },
            { name: w("Patonki"), price: w("3,90 €"), diets: "VEG" },
          ],
        },
        {
          heading: "Leivonnaiset",
          items: [
            { name: w("Korvapuusti"), text: w("Voilla ja kardemummalla, raesokeria päällä."), price: w("3,80 €"), diets: "L" },
            { name: w("Voisilmäpulla"), price: w("3,50 €"), diets: "L" },
            { name: w("Karjalanpiirakka ja munavoi"), price: w("3,20 €") },
            { name: w("Päivän piirakka"), text: w("Marjoja tai omenaa sen mukaan, mitä tukusta saa. Kysy tiskiltä."), price: w("4,90 €") },
            { name: w("Mantelikakku"), text: w("Leivotaan mantelijauhoon."), price: w("4,50 €"), diets: "G" },
          ],
        },
        {
          heading: "Lounas",
          text: w("Tarjolla tiistaista perjantaihin kello 11–14."),
          items: [
            { name: w("Päivän keitto ja leipä"), text: w("Keitto vaihtuu päivittäin. Leipää saa lisää."), price: w("11,90 €"), diets: "L" },
            { name: w("Lämmin juustoleipä"), text: w("Juurileipää, kypsytettyä juustoa ja sinappia."), price: w("8,90 €") },
            { name: w("Lasten keitto"), price: w("6,00 €"), diets: "L" },
          ],
        },
        {
          heading: "Juomat",
          items: [
            { name: w("Suodatinkahvi"), text: w("Santsikuppi kuuluu hintaan."), price: w("3,50 €") },
            { name: w("Cappuccino"), price: w("4,60 €") },
            { name: w("Tee, kannullinen"), price: w("4,20 €") },
            { name: w("Omenamehu"), text: w("Puristettu Keski-Suomessa."), price: w("4,00 €") },
          ],
        },
      ],
      note: w("L = laktoositon, G = gluteeniton, VEG = vegaaninen. Leivomme samassa tilassa vehnää, pähkinöitä ja maitoa. Kysy allergeeneista tiskiltä."),
      seo: { title: "Ruokalista | Leipomokahvila Kuura", description: "Leivät, leivonnaiset, lounaskeitto ja juomat hintoineen Leipomokahvila Kuurassa Jyväskylässä." },
    },
    contact: {
      slug: "yhteystiedot",
      menuLabel: "Yhteystiedot",
      heading: w("Tule käymään tai tilaa etukäteen."),
      text: w("Tilaukset juhliin ja kokouksiin viimeistään kaksi päivää ennen. Vastaamme samana päivänä."),
      detailsLabel: "Osoite",
      seo: { title: "Yhteystiedot | Leipomokahvila Kuura", description: "Leipomokahvila Kuura on Jyväskylän Kauppakadulla. Auki tiistaista lauantaihin. Tilaa leipä tai kakku lomakkeella." },
    },
    form: {
      nameLabel: "Nimesi",
      emailLabel: "Sähköposti",
      phoneLabel: "Puhelinnumero",
      messageLabel: "Mitä tilaat ja mille päivälle?",
      send: "Lähetä tilaus",
      whatHappensNext: w("Vahvistamme tilauksen ja hinnan samana päivänä."),
      consent: w("Käytämme tietojasi vain tilauksesi hoitamiseen. Testiteksti, jota ei ole tarkastettu juridisesti."),
    },
    privacy: {
      slug: "tietosuoja",
      menuLabel: "Tietosuoja",
      heading: "Näin käsittelemme tietojasi",
      paragraphs: [w("Tämä on testisivusto keksitylle yritykselle. Tämä ei ole oikea tietosuojaseloste, ja oikea seloste on tarkastettava juridisesti ennen julkaisua."), w("Älä kirjoita lomakkeisiin oikeita henkilötietoja.")],
      seo: { title: "Tietosuoja | Leipomokahvila Kuura", description: "Tietosuojasivun malli keksityn yrityksen testisivustolla." },
    },
    notFound: { heading: "Sivua ei löydy.", text: "Osoite on voinut muuttua. Aukioloajat ja päivän lista ovat etusivulla.", back: "Siirry etusivulle" },
    menu: { servicesLabel: "Tiskiltä", questionsLabel: "Kysymykset" },
    home: { seo: { title: "Leipomokahvila Kuura | Leipomo ja kahvila Jyväskylässä", description: "Juurileipää, korvapuusteja ja lounaskeittoa Jyväskylän Kauppakadulla. Leipä tulee uunista kello seitsemän." } },
  },
};
