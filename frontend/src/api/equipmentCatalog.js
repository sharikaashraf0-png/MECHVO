export const EQUIPMENT_SIZES = ['Small', 'Medium', 'Large']

// Preserves existing database categories while adding categories needed for
// small tools, landscaping, cleaning, power/pumps, and transport equipment.
export const CANONICAL_EQUIPMENT_CATEGORIES = [
  'Small Equipment & Tools',
  'Medium Construction Equipment',
  'Large Construction Machinery',
  'Cranes & Lifting Equipment',
  'Road Construction Equipment',
  'Industrial & Special Equipment',
  'Gardening & Landscaping Equipment',
  'Transport & Material Handling',
]

// Alternative/recognized category names that map to the canonical categories above.
export const CATEGORY_ALIASES = {
  'small construction tools': 'Small Equipment & Tools',
  'small tools': 'Small Equipment & Tools',
  'medium construction machinery': 'Medium Construction Equipment',
  'medium equipment': 'Medium Construction Equipment',
  'large earthmoving machinery': 'Large Construction Machinery',
  'large equipment': 'Large Construction Machinery',
  'cranes and lifting equipment': 'Cranes & Lifting Equipment',
  'cranes': 'Cranes & Lifting Equipment',
  'road construction': 'Road Construction Equipment',
  'road equipment': 'Road Construction Equipment',
  'industrial and special equipment': 'Industrial & Special Equipment',
  'industrial equipment': 'Industrial & Special Equipment',
  'gardening and landscaping': 'Gardening & Landscaping Equipment',
  'landscaping': 'Gardening & Landscaping Equipment',
  'material handling and transport': 'Transport & Material Handling',
  'material handling': 'Transport & Material Handling',
  'transport': 'Transport & Material Handling',
}

// All supported categories = canonical + aliases keys (deduplicated)
export const SUPPORTED_EQUIPMENT_CATEGORIES = [...new Set([
  ...CANONICAL_EQUIPMENT_CATEGORIES,
  ...Object.keys(CATEGORY_ALIASES),
])].sort((a, b) => a.localeCompare(b))

