/**
 * AerialScout — Built-in Demo Mode Listings & Sample Import Templates
 * 6 realistic listings (4 ground-only leads + 2 with aerial drone shots)
 * using bundled local sample photos in samples/.
 */

export const BASE_DEMO_LISTINGS = [
  {
    id: 'demo-1428-coral-ridge',
    address: '1428 Coral Ridge Blvd',
    city: 'Fort Lauderdale',
    state: 'FL',
    zip: '33308',
    price: 1485000,
    beds: 4,
    baths: 4,
    sqft: 3420,
    lotSqft: 14810,
    daysOnMarket: 19,
    propertyType: 'Single Family',
    agentName: 'Elena Vasquez',
    agentEmail: 'elena.vasquez@compass-demo.example',
    agentPhone: '(954) 555-0142',
    brokerage: 'Compass Coastal Realty',
    listingUrl: '',
    source: 'Demo Mode',
    photos: [
      { url: 'samples/ground-coastal-front.jpg', label: 'Front Exterior' },
      { url: 'samples/ground-backyard-deck.jpg', label: 'Backyard Patio' },
      { url: 'samples/interior-modern-kitchen.jpg', label: 'Open Kitchen' },
    ],
  },
  {
    id: 'demo-2905-harborview',
    address: '2905 Harborview Terrace',
    city: 'Fort Lauderdale',
    state: 'FL',
    zip: '33301',
    price: 1195000,
    beds: 5,
    baths: 4.5,
    sqft: 4150,
    lotSqft: 20908,
    daysOnMarket: 11,
    propertyType: 'Single Family',
    agentName: 'Hannah Park',
    agentEmail: 'hannah.park@sothebys-demo.example',
    agentPhone: '(954) 555-0198',
    brokerage: "Sotheby's International Realty",
    listingUrl: '',
    source: 'Demo Mode',
    photos: [
      { url: 'samples/aerial-modern-pool.jpg', label: 'Overhead Drone Pool View' },
      { url: 'samples/ground-coastal-front.jpg', label: 'Street Frontage' },
      { url: 'samples/interior-modern-kitchen.jpg', label: 'Kitchen & Living' },
    ],
  },
  {
    id: 'demo-953-cedar-crest',
    address: '953 Cedar Crest Way',
    city: 'Fort Lauderdale',
    state: 'FL',
    zip: '33304',
    price: 825000,
    beds: 4,
    baths: 3.5,
    sqft: 3040,
    lotSqft: 13504,
    daysOnMarket: 27,
    propertyType: 'Single Family',
    agentName: 'Jordan Alvarez',
    agentEmail: 'j.alvarez@remax-demo.example',
    agentPhone: '(954) 555-0164',
    brokerage: 'RE/MAX Premier Group',
    listingUrl: '',
    source: 'Demo Mode',
    photos: [
      { url: 'samples/ground-coastal-front.jpg', label: 'Front Elevation' },
      { url: 'samples/ground-backyard-deck.jpg', label: 'Deck & Pergola' },
    ],
  },
  {
    id: 'demo-812-willow-creek',
    address: '812 Willow Creek Ln',
    city: 'Fort Lauderdale',
    state: 'FL',
    zip: '33312',
    price: 649000,
    beds: 4,
    baths: 3,
    sqft: 2580,
    lotSqft: 10454,
    daysOnMarket: 14,
    propertyType: 'Single Family',
    agentName: 'Marcus Sterling',
    agentEmail: 'm.sterling@coldwell-demo.example',
    agentPhone: '(954) 555-0117',
    brokerage: 'Coldwell Banker Residential',
    listingUrl: '',
    source: 'Demo Mode',
    photos: [
      { url: 'samples/ground-craftsman-front.jpg', label: 'Craftsman Exterior' },
      { url: 'samples/ground-backyard-deck.jpg', label: 'Backyard Lounge' },
      { url: 'samples/interior-modern-kitchen.jpg', label: 'Kitchen Island' },
    ],
  },
  {
    id: 'demo-6740-villa-palmas',
    address: '6740 Villa Palmas Ct',
    city: 'Fort Lauderdale',
    state: 'FL',
    zip: '33308',
    price: 1890000,
    beds: 5,
    baths: 5.5,
    sqft: 5210,
    lotSqft: 31363,
    daysOnMarket: 8,
    propertyType: 'Luxury Estate',
    agentName: 'Claire Beaumont',
    agentEmail: 'c.beaumont@elliman-demo.example',
    agentPhone: '(954) 555-0175',
    brokerage: 'Douglas Elliman',
    listingUrl: '',
    source: 'Demo Mode',
    photos: [
      { url: 'samples/aerial-villa-estate.jpg', label: 'Estate Aerial Drone Shot' },
      { url: 'samples/ground-backyard-deck.jpg', label: 'Outdoor Entertaining' },
      { url: 'samples/interior-modern-kitchen.jpg', label: 'Chef Kitchen' },
    ],
  },
  {
    id: 'demo-417-magnolia-park',
    address: '417 Magnolia Park Dr',
    city: 'Fort Lauderdale',
    state: 'FL',
    zip: '33305',
    price: 435000,
    beds: 3,
    baths: 2.5,
    sqft: 1960,
    lotSqft: 8276,
    daysOnMarket: 31,
    propertyType: 'Single Family',
    agentName: 'Devon Brooks',
    agentEmail: 'devon.brooks@kw-demo.example',
    agentPhone: '(954) 555-0183',
    brokerage: 'Keller Williams Realty',
    listingUrl: '',
    source: 'Demo Mode',
    photos: [
      { url: 'samples/ground-craftsman-front.jpg', label: 'Front Porch View' },
      { url: 'samples/interior-modern-kitchen.jpg', label: 'Main Living Area' },
    ],
  },
];

