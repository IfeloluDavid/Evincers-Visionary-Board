/**
 * The Dinner & Awards Night categories and nominees. Photos live in web/public/nominees/<id>.jpg.
 * To change a nominee, edit this file (and the photo) and deploy.
 */
export interface Nominee {
  id: string;
  name: string;
}
export interface AwardCategory {
  id: string;
  title: string;
  nominees: Nominee[];
}

export const AWARDS: AwardCategory[] = [
  {
    id: 'most-active',
    title: 'Most Active Evincer of the Year',
    nominees: [
      { id: 'olurotimi-joshua-gbenga', name: 'Olurotimi Joshua Gbenga' },
      { id: 'ojo-samson-ebenezer', name: 'Ojo Samson Ebenezer' },
      { id: 'adebowale-esther-oluwapelumi', name: 'Adebowale Esther Oluwapelumi' },
    ],
  },
  {
    id: 'most-influencing',
    title: 'Most Influencing Evincer of the Year',
    nominees: [
      { id: 'oladosu-olakunle', name: 'Oladosu Olakunle' },
      { id: 'james-pelumi-sarah', name: 'James Pelumi Sarah' },
      { id: 'oluwatobi-esther-oladumiye', name: 'Oluwatobi Esther Oladumiye' },
    ],
  },
  {
    id: 'most-social',
    title: 'Most Social Evincer of the Year',
    nominees: [
      { id: 'oluwayemi-ayomide-oretoluwani', name: 'Oluwayemi Ayomide Oretoluwani' },
      { id: 'adesina-oluwagbenga-yinka', name: 'Adesina Oluwagbenga Yinka' },
      { id: 'falokun-similoluwa-oluwagbemiga', name: 'Falokun Similoluwa Oluwagbemiga' },
    ],
  },
  {
    id: 'entrepreneur',
    title: 'Evincer Entrepreneur of the Year',
    nominees: [
      { id: 'fakunle-blessing-elizabeth', name: 'Fakunle Blessing Elizabeth' },
      { id: 'edu-elizabeth-omari', name: 'Edu Elizabeth Omari' },
    ],
  },
  {
    id: 'creative-excellence',
    title: 'Most Creative and Excellence Evincer of the Year',
    nominees: [
      { id: 'blessing-opeyemi-oduola', name: 'Blessing Opeyemi Oduola' },
      { id: 'joy-agbe', name: 'Joy Agbe' },
    ],
  },
];
