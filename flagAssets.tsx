import {normalizeCountryName} from './chemistry';

export const COUNTRY_FLAG_IMAGE_FILES: Record<string, string> = {
  Morocco: 'morocco.png',
  Nigeria: 'nigeria.png',
  England: 'england.png',
  France: 'france.png',
  Germany: 'germany.png',
  Spain: 'spain.png',
  Italy: 'italy.png',
  USA: 'usa.png',
  'Congo DR': 'congo-dr.png',
  Argentina: 'argentina.png',
  Austria: 'austria.png',
  Belgium: 'belgium.png',
  Canada: 'canada.png',
  Croatia: 'croatia.png',
  Iceland: 'iceland.png',
  Japan: 'japan.png',
  Lithuania: 'lithuania.png',
  Mexico: 'mexico.png',
  Netherlands: 'netherlands.png',
  Norway: 'norway.png',
  Peru: 'peru.png',
  Togo: 'togo.png',
};

// Use supplied flag images where available, keeping vector fallbacks for missing flags.
export const renderMiniFlagSvg = (country: string) => {
  const normalizedCountry = normalizeCountryName(country);
  const normalizedLower = normalizedCountry.toLowerCase();
  const imageFile =
    COUNTRY_FLAG_IMAGE_FILES[normalizedCountry] ||
    Object.entries(COUNTRY_FLAG_IMAGE_FILES).find(
      ([key]) => key.toLowerCase() === normalizedLower,
    )?.[1];
  if (imageFile) {
    return (
      <img
        src={`assets/images/flags/${imageFile}`}
        alt=""
        className="w-4 h-2.5 object-cover rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden"
      />
    );
  }

  switch (normalizedLower) {
    case 'england':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#ffffff" />
          <rect x="25" width="10" height="36" fill="#ce1124" />
          <rect y="13" width="60" height="10" fill="#ce1124" />
        </svg>
      );
    case 'nigeria':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#008751" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#008751" />
        </svg>
      );
    case 'france':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#002395" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#ed2939" />
        </svg>
      );
    case 'germany':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#000000" />
          <rect y="12" width="60" height="12" fill="#dd0000" />
          <rect y="24" width="60" height="12" fill="#ffce00" />
        </svg>
      );
    case 'spain':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="9" fill="#aa151b" />
          <rect y="9" width="60" height="18" fill="#f1bf00" />
          <rect y="27" width="60" height="9" fill="#aa151b" />
        </svg>
      );
    case 'italy':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#009246" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#ce2b37" />
        </svg>
      );
    case 'netherlands':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#ae1c28" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#21468b" />
        </svg>
      );
    case 'usa':
    case 'united states':
      return (
        <svg viewBox="0 0 7410 3900" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden" preserveAspectRatio="none">
          <rect width="7410" height="3900" fill="#b22234" />
          <rect y="300" width="7410" height="300" fill="#fff" />
          <rect y="900" width="7410" height="300" fill="#fff" />
          <rect y="1500" width="7410" height="300" fill="#fff" />
          <rect y="2100" width="7410" height="300" fill="#fff" />
          <rect y="2700" width="7410" height="300" fill="#fff" />
          <rect y="3300" width="7410" height="300" fill="#fff" />
          <rect width="2964" height="2100" fill="#3c3b6e" />
        </svg>
      );
    case 'canada':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="15" height="36" fill="#ff0000" />
          <rect x="15" width="30" height="36" fill="#ffffff" />
          <rect x="45" width="15" height="36" fill="#ff0000" />
          <polygon points="30,8 33,16 38,15 35,20 37,25 30,23 23,25 25,20 22,15 27,16" fill="#ff0000" />
        </svg>
      );
    case 'austria':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#ed2939" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#ed2939" />
        </svg>
      );
    case 'togo':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="7.2" fill="#006a4e" />
          <rect y="7.2" width="60" height="7.2" fill="#ffce00" />
          <rect y="14.4" width="60" height="7.2" fill="#006a4e" />
          <rect y="21.6" width="60" height="7.2" fill="#ffce00" />
          <rect y="28.8" width="60" height="7.2" fill="#006a4e" />
          <rect width="24" height="21.6" fill="#d21034" />
          <polygon points="12,4 14,10 20,10 15,13.5 17,19 12,15.5 7,19 9,13.5 4,10 10,10" fill="#ffffff" />
        </svg>
      );
    case 'japan':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#ffffff" />
          <circle cx="30" cy="18" r="10" fill="#bc002d" />
        </svg>
      );
    case 'mexico':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#006847" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#ce1126" />
          <circle cx="30" cy="18" r="3.5" fill="#8a6d3b" />
        </svg>
      );
    case 'lithuania':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#fdb913" />
          <rect y="12" width="60" height="12" fill="#006a44" />
          <rect y="24" width="60" height="12" fill="#c1272d" />
        </svg>
      );
    case 'belgium':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#000000" />
          <rect x="20" width="20" height="36" fill="#ffd90c" />
          <rect x="40" width="20" height="36" fill="#f31830" />
        </svg>
      );
    case 'colombia':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="18" fill="#fcd116" />
          <rect y="18" width="60" height="9" fill="#003893" />
          <rect y="27" width="60" height="9" fill="#ce1126" />
        </svg>
      );
    case 'brazil':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#009739" />
          <polygon points="30,5 54,18 30,31 6,18" fill="#fedd00" />
          <circle cx="30" cy="18" r="7" fill="#012169" />
        </svg>
      );
    case 'norway':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#ba0c2f" />
          <rect x="15" width="10" height="36" fill="#ffffff" />
          <rect y="13" width="60" height="10" fill="#ffffff" />
          <rect x="17" width="6" height="36" fill="#00205b" />
          <rect y="15" width="60" height="6" fill="#00205b" />
        </svg>
      );
    case 'argentina':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#74acdf" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#74acdf" />
          <circle cx="30" cy="18" r="4" fill="#f6b40e" />
        </svg>
      );
    case 'croatia':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="12" fill="#ff0000" />
          <rect y="12" width="60" height="12" fill="#ffffff" />
          <rect y="24" width="60" height="12" fill="#171796" />
          <rect x="25" y="10" width="10" height="14" fill="#ff0000" />
          <rect x="27" y="12" width="6" height="10" fill="#ffffff" />
        </svg>
      );
    case 'iceland':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#02529c" />
          <rect x="16" width="10" height="36" fill="#ffffff" />
          <rect y="13" width="60" height="10" fill="#ffffff" />
          <rect x="18.5" width="5" height="36" fill="#dc1e35" />
          <rect y="15.5" width="60" height="5" fill="#dc1e35" />
        </svg>
      );
    case 'peru':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="20" height="36" fill="#d91023" />
          <rect x="20" width="20" height="36" fill="#ffffff" />
          <rect x="40" width="20" height="36" fill="#d91023" />
        </svg>
      );
    case 'denmark':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="60" height="36" fill="#c60c30" />
          <rect x="16" width="8" height="36" fill="#ffffff" />
          <rect y="14" width="60" height="8" fill="#ffffff" />
        </svg>
      );
    case 'portugal':
      return (
        <svg viewBox="0 0 60 36" className="w-4 h-2.5 rounded-[2px] shadow-sm shrink-0 border border-white/20 inline-block overflow-hidden">
          <rect width="24" height="36" fill="#006600" />
          <rect x="24" width="36" height="36" fill="#ff0000" />
          <circle cx="24" cy="18" r="5" fill="#ffcc00" />
        </svg>
      );
    default:
      return null;
  }
};