function parseLocationHint(rawLocation) {
  const clean = String(rawLocation || '').trim();
  if (!clean) return null;

  const zipOnly = clean.match(/^(\d{5})$/);
  if (zipOnly) {
    return { city: null, state: null, zip: zipOnly[1] };
  }

  const cityStateZip = clean.match(/^([^,]+),\s*([A-Za-z]{2})(?:\s+(\d{5}))?$/);
  if (cityStateZip) {
    return {
      city: cityStateZip[1].trim(),
      state: cityStateZip[2].toUpperCase(),
      zip: cityStateZip[3] || null,
    };
  }

  return { city: clean, state: null, zip: null };
}

export function getDemoListings({ location = '', minPrice = 0, limit = 12 } = {}) {
  const hint = parseLocationHint(location);
  const minP = Number(minPrice) || 0;
  const maxN = Math.max(1, Number(limit) || 12);

  return BASE_DEMO_LISTINGS.filter((item) => item.price >= minP)
    .slice(0, maxN)
    .map((item) => ({
      ...item,
      city: hint?.city || item.city,
      state: hint?.state || item.state,
      zip: hint?.zip || item.zip,
      photos: item.photos.map((photo, idx) => ({
        id: `${item.id}-p${idx}`,
        url: photo.url,
        label: photo.label,
        status: 'unscanned',
        scores: null,
        topBucket: null,
        manualOverride: null,
        error: null,
      })),
    }));
}

export const SAMPLE_CSV_TEMPLATE = `address,city,state,zip,price,beds,baths,sqft,lot_sqft,agent_name,agent_email,agent_phone,brokerage,listing_url,photos
"514 Oakridge Terrace","Austin","TX","78704",875000,4,3,2790,11200,"Rachel Kim","rachel.kim@austin-demo.example","(512) 555-0133","Compass Austin","","samples/ground-craftsman-front.jpg|samples/ground-backyard-deck.jpg|samples/interior-modern-kitchen.jpg"
"1890 Barton Creek Overlook","Austin","TX","78735",1620000,5,4.5,4380,26136,"David Morales","dmorales@sothebys-demo.example","(512) 555-0191","Kuper Sotheby's","","samples/aerial-modern-pool.jpg|samples/ground-coastal-front.jpg|samples/interior-modern-kitchen.jpg"
"2310 Sunset Palms Dr","Austin","TX","78746",1240000,4,3.5,3310,15400,"Priya Patel","priya.patel@kw-demo.example","(512) 555-0149","Keller Williams Luxury","","samples/ground-coastal-front.jpg|samples/ground-backyard-deck.jpg"`;
