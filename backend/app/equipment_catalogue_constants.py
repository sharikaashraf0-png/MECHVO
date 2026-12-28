"""Approved equipment catalogue names, categories, and category aliases."""

APPROVED_EQUIPMENT_NAMES = (
    "Demolition hammer",
    "Rotary hammer drill",
    "Concrete cut-off saw",
    "Concrete poker vibrator",
    "Concrete power trowel",
    "Brush cutter",
    "Grass trimmer",
    "Commercial lawn mower",
    "High-pressure washer",
    "Wet/dry vacuum",
    "Portable generator",
    "Submersible pump",
    "Hand pallet jack",
    "Manual chain hoist",
    "Post hole digger",
    "Plate compactor",
    "Mini excavator",
    "Backhoe loader",
    "Skid steer loader",
    "Compact track loader",
    "Wheel loader",
    "Telescopic handler",
    "Walk-behind roller",
    "Trench compactor",
    "Concrete mixer",
    "Mini dumper",
    "Hydraulic excavator",
    "Crawler excavator",
    "Bulldozer",
    "Crawler dozer",
    "Soil compactor",
    "Articulated dump truck",
    "Mobile crane",
    "Crawler crane",
    "Rough terrain crane",
    "Tower crane",
    "Truck-mounted crane",
    "Boom lift",
    "Scissor lift",
    "Cherry picker",
    "Forklift",
    "Forklift (heavy duty)",
    "Motor grader",
    "Asphalt paver",
    "Asphalt milling machine",
    "Cold planer",
    "Road roller",
    "Chip spreader",
    "Crack sealing machine",
    "Pothole patcher",
    "Line painting machine",
    "Street sweeper",
    "Asphalt distributor",
    "Concrete pump",
    "Concrete saw",
    "Diesel generator",
    "Welder/generator",
    "Air compressor",
    "Sandblasting unit",
    "Shot blasting machine",
    "Floor grinder",
    "Floor scarifier",
    "Dust collector",
    "Spray foam rig",
    "High-pressure water blaster",
    "Crawler drilling rig",
    "Mobile lighting tower",
    "Wood chipper",
    "Stump grinder",
    "Log splitter",
    "Log grapple",
    "Hedge trimmer",
    "Leaf blower",
    "Lawn aerator",
    "Sod cutter",
    "Trench digger",
    "Flatbed truck",
    "Lowbed trailer",
    "Dump truck",
    "Box truck",
    "Curtain side truck",
    "Reach truck",
    "Pallet truck (electric)",
    "Water tanker",
    "Concrete Mixer Truck",
)

CANONICAL_EQUIPMENT_CATEGORIES = (
    "Small Equipment & Tools",
    "Medium Construction Equipment",
    "Large Construction Machinery",
    "Cranes & Lifting Equipment",
    "Road Construction Equipment",
    "Industrial & Special Equipment",
    "Gardening & Landscaping Equipment",
    "Transport & Material Handling",
)

CATEGORY_ALIASES = {
    "small construction tools": "Small Equipment & Tools",
    "small tools": "Small Equipment & Tools",
    "medium construction machinery": "Medium Construction Equipment",
    "medium equipment": "Medium Construction Equipment",
    "large earthmoving machinery": "Large Construction Machinery",
    "large equipment": "Large Construction Machinery",
    "cranes and lifting equipment": "Cranes & Lifting Equipment",
    "cranes": "Cranes & Lifting Equipment",
    "road construction": "Road Construction Equipment",
    "road equipment": "Road Construction Equipment",
    "industrial and special equipment": "Industrial & Special Equipment",
    "industrial equipment": "Industrial & Special Equipment",
    "gardening and landscaping": "Gardening & Landscaping Equipment",
    "landscaping": "Gardening & Landscaping Equipment",
    "material handling and transport": "Transport & Material Handling",
    "material handling": "Transport & Material Handling",
    "transport": "Transport & Material Handling",
}

_EQUIPMENT_NAMES_BY_CASEFOLD = {
    name.casefold(): name for name in APPROVED_EQUIPMENT_NAMES
}
APPROVED_EQUIPMENT_NAME_ALIASES = {
    "telehandler": "Telescopic handler",
}
_CATEGORIES_BY_CASEFOLD = {
    category.casefold(): category for category in CANONICAL_EQUIPMENT_CATEGORIES
}


def normalize_approved_equipment_name(value: str) -> str | None:
    """Resolve a canonical approved equipment name or its approved alias."""
    normalized = value.strip().casefold()
    canonical = _EQUIPMENT_NAMES_BY_CASEFOLD.get(normalized)
    if canonical:
        return canonical
    return APPROVED_EQUIPMENT_NAME_ALIASES.get(normalized)


def normalize_approved_equipment_category(value: str) -> str | None:
    """Resolve a canonical category or known alias to its canonical display name."""
    normalized = value.strip().casefold()
    canonical = _CATEGORIES_BY_CASEFOLD.get(normalized)
    if canonical:
        return canonical
    return CATEGORY_ALIASES.get(normalized)
