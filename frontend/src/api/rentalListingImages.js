import { LOCAL_EQUIPMENT_IMAGES } from './equipmentCatalog.js'

const localImagesByLabel = new Map(
  LOCAL_EQUIPMENT_IMAGES.map(({ label, path }) => [label.toLocaleLowerCase(), path]),
)

// These photos are existing, locally stored, attributed Commons images. Keep
// each photo assigned only to the machine type it actually depicts.
const listingImageLabels = {
  'Flatbed truck': 'Flatbed truck',
  'Lowbed trailer': 'Lowbed trailer',
  'Box truck': 'Box truck',
  'Curtain side truck': 'Curtain side truck',
  'Reach truck': 'Reach truck',
  'Pallet truck (electric)': 'Pallet truck (electric)',
  'Water tanker': 'Water tanker',
  'Wood chipper': 'Wood chipper',
  'Stump grinder': 'Stump grinder',
  'Log splitter': 'Log splitter',
  'Log grapple': 'Log grapple',
  'Hedge trimmer': 'Hedge trimmer',
  'Leaf blower': 'Leaf blower',
  'Lawn aerator': 'Lawn aerator',
  'Sod cutter': 'Sod cutter',
  'Trench digger': 'Trench digger',
  'Air compressor': 'Air Compressor',
  'Asphalt milling machine': 'Asphalt milling machine',
  'Asphalt paver': 'Asphalt Paver',
  'Asphalt distributor': 'Asphalt distributor',
  'Backhoe loader': 'Backhoe Loader',
  'Boom lift': 'Boom Lift',
  Bulldozer: 'Bulldozer',
  'Concrete Mixer Truck': 'Concrete Mixer Truck',
  'Mini excavator': 'Mini excavator',
  'Compact track loader': 'Compact track loader',
  'Walk-behind roller': 'Walk-behind roller',
  'Trench compactor': 'Trench compactor',
  'Chip spreader': 'Chip spreader',
  'Cold planer': 'Cold planer',
  'Crack sealing machine': 'Crack sealing machine',
  'Concrete mixer': 'Concrete mixer',
  'Mini dumper': 'Mini dumper',
  'Crawler dozer': 'Crawler dozer',
  'Articulated dump truck': 'Articulated dump truck',
  'Rough terrain crane': 'Rough terrain crane',
  'Tower crane': 'Tower crane',
  'Truck-mounted crane': 'Truck-mounted crane',
  'Cherry picker': 'Cherry picker',
  Forklift: 'Forklift',
  'Forklift (heavy duty)': 'Forklift (heavy duty)',
  'Demolition hammer': 'Demolition hammer',
  'Rotary hammer drill': 'Rotary hammer drill',
  'Concrete cut-off saw': 'Concrete cut-off saw',
  'Concrete poker vibrator': 'Concrete poker vibrator',
  'Concrete power trowel': 'Concrete power trowel',
  'Brush cutter': 'Brush cutter',
  'Grass trimmer': 'Grass trimmer',
  'Commercial lawn mower': 'Commercial lawn mower',
  'High-pressure washer': 'High-pressure washer',
  'Wet/dry vacuum': 'Wet/dry vacuum',
  'Portable generator': 'Portable generator',
  'Submersible pump': 'Submersible pump',
  'Hand pallet jack': 'Hand pallet jack',
  'Manual chain hoist': 'Manual chain hoist',
  'Post hole digger': 'Post hole digger',
  'Plate compactor': 'Plate compactor',
  'Pothole patcher': 'Pothole patcher',
  'Line painting machine': 'Line painting machine',
  'Street sweeper': 'Street sweeper',
  'Concrete pump': 'Concrete Pump',
  'Concrete saw': 'Concrete saw',
  'Diesel generator': 'Diesel generator',
  'Welder/generator': 'Welder/generator',
  'Sandblasting unit': 'Sandblasting unit',
  'Shot blasting machine': 'Shot blasting machine',
  'Floor grinder': 'Floor grinder',
  'Dust collector': 'Dust collector',
  'High-pressure water blaster': 'High-pressure water blaster',
  'Crawler drilling rig': 'Crawler drilling rig',
  'Mobile lighting tower': 'Mobile lighting tower',
  'Crawler crane': 'Crawler Crane',
  'Crawler excavator': 'Hydraulic Excavator',
  'Dump truck': 'Dump Truck',
  'Hydraulic excavator': 'CAT 320 Hydraulic Excavator',
  'Mobile crane': 'Mobile Crane',
  'Motor grader': 'Motor Grader',
  'Road roller': 'Road Roller',
  'Scissor lift': 'Scissor Lift',
  'Skid steer loader': 'Skid Steer Loader',
  'Soil compactor': 'Soil Compactor',
  'Telescopic handler': 'Telehandler',
  'Wheel loader': 'Wheel Loader',
}

export const RENTAL_LISTING_IMAGE_PATHS = Object.fromEntries(
  Object.entries(listingImageLabels).flatMap(([equipmentName, imageLabel]) => {
    const path = localImagesByLabel.get(imageLabel.toLocaleLowerCase())
    return path ? [[equipmentName, path]] : []
  }),
)

export const EQUIPMENT_PLACEHOLDER_PATH = '/equipment-placeholder.svg'

function isPlaceholderPath(path) {
  return path.split(/[?#]/, 1)[0].endsWith(EQUIPMENT_PLACEHOLDER_PATH)
}

export function getRentalListingImage(listing) {
  const savedImage = typeof listing?.image_url === 'string' ? listing.image_url.trim() : ''
  if (savedImage && !isPlaceholderPath(savedImage)) return savedImage
  return RENTAL_LISTING_IMAGE_PATHS[listing?.name] || savedImage
}