// Reference equipment types for Admin form entry only (no prices or stock).
// All 85 types organized by the 8 canonical categories.
// Categories use canonical names from CANONICAL_EQUIPMENT_CATEGORIES.
export const EQUIPMENT_TYPE_TEMPLATES = [
  { name: 'Demolition hammer', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Handheld powered tool for breaking concrete, masonry, and other hard materials.' },
  { name: 'Rotary hammer drill', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Powered drill for drilling into concrete, masonry, and similar hard materials.' },
  { name: 'Concrete cut-off saw', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Portable saw for cutting concrete, masonry, and related construction materials.' },
  { name: 'Concrete poker vibrator', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Immersion vibrator used to consolidate freshly placed concrete and release trapped air.' },
  { name: 'Concrete power trowel', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Powered finishing machine for smoothing and densifying freshly placed concrete surfaces.' },
  { name: 'Brush cutter', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Powered cutting tool for clearing thick grass, weeds, and light brush.' },
  { name: 'Grass trimmer', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Light cutting tool for trimming grass along edges and around obstacles.' },
  { name: 'Commercial lawn mower', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Powered mower for cutting grass across larger landscaped areas.' },
  { name: 'High-pressure washer', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Cleaning machine that uses a concentrated high-pressure water stream.' },
  { name: 'Wet/dry vacuum', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Vacuum for collecting dry debris and compatible liquid spills.' },
  { name: 'Portable generator', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Mobile engine-driven unit that supplies temporary electrical power.' },
  { name: 'Submersible pump', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Water pump designed to operate while submerged in the liquid being moved.' },
  { name: 'Hand pallet jack', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Manual wheeled device for lifting and moving palletized loads over short distances.' },
  { name: 'Manual chain hoist', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Hand-operated lifting device for raising or lowering suspended loads.' },
  { name: 'Post hole digger', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Tool for boring holes in soil for posts and similar installations.' },
  { name: 'Plate compactor', category: 'Small Equipment & Tools', equipmentSize: 'Small', description: 'Vibrating plate machine for compacting soil, gravel, and paving materials.' },
  { name: 'Mini excavator', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Compact tracked excavator for digging and material handling in confined work areas.' },
  { name: 'Backhoe loader', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Wheeled machine combining a front loader bucket and a rear excavating arm.' },
  { name: 'Skid steer loader', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Compact loader that turns by varying the speed of its left and right wheels.' },
  { name: 'Compact track loader', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Compact tracked loader for handling material on soft or uneven ground.' },
  { name: 'Wheel loader', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Wheeled loader for scooping, carrying, and placing loose materials.' },
  { name: 'Telescopic handler', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Machine with a telescoping boom for lifting and placing loads at reach.' },
  { name: 'Walk-behind roller', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Operator-guided roller for compacting soil or asphalt in smaller work areas.' },
  { name: 'Trench compactor', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Compaction machine designed for narrow trenches and confined ground areas.' },
  { name: 'Concrete mixer', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Rotating-drum machine for mixing cement, aggregate, and water into concrete.' },
  { name: 'Mini dumper', category: 'Medium Construction Equipment', equipmentSize: 'Medium', description: 'Compact powered carrier for transporting and tipping materials around a worksite.' },
  { name: 'Hydraulic excavator', category: 'Large Construction Machinery', equipmentSize: 'Large', description: 'Hydraulically powered excavator for digging, trenching, and moving earth.' },
  { name: 'Crawler excavator', category: 'Large Construction Machinery', equipmentSize: 'Large', description: 'Tracked hydraulic excavator suited to digging and travel over uneven ground.' },
  { name: 'Bulldozer', category: 'Large Construction Machinery', equipmentSize: 'Large', description: 'Tracked machine with a front blade for pushing soil and other site materials.' },
  { name: 'Crawler dozer', category: 'Large Construction Machinery', equipmentSize: 'Large', description: 'Tracked bulldozer for pushing and grading material across rough terrain.' },
  { name: 'Soil compactor', category: 'Large Construction Machinery', equipmentSize: 'Large', description: 'Heavy compaction machine for densifying soil over broad work areas.' },
  { name: 'Articulated dump truck', category: 'Large Construction Machinery', equipmentSize: 'Large', description: 'Articulated off-road truck for hauling bulk materials over rough terrain.' },
  { name: 'Mobile crane', category: 'Cranes & Lifting Equipment', equipmentSize: 'Large', description: 'Mobile crane for lifting and positioning suspended loads on site.' },
  { name: 'Crawler crane', category: 'Cranes & Lifting Equipment', equipmentSize: 'Large', description: 'Tracked crane for lifting loads while working on varied ground conditions.' },
  { name: 'Rough terrain crane', category: 'Cranes & Lifting Equipment', equipmentSize: 'Large', description: 'Crane with off-road mobility for lifting on uneven construction sites.' },
  { name: 'Tower crane', category: 'Cranes & Lifting Equipment', equipmentSize: 'Large', description: 'Fixed tower-mounted crane for lifting materials across tall construction sites.' },
  { name: 'Truck-mounted crane', category: 'Cranes & Lifting Equipment', equipmentSize: 'Large', description: 'Crane mounted on a truck chassis for mobile lifting and placement.' },
  { name: 'Boom lift', category: 'Cranes & Lifting Equipment', equipmentSize: 'Medium', description: 'Elevating work platform with an extending boom for reaching elevated work areas.' },
  { name: 'Scissor lift', category: 'Cranes & Lifting Equipment', equipmentSize: 'Medium', description: 'Elevating work platform that raises a platform vertically using crossed supports.' },
  { name: 'Cherry picker', category: 'Cranes & Lifting Equipment', equipmentSize: 'Medium', description: 'Boom-type elevating platform for positioning workers at height.' },
  { name: 'Forklift', category: 'Cranes & Lifting Equipment', equipmentSize: 'Medium', description: 'Powered industrial truck for lifting and moving palletized loads.' },
  { name: 'Forklift (heavy duty)', category: 'Cranes & Lifting Equipment', equipmentSize: 'Large', description: 'High-capacity forklift for lifting and moving heavier industrial loads.' },
  { name: 'Motor grader', category: 'Road Construction Equipment', equipmentSize: 'Large', description: 'Self-propelled machine with an adjustable blade for grading and shaping surfaces.' },
  { name: 'Asphalt paver', category: 'Road Construction Equipment', equipmentSize: 'Large', description: 'Machine that places and levels asphalt paving material on road surfaces.' },
  { name: 'Asphalt milling machine', category: 'Road Construction Equipment', equipmentSize: 'Large', description: 'Machine that removes existing pavement by milling its surface.' },
  { name: 'Cold planer', category: 'Road Construction Equipment', equipmentSize: 'Large', description: 'Pavement milling machine for removing road surfaces without heating the material.' },
  { name: 'Road roller', category: 'Road Construction Equipment', equipmentSize: 'Large', description: 'Roller machine for compacting asphalt and road construction layers.' },
  { name: 'Chip spreader', category: 'Road Construction Equipment', equipmentSize: 'Medium', description: 'Machine that distributes aggregate chips evenly over a prepared road surface.' },
  { name: 'Crack sealing machine', category: 'Road Construction Equipment', equipmentSize: 'Medium', description: 'Road maintenance equipment for heating and applying crack sealant.' },
  { name: 'Pothole patcher', category: 'Road Construction Equipment', equipmentSize: 'Medium', description: 'Road maintenance machine for placing patch material into potholes.' },
  { name: 'Line painting machine', category: 'Road Construction Equipment', equipmentSize: 'Small', description: 'Equipment for applying painted markings to road and paved surfaces.' },
  { name: 'Street sweeper', category: 'Road Construction Equipment', equipmentSize: 'Medium', description: 'Vehicle-mounted or powered machine for collecting debris from paved surfaces.' },
  { name: 'Asphalt distributor', category: 'Road Construction Equipment', equipmentSize: 'Large', description: 'Tank-equipped machine for spraying asphalt binder onto road surfaces.' },
  { name: 'Concrete pump', category: 'Industrial & Special Equipment', equipmentSize: 'Large', description: 'Pump system for conveying and placing concrete through delivery lines.' },
  { name: 'Concrete saw', category: 'Industrial & Special Equipment', equipmentSize: 'Large', description: 'Powered saw for cutting concrete slabs and other concrete structures.' },
  { name: 'Diesel generator', category: 'Industrial & Special Equipment', equipmentSize: 'Large', description: 'Engine-driven generator that supplies electrical power from diesel fuel.' },
  { name: 'Welder/generator', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Combined unit supplying welding power and auxiliary electrical generation.' },
  { name: 'Air compressor', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Machine that compresses and supplies air for compatible pneumatic tools.' },
  { name: 'Sandblasting unit', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Abrasive blasting equipment for cleaning or preparing surfaces.' },
  { name: 'Shot blasting machine', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Machine that propels abrasive media to clean or prepare hard surfaces.' },
  { name: 'Floor grinder', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Powered machine for grinding and smoothing concrete or other compatible floors.' },
  { name: 'Floor scarifier', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Machine that removes or textures surface layers using rotating cutting tools.' },
  { name: 'Dust collector', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Filtration unit for capturing airborne dust from compatible equipment or work areas.' },
  { name: 'Spray foam rig', category: 'Industrial & Special Equipment', equipmentSize: 'Large', description: 'Equipment for proportioning and applying spray polyurethane foam components.' },
  { name: 'High-pressure water blaster', category: 'Industrial & Special Equipment', equipmentSize: 'Large', description: 'Cleaning machine that uses high-pressure water for demanding surface cleaning.' },
  { name: 'Crawler drilling rig', category: 'Industrial & Special Equipment', equipmentSize: 'Large', description: 'Tracked drilling machine for boring into ground or rock.' },
  { name: 'Mobile lighting tower', category: 'Industrial & Special Equipment', equipmentSize: 'Medium', description: 'Portable mast-mounted lighting unit for illuminating work areas.' },
  { name: 'Wood chipper', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Medium', description: 'Powered machine that reduces branches and other wood waste into chips.' },
  { name: 'Stump grinder', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Medium', description: 'Cutting machine for grinding tree stumps below or near ground level.' },
  { name: 'Log splitter', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Medium', description: 'Powered machine that separates logs into smaller pieces of firewood.' },
  { name: 'Log grapple', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Medium', description: 'Grapple attachment for gripping and handling logs with compatible machinery.' },
  { name: 'Hedge trimmer', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Small', description: 'Powered cutting tool for shaping and maintaining hedges and shrubs.' },
  { name: 'Leaf blower', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Small', description: 'Powered blower for moving leaves and light debris from outdoor areas.' },
  { name: 'Lawn aerator', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Medium', description: 'Machine that perforates lawn soil to improve air and water penetration.' },
  { name: 'Sod cutter', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Medium', description: 'Machine for cutting and lifting strips of turf from the ground.' },
  { name: 'Trench digger', category: 'Gardening & Landscaping Equipment', equipmentSize: 'Medium', description: 'Compact machine for cutting narrow trenches in soil.' },
  { name: 'Flatbed truck', category: 'Transport & Material Handling', equipmentSize: 'Large', description: 'Truck with an open flat platform for carrying bulky or irregular loads.' },
  { name: 'Lowbed trailer', category: 'Transport & Material Handling', equipmentSize: 'Large', description: 'Low-deck trailer for transporting tall or heavy machinery and equipment.' },
  { name: 'Dump truck', category: 'Transport & Material Handling', equipmentSize: 'Large', description: 'Truck with a tipping body for unloading loose bulk materials.' },
  { name: 'Box truck', category: 'Transport & Material Handling', equipmentSize: 'Medium', description: 'Enclosed cargo truck for transporting goods protected from weather.' },
  { name: 'Curtain side truck', category: 'Transport & Material Handling', equipmentSize: 'Medium', description: 'Cargo truck with flexible side curtains for access to its load area.' },
  { name: 'Reach truck', category: 'Transport & Material Handling', equipmentSize: 'Medium', description: 'Warehouse lift truck with an extending mast for handling loads in narrow aisles.' },
  { name: 'Pallet truck (electric)', category: 'Transport & Material Handling', equipmentSize: 'Medium', description: 'Battery-powered pallet truck for moving palletized loads.' },
  { name: 'Water tanker', category: 'Transport & Material Handling', equipmentSize: 'Large', description: 'Tanker vehicle for transporting and delivering water.' },
  { name: 'Concrete Mixer Truck', category: 'Transport & Material Handling', equipmentSize: 'Large', description: 'Truck-mounted rotating-drum mixer used to transport and agitate concrete between a batching plant and a worksite.' },
]

const equipmentDescriptionsByName = new Map(
  EQUIPMENT_TYPE_TEMPLATES.map(({ name, description }) => [name, description]),
)

export function getEquipmentTypeDescription(name) {
  const description = equipmentDescriptionsByName.get(name)
  return typeof description === 'string' ? description.trim() : ''
}

// Verified local image assets under frontend/public/equipment/.
export const LOCAL_EQUIPMENT_IMAGES = [
  { label: 'Flatbed truck', path: '/equipment/flatbed-truck.jpg' },
  { label: 'Lowbed trailer', path: '/equipment/lowbed-trailer.jpg' },
  { label: 'Box truck', path: '/equipment/box-truck.jpg' },
  { label: 'Curtain side truck', path: '/equipment/curtain-side-truck.jpg' },
  { label: 'Reach truck', path: '/equipment/reach-truck.jpg' },
  { label: 'Pallet truck (electric)', path: '/equipment/electric-pallet-truck.jpg' },
  { label: 'Water tanker', path: '/equipment/water-tanker.jpg' },
  { label: 'Wood chipper', path: '/equipment/wood-chipper.jpg' },
  { label: 'Stump grinder', path: '/equipment/stump-grinder.jpg' },
  { label: 'Log splitter', path: '/equipment/log-splitter.jpg' },
  { label: 'Log grapple', path: '/equipment/log-grapple.jpg' },
  { label: 'Hedge trimmer', path: '/equipment/hedge-trimmer.jpg' },
  { label: 'Leaf blower', path: '/equipment/leaf-blower.jpg' },
  { label: 'Lawn aerator', path: '/equipment/lawn-aerator.jpg' },
  { label: 'Sod cutter', path: '/equipment/sod-cutter.jpg' },
  { label: 'Trench digger', path: '/equipment/trench-digger.jpg' },
  { label: 'Air Compressor', path: '/equipment/air-compressor.jpg' },
  { label: 'Concrete saw', path: '/equipment/concrete-saw.jpg' },
  { label: 'Diesel generator', path: '/equipment/diesel-generator.jpg' },
  { label: 'Welder/generator', path: '/equipment/welder-generator.jpg' },
  { label: 'Sandblasting unit', path: '/equipment/sandblasting-unit.jpg' },
  { label: 'Shot blasting machine', path: '/equipment/shot-blasting-machine.jpg' },
  { label: 'Floor grinder', path: '/equipment/floor-grinder.jpg' },
  { label: 'Dust collector', path: '/equipment/dust-collector.jpg' },
  { label: 'High-pressure water blaster', path: '/equipment/high-pressure-water-blaster.jpg' },
  { label: 'Crawler drilling rig', path: '/equipment/crawler-drilling-rig.jpg' },
  { label: 'Mobile lighting tower', path: '/equipment/mobile-lighting-tower.jpg' },
  { label: 'Asphalt milling machine', path: '/equipment/asphalt-milling-machine.jpg' },
  { label: 'Asphalt Paver', path: '/equipment/asphalt-paver.jpg' },
  { label: 'Asphalt distributor', path: '/equipment/asphalt-distributor.jpg' },
  { label: 'Backhoe Loader', path: '/equipment/backhoe-loader.jpg' },
  { label: 'Boom Lift', path: '/equipment/boom-lift.jpg' },
  { label: 'Bulldozer', path: '/equipment/bulldozer.jpg' },
  { label: 'CAT 320 Hydraulic Excavator', path: '/equipment/cat-320.jpg' },
  { label: 'Concrete Mixer Truck', path: '/equipment/concrete-mixer-truck.jpg' },
  { label: 'Mini excavator', path: '/equipment/mini-excavator.jpg' },
  { label: 'Compact track loader', path: '/equipment/compact-track-loader.jpg' },
  { label: 'Walk-behind roller', path: '/equipment/walk-behind-roller.jpg' },
  { label: 'Trench compactor', path: '/equipment/trench-compactor.jpg' },
  { label: 'Concrete mixer', path: '/equipment/concrete-mixer.jpg' },
  { label: 'Mini dumper', path: '/equipment/mini-dumper.jpg' },
  { label: 'Crawler dozer', path: '/equipment/crawler-dozer.jpg' },
  { label: 'Chip spreader', path: '/equipment/chip-spreader.jpg' },
  { label: 'Cold planer', path: '/equipment/cold-planer.jpg' },
  { label: 'Crack sealing machine', path: '/equipment/crack-sealing-machine.jpg' },
  { label: 'Articulated dump truck', path: '/equipment/articulated-dump-truck.jpg' },
  { label: 'Rough terrain crane', path: '/equipment/rough-terrain-crane.jpg' },
  { label: 'Tower crane', path: '/equipment/tower-crane.jpg' },
  { label: 'Truck-mounted crane', path: '/equipment/truck-mounted-crane.jpg' },
  { label: 'Cherry picker', path: '/equipment/cherry-picker.jpg' },
  { label: 'Forklift', path: '/equipment/forklift.jpg' },
  { label: 'Forklift (heavy duty)', path: '/equipment/forklift-heavy-duty.jpg' },
  { label: 'Line painting machine', path: '/equipment/line-painting-machine.jpg' },
  { label: 'Demolition hammer', path: '/equipment/demolition-hammer.jpg' },
  { label: 'Rotary hammer drill', path: '/equipment/rotary-hammer-drill.jpg' },
  { label: 'Concrete cut-off saw', path: '/equipment/concrete-cut-off-saw.jpg' },
  { label: 'Concrete poker vibrator', path: '/equipment/concrete-poker-vibrator.jpg' },
  { label: 'Concrete power trowel', path: '/equipment/concrete-power-trowel.jpg' },
  { label: 'Brush cutter', path: '/equipment/brush-cutter.jpg' },
  { label: 'Grass trimmer', path: '/equipment/grass-trimmer.jpg' },
  { label: 'Commercial lawn mower', path: '/equipment/commercial-lawn-mower.jpg' },
  { label: 'High-pressure washer', path: '/equipment/high-pressure-washer.jpg' },
  { label: 'Wet/dry vacuum', path: '/equipment/wet-dry-vacuum.jpg' },
  { label: 'Portable generator', path: '/equipment/portable-generator.jpg' },
  { label: 'Submersible pump', path: '/equipment/submersible-pump.jpg' },
  { label: 'Hand pallet jack', path: '/equipment/hand-pallet-jack.jpg' },
  { label: 'Manual chain hoist', path: '/equipment/manual-chain-hoist.jpg' },
  { label: 'Post hole digger', path: '/equipment/post-hole-digger.jpg' },
  { label: 'Plate compactor', path: '/equipment/plate-compactor.jpg' },
  { label: 'Pothole patcher', path: '/equipment/pothole-patcher.jpg' },
  { label: 'Concrete Pump', path: '/equipment/concrete-pump.jpg' },
  { label: 'Crawler Crane', path: '/equipment/crawler-crane.jpg' },
  { label: 'Dump Truck', path: '/equipment/dump-truck.jpg' },
  { label: 'Hydraulic Excavator', path: '/equipment/hydraulic-excavator.jpg' },
  { label: 'Mobile Crane', path: '/equipment/mobile-crane.jpg' },
  { label: 'Motor Grader', path: '/equipment/motor-grader.jpg' },
  { label: 'Road Roller', path: '/equipment/road-roller.jpg' },
  { label: 'Scissor Lift', path: '/equipment/scissor-lift.jpg' },
  { label: 'Skid Steer Loader', path: '/equipment/skid-steer-loader.jpg' },
  { label: 'Soil Compactor', path: '/equipment/soil-compactor.jpg' },
  { label: 'Street sweeper', path: '/equipment/street-sweeper.jpg' },
  { label: 'Telehandler', path: '/equipment/telehandler.jpg' },
  { label: 'Wheel Loader', path: '/equipment/wheel-loader.jpg' },
]

// Normalizes any category string to its canonical form.
// Returns the canonical category name, or the input as-is if no match.
export function normalizeCategory(category) {
  const lower = (category || '').trim().toLowerCase()
  // Check exact aliases first
  for (const [alias, canonical] of Object.entries(CATEGORY_ALIASES)) {
    if (lower === alias.toLowerCase()) return canonical
  }
  // Check canonical names case-insensitively
  for (const canonical of CANONICAL_EQUIPMENT_CATEGORIES) {
    if (lower === canonical.toLowerCase()) return canonical
  }
  // Return as-is if no match (custom category)
  return category || ''
}

// Merge existing equipment categories with canonical categories, resolving aliases.
// Returns a sorted unique list of category display names suitable for UI selects.
export function getCanonicalCategoryOptions(existingCategories = []) {
  const seen = new Set()
  const merged = []

  // First, add normalized versions of existing categories
  for (const cat of existingCategories) {
    const canonical = normalizeCategory(cat)
    if (canonical && !seen.has(canonical)) {
      seen.add(canonical)
      merged.push(canonical)
    }
  }

  // Then add any canonical categories not already present
  for (const canonical of CANONICAL_EQUIPMENT_CATEGORIES) {
    if (!seen.has(canonical)) {
      seen.add(canonical)
      merged.push(canonical)
    }
  }

  return merged.sort((a, b) => a.localeCompare(b))
}

// Check if a given category string is a recognized canonical category (possibly via alias).
export function isCanonicalCategory(category) {
  return normalizeCategory(category) !== ''
}

export function getMergedCategoryOptions(existingCategories = []) {
  const seen = new Set()
  const merged = []
  for (const raw of [...existingCategories, ...SUPPORTED_EQUIPMENT_CATEGORIES]) {
    const value = String(raw || '').trim()
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(value)
  }
  return merged.sort((a, b) => a.localeCompare(b))
}
